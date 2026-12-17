"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ExamEditor } from "@/components/exam/ExamEditor";
import { PdfSheetEditor } from "@/components/exam/PdfSheetEditor";
import { generateBulkQuestions } from "@/lib/grading";
import type {
  ExamScoringConfig,
  ParsedQuestion,
  ParsedSection,
} from "@/lib/types/exam";

type CreationFlow = "WORD_PDF_PARSE" | "PDF_SHEET" | "MANUAL";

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

  // Source & parsed content
  const [sourceFileKey, setSourceFileKey] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [showFormatGuide, setShowFormatGuide] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sections, setSections] = useState<ParsedSection[]>([]);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [scoringConfig, setScoringConfig] = useState<ExamScoringConfig>({
    trueFalseMode: "GRADUATED",
    targetScale: 10,
  });

  // Settings & metadata
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(45);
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
  const [requireWebcam, setRequireWebcam] = useState(false);
  const [classIds, setClassIds] = useState<string[]>([]);

  const [classes, setClasses] = useState<ClassroomOption[]>([]);
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => (r.ok ? r.json() : { classrooms: [] }))
      .then((d) => setClasses(Array.isArray(d.classrooms) ? d.classrooms : []))
      .catch(() => {});
    fetch("/api/folders?type=EXAM")
      .then((r) => (r.ok ? r.json() : { folders: [] }))
      .then((d) => setFolders(Array.isArray(d.folders) ? d.folders : []))
      .catch(() => {});
  }, []);

  const computedTotalPoints = useMemo(() => {
    if (scoringConfig.targetScale && scoringConfig.targetScale > 0) {
      return scoringConfig.targetScale;
    }
    const raw = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
    return Math.round(raw * 10000) / 10000 || 10;
  }, [questions, scoringConfig.targetScale]);

  async function handleParseUpload(file: File) {
    setError("");
    setUploading(true);
    setParseWarnings([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/exams/parse", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tách đề thi từ tệp.");
        return;
      }
      setSourceFileKey(data.sourceFileKey ?? null);
      setSections(Array.isArray(data.sections) ? data.sections : []);
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      setParseWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(docx|pdf)$/i, ""));
      }
    } catch {
      setError("Lỗi tải tệp và tách câu.");
    } finally {
      setUploading(false);
    }
  }

  async function handleTrySampleParse() {
    setError("");
    setUploading(true);
    setParseWarnings([]);
    try {
      const res = await fetch("/api/exams/parse?sample=1", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể chạy thử nhận dạng đề mẫu.");
        return;
      }
      setSourceFileKey(null);
      setSections(Array.isArray(data.sections) ? data.sections : []);
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      setParseWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      if (!title.trim()) {
        setTitle(data.sampleTitle ?? "Đề mẫu minh họa 4 dạng");
      }
    } catch {
      setError("Lỗi kết nối khi chạy thử nhận dạng mẫu.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePdfSheetUpload(file: File) {
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "exams");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tải lên tệp PDF.");
        return;
      }
      setSourceFileKey(data.storageKey ?? null);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.pdf$/i, ""));
      }
      if (questions.length === 0) {
        setQuestions(
          generateBulkQuestions({ count: 10, type: "MCQ", mcqOptionCount: 4 })
        );
      }
    } catch {
      setError("Lỗi tải tệp PDF.");
    } finally {
      setUploading(false);
    }
  }

  function switchFlow(next: CreationFlow) {
    setFlow(next);
    setError("");
    setParseWarnings([]);
  }

  function toggleClass(id: string) {
    setClassIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  async function saveExam(isPublished: boolean) {
    setError("");
    if (!title.trim()) {
      setError("Vui lòng nhập tiêu đề đề thi.");
      return;
    }
    if (flow === "PDF_SHEET" && !sourceFileKey) {
      setError("Vui lòng tải lên tệp PDF nguyên bản trước khi lưu.");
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
          mode: flow === "PDF_SHEET" ? "PDF_SHEET" : "PARSED",
          sourceFileKey,
          requireLogin,
          password: password.trim() || null,
          openAt: openAt ? new Date(openAt).toISOString() : null,
          closeAt: closeAt ? new Date(closeAt).toISOString() : null,
          durationMinutes: Number(durationMinutes) || 45,
          maxAttempts: Number.isFinite(Number(maxAttempts)) ? Math.max(0, Math.floor(Number(maxAttempts))) : 1,
          shuffleQuestions,
          shuffleOptions,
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
          requireWebcam,
          totalPoints: computedTotalPoints,
          isPublished,
          sections: flow === "PDF_SHEET" ? [] : sections,
          questions,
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

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <Link href="/teacher/exams" className="text-sm text-slate-600 hover:text-slate-900">
              ← Danh sách đề thi
            </Link>
            <span className="text-slate-300">/</span>
            <h1 className="text-lg font-bold text-slate-900">Tạo đề thi mới</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveExam(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Lưu nháp
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => saveExam(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : "Lưu & Xuất bản"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Mode selector */}
        <section className="grid gap-3 md:grid-cols-3">
          <button
            type="button"
            onClick={() => switchFlow("WORD_PDF_PARSE")}
            className={`rounded-xl border p-4 text-left transition ${
              flow === "WORD_PDF_PARSE"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="font-semibold text-slate-900">Tạo đề từ Word/PDF (Tách câu)</div>
            <p className="mt-1 text-xs text-slate-600">
              Tự động tách câu hỏi, công thức $LaTeX$, hình ảnh, bảng đáp án từ tệp .docx hoặc .pdf.
            </p>
          </button>

          <button
            type="button"
            onClick={() => switchFlow("PDF_SHEET")}
            className={`rounded-xl border p-4 text-left transition ${
              flow === "PDF_SHEET"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="font-semibold text-slate-900">
              Tạo đề từ PDF nguyên bản (Phiếu trả lời chia đôi)
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Giữ nguyên bản PDF bên trái và tạo phiếu đáp án trắc nghiệm / Đúng-Sai / Trả lời ngắn bên phải.
            </p>
          </button>

          <button
            type="button"
            onClick={() => switchFlow("MANUAL")}
            className={`rounded-xl border p-4 text-left transition ${
              flow === "MANUAL"
                ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="font-semibold text-slate-900">Tạo đề thủ công (Tùy chọn số câu)</div>
            <p className="mt-1 text-xs text-slate-600">
              Tự do tạo số lượng câu bất kỳ và soạn thảo trực tiếp với công thức Toán/Lý/Hóa.
            </p>
          </button>
        </section>

        {/* Upload box for Word/PDF or PDF Sheet */}
        {flow === "WORD_PDF_PARSE" && (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Tải lên đề thi (.docx hoặc .pdf)</h2>
                <p className="text-xs text-slate-500">
                  Hỗ trợ nhận diện đáp án gạch chân/in đậm/chữ đỏ, ký tự * hoặc #, bảng đáp án cuối đề sau chữ HẾT.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleTrySampleParse}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  Chạy thử nhận dạng đề mẫu 4 dạng
                </button>
                <label className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
                  {uploading ? "Đang tách đề..." : "Chọn tệp Word / PDF"}
                  <input
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleParseUpload(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowFormatGuide((v) => !v)}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                {showFormatGuide ? "▼ Ẩn hướng dẫn" : "▶ Hướng dẫn định dạng Word/PDF để nhận dạng chuẩn"}
              </button>
              {showFormatGuide && (
                <div className="mt-2 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 md:grid-cols-2">
                  <div className="space-y-1">
                    <div><span className="font-semibold">Phần / Nhóm đọc hiểu:</span> <code>Phần 1.</code>, <code>Nhóm 1.</code>, <code>Part I.</code> (đoạn văn trước câu hỏi đầu tiên tự động giữ liền mạch khi trộn đề).</div>
                    <div><span className="font-semibold">Tiêu đề câu:</span> <code>Câu 1.</code>, <code>Câu 1:</code>, <code>Bài 1.</code>, <code>Question 1.</code> hoặc <code>1.</code></div>
                    <div><span className="font-semibold">Trắc nghiệm (MCQ):</span> <code>A.</code> <code>B.</code> <code>C.</code> <code>D.</code> (tối đa <code>H.</code>, viết từng dòng hoặc ngang cùng 1 dòng). Thêm <code>#</code> (<code>#D.</code>) để khóa vị trí khi đảo đáp án.</div>
                    <div><span className="font-semibold">Nhận đáp án tự động:</span> thêm <code>*</code> trước đáp án (<code>*B.</code>), hoặc tô chữ đỏ, gạch chân, in đậm duy nhất 1 đáp án trong Word.</div>
                  </div>
                  <div className="space-y-1">
                    <div><span className="font-semibold">Đúng / Sai (4 ý):</span> <code>a)</code> <code>b)</code> <code>c)</code> <code>d)</code> (từng dòng hoặc cùng hàng; đánh dấu ý đúng bằng <code>*a)</code>, chữ đỏ, gạch chân, hoặc bảng cuối đề).</div>
                    <div><span className="font-semibold">Trả lời ngắn &amp; Tự luận:</span> dùng mục <code>Phần III. Trả lời ngắn</code> + <code>Đáp án: -1,25 | -5/4</code>, hoặc <code>Phần IV. Tự luận</code>.</div>
                    <div><span className="font-semibold">Bảng đáp án cuối đề:</span> đặt dòng <code>HẾT</code>, bên dưới ghi <code>1-A  2.B</code>, <code>3: a-Đ, b-S, c-Đ, d-S</code> (hoặc <code>3a-Đ 3b-S</code>), <code>15: -1,25</code>.</div>
                    <div><span className="font-semibold">Lời giải &amp; Công thức:</span> bắt đầu bằng <code>Lời giải:</code> / <code>Hướng dẫn chi tiết:</code>; công thức bọc trong <code>$...$</code> hoặc <code>$$...$$</code>.</div>
                  </div>
                </div>
              )}
            </div>

            {parseWarnings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
                {parseWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {flow === "PDF_SHEET" && (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Tải lên tệp PDF đề thi gốc</h2>
                <p className="text-xs text-slate-500">
                  Học sinh sẽ xem nguyên bản đề PDF ở nửa trái và tô đáp án ở nửa phải.
                </p>
              </div>
              <label className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
                {uploading ? "Đang tải lên..." : sourceFileKey ? "Đổi tệp PDF" : "Chọn tệp PDF"}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePdfSheetUpload(f);
                  }}
                />
              </label>
            </div>
          </section>
        )}

        {/* Basic Info & Settings */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold text-slate-900">Thông tin &amp; Cấu hình thi</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-sm md:col-span-2">
              Tiêu đề đề thi *
              <input
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="VD: Kiểm tra giữa kỳ I - Toán 12"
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
              Mô tả / Ghi chú (tùy chọn)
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
                onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 45))}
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
            <label className="text-sm">
              Mật khẩu vào thi (để trống nếu không cần)
              <input
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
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
                Điểm tối thiểu để xem đáp án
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

          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t pt-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={requireLogin}
                onChange={(e) => setRequireLogin(e.target.checked)}
              />
              Yêu cầu đăng nhập
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Đảo thứ tự câu hỏi
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              Đảo thứ tự đáp án
            </label>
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
              Giám sát chống chuyển tab
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={blockCopyPaste}
                onChange={(e) => setBlockCopyPaste(e.target.checked)}
              />
              Chặn sao chép / dán
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={requireWebcam}
                onChange={(e) => setRequireWebcam(e.target.checked)}
              />
              Yêu cầu webcam
            </label>
          </div>

          {classes.length > 0 && (
            <div className="border-t pt-3">
              <div className="mb-2 text-sm font-medium text-slate-700">
                Giao cho lớp học (để trống nếu thi tự do theo link)
              </div>
              <div className="flex flex-wrap gap-2">
                {classes.map((c) => (
                  <label
                    key={c.id}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1 text-sm ${
                      classIds.includes(c.id)
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-white text-slate-700"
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
            </div>
          )}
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
