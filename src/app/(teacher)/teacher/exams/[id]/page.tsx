"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExamEditor } from "@/components/exam/ExamEditor";
import { PdfSheetEditor } from "@/components/exam/PdfSheetEditor";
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

export default function TeacherExamDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<"PARSED" | "PDF_SHEET">("PARSED");
  const [sourceFileKey, setSourceFileKey] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(45);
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
  const [requireWebcam, setRequireWebcam] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [classIds, setClassIds] = useState<string[]>([]);

  const [sections, setSections] = useState<ParsedSection[]>([]);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [questionsDirty, setQuestionsDirty] = useState(false);
  const [scoringConfig, setScoringConfig] = useState<ExamScoringConfig>({
    trueFalseMode: "GRADUATED",
    targetScale: 10,
  });

  const [classes, setClasses] = useState<ClassroomOption[]>([]);
  const [folders, setFolders] = useState<FolderOption[]>([]);

  const [examUrl, setExamUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const loadExam = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [examRes, clsRes, fldRes] = await Promise.all([
        fetch(`/api/exams/${id}`),
        fetch("/api/classes"),
        fetch("/api/folders?type=EXAM"),
      ]);
      if (!examRes.ok) {
        const d = await examRes.json().catch(() => ({}));
        setError(d.error ?? "Không tải được đề thi.");
        return;
      }
      const { exam } = await examRes.json();
      setSlug(exam.slug);
      setMode(exam.mode === "PDF_SHEET" ? "PDF_SHEET" : "PARSED");
      setSourceFileKey(exam.sourceFileKey ?? null);
      setHasPassword(!!exam.hasPassword);
      setTitle(exam.title ?? "");
      setDescription(exam.description ?? "");
      setFolderId(exam.folderId ?? "");
      setDurationMinutes(exam.durationMinutes ?? 45);
      setMaxAttempts(exam.maxAttempts ?? 1);
      setOpenAt(toDatetimeLocal(exam.openAt));
      setCloseAt(toDatetimeLocal(exam.closeAt));
      setRequireLogin(!!exam.requireLogin);
      setShuffleQuestions(!!exam.shuffleQuestions);
      setShuffleOptions(!!exam.shuffleOptions);
      setShowScoreMode(exam.showScoreMode ?? "AFTER_SUBMIT");
      setShowAnswerMode(exam.showAnswerMode ?? "AFTER_SUBMIT");
      setMinScoreToViewAnswer(
        exam.minScoreToViewAnswer != null ? String(exam.minScoreToViewAnswer) : ""
      );
      setHideWrongAnswers(!!exam.hideWrongAnswers);
      setEnableSupervision(exam.enableSupervision ?? true);
      setBlockCopyPaste(exam.blockCopyPaste ?? true);
      setRequireWebcam(!!exam.requireWebcam);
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
      setQuestionsDirty(false);

      if (clsRes.ok) {
        const d = await clsRes.json();
        setClasses(Array.isArray(d.classrooms) ? d.classrooms : []);
      }
      if (fldRes.ok) {
        const d = await fldRes.json();
        setFolders(Array.isArray(d.folders) ? d.folders : []);
      }
    } catch {
      setError("Lỗi kết nối khi tải đề thi.");
    } finally {
      setLoading(false);
    }
  }, [id]);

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
    await navigator.clipboard.writeText(examUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleReplacePdf(file: File) {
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

  async function handleSave(overridePublish?: boolean, forceReplace = false) {
    setError("");
    setNotice("");
    if (!title.trim()) {
      setError("Tiêu đề đề thi không được để trống.");
      return;
    }
    setSaving(true);
    try {
      const nextPublished = overridePublish ?? isPublished;
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || null,
        folderId: folderId || null,
        mode,
        sourceFileKey,
        requireLogin,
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
        isPublished: nextPublished,
        classIds,
      };
      if (clearPassword) {
        payload.password = null;
      } else if (newPassword.trim()) {
        payload.password = newPassword.trim();
      }
      if (questionsDirty) {
        payload.sections = mode === "PDF_SHEET" ? [] : sections;
        payload.questions = questions;
        if (forceReplace) payload.forceReplace = true;
      }

      const res = await fetch(`/api/exams/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && !forceReplace) {
        if (
          window.confirm(
            `${data.error ?? "Đề đã có bài làm."} Bạn có chắc muốn ghi đè lại danh sách câu hỏi không?`
          )
        ) {
          setSaving(false);
          return handleSave(overridePublish, true);
        }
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
      setQuestionsDirty(false);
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
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Link href="/teacher/exams" className="text-sm text-slate-600 hover:text-slate-900">
              ← Danh sách đề thi
            </Link>
            <span className="text-slate-300">/</span>
            <h1 className="max-w-md truncate text-lg font-bold text-slate-900">{title || "Đề thi"}</h1>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                isPublished ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
              }`}
            >
              {isPublished ? "Đã xuất bản" : "Bản nháp"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/teacher/exams/${id}/results`}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
            >
              Kết quả &amp; Thống kê
            </Link>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(!isPublished)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isPublished ? "Chuyển về nháp" : "Xuất bản đề"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : "Lưu thay đổi"}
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
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {/* Share Link & QR Code */}
        <section className="flex flex-col items-start justify-between gap-6 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
          <div className="flex-1 space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Chia sẻ đường dẫn &amp; Mã QR vào thi</h2>
            <p className="text-xs text-slate-500">
              Gửi đường dẫn hoặc mã QR cho học sinh để vào phòng thi trực tuyến.
              {!isPublished && " (Lưu ý: Cần Xuất bản đề để học sinh có thể vào thi.)"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={examUrl}
                className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                {copied ? "Đã sao chép!" : "Sao chép link"}
              </button>
              {slug && (
                <Link
                  href={`/thi/${slug}`}
                  target="_blank"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Mở trang thi ↗
                </Link>
              )}
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt={`QR đề thi ${title}`} className="h-32 w-32 rounded bg-white p-1" />
              <a
                href={qrDataUrl}
                download={`qr-${slug || id}.png`}
                className="rounded border border-blue-200 bg-white px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                Tải mã QR (.png)
              </a>
            </div>
          )}
        </section>

        {/* Settings */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold text-slate-900">Cài đặt đề thi &amp; Giao lớp</h2>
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

        {/* Questions / PDF Sheet Editor */}
        {mode === "PDF_SHEET" ? (
          <PdfSheetEditor
            sourceFileKey={sourceFileKey}
            questions={questions}
            scoringConfig={scoringConfig}
            onQuestionsChange={(qs) => {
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
            onSectionsChange={(secs) => {
              setSections(secs);
              setQuestionsDirty(true);
            }}
            onQuestionsChange={(qs) => {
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
