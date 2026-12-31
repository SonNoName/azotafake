"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface ClassroomOption {
  id: string;
  name: string;
  classCode: string;
  totalStudents: number;
}

interface FolderOption {
  id: string;
  name: string;
}

interface UploadedAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}

interface AttachmentQueueItem {
  localId: string;
  file: File;
  fileName: string;
  sizeBytes: number;
  status: "uploading" | "success" | "error";
  error?: string;
  uploaded?: UploadedAttachment;
}

export default function NewHomeworkPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [deadline, setDeadline] = useState("");
  const [allowLateSubmission, setAllowLateSubmission] = useState(false);
  const [requireLogin, setRequireLogin] = useState(true);
  const [maxScore, setMaxScore] = useState("10");
  const [uploadQueue, setUploadQueue] = useState<AttachmentQueueItem[]>([]);

  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [classesStatus, setClassesStatus] = useState<"loading" | "error" | "ready">(
    "loading"
  );
  const [classesError, setClassesError] = useState("");
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  const loadClasses = useCallback(async () => {
    setClassesStatus("loading");
    setClassesError("");
    try {
      const r = await fetch("/api/classes", { cache: "no-store" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setClassesStatus("error");
        setClassesError(data.error || "Không tải được danh sách lớp học.");
        return;
      }
      setClassrooms(data.classrooms ?? []);
      setClassesStatus("ready");
    } catch {
      setClassesStatus("error");
      setClassesError("Không thể kết nối để tải danh sách lớp học.");
    }
  }, []);

  useEffect(() => {
    void loadClasses();
    fetch("/api/folders?type=HOMEWORK")
      .then((r) => (r.ok ? r.json() : { folders: [] }))
      .then((fldData) => setFolders(fldData.folders ?? []))
      .catch(() => {});
  }, [loadClasses]);

  const attachments = uploadQueue
    .filter((item) => item.status === "success" && item.uploaded)
    .map((item) => item.uploaded!);
  const uploading = uploadQueue.some((item) => item.status === "uploading");
  const failedUploads = uploadQueue.filter((item) => item.status === "error");

  function toggleClass(id: string) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  async function uploadQueueItem(localId: string, f: File) {
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("folder", "homework");
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.storageKey) {
        throw new Error(data.error || `Lỗi tải tệp ${f.name}`);
      }
      const uploaded: UploadedAttachment = {
        fileName: data.fileName || f.name,
        mimeType: data.mimeType || f.type || "application/octet-stream",
        sizeBytes: Number(data.sizeBytes || f.size),
        storageKey: data.storageKey,
      };
      setUploadQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? { ...item, status: "success", error: undefined, uploaded }
            : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Lỗi tải tệp ${f.name}`;
      setUploadQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? { ...item, status: "error", error: msg }
            : item
        )
      );
    }
  }

  async function handleUploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    const newItems: AttachmentQueueItem[] = Array.from(fileList).map((f, idx) => ({
      localId: `hw-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file: f,
      fileName: f.name,
      sizeBytes: f.size,
      status: "uploading",
    }));
    setUploadQueue((prev) => [...prev, ...newItems]);
    for (const item of newItems) {
      await uploadQueueItem(item.localId, item.file);
    }
  }

  function retryUploadItem(localId: string) {
    const target = uploadQueue.find((item) => item.localId === localId);
    if (!target || target.status === "uploading") return;
    setUploadQueue((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, status: "uploading", error: undefined }
          : item
      )
    );
    void uploadQueueItem(localId, target.file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploading || submittingRef.current) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Vui lòng nhập tiêu đề bài tập.");
      return;
    }

    const parsedMaxScore = Number(maxScore);
    if (!Number.isFinite(parsedMaxScore) || parsedMaxScore <= 0 || parsedMaxScore > 1000) {
      setError("Thang điểm phải là số lớn hơn 0 và không quá 1000.");
      return;
    }

    const parsedDeadline = deadline ? new Date(deadline) : null;
    if (parsedDeadline && Number.isNaN(parsedDeadline.getTime())) {
      setError("Hạn nộp bài không hợp lệ.");
      return;
    }

    if (failedUploads.length > 0) {
      const ok = window.confirm(
        `Còn ${failedUploads.length} tệp tải lỗi sẽ không được đính kèm. Tiếp tục giao bài tập với ${attachments.length} tệp đã tải thành công?`
      );
      if (!ok) return;
    }
    setError("");
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch("/api/homeworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          description,
          folderId: folderId || undefined,
          classIds: selectedClassIds,
          deadline: parsedDeadline ? parsedDeadline.toISOString() : null,
          allowLateSubmission,
          requireLogin,
          maxScore: parsedMaxScore,
          attachments,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Không thể tạo bài tập.");
        return;
      }
      router.push(`/teacher/homework/${json.homework.id}`);
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-4">
            <Link
              href="/teacher/homework"
              className="inline-flex min-h-11 items-center text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              ← Quay lại Bài tập
            </Link>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Tạo bài tập mới</h1>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-xs dark:border-slate-700/60 dark:bg-slate-900/60 dark:backdrop-blur-md"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Tiêu đề bài tập *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Bài tập Toán tuần 12"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Nội dung / Hướng dẫn
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú cho học sinh..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Thư mục</span>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-100"
              >
                <option value="">Không chọn</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Hạn nộp bài</span>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Thang điểm</span>
              <input
                type="number"
                min={0.5}
                max={1000}
                step="0.5"
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-600 dark:bg-slate-950/60 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={allowLateSubmission}
                onChange={(e) => setAllowLateSubmission(e.target.checked)}
              />
              Cho phép nộp muộn sau hạn
            </label>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={requireLogin}
                onChange={(e) => setRequireLogin(e.target.checked)}
              />
              Yêu cầu học sinh đăng nhập
            </label>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Giao cho lớp học
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {selectedClassIds.length > 0
                  ? `Đã chọn ${selectedClassIds.length} lớp`
                  : "Chỉ chia sẻ qua liên kết"}
              </span>
            </div>
            {classesStatus === "loading" ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Đang tải danh sách lớp...</p>
            ) : classesStatus === "error" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
                <span>{classesError}</span>
                <button
                  type="button"
                  onClick={() => void loadClasses()}
                  className="inline-flex min-h-11 items-center font-semibold underline"
                >
                  Thử lại
                </button>
              </div>
            ) : classrooms.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chưa có lớp học nào. Bạn vẫn có thể tạo bài tập và chia sẻ link trực tiếp.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {classrooms.map((cls) => (
                  <label
                    key={cls.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm ${
                      selectedClassIds.includes(cls.id)
                        ? "border-blue-500 bg-blue-50 dark:border-sky-400 dark:bg-sky-950/40"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedClassIds.includes(cls.id)}
                      onChange={() => toggleClass(cls.id)}
                    />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {cls.name}
                    </span>
                    <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
                      {cls.totalStudents} HS
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              Tệp đính kèm đề bài (Ảnh, PDF, Word, Excel, Audio, Video)
            </p>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
              {uploading ? "Đang tải tệp..." : "+ Chọn tệp đính kèm"}
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleUploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            {uploadQueue.length > 0 && (
              <ul className="mt-3 space-y-2">
                {uploadQueue.map((item) => (
                  <li
                    key={item.localId}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
                      item.status === "error"
                        ? "border-red-200 bg-red-50/70 dark:border-red-500/35 dark:bg-red-950/40"
                        : "border-slate-200 dark:border-slate-700 dark:bg-slate-900/50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-slate-800 dark:text-slate-100">
                        {item.fileName} ({Math.max(1, Math.round(item.sizeBytes / 1024))} KB)
                      </span>
                      {item.status === "uploading" && (
                        <span className="text-xs text-blue-600 dark:text-sky-400">Đang tải lên...</span>
                      )}
                      {item.status === "error" && (
                        <span className="text-xs text-red-700 dark:text-red-300">
                          {item.error || "Tải tệp thất bại"}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.status === "error" && (
                        <button
                          type="button"
                          onClick={() => retryUploadItem(item.localId)}
                          className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                        >
                          Thử lại
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setUploadQueue((prev) =>
                            prev.filter((q) => q.localId !== item.localId)
                          )
                        }
                        className="inline-flex min-h-11 items-center px-2 text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        Xóa
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Link
              href="/teacher/homework"
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Hủy
            </Link>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? "Đang tạo..." : "Giao bài tập"}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
