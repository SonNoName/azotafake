"use client";

import { useEffect, useState } from "react";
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
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);

  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/classes").then((r) => (r.ok ? r.json() : { classrooms: [] })),
      fetch("/api/folders?type=HOMEWORK").then((r) =>
        r.ok ? r.json() : { folders: [] }
      ),
    ])
      .then(([clsData, fldData]) => {
        setClassrooms(clsData.classrooms ?? []);
        setFolders(fldData.folders ?? []);
      })
      .catch(() => {});
  }, []);

  function toggleClass(id: string) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  async function handleUploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setUploading(true);
    try {
      const uploaded: UploadedAttachment[] = [];
      for (const f of Array.from(fileList)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("folder", "homework");
        const res = await fetch("/api/files/upload", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Lỗi tải tệp ${f.name}`);
        uploaded.push({
          fileName: data.fileName || f.name,
          mimeType: data.mimeType || f.type || "application/octet-stream",
          sizeBytes: Number(data.sizeBytes || f.size),
          storageKey: data.storageKey,
        });
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải tệp đính kèm.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/homeworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          folderId: folderId || undefined,
          classIds: selectedClassIds,
          deadline: deadline ? new Date(deadline).toISOString() : null,
          allowLateSubmission,
          requireLogin,
          maxScore: Number(maxScore) || 10,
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
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-4">
            <Link
              href="/teacher/homework"
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              ← Quay lại Bài tập
            </Link>
            <h1 className="text-lg font-bold text-slate-900">Tạo bài tập mới</h1>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Tiêu đề bài tập *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Bài tập Toán tuần 12"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Nội dung / Hướng dẫn
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú cho học sinh..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Thư mục</span>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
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
              <span className="font-medium text-slate-700">Hạn nộp bài</span>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">Thang điểm</span>
              <input
                type="number"
                min={1}
                step="0.5"
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={allowLateSubmission}
                onChange={(e) => setAllowLateSubmission(e.target.checked)}
              />
              Cho phép nộp muộn sau hạn
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={requireLogin}
                onChange={(e) => setRequireLogin(e.target.checked)}
              />
              Yêu cầu học sinh đăng nhập
            </label>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">
              Giao cho lớp học
            </p>
            {classrooms.length === 0 ? (
              <p className="text-xs text-slate-500">
                Chưa có lớp học nào. Bạn vẫn có thể tạo bài tập và chia sẻ link trực tiếp.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {classrooms.map((cls) => (
                  <label
                    key={cls.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm ${
                      selectedClassIds.includes(cls.id)
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedClassIds.includes(cls.id)}
                      onChange={() => toggleClass(cls.id)}
                    />
                    <span className="truncate font-medium text-slate-800">
                      {cls.name}
                    </span>
                    <span className="ml-auto text-xs text-slate-500">
                      {cls.totalStudents} HS
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">
              Tệp đính kèm đề bài (Ảnh, PDF, Word, Excel, Audio, Video)
            </p>
            <label className="inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {uploading ? "Đang tải tệp..." : "+ Chọn tệp đính kèm"}
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleUploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            {attachments.length > 0 && (
              <ul className="mt-3 space-y-2">
                {attachments.map((att, idx) => (
                  <li
                    key={`${att.storageKey}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <span className="truncate text-slate-800">
                      {att.fileName} ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-xs text-red-600 hover:underline"
                    >
                      Xóa
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Link
              href="/teacher/homework"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </Link>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? "Đang tạo..." : "Giao bài tập"}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
