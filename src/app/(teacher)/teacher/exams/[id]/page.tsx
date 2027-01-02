"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExamEditor } from "@/components/exam/ExamEditor";
import { PdfSheetEditor } from "@/components/exam/PdfSheetEditor";
import { QrShareModal } from "@/components/ui/QrShareModal";
import {
  normalizeQuestionsShortAnswers,
  validateExamForPublish,
} from "@/lib/grading";
import type {
  ExamScoringConfig,
  ParsedQuestion,
  ParsedSection,
} from "@/lib/types/exam";

interface ClassroomOption {
  id: string;
  name: string;
}

interface FolderOption {
  id: string;
  name: string;
}

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface MismatchedPdfAttempt {
  id: string;
  examCode: string;
  studentName: string | null;
  startedAt: string;
}

export default function TeacherExamDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflictRequiresCopy, setConflictRequiresCopy] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [mismatchedPdfAttempts, setMismatchedPdfAttempts] = useState<MismatchedPdfAttempt[]>([]);

  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<"PARSED" | "PDF_SHEET">("PARSED");
  const [sourceFileKey, setSourceFileKey] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<string>("45");
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [requireLogin, setRequireLogin] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [showScoreMode, setShowScoreMode] = useState<"NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE">("AFTER_SUBMIT");
  const [showAnswerMode, setShowAnswerMode] = useState<
    "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE" | "MIN_SCORE"
  >("AFTER_SUBMIT");
  const [minScoreToViewAnswer, setMinScoreToViewAnswer] = useState("");
  const [hideWrongAnswers, setHideWrongAnswers] = useState(false);
  const [enableSupervision, setEnableSupervision] = useState(true);
  const [blockCopyPaste, setBlockCopyPaste] = useState(true);
  const [isPublished, setIsPublished] = useState(false);
  const [classIds, setClassIds] = useState<string[]>([]);

  const [sections, setSections] = useState<ParsedSection[]>([]);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [questionsDirty, setQuestionsDirty] = useState(false);
  const questionsVersionRef = useRef(0);
  const [scoringConfig, setScoringConfig] = useState<ExamScoringConfig>({
    trueFalseMode: "GRADUATED",
    targetScale: 10,
  });

  const [classes, setClasses] = useState<ClassroomOption[]>([]);
  const [classesError, setClassesError] = useState("");
  const [folders, setFolders] = useState<FolderOption[]>([]);

  const [examUrl, setExamUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const loadClasses = useCallback(async () => {
    setClassesError("");
    try {
      const clsRes = await fetch("/api/classes");
      if (!clsRes.ok) {
        setClassesError(`Không thể tải danh sách lớp (${clsRes.status}).`);
        return;
      }
      const d = await clsRes.json();
      setClasses(Array.isArray(d.classrooms) ? d.classrooms : []);
    } catch {
      setClassesError("Lỗi kết nối khi tải danh sách lớp.");
    }
  }, []);

  const loadExam = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [examRes, fldRes] = await Promise.all([
        fetch(`/api/exams/${id}`),
        fetch("/api/folders?type=EXAM"),
        loadClasses(),
      ]);
      if (!examRes.ok) {
        const d = await examRes.json().catch(() => ({}));
        setError(d.error ?? "Không tải được đề thi.");
        return;
      }
      const { exam } = await examRes.json();
      setSlug(exam.slug);
      const loadedMode = exam.mode === "PDF_SHEET" ? "PDF_SHEET" : "PARSED";
      setMode(loadedMode);
      setSourceFileKey(exam.sourceFileKey ?? null);
      setHasPassword(!!exam.hasPassword);
      setAttemptCount(Number(exam.attemptCount ?? exam._count?.attempts ?? 0));
      setMismatchedPdfAttempts(
        Array.isArray(exam.mismatchedPdfAttempts) ? exam.mismatchedPdfAttempts : []
      );
      setConflictRequiresCopy(false);
      setTitle(exam.title ?? "");
      setDescription(exam.description ?? "");
      setFolderId(exam.folderId ?? "");
      setDurationMinutes(String(exam.durationMinutes ?? 45));
      setMaxAttempts(exam.maxAttempts ?? 1);
      setOpenAt(toDatetimeLocal(exam.openAt));
      setCloseAt(toDatetimeLocal(exam.closeAt));
      setRequireLogin(!!exam.requireLogin);
      setShuffleQuestions(loadedMode === "PDF_SHEET" ? false : !!exam.shuffleQuestions);
      setShuffleOptions(loadedMode === "PDF_SHEET" ? false : !!exam.shuffleOptions);
      setShowScoreMode(exam.showScoreMode ?? "AFTER_SUBMIT");
      setShowAnswerMode(exam.showAnswerMode ?? "AFTER_SUBMIT");
      setMinScoreToViewAnswer(
        exam.minScoreToViewAnswer != null ? String(exam.minScoreToViewAnswer) : ""
      );
      setHideWrongAnswers(!!exam.hideWrongAnswers);
      setEnableSupervision(exam.enableSupervision ?? true);
      setBlockCopyPaste(exam.blockCopyPaste ?? true);
      setIsPublished(!!exam.isPublished);
      setClassIds(
        Array.isArray(exam.classes)
          ? exam.classes.map((c: { classId: string }) => c.classId)
          : []
      );

      const loadedScoring: ExamScoringConfig = exam.scoringConfig ?? {
        trueFalseMode: exam.trueFalseScoringMode ?? "GRADUATED",
        targetScale: 10,
      };
      if (!loadedScoring.trueFalseMode && exam.trueFalseScoringMode) {
        loadedScoring.trueFalseMode = exam.trueFalseScoringMode;
      }
      setScoringConfig(loadedScoring);

      const mappedSections: ParsedSection[] = Array.isArray(exam.sections)
        ? exam.sections.map((s: any) => ({
            tempId: s.id,
            title: s.title,
            passageHtml: s.passageHtml ?? null,
            keepTogether: !!s.keepTogether,
            orderIndex: s.orderIndex ?? 0,
          }))
        : [];
      setSections(mappedSections);

      const mappedQuestions: ParsedQuestion[] = Array.isArray(exam.questions)
        ? exam.questions.map((q: any) => ({
            tempId: q.id,
            sectionTempId: q.sectionId ?? null,
            orderIndex: q.orderIndex ?? 0,
            type: q.type,
            promptHtml: q.promptHtml ?? "",
            points: Number(q.points) || 0,
            options: q.options ?? null,
            correctAnswer: q.correctAnswer ?? null,
            explanationHtml: q.explanationHtml ?? null,
          }))
        : [];
      setQuestions(mappedQuestions);
      questionsVersionRef.current += 1;
      setQuestionsDirty(false);

      if (fldRes.ok) {
        const d = await fldRes.json();
        setFolders(Array.isArray(d.folders) ? d.folders : []);
      }
    } catch {
      setError("Lỗi kết nối khi tải đề thi.");
    } finally {
      setLoading(false);
    }
  }, [id, loadClasses]);

  useEffect(() => {
    loadExam();
  }, [loadExam]);

  useEffect(() => {
    if (!slug || typeof window === "undefined") return;
    const url = `${window.location.origin}/thi/${slug}`;
    setExamUrl(url);
    QRCode.toDataURL(url, { width: 320, margin: 2 })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {});
  }, [slug]);

  const computedTotalPoints = useMemo(() => {
    if (scoringConfig.targetScale && scoringConfig.targetScale > 0) {
      return scoringConfig.targetScale;
    }
    const raw = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
    return Math.round(raw * 10000) / 10000 || 10;
  }, [questions, scoringConfig.targetScale]);

  async function handleCopyUrl() {
    if (!examUrl) return;
    try {
      await navigator.clipboard?.writeText(examUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Không thể sao chép tự động. Vui lòng chọn link hoặc dùng Mã QR.");
    }
  }

  async function handleReplacePdf(file: File) {
    if (attemptCount > 0) {
      setError("Đề thi đã có lượt làm bài. Vui lòng tạo bản sao để thay tệp PDF.");
      return;
    }
    const isPdfFile =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type === "application/pdf";
    if (!isPdfFile) {
      setError("Chế độ phiếu trả lời chỉ chấp nhận tệp định dạng .pdf.");
      return;
    }
    setError("");
    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "exams");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tải tệp PDF.");
        return;
      }
      setSourceFileKey(data.storageKey ?? null);
      setNotice("Đã tải tệp PDF mới. Nhớ bấm Lưu thay đổi.");
    } catch {
      setError("Lỗi tải tệp PDF.");
    } finally {
      setUploadingPdf(false);
    }
  }

  async function handleDuplicateExam() {
    setError("");
    setDuplicating(true);
    try {
      const res = await fetch(`/api/exams/${id}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể tạo bản sao đề thi.");
        return;
      }
      router.push(`/teacher/exams/${data.id}`);
    } catch {
      setError("Lỗi kết nối khi tạo bản sao.");
    } finally {
      setDuplicating(false);
    }
  }

  async function handleRegradeExam() {
    const confirmMsg = questionsDirty
      ? "Bạn có thay đổi đáp án/câu hỏi chưa lưu. Hệ thống chỉ chấm lại theo đáp án đã lưu hiện tại. Tiếp tục?"
      : "Hệ thống sẽ chấm lại toàn bộ bài đã nộp theo đáp án đã lưu hiện tại. Tiếp tục?";
    if (!window.confirm(confirmMsg)) {
      return;
    }

    setError("");
    setNotice("");
    setRegrading(true);
    try {
      const res = await fetch(`/api/exams/${id}/regrade`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        regradedCount?: number;
        changedScoreCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Không thể chấm lại bài đã nộp.");
        return;
      }
      const reminder = questionsDirty
        ? " (Lưu ý: các chỉnh sửa mới chưa được lưu chưa áp dụng cho lần chấm lại này.)"
        : "";
      setNotice(
        `Đã chấm lại ${data.regradedCount ?? 0} bài nộp (${data.changedScoreCount ?? 0} bài thay đổi điểm).${reminder}`
      );
    } catch {
      setError("Lỗi kết nối khi chấm lại bài đã nộp.");
    } finally {
      setRegrading(false);
    }
  }

  async function handleSave(overridePublish?: boolean) {
    if (uploadingPdf) {
      setError("Tệp PDF đang tải lên, vui lòng đợi hoàn tất.");
      return;
    }
    setError("");
    setNotice("");
    setConflictRequiresCopy(false);

    const nextPublished = overridePublish ?? isPublished;
    const normalizedQuestions = normalizeQuestionsShortAnswers(questions);
    const parsedDuration = durationMinutes.trim() === "" ? NaN : Number(durationMinutes);
    const validation = validateExamForPublish({
      title,
      mode,
      sourceFileKey,
      durationMinutes: parsedDuration,
      openAt: openAt ? new Date(openAt).toISOString() : null,
      closeAt: closeAt ? new Date(closeAt).toISOString() : null,
      isPublished: nextPublished,
      scoringConfig,
      trueFalseScoringMode: scoringConfig.trueFalseMode ?? "GRADUATED",
      questions: normalizedQuestions,
    });
    if (!validation.ok) {
      setError(validation.error ?? "Dữ liệu đề thi không hợp lệ.");
      return;
    }

    setSaving(true);
    const versionAtSaveStart = questionsVersionRef.current;
    const sendStructural = questionsDirty && attemptCount === 0;

    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || null,
        folderId: folderId || null,
        requireLogin,
        openAt: openAt ? new Date(openAt).toISOString() : null,
        closeAt: closeAt ? new Date(closeAt).toISOString() : null,
        durationMinutes: Number.isFinite(parsedDuration) && parsedDuration >= 1 ? Math.floor(parsedDuration) : 45,
        maxAttempts: Number.isFinite(Number(maxAttempts)) ? Math.max(0, Math.floor(Number(maxAttempts))) : 1,
        shuffleQuestions: mode === "PDF_SHEET" ? false : shuffleQuestions,
        shuffleOptions: mode === "PDF_SHEET" ? false : shuffleOptions,
        showScoreMode,
        showAnswerMode,
        minScoreToViewAnswer:
          showAnswerMode === "MIN_SCORE" && minScoreToViewAnswer !== ""
            ? Number(minScoreToViewAnswer)
            : null,
        hideWrongAnswers,
        enableSupervision,
        blockCopyPaste,
        requireWebcam: false,
        isPublished: nextPublished,
        classIds,
      };
      if (attemptCount === 0) {
        payload.mode = mode;
        payload.sourceFileKey = sourceFileKey;
        payload.trueFalseScoringMode = scoringConfig.trueFalseMode ?? "GRADUATED";
        payload.scoringConfig = scoringConfig;
        payload.totalPoints = computedTotalPoints;
      }
      if (clearPassword) {
        payload.password = null;
      } else if (newPassword.trim()) {
        payload.password = newPassword.trim();
      }
      if (sendStructural) {
        payload.sections = mode === "PDF_SHEET" ? [] : sections;
        payload.questions = normalizedQuestions;
      }

      const res = await fetch(`/api/exams/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflictRequiresCopy(true);
        setAttemptCount((prev) => Math.max(prev, 1));
        setError(
          data.error ??
            "Đề đã có lượt làm bài, không thể sửa nội dung câu hỏi/đáp án. Vui lòng tạo bản sao để chỉnh sửa."
        );
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật đề thi.");
        return;
      }
      if (overridePublish !== undefined) setIsPublished(overridePublish);
      if (clearPassword) {
        setHasPassword(false);
        setClearPassword(false);
      } else if (newPassword.trim()) {
        setHasPassword(true);
        setNewPassword("");
      }
      if (sendStructural && questionsVersionRef.current === versionAtSaveStart) {
        setQuestionsDirty(false);
      }
      setNotice("Đã lưu thay đổi đề thi.");
    } catch {
      setError("Lỗi kết nối khi lưu đề thi.");
    } finally {
      setSaving(false);
    }
  }

  function toggleClass(cid: string) {
    setClassIds((prev) =>
      prev.includes(cid) ? prev.filter((c) => c !== cid) : [...prev, cid]
    );
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">Đang tải thông tin đề thi...</div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="border-b border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/75 dark:backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/teacher/exams"
              className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              ← Danh sách đề thi
            </Link>
            <span className="text-slate-300 dark:text-slate-600">/</span>
            <h1 className="max-w-md truncate text-lg font-bold text-slate-900 dark:text-white">
              {title || "Đề thi"}
            </h1>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                isPublished
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
              }`}
            >
              {isPublished ? "Đã xuất bản" : "Bản nháp"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/teacher/exams/${id}/results`}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
            >
              Kết quả &amp; Thống kê
            </Link>
            <button
              type="button"
              disabled={saving || uploadingPdf || regrading}
              onClick={handleRegradeExam}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
            >
              {regrading ? "Đang chấm lại..." : "Chấm lại bài đã nộp"}
            </button>
            <button
              type="button"
              disabled={saving || uploadingPdf || regrading}
              onClick={() => handleSave(!isPublished)}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {isPublished ? "Chuyển về nháp" : "Xuất bản đề"}
            </button>
            <button
              type="button"
              disabled={saving || uploadingPdf}
              onClick={() => handleSave()}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {uploadingPdf ? "Đang tải PDF..." : saving ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-6">
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            {conflictRequiresCopy && (
              <button
                type="button"
                disabled={duplicating}
                onClick={handleDuplicateExam}
                className="inline-flex min-h-[38px] items-center rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {duplicating ? "Đang tạo bản sao..." : "Tạo bản sao để chỉnh sửa"}
              </button>
            )}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}
        {attemptCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div>
              <strong>Đề thi đang khóa nội dung ({attemptCount} lượt làm bài):</strong> không thể sửa câu hỏi, đáp án, tệp đề hoặc cấu hình điểm. Bạn vẫn có thể sửa tiêu đề, lịch mở/đóng đề và hiển thị kết quả.
            </div>
            <button
              type="button"
              disabled={duplicating}
              onClick={handleDuplicateExam}
              className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {duplicating ? "Đang tạo bản sao..." : "Tạo bản sao để chỉnh sửa"}
            </button>
          </div>
        )}
        {mode === "PDF_SHEET" && mismatchedPdfAttempts.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
            <strong>Lưu ý đối chiếu ({mismatchedPdfAttempts.length} lượt PDF cũ đã dùng thứ tự đảo):</strong>{" "}
            {mismatchedPdfAttempts
              .slice(0, 10)
              .map((a) => `${a.studentName || "Thí sinh"} (Mã đề ${a.examCode})`)
              .join(", ")}
            {mismatchedPdfAttempts.length > 10 ? ` và ${mismatchedPdfAttempts.length - 10} lượt khác` : ""}.
          </div>
        )}

        {/* Share Link & QR Code */}
        <section className="flex flex-col items-start justify-between gap-6 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center dark:border-white/12 dark:bg-slate-900/70">
          <div className="flex-1 space-y-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Chia sẻ đường dẫn &amp; Mã QR vào thi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-300">
              Gửi đường dẫn hoặc mã QR cho học sinh để vào phòng thi trực tuyến.
              {!isPublished && " (Lưu ý: Cần Xuất bản đề để học sinh có thể vào thi.)"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={examUrl}
                className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                {copied ? "Đã sao chép!" : "Sao chép link"}
              </button>
              <QrShareModal
                url={examUrl || (slug ? `/thi/${slug}` : "")}
                title={title || "Đề thi trực tuyến"}
                subtitle={slug ? `Đường dẫn: /thi/${slug}` : undefined}
                fileName={`qr-${slug || id}.png`}
                triggerLabel="Mã QR"
              />
              {slug && (
                <Link
                  href={`/thi/${slug}`}
                  target="_blank"
                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  Mở trang thi ↗
                </Link>
              )}
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/12 dark:bg-slate-950/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt={`QR đề thi ${title}`} className="h-32 w-32 rounded bg-white p-1" />
              <a
                href={qrDataUrl}
                download={`qr-${slug || id}.png`}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
              >
                Tải mã QR (.png)
              </a>
            </div>
          )}
        </section>

        {/* Settings */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/12 dark:bg-slate-900/70">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Cài đặt đề thi &amp; Giao lớp
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-sm md:col-span-2">
              Tiêu đề đề thi *
              <input
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Thư mục
              <select
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">Không phân loại</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm md:col-span-3">
              Mô tả / Ghi chú
              <input
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Thời gian làm bài (phút)
              <input
                type="number"
                min={1}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Số lần làm tối đa (0 = không giới hạn)
              <input
                type="number"
                min={0}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={maxAttempts}
                onChange={(e) =>
                  setMaxAttempts(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))
                }
              />
            </label>
            <div className="text-sm">
              <label className="block">
                {hasPassword ? "Đổi mật khẩu (đang có mật khẩu)" : "Đặt mật khẩu vào thi"}
                <input
                  type="text"
                  placeholder={hasPassword ? "Nhập mật khẩu mới nếu muốn đổi" : "Để trống nếu không cần"}
                  disabled={clearPassword}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              {hasPassword && (
                <label className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={clearPassword}
                    onChange={(e) => setClearPassword(e.target.checked)}
                  />
                  Gỡ bỏ mật khẩu
                </label>
              )}
            </div>
            <label className="text-sm">
              Thời gian mở đề
              <input
                type="datetime-local"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Thời gian đóng đề
              <input
                type="datetime-local"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={closeAt}
                onChange={(e) => setCloseAt(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Chế độ xem điểm
              <select
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={showScoreMode}
                onChange={(e) =>
                  setShowScoreMode(e.target.value as "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE")
                }
              >
                <option value="AFTER_SUBMIT">Ngay sau khi nộp</option>
                <option value="AFTER_CLOSE">Sau khi đóng đề</option>
                <option value="NEVER">Không hiển thị điểm</option>
              </select>
            </label>
            <label className="text-sm">
              Chế độ xem đáp án &amp; lời giải
              <select
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={showAnswerMode}
                onChange={(e) =>
                  setShowAnswerMode(
                    e.target.value as "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE" | "MIN_SCORE"
                  )
                }
              >
                <option value="AFTER_SUBMIT">Ngay sau khi nộp</option>
                <option value="AFTER_CLOSE">Sau khi đóng đề</option>
                <option value="MIN_SCORE">Khi đạt điểm tối thiểu</option>
                <option value="NEVER">Không hiển thị đáp án</option>
              </select>
            </label>
            {showAnswerMode === "MIN_SCORE" && (
              <label className="text-sm">
                Điểm tối thiểu xem đáp án
                <input
                  type="number"
                  step="0.1"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  value={minScoreToViewAnswer}
                  onChange={(e) => setMinScoreToViewAnswer(e.target.value)}
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-200 pt-3 text-sm dark:border-white/10">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={requireLogin}
                onChange={(e) => setRequireLogin(e.target.checked)}
              />
              Yêu cầu đăng nhập
            </label>
            <label className={`flex items-center gap-2 ${mode === "PDF_SHEET" ? "text-slate-400" : ""}`}>
              <input
                type="checkbox"
                disabled={mode === "PDF_SHEET"}
                checked={mode === "PDF_SHEET" ? false : shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Đảo thứ tự câu hỏi
            </label>
            <label className={`flex items-center gap-2 ${mode === "PDF_SHEET" ? "text-slate-400" : ""}`}>
              <input
                type="checkbox"
                disabled={mode === "PDF_SHEET"}
                checked={mode === "PDF_SHEET" ? false : shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              Đảo thứ tự đáp án
            </label>
            {mode === "PDF_SHEET" && (
              <span className="self-center text-xs text-amber-700 dark:text-amber-300">
                (Phiếu giữ nguyên thứ tự trong tệp PDF)
              </span>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={hideWrongAnswers}
                onChange={(e) => setHideWrongAnswers(e.target.checked)}
              />
              Chỉ hiện câu đúng (ẩn đáp án sai)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={enableSupervision}
                onChange={(e) => setEnableSupervision(e.target.checked)}
              />
              Giám sát thi (Bắt buộc toàn màn hình, phát hiện chuyển tab)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={blockCopyPaste}
                onChange={(e) => setBlockCopyPaste(e.target.checked)}
              />
              Chặn sao chép / dán
            </label>
          </div>

          <div className="border-t border-slate-200 pt-3 dark:border-white/10">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Giao cho lớp học
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {classIds.length === 0
                  ? "Chỉ chia sẻ qua liên kết"
                  : `Đã chọn ${classIds.length} lớp`}
              </span>
            </div>
            {classesError ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
                <span>{classesError}</span>
                <button
                  type="button"
                  onClick={loadClasses}
                  className="rounded border border-red-300 bg-white px-2.5 py-1 font-medium text-red-700 hover:bg-red-100 dark:border-red-400/30 dark:bg-slate-800 dark:text-red-200"
                >
                  Thử lại
                </button>
              </div>
            ) : classes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Chưa có lớp học nào.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {classes.map((c) => (
                  <label
                    key={c.id}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1 text-sm ${
                      classIds.includes(c.id)
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-200"
                        : "border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-slate-800/80 dark:text-slate-200"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={classIds.includes(c.id)}
                      onChange={() => toggleClass(c.id)}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Questions / PDF Sheet Editor */}
        {mode === "PDF_SHEET" ? (
          <PdfSheetEditor
            sourceFileKey={sourceFileKey}
            questions={questions}
            scoringConfig={scoringConfig}
            readOnly={attemptCount > 0}
            onQuestionsChange={(qs) => {
              questionsVersionRef.current += 1;
              setQuestions(qs);
              setQuestionsDirty(true);
            }}
            onScoringConfigChange={setScoringConfig}
            onReplacePdf={handleReplacePdf}
            uploadingPdf={uploadingPdf}
          />
        ) : (
          <ExamEditor
            sections={sections}
            questions={questions}
            scoringConfig={scoringConfig}
            readOnly={attemptCount > 0}
            onSectionsChange={(secs) => {
              questionsVersionRef.current += 1;
              setSections(secs);
              setQuestionsDirty(true);
            }}
            onQuestionsChange={(qs) => {
              questionsVersionRef.current += 1;
              setQuestions(qs);
              setQuestionsDirty(true);
            }}
            onScoringConfigChange={setScoringConfig}
          />
        )}
      </main>
    </div>
  );
}
