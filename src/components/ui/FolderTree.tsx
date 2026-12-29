"use client";

import { useCallback, useEffect, useState } from "react";

type Folder = { id: string; name: string; parentId: string | null };

type Props = {
  type: "HOMEWORK" | "EXAM";
  selectedFolderId: string | null;
  onSelectFolder: (id: string | null) => void;
};

export function FolderTree({ type, selectedFolderId, onSelectFolder }: Props) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/folders?type=${type}`);
    if (!res.ok) return setError("Không tải được thư mục.");
    setFolders((await res.json()).folders);
  }, [type]);

  useEffect(() => {
    load();
  }, [load]);

  async function create(parentId: string | null) {
    const name = window.prompt("Tên thư mục mới");
    if (!name?.trim()) return;
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, type, parentId }),
    });
    if (!res.ok) return setError((await res.json()).error ?? "Lỗi tạo thư mục.");
    load();
  }

  async function rename(f: Folder) {
    const name = window.prompt("Đổi tên thư mục", f.name);
    if (!name?.trim() || name === f.name) return;
    const res = await fetch(`/api/folders/${f.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return setError((await res.json()).error ?? "Lỗi đổi tên.");
    load();
  }

  async function remove(f: Folder) {
    if (!window.confirm(`Xóa thư mục "${f.name}"?`)) return;
    const res = await fetch(`/api/folders/${f.id}`, { method: "DELETE" });
    if (!res.ok) return setError((await res.json()).error ?? "Lỗi xóa thư mục.");
    if (selectedFolderId === f.id) onSelectFolder(null);
    load();
  }

  function render(parentId: string | null, depth: number) {
    return folders
      .filter((f) => f.parentId === parentId)
      .map((f) => (
        <li key={f.id}>
          <div
            className={`flex items-center gap-2 rounded px-2 py-1 ${selectedFolderId === f.id ? "bg-blue-50 font-medium text-blue-700 dark:bg-sky-950/60 dark:text-sky-200" : "text-slate-700 hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-slate-800/70"}`}
            style={{ paddingLeft: 8 + depth * 16 }}
          >
            <button className="flex-1 text-left" onClick={() => onSelectFolder(f.id)}>
              📁 {f.name}
            </button>
            <button className="text-xs text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-200" onClick={() => create(f.id)}>+ Con</button>
            <button className="text-xs text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-200" onClick={() => rename(f)}>Sửa</button>
            <button className="text-xs text-red-600 dark:text-red-400" onClick={() => remove(f)}>Xóa</button>
          </div>
          <ul>{render(f.id, depth + 1)}</ul>
        </li>
      ));
  }

  return (
    <nav className="text-sm text-slate-800 dark:text-slate-200">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold text-slate-900 dark:text-slate-100">Thư mục</span>
        <button className="text-blue-600 hover:underline dark:text-sky-300" onClick={() => create(null)}>+ Tạo thư mục</button>
      </div>
      {error && <p className="mb-2 text-red-600 dark:text-red-400">{error}</p>}
      <button
        className={`w-full rounded px-2 py-1 text-left ${selectedFolderId === null ? "bg-blue-50 font-medium text-blue-700 dark:bg-sky-950/60 dark:text-sky-200" : "text-slate-700 hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-slate-800/70"}`}
        onClick={() => onSelectFolder(null)}
      >
        Tất cả
      </button>
      <ul>{render(null, 0)}</ul>
    </nav>
  );
}

export default FolderTree;
