export interface LeaderboardAttemptInput {
  id: string;
  studentId?: string | null;
  rosterEntryId?: string | null;
  guestToken?: string | null;
  guestName?: string | null;
  examCode?: string | null;
  attemptNumber?: number | null;
  status: string;
  startedAt: Date | string;
  submittedAt: Date | string | null;
  autoScore?: number | null;
  totalScore?: number | null;
  student?: { fullName: string } | null;
  rosterEntry?: { fullName: string } | null;
}

export interface LeaderboardEntry {
  rank: number;
  attemptId: string;
  studentName: string;
  examCode: string;
  attemptNumber: number;
  score: number;
  durationSeconds: number;
  submittedAt: string;
  isCurrentUser: boolean;
}

export interface LeaderboardResponse {
  visible: boolean;
  hiddenReason: string | null;
  maxPoints: number;
  totalParticipants: number;
  entries: LeaderboardEntry[];
  currentUserEntry: LeaderboardEntry | null;
}

export function formatDurationVi(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}h ${pad(mins)}p ${pad(secs)}s`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getParticipantKey(att: LeaderboardAttemptInput): string {
  if (att.studentId) return `stu:${att.studentId}`;
  if (att.rosterEntryId) return `ros:${att.rosterEntryId}`;
  if (att.guestToken) return `gst:${att.guestToken}`;
  const trimmedName = att.guestName?.trim().toLowerCase();
  if (trimmedName) return `name:${trimmedName}`;
  return `att:${att.id}`;
}

interface RankedCandidate {
  key: string;
  attempt: LeaderboardAttemptInput;
  score: number;
  durationSeconds: number;
  submittedAtMs: number;
  submittedAtIso: string;
  studentName: string;
  isCurrentUser: boolean;
}

function compareCandidates(a: RankedCandidate, b: RankedCandidate): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.durationSeconds !== b.durationSeconds) {
    return a.durationSeconds - b.durationSeconds;
  }
  return a.submittedAtMs - b.submittedAtMs;
}

export function buildExamLeaderboard(opts: {
  exam: {
    totalPoints?: number | null;
    closeAt?: Date | string | null;
    showScoreMode: string;
    teacherId?: string | null;
  };
  attempts: LeaderboardAttemptInput[];
  viewer?: { userId?: string | null; guestId?: string | null };
  now?: Date;
  limit?: number;
}): LeaderboardResponse {
  const { exam, attempts, viewer, now = new Date(), limit = 50 } = opts;
  const maxPoints = exam.totalPoints ?? 10;
  const isOwner = Boolean(
    viewer?.userId && exam.teacherId && viewer.userId === exam.teacherId
  );

  if (!isOwner) {
    if (exam.showScoreMode === "NEVER") {
      return {
        visible: false,
        hiddenReason: "Bảng xếp hạng đang được ẩn theo cài đặt của giáo viên.",
        maxPoints,
        totalParticipants: 0,
        entries: [],
        currentUserEntry: null,
      };
    }
    if (exam.showScoreMode === "AFTER_CLOSE") {
      const closeAtDate = exam.closeAt ? new Date(exam.closeAt) : null;
      const isClosed =
        closeAtDate !== null &&
        !Number.isNaN(closeAtDate.getTime()) &&
        closeAtDate.getTime() <= now.getTime();
      if (!isClosed) {
        return {
          visible: false,
          hiddenReason: "Bảng xếp hạng sẽ hiển thị sau khi đề thi kết thúc.",
          maxPoints,
          totalParticipants: 0,
          entries: [],
          currentUserEntry: null,
        };
      }
    }
  }

  const bestByParticipant = new Map<string, RankedCandidate>();

  for (const att of attempts) {
    if (att.status !== "SUBMITTED" && att.status !== "GRADED") continue;
    if (!att.submittedAt) continue;

    const submittedMs = new Date(att.submittedAt).getTime();
    const startedMs = new Date(att.startedAt).getTime();
    if (!Number.isFinite(submittedMs) || !Number.isFinite(startedMs)) continue;

    const durationSeconds = Math.max(
      1,
      Math.round((submittedMs - startedMs) / 1000)
    );
    const rawScore = att.totalScore ?? att.autoScore ?? 0;
    const score = round2(Number.isFinite(rawScore) ? rawScore : 0);
    const studentName =
      att.rosterEntry?.fullName ||
      att.student?.fullName ||
      att.guestName?.trim() ||
      "Thí sinh";
    const isCurrentUser = Boolean(
      (viewer?.userId && att.studentId === viewer.userId) ||
        (viewer?.guestId && att.guestToken === viewer.guestId)
    );

    const candidate: RankedCandidate = {
      key: getParticipantKey(att),
      attempt: att,
      score,
      durationSeconds,
      submittedAtMs: submittedMs,
      submittedAtIso: new Date(submittedMs).toISOString(),
      studentName,
      isCurrentUser,
    };

    const existing = bestByParticipant.get(candidate.key);
    if (!existing || compareCandidates(candidate, existing) < 0) {
      bestByParticipant.set(candidate.key, candidate);
    }
  }

  const sorted = Array.from(bestByParticipant.values()).sort(compareCandidates);

  const rankedEntries: LeaderboardEntry[] = sorted.map((c, idx) => ({
    rank: idx + 1,
    attemptId: c.attempt.id,
    studentName: c.studentName,
    examCode: c.attempt.examCode || "101",
    attemptNumber: c.attempt.attemptNumber ?? 1,
    score: c.score,
    durationSeconds: c.durationSeconds,
    submittedAt: c.submittedAtIso,
    isCurrentUser: c.isCurrentUser,
  }));

  const currentUserEntry =
    rankedEntries.find((entry) => entry.isCurrentUser) ?? null;

  return {
    visible: true,
    hiddenReason: null,
    maxPoints,
    totalParticipants: rankedEntries.length,
    entries: rankedEntries.slice(0, Math.max(1, limit)),
    currentUserEntry,
  };
}
