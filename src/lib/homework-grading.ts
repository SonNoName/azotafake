export type AnnotationType = "CHECK" | "CROSS" | "PATH" | "TEXT";

export interface AnnotationPoint {
  x: number;
  y: number;
}

export interface AnnotationItem {
  id: string;
  type: AnnotationType;
  page?: number;
  x: number;
  y: number;
  points?: AnnotationPoint[];
  text?: string;
  color?: string;
  strokeWidth?: number;
}

export type VietnameseSubmissionStatus =
  | "Chưa nộp"
  | "Đã nộp"
  | "Nộp muộn"
  | "Đã chấm"
  | "Yêu cầu nộp lại";

const VALID_ANNOTATION_TYPES = new Set<AnnotationType>([
  "CHECK",
  "CROSS",
  "PATH",
  "TEXT",
]);

export function clampUnit(val: unknown): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return 0;
  if (num <= 0) return 0;
  if (num >= 1) return 1;
  return Math.round(num * 1_000_000) / 1_000_000;
}

export function normalizeRotationDeg(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return 0;
  const snapped = Math.round(num / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

export function normalizeAnnotations(raw: unknown): AnnotationItem[] {
  if (!Array.isArray(raw)) return [];
  const result: AnnotationItem[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const type = rec.type as AnnotationType;
    if (!VALID_ANNOTATION_TYPES.has(type)) continue;

    const id =
      typeof rec.id === "string" && rec.id.trim()
        ? rec.id.trim().slice(0, 64)
        : `ann_${i + 1}`;
    const rawPage = Number(rec.page);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

    const normalized: AnnotationItem = {
      id,
      type,
      page,
      x: clampUnit(rec.x),
      y: clampUnit(rec.y),
    };

    if (type === "PATH" && Array.isArray(rec.points)) {
      normalized.points = rec.points
        .filter((pt) => pt && typeof pt === "object")
        .map((pt) => {
          const p = pt as Record<string, unknown>;
          return { x: clampUnit(p.x), y: clampUnit(p.y) };
        });
    }

    if (type === "TEXT" && typeof rec.text === "string") {
      normalized.text = rec.text.slice(0, 500);
    }

    if (typeof rec.color === "string" && rec.color.trim()) {
      normalized.color = rec.color.trim().slice(0, 32);
    }

    if (typeof rec.strokeWidth === "number" && Number.isFinite(rec.strokeWidth)) {
      normalized.strokeWidth = Math.max(1, Math.min(24, rec.strokeWidth));
    }

    result.push(normalized);
  }

  return result;
}

export function suggestHomeworkScore(
  annotations: AnnotationItem[],
  maxScore: number
): number | null {
  if (!Array.isArray(annotations) || !Number.isFinite(maxScore) || maxScore <= 0) {
    return null;
  }

  let checks = 0;
  let crosses = 0;
  for (const item of annotations) {
    if (item.type === "CHECK") checks++;
    else if (item.type === "CROSS") crosses++;
  }

  const total = checks + crosses;
  if (total === 0) return null;

  const raw = (checks / total) * maxScore;
  return Math.round(raw * 100) / 100;
}

export function canSubmitHomework(
  hw: { deadline: Date | null; allowLateSubmission: boolean },
  existing: { resubmitRequested: boolean; status?: string | null } | null,
  now: Date = new Date()
): { allowed: boolean; isLate: boolean } {
  const deadlineDate = hw.deadline ? new Date(hw.deadline) : null;
  const isLate =
    deadlineDate !== null &&
    !Number.isNaN(deadlineDate.getTime()) &&
    now.getTime() > deadlineDate.getTime();

  if (existing?.resubmitRequested) {
    return { allowed: true, isLate };
  }

  if (existing?.status === "GRADED") {
    return { allowed: false, isLate };
  }

  if (isLate && !hw.allowLateSubmission) {
    return { allowed: false, isLate: true };
  }

  return { allowed: true, isLate };
}

export function getVietnameseSubmissionStatus(
  sub: {
    status: string;
    isLate: boolean;
    resubmitRequested: boolean;
  } | null
): VietnameseSubmissionStatus {
  if (!sub) return "Chưa nộp";
  if (sub.resubmitRequested || sub.status === "RESUBMIT_REQUESTED") {
    return "Yêu cầu nộp lại";
  }
  if (sub.status === "GRADED") return "Đã chấm";
  if (sub.isLate || sub.status === "LATE") return "Nộp muộn";
  return "Đã nộp";
}

const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateHomeworkSlug(length = 8): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}
