"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, KeyRound, User, X } from "lucide-react";

export interface UpdatedAccountUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
}

interface AccountSettingsModalProps {
  initialFullName: string;
  triggerLabel?: string;
  triggerClassName?: string;
  onUpdated?: (user: UpdatedAccountUser) => void;
}

export function AccountSettingsModal({
  initialFullName,
  triggerLabel,
  triggerClassName,
  onUpdated,
}: AccountSettingsModalProps) {
  const router = useRouter();
  const titleId = useId();
  const nameInputId = useId();
  const curPwdId = useId();
  const newPwdId = useId();
  const confirmPwdId = useId();

  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState(initialFullName);
  const [fullName, setFullName] = useState(initialFullName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplayName(initialFullName);
    if (!open) {
      setFullName(initialFullName);
    }
  }, [initialFullName, open]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, saving]);

  function openModal() {
    setFullName(displayName);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setSuccess("");
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const trimmedName = fullName.trim();
    const wantsNameChange = trimmedName !== displayName.trim();
    const wantsPasswordChange =
      Boolean(currentPassword || newPassword || confirmPassword);

    if (!wantsNameChange && !wantsPasswordChange) {
      setError("Vui lòng sửa Họ và tên hoặc nhập mật khẩu mới.");
      return;
    }

    if (wantsNameChange && (trimmedName.length < 2 || trimmedName.length > 80)) {
      setError("Họ và tên phải có từ 2 đến 80 ký tự.");
      return;
    }

    if (wantsPasswordChange) {
      if (!currentPassword) {
        setError("Vui lòng nhập mật khẩu hiện tại.");
        return;
      }
      if (newPassword.length < 6) {
        setError("Mật khẩu mới phải có ít nhất 6 ký tự.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("Mật khẩu xác nhận không khớp.");
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      if (wantsNameChange) payload.fullName = trimmedName;
      if (wantsPasswordChange) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }

      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật thông tin tài khoản.");
        return;
      }

      const updatedUser = data.user as UpdatedAccountUser | undefined;
      if (updatedUser?.fullName) {
        setDisplayName(updatedUser.fullName);
        setFullName(updatedUser.fullName);
      } else if (wantsNameChange) {
        setDisplayName(trimmedName);
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(data.message ?? "Đã cập nhật thông tin tài khoản.");
      if (updatedUser) {
        onUpdated?.(updatedUser);
      }
      router.refresh();
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        title="Đổi họ tên / mật khẩu"
        className={
          triggerClassName ??
          "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800/80"
        }
      >
        <User className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
        <span className="max-w-36 truncate">{triggerLabel ?? displayName}</span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={() => {
              if (!saving) setOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-md print:hidden dark:bg-slate-950/75"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/75 bg-white/95 p-6 shadow-2xl ring-1 ring-inset ring-white/60 backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95 dark:ring-white/10"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id={titleId}
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Cài đặt tài khoản
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Cập nhật họ tên hiển thị hoặc đổi mật khẩu đăng nhập.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor={nameInputId}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Họ và tên
                </label>
                <input
                  ref={nameInputRef}
                  id={nameInputId}
                  type="text"
                  minLength={2}
                  maxLength={80}
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nhập họ và tên đầy đủ"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-950/50">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  Đổi mật khẩu (tùy chọn)
                </p>

                <div>
                  <label
                    htmlFor={curPwdId}
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Mật khẩu hiện tại
                  </label>
                  <input
                    id={curPwdId}
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập nếu muốn đổi mật khẩu"
                    className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor={newPwdId}
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Mật khẩu mới (tối thiểu 6 ký tự)
                  </label>
                  <input
                    id={newPwdId}
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Để trống nếu không đổi"
                    className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor={confirmPwdId}
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Xác nhận mật khẩu mới
                  </label>
                  <input
                    id={confirmPwdId}
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/45 dark:text-emerald-200"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  {saving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
