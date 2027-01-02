"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExamEditor } from "@/components/exam/ExamEditor";
import { PdfSheetEditor } from "@/components/exam/PdfSheetEditor";
import { QuestionBankPicker } from "@/components/exam/QuestionBankPicker";
import {
  generateBulkQuestions,
  normalizeQuestionsShortAnswers,
  validateExamForPublish,
} from "@/lib/grading";
import type {
  ExamScoringConfig,
  ParsedQuestion,
  ParsedSection,
} from "@/lib/types/exam";

type CreationFlow = "WORD_PDF_PARSE" | "PDF_SHEET" | "MANUAL" | "QUESTION_BANK";

interface FlowDraftState {
  sourceFileKey: string | null;
  sourceFileName: string | null;
  parseWarnings: string[];
  sections: ParsedSection[];
  questions: ParsedQuestion[];
  touched: boolean;
}

const EMPTY_FLOW_STATE: FlowDraftState = {
  sourceFileKey: null,
  sourceFileName: null,
  parseWarnings: [],
  sections: [],
  questions: [],
  touched: false,
};

interface ClassroomOption {
  id: string;
  name: string;
  grade: string | null;
}

interface FolderOption {
  id: string;
  name: string;
}

export default function NewExamPage() {
  const router = useRouter();
  const [flow, setFlow] = useState<CreationFlow>("WORD_PDF_PARSE");

  // Isolated per-flow source & parsed content so switching Word/PDF/Manual/Bank never leaks state
  const [flowStates, setFlowStates] = useState<Record<CreationFlow, FlowDraftState>>({
    WORD_PDF_PARSE: { ...EMPTY_FLOW_STATE },
    PDF_SHEET: { ...EMPTY_FLOW_STATE },
    MANUAL: { ...EMPTY_FLOW_STATE },
    QUESTION_BANK: { ...EMPTY_FLOW_STATE },
  });
  const [showFormatGuide, setShowFormatGuide] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scoringConfig, setScoringConfig] = useState<ExamScoringConfig>({
    trueFalseMode: "GRADUATED",
    targetScale: 10,
  });

  const activeFlowRef = useRef<CreationFlow>("WORD_PDF_PARSE");
  const parseRequestSeqRef = useRef(0);
  const pdfRequestSeqRef = useRef(0);

  const currentFlowState = flowStates[flow];
  const sourceFileKey = currentFlowState.sourceFileKey;
  const sourceFileName = currentFlowState.sourceFileName;
  const parseWarnings = currentFlowState.parseWarnings;
  const sections = currentFlowState.sections;
  const questions = currentFlowState.questions;

  const setSections = useCallback(
    (nextSections: ParsedSection[]) => {
      setFlowStates((prev) => ({
        ...prev,
        [flow]: { ...prev[flow], sections: nextSections, touched: true },
      }));
    },
    [flow]
  );

  const setQuestions = useCallback(
    (nextQuestions: ParsedQuestion[]) => {
      setFlowStates((prev) => ({
        ...prev,
        [flow]: { ...prev[flow], questions: nextQuestions, touched: true },
      }));
    },
    [flow]
  );

  // Settings & metadata
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<string>("45");
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");
  const [password, setPassword] = useState("");
  const [requireLogin, setRequireLogin] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [showScoreMode, setShowScoreMode] = useState<"NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE">("AFTER_SUBMIT");
  const [showAnswerMode, setShowAnswerMode] = useState<
    "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE" | "MIN_SCORE"
  >("AFTER_SUBMIT");
  const [minScoreToViewAnswer, setMinScoreToViewAnswer] = useState<string>("");
  const [hideWrongAnswers, setHideWrongAnswers] = useState(false);
  const [enableSupervision, setEnableSupervision] = useState(true);
  const [blockCopyPaste, setBlockCopyPaste] = useState(true);
  const [classIds, setClassIds] = useState<string[]>([]);

  const [classes, setClasses] = useState<ClassroomOption[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [classesError, setClassesError] = useState("");
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    setClassesError("");
    try {
      const res = await fetch("/api/classes");
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setClassesError(d.error ?? `Không thể tải danh sách lớp (${res.status}).`);
        return;
      }
      const d = await res.json();
      setClasses(Array.isArray(d.classrooms) ? d.classrooms : []);
    } catch {
      setClassesError("Lỗi kết nối khi tải danh sách lớp.");
    } finally {
      setClassesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("flow") === "bank") {
        activeFlowRef.current = "QUESTION_BANK";
        setFlow("QUESTION_BANK");
      }
    }
    loadClasses();
    fetch("/api/folders?type=EXAM")
      .then((r) => (r.ok ? r.json() : { folders: [] }))
      .then((d) => setFolders(Array.isArray(d.folders) ? d.folders : []))
      .catch(() => {});
  }, [loadClasses]);

  const computedTotalPoints = useMemo(() => {
    if (scoringConfig.targetScale && scoringConfig.targetScale > 0) {
      return scoringConfig.targetScale;
    }
    const raw = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
    return Math.round(raw * 10000) / 10000 || 10;
  }, [questions, scoringConfig.targetScale]);

  const missingAnswerCount = useMemo(() => {
    const check = validateExamForPublish({
      title: title || "draft",
      mode: flow === "PDF_SHEET" ? "PDF_SHEET" : "PARSED",
      sourceFileKey: sourceFileKey ?? "placeholder.pdf",
      durationMinutes: Number(durationMinutes) || 45,
      isPublished: true,
      scoringConfig,
      questions,
    });
    return check.fieldErrors.filter((msg) => msg.startsWith("Câu ")).length;
  }, [title, flow, sourceFileKey, durationMinutes, scoringConfig, questions]);

  async function handleParseUpload(file: File) {
    if (
      flowStates.WORD_PDF_PARSE.touched &&
      flowStates.WORD_PDF_PARSE.questions.length > 0 &&
      !window.confirm("Bạn đã chỉnh sửa câu hỏi. Tải tệp mới sẽ thay thế toàn bộ câu hỏi hiện tại. Tiếp tục?")
    ) {
      return;
    }
    const seq = ++parseRequestSeqRef.current;
    setError("");
    setUploading(true);
    setFlowStates((prev) => ({
      ...prev,
      WORD_PDF_PARSE: { ...prev.WORD_PDF_PARSE, parseWarnings: [] },
    }));
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/exams/parse", { method: "POST", body: fd });
      const data = await res.json();
      if (seq !== parseRequestSeqRef.current || activeFlowRef.current !== "WORD_PDF_PARSE") {
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Không thể tách đề thi từ tệp.");
        return;
      }
      setFlowStates((prev) => ({
        ...prev,
        WORD_PDF_PARSE: {
          sourceFileKey: data.sourceFileKey ?? null,
          sourceFileName: file.name,
          sections: Array.isArray(data.sections) ? data.sections : [],
          questions: Array.isArray(data.questions) ? data.questions : [],
          parseWarnings: Array.isArray(data.warnings) ? data.warnings : [],
          touched: false,
        },
      }));
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(docx|pdf)$/i, ""));
      }
    } catch {
      if (seq === parseRequestSeqRef.current && activeFlowRef.current === "WORD_PDF_PARSE") {
        setError("Lỗi tải tệp và tách câu.");
      }
    } finally {
      if (seq === parseRequestSeqRef.current) {
        setUploading(false);
      }
    }
  }

  async function handleTrySampleParse() {
    if (
      flowStates.WORD_PDF_PARSE.touched &&
      flowStates.WORD_PDF_PARSE.questions.length > 0 &&
      !window.confirm("Bạn đã chỉnh sửa câu hỏi. Chạy thử đề mẫu sẽ thay thế nội dung hiện tại. Tiếp tục?")
    ) {
      return;
    }
    const seq = ++parseRequestSeqRef.current;
    setError("");
    setUploading(true);
    setFlowStates((prev) => ({
      ...prev,
      WORD_PDF_PARSE: { ...prev.WORD_PDF_PARSE, parseWarnings: [] },
    }));
    try {
      const res = await fetch("/api/exams/parse?sample=1", { method: "POST" });
      const data = await res.json();
      if (seq !== parseRequestSeqRef.current || activeFlowRef.current !== "WORD_PDF_PARSE") {
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Không thể chạy thử nhận dạng đề mẫu.");
        return;
      }
      setFlowStates((prev) => ({
        ...prev,
        WORD_PDF_PARSE: {
          sourceFileKey: null,
          sourceFileName: "Đề mẫu minh họa 3 dạng",
          sections: Array.isArray(data.sections) ? data.sections : [],
          questions: Array.isArray(data.questions) ? data.questions : [],
          parseWarnings: Array.isArray(data.warnings) ? data.warnings : [],
          touched: false,
        },
      }));
      if (!title.trim()) {
        setTitle(data.sampleTitle ?? "Đề mẫu minh họa 3 dạng");
      }
    } catch {
      if (seq === parseRequestSeqRef.current && activeFlowRef.current === "WORD_PDF_PARSE") {
        setError("Lỗi kết nối khi chạy thử nhận dạng mẫu.");
      }
    } finally {
      if (seq === parseRequestSeqRef.current) {
        setUploading(false);
      }
    }
  }

  async function handlePdfSheetUpload(file: File) {
    const isPdfFile =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type === "application/pdf";
    if (!isPdfFile) {
      setError("Chế độ phiếu trả lời chỉ chấp nhận tệp định dạng .pdf.");
      return;
    }
    const seq = ++pdfRequestSeqRef.current;
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "exams");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (seq !== pdfRequestSeqRef.current || activeFlowRef.current !== "PDF_SHEET") {
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Không thể tải lên tệp PDF.");
        return;
      }
      setFlowStates((prev) => {
        const cur = prev.PDF_SHEET;
        return {
          ...prev,
          PDF_SHEET: {
            ...cur,
            sourceFileKey: data.storageKey ?? null,
            sourceFileName: file.name,
            questions:
              cur.questions.length === 0
                ? generateBulkQuestions({ count: 10, type: "MCQ", mcqOptionCount: 4 })
                : cur.questions,
          },
        };
      });
      if (!title.trim()) {
        setTitle(file.name.replace(/\.pdf$/i, ""));
      }
    } catch {
      if (seq === pdfRequestSeqRef.current && activeFlowRef.current === "PDF_SHEET") {
        setError("Lỗi tải tệp PDF.");
      }
    } finally {
      if (seq === pdfRequestSeqRef.current) {
        setUploading(false);
      }
    }
  }

  function switchFlow(next: CreationFlow) {
    parseRequestSeqRef.current += 1;
    pdfRequestSeqRef.current += 1;
    activeFlowRef.current = next;
    setUploading(false);
    setFlow(next);
    setError("");
  }

  function toggleClass(id: string) {
    setClassIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  async function saveExam(isPublished: boolean) {
    if (uploading) {
      setError("Tệp đang được xử lý, vui lòng đợi hoàn tất trước khi lưu.");
      return;
    }
    setError("");
    const normalizedQuestions = normalizeQuestionsShortAnswers(questions);
    const parsedDuration = durationMinutes.trim() === "" ? NaN : Number(durationMinutes);
    const mode = flow === "PDF_SHEET" ? "PDF_SHEET" : "PARSED";
    const validation = validateExamForPublish({
      title,
      mode,
      sourceFileKey,
      durationMinutes: parsedDuration,
      openAt: openAt ? new Date(openAt).toISOString() : null,
      closeAt: closeAt ? new Date(closeAt).toISOString() : null,
      isPublished,
      scoringConfig,
      trueFalseScoringMode: scoringConfig.trueFalseMode ?? "GRADUATED",
      questions: normalizedQuestions,
    });
    if (!validation.ok) {
      setError(validation.error ?? "Vui lòng kiểm tra lại thông tin đề thi.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          folderId: folderId || null,
          mode,
          sourceFileKey,
          requireLogin,
          password: password.trim() || null,
          openAt: openAt ? new Date(openAt).toISOString() : null,
          closeAt: closeAt ? new Date(closeAt).toISOString() : null,
          durationMinutes: Number.isFinite(parsedDuration) && parsedDuration >= 1 ? Math.floor(parsedDuration) : 45,
          maxAttempts: Number.isFinite(Number(maxAttempts)) ? Math.max(0, Math.floor(Number(maxAttempts))) : 1,
          shuffleQuestions: mode === "PDF_SHEET" ? false : shuffleQuestions,
          shuffleOptions: mode === "PDF_SHEET" ? false : shuffleOptions,
          trueFalseScoringMode: scoringConfig.trueFalseMode ?? "GRADUATED",
          scoringConfig,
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
          totalPoints: computedTotalPoints,
          isPublished,
          sections: mode === "PDF_SHEET" ? [] : sections,
          questions: normalizedQuestions,
          classIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể lưu đề thi.");
        return;
      }
      router.push(`/teacher/exams/${data.id}`);
    } catch {
      setError("Lỗi kết nối khi lưu đề thi.");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400";
  const labelClass = "text-sm text-slate-700 dark:text-slate-200";

  return (
    <div className="min-h-screen bg-slate-50 pb-12 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950/90 dark:backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/teacher/exams"
              className="inline-flex min-h-11 items-center text-sm text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              ← Danh sách đề thi
            </Link>
            <span className="text-slate-300 dark:text-slate-600">/</span>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Tạo đề thi mới</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => saveExam(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
            >
              Lưu nháp
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => saveExam(true)}
              className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400"
            >
              {uploading ? "Đang xử lý tệp..." : saving ? "Đang lưu..." : "Lưu & Xuất bản"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Mode selector */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => switchFlow("WORD_PDF_PARSE")}
            className={`min-h-11 rounded-xl border p-4 text-left transition ${
              flow === "WORD_PDF_PARSE"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/15 dark:ring-blue-400"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20"
            }`}
          >
            <div className="font-semibold text-slate-900 dark:text-white">Tạo đề từ Word/PDF (Tách câu)</div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Tự động tách câu hỏi, công thức $LaTeX$, hình ảnh, bảng đáp án từ tệp .docx hoặc .pdf.
            </p>
          </button>

          <button
            type="button"
            onClick={() => switchFlow("PDF_SHEET")}
            className={`min-h-11 rounded-xl border p-4 text-left transition ${
              flow === "PDF_SHEET"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/15 dark:ring-blue-400"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20"
            }`}
          >
            <div className="font-semibold text-slate-900 dark:text-white">
              Tạo đề từ PDF nguyên bản (Phiếu trả lời chia đôi)
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Giữ nguyên bản PDF bên trái và tạo phiếu đáp án trắc nghiệm / Đúng-Sai / Trả lời ngắn bên phải.
            </p>
          </button>

          <button
            type="button"
            onClick={() => switchFlow("MANUAL")}
            className={`min-h-11 rounded-xl border p-4 text-left transition ${
              flow === "MANUAL"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/15 dark:ring-blue-400"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20"
            }`}
          >
            <div className="font-semibold text-slate-900 dark:text-white">Tạo đề thủ công (Tùy chọn số câu)</div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Tự do tạo số lượng câu bất kỳ và soạn thảo trực tiếp với công thức Toán/Lý/Hóa.
            </p>
          </button>

          <button
            type="button"
            onClick={() => switchFlow("QUESTION_BANK")}
            className={`min-h-11 rounded-xl border p-4 text-left transition ${
              flow === "QUESTION_BANK"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/15 dark:ring-blue-400"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20"
            }`}
          >
            <div className="font-semibold text-slate-900 dark:text-white">Ghép từ đề cũ</div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Bốc ngẫu nhiên hoặc chọn câu từ ngân hàng đề đã tạo.
            </p>
          </button>
        </section>

        {/* Upload box for Word/PDF or PDF Sheet */}
        {flow === "WORD_PDF_PARSE" && (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Tải lên đề thi (.docx hoặc .pdf)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hỗ trợ nhận diện đáp án gạch chân/in đậm/chữ đỏ, ký tự * hoặc #, bảng đáp án cuối đề sau chữ HẾT.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleTrySampleParse}
                  className="inline-flex min-h-11 items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                >
                  Chạy thử nhận dạng đề mẫu 3 dạng
                </button>
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
                  {uploading ? "Đang tách đề..." : "Chọn tệp Word / PDF"}
                  <input
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) handleParseUpload(f);
                    }}
                  />
                </label>
              </div>
            </div>

            {(sourceFileName || questions.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                {sourceFileName && (
                  <span>
                    Tệp: <strong>{sourceFileName}</strong>
                  </span>
                )}
                <span>· {questions.length} câu hỏi</span>
                {missingAnswerCount > 0 && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {missingAnswerCount} mục cần kiểm tra trước xuất bản
                  </span>
                )}
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() => setShowFormatGuide((v) => !v)}
                className="inline-flex min-h-11 items-center text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                {showFormatGuide ? "▼ Ẩn hướng dẫn" : "▶ Hướng dẫn định dạng Word/PDF để nhận dạng chuẩn"}
              </button>
              {showFormatGuide && (
                <div className="mt-2 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 md:grid-cols-2 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300 [&_code]:rounded [&_code]:bg-slate-200/70 [&_code]:px-1 dark:[&_code]:bg-white/10">
                  <div className="space-y-1">
                    <div><span className="font-semibold">Phần / Nhóm đọc hiểu:</span> <code>Phần 1.</code>, <code>Nhóm 1.</code>, <code>Part I.</code> (đoạn văn trước câu hỏi đầu tiên tự động giữ liền mạch khi trộn đề).</div>
                    <div><span className="font-semibold">Tiêu đề câu:</span> <code>Câu 1.</code>, <code>Câu 1:</code>, <code>Bài 1.</code>, <code>Question 1.</code> hoặc <code>1.</code></div>
                    <div><span className="font-semibold">Trắc nghiệm (MCQ):</span> <code>A.</code> <code>B.</code> <code>C.</code> <code>D.</code> (tối đa <code>H.</code>, viết từng dòng hoặc ngang cùng 1 dòng). Thêm <code>#</code> (<code>#D.</code>) để khóa vị trí khi đảo đáp án.</div>
                    <div><span className="font-semibold">Nhận đáp án tự động:</span> thêm <code>*</code> trước đáp án (<code>*B.</code>), hoặc tô chữ đỏ, gạch chân, in đậm duy nhất 1 đáp án trong Word.</div>
                  </div>
                  <div className="space-y-1">
                    <div><span className="font-semibold">Đúng / Sai (4 ý):</span> <code>a)</code> <code>b)</code> <code>c)</code> <code>d)</code> (từng dòng hoặc cùng hàng; đánh dấu ý đúng bằng <code>*a)</code>, chữ đỏ, gạch chân, hoặc bảng cuối đề).</div>
                    <div><span className="font-semibold">Trả lời ngắn:</span> dùng mục <code>Phần III. Trả lời ngắn</code> + <code>Đáp án: -1.25 | -5/4</code> hoặc ghi đáp số ở bảng <code>HẾT</code> (dùng dấu chấm <code>.</code> cho số thập phân; đề thi gồm 3 dạng chấm tự động, không có Tự luận).</div>
                    <div><span className="font-semibold">Bảng đáp án cuối đề:</span> đặt dòng <code>HẾT</code>, bên dưới ghi <code>1-A  2.B</code>, <code>3: a-Đ, b-S, c-Đ, d-S</code> (hoặc <code>3a-Đ 3b-S</code>), <code>15: -1.25</code>.</div>
                    <div><span className="font-semibold">Lời giải &amp; Công thức:</span> bắt đầu bằng <code>Lời giải:</code> / <code>Hướng dẫn chi tiết:</code>; công thức bọc trong <code>$...$</code> hoặc <code>$$...$$</code>.</div>
                  </div>
                </div>
              )}
            </div>

            {parseWarnings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                {parseWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {flow === "PDF_SHEET" && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Tải lên tệp PDF đề thi gốc</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Học sinh sẽ xem nguyên bản đề PDF ở nửa trái và tô đáp án ở nửa phải.
                </p>
              </div>
              <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
                {uploading ? "Đang tải lên..." : sourceFileKey ? "Đổi tệp PDF" : "Chọn tệp PDF"}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) handlePdfSheetUpload(f);
                  }}
                />
              </label>
            </div>
            {sourceFileName && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                Đã tải lên: <strong>{sourceFileName}</strong> · {questions.length} câu hỏi
                {missingAnswerCount > 0 ? ` (${missingAnswerCount} mục cần kiểm tra)` : ""}
              </p>
            )}
          </section>
        )}

        {flow === "QUESTION_BANK" && (
          <QuestionBankPicker
            currentQuestionCount={questions.length}
            onApply={({ sections: nextSections, questions: nextQuestions }) => {
              setFlowStates((prev) => ({
                ...prev,
                QUESTION_BANK: {
                  ...prev.QUESTION_BANK,
                  sections: nextSections,
                  questions: nextQuestions,
                  touched: true,
                },
              }));
              setError("");
            }}
          />
        )}

        {/* Basic Info & Settings */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Thông tin &amp; Cấu hình thi</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className={`${labelClass} md:col-span-2`}>
              Tiêu đề đề thi *
              <input
                type="text"
                className={inputClass}
                placeholder="VD: Kiểm tra giữa kỳ I - Toán 12"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Thư mục
              <select
                className={inputClass}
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
            <label className={`${labelClass} md:col-span-3`}>
              Mô tả / Ghi chú (tùy chọn)
              <input
                type="text"
                className={inputClass}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Thời gian làm bài (phút)
              <input
                type="number"
                min={1}
                className={inputClass}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Số lần làm tối đa (0 = không giới hạn)
              <input
                type="number"
                min={0}
                className={inputClass}
                value={maxAttempts}
                onChange={(e) =>
                  setMaxAttempts(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))
                }
              />
            </label>
            <label className={labelClass}>
              Mật khẩu vào thi (để trống nếu không cần)
              <input
                type="text"
                className={inputClass}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Thời gian mở đề
              <input
                type="datetime-local"
                className={`${inputClass} dark:[color-scheme:dark]`}
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Thời gian đóng đề
              <input
                type="datetime-local"
                className={`${inputClass} dark:[color-scheme:dark]`}
                value={closeAt}
                onChange={(e) => setCloseAt(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Chế độ xem điểm
              <select
                className={inputClass}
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
            <label className={labelClass}>
              Chế độ xem đáp án &amp; lời giải
              <select
                className={inputClass}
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
              <label className={labelClass}>
                Điểm tối thiểu để xem đáp án
                <input
                  type="number"
                  step="0.1"
                  className={inputClass}
                  value={minScoreToViewAnswer}
                  onChange={(e) => setMinScoreToViewAnswer(e.target.value)}
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-200 pt-3 text-sm text-slate-700 dark:border-white/10 dark:text-slate-200">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={requireLogin}
                onChange={(e) => setRequireLogin(e.target.checked)}
              />
              Yêu cầu đăng nhập
            </label>
            <label className={`flex items-center gap-2 ${flow === "PDF_SHEET" ? "text-slate-400 dark:text-slate-500" : ""}`}>
              <input
                type="checkbox"
                disabled={flow === "PDF_SHEET"}
                checked={flow === "PDF_SHEET" ? false : shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Đảo thứ tự câu hỏi
            </label>
            <label className={`flex items-center gap-2 ${flow === "PDF_SHEET" ? "text-slate-400 dark:text-slate-500" : ""}`}>
              <input
                type="checkbox"
                disabled={flow === "PDF_SHEET"}
                checked={flow === "PDF_SHEET" ? false : shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              Đảo thứ tự đáp án
            </label>
            {flow === "PDF_SHEET" && (
              <span className="self-center text-xs text-amber-700 dark:text-amber-400">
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
            {classesLoading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Đang tải danh sách lớp...</p>
            ) : classesError ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                <span>{classesError}</span>
                <button
                  type="button"
                  onClick={loadClasses}
                  className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-100 dark:border-red-400/30 dark:bg-white/10 dark:text-red-200 dark:hover:bg-white/15"
                >
                  Thử lại
                </button>
              </div>
            ) : classes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chưa có lớp học nào. Bạn vẫn có thể lưu đề ở chế độ chỉ chia sẻ qua liên kết, hoặc tạo lớp tại Quản lý lớp.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {classes.map((c) => (
                  <label
                    key={c.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${
                      classIds.includes(c.id)
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-500/20 dark:text-blue-300"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-white/20"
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

        {/* Editor */}
        {flow === "PDF_SHEET" ? (
          <PdfSheetEditor
            sourceFileKey={sourceFileKey}
            questions={questions}
            scoringConfig={scoringConfig}
            onQuestionsChange={setQuestions}
            onScoringConfigChange={setScoringConfig}
            onReplacePdf={handlePdfSheetUpload}
            uploadingPdf={uploading}
          />
        ) : (
          <ExamEditor
            sections={sections}
            questions={questions}
            scoringConfig={scoringConfig}
            onSectionsChange={setSections}
            onQuestionsChange={setQuestions}
            onScoringConfigChange={setScoringConfig}
          />
        )}
      </main>
    </div>
  );
}
