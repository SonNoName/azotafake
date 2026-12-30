"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Entry = { id: string; fullName: string; dateOfBirth: string | null; isBound: boolean; isMe: boolean };
type Lookup = { classroom: { id: string; name: string }; rosterEntries: Entry[]; myEntryId: string | null };

export default function StudentJoinClassPage() {
  const [code, setCode] = useState("");
  const [data, setData] = useState<Lookup | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [msgIsError, setMsgIsError] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [claiming, setClaiming] = useState(false);

  const searchSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const search = useCallback(
    async (c?: string, opts?: { preserveMsg?: boolean }) => {
      const targetCode = (c ?? code).trim();
      if (!targetCode) return;

      const seq = ++searchSeqRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setSearching(true);
      setSearchError("");
      if (!opts?.preserveMsg) {
        setMsg("");
        setMsgIsError(false);
        setSelected(null);
        setQuery("");
        setData(null);
      }

      try {
        const res = await fetch(
          `/api/classes/join?classCode=${encodeURIComponent(targetCode)}`,
          { cache: "no-store", signal: controller.signal }
        );
        const body = await res.json().catch(() => ({}));
        if (seq !== searchSeqRef.current) return;
        if (!res.ok) {
          setData(null);
          setSelected(null);
          setMsgIsError(true);
          setMsg(body.error ?? "Không tìm thấy lớp.");
          return;
        }
        setData(body);
        setSelected((prev) => {
          if (!opts?.preserveMsg || !prev) return null;
          const stillAvailable = (body.rosterEntries as Entry[])?.some(
            (e) => e.id === prev && !e.isBound
          );
          return stillAvailable ? prev : null;
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== searchSeqRef.current) return;
        setSearchError("Không thể kết nối máy chủ khi tìm lớp.");
      } finally {
        if (seq === searchSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [code]
  );

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code");
    if (c) {
      setCode(c);
      void search(c);
    }
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = query.trim().toLowerCase();
  const entries = useMemo(
    () =>
      data?.rosterEntries.filter(
        (e) => !q || e.fullName.toLowerCase().includes(q)
      ) ?? [],
    [data, q]
  );

  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selected && !e.isBound) ?? null,
    [entries, selected]
  );

  useEffect(() => {
    if (selected && !selectedEntry) {
      setSelected(null);
    }
  }, [selected, selectedEntry]);

  async function claim() {
    if (!data || !selectedEntry || claiming) return;
    setClaiming(true);
    setMsg("");
    setMsgIsError(false);
    try {
      const res = await fetch(
        `/api/classes/${data.classroom.id}/roster/${selectedEntry.id}/claim`,
        { method: "POST" }
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setMsgIsError(false);
        setMsg(
          `Đã xác nhận "${selectedEntry.fullName}" trong lớp ${data.classroom.name}. Bạn đã tham gia lớp.`
        );
        setSelected(null);
        await search(code, { preserveMsg: true });
      } else {
        setMsgIsError(true);
        setMsg(body.error ?? "Không xác nhận được.");
        setSelected(null);
        await search(code, { preserveMsg: true });
      }
    } catch {
      setMsgIsError(true);
      setMsg("Lỗi kết nối khi xác nhận. Vui lòng thử lại.");
    } finally {
      setClaiming(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6 sm:p-6">
      <h1 className="mb-4 text-2xl font-bold text-slate-900 dark:text-white">
        Tham gia lớp
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="mb-4 flex flex-wrap gap-2 sm:flex-nowrap"
      >
        <input
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
          placeholder="Mã lớp"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={6}
          required
        />
        <button
          type="submit"
          disabled={searching}
          className="min-h-[44px] shrink-0 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:px-5"
        >
          {searching ? "Đang tìm..." : "Tìm lớp"}
        </button>
      </form>

      {searchError && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
          <span>{searchError}</span>
          <button
            type="button"
            onClick={() => void search()}
            className="font-semibold underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {msg && (
        <p
          role={msgIsError ? "alert" : "status"}
          className={`mb-3 rounded-xl px-3 py-2 text-sm ${
            msgIsError
              ? "border border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
              : "border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/45 dark:text-emerald-200"
          }`}
        >
          {msg}
        </p>
      )}

      {data && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/12 dark:bg-slate-900/70">
          <h2 className="mb-2 text-base font-semibold text-slate-900 dark:text-white">
            {data.classroom.name}
          </h2>
          {data.myEntryId ? (
            <p className="text-sm font-medium text-green-700 dark:text-emerald-300">
              Bạn đã được liên kết với lớp này.
            </p>
          ) : (
            <>
              <input
                className="mb-2 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
                placeholder="Tìm tên của bạn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <ul className="mb-3 max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-white/12">
                {entries.length === 0 ? (
                  <li className="p-3 text-center text-xs text-slate-500">
                    Không có học sinh nào khớp với từ khóa.
                  </li>
                ) : (
                  entries.map((e) => (
                    <li key={e.id}>
                      <label
                        className={`flex items-center gap-2 p-2.5 text-sm ${
                          e.isBound
                            ? "text-gray-400"
                            : "cursor-pointer hover:bg-gray-50 dark:hover:bg-white/10"
                        }`}
                      >
                        <input
                          type="radio"
                          name="entry"
                          disabled={e.isBound || claiming}
                          checked={selected === e.id}
                          onChange={() => setSelected(e.id)}
                        />
                        <span className="min-w-0 flex-1 break-words">
                          {e.fullName}{" "}
                          {e.dateOfBirth && (
                            <span className="text-xs opacity-75">
                              ({e.dateOfBirth})
                            </span>
                          )}
                        </span>
                        {e.isBound && (
                          <span className="ml-auto shrink-0 text-xs">
                            Đã liên kết
                          </span>
                        )}
                      </label>
                    </li>
                  ))
                )}
              </ul>
              <button
                type="button"
                disabled={!selectedEntry || claiming}
                onClick={() => void claim()}
                className="min-h-[44px] w-full rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
              >
                {claiming
                  ? "Đang xác nhận..."
                  : selectedEntry
                    ? `Đây là tôi — ${selectedEntry.fullName} (${data.classroom.name})`
                    : "Đây là tôi (chọn tên trong danh sách)"}
              </button>
            </>
          )}
        </section>
      )}
    </main>
  );
}
