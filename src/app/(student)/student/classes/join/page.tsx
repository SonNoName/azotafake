"use client";

import { useEffect, useState } from "react";

type Entry = { id: string; fullName: string; dateOfBirth: string | null; isBound: boolean; isMe: boolean };
type Lookup = { classroom: { id: string; name: string }; rosterEntries: Entry[]; myEntryId: string | null };

export default function StudentJoinClassPage() {
  const [code, setCode] = useState("");
  const [data, setData] = useState<Lookup | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  async function search(c = code) {
    setMsg("");
    setData(null);
    const res = await fetch(`/api/classes/join?classCode=${encodeURIComponent(c.trim())}`);
    const body = await res.json();
    if (!res.ok) return setMsg(body.error ?? "Không tìm thấy lớp.");
    setData(body);
  }

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code");
    if (c) {
      setCode(c);
      search(c);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function claim() {
    if (!data || !selected) return;
    const res = await fetch(`/api/classes/${data.classroom.id}/roster/${selected}/claim`, { method: "POST" });
    if (res.ok) {
      setMsg("Đã xác nhận thành công. Bạn đã tham gia lớp.");
      search();
    } else {
      setMsg((await res.json()).error ?? "Không xác nhận được.");
    }
  }

  const q = query.trim().toLowerCase();
  const entries = data?.rosterEntries.filter((e) => !q || e.fullName.toLowerCase().includes(q)) ?? [];

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Tham gia lớp</h1>
      <form onSubmit={(e) => { e.preventDefault(); search(); }} className="mb-4 flex gap-2">
        <input className="flex-1 rounded border px-3 py-2 font-mono uppercase" placeholder="Mã lớp" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} required />
        <button className="min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Tìm lớp</button>
      </form>
      {msg && <p className="mb-3 text-sm text-gray-700">{msg}</p>}
      {data && (
        <section>
          <h2 className="mb-2 font-semibold">{data.classroom.name}</h2>
          {data.myEntryId ? (
            <p className="text-green-700">Bạn đã được liên kết với lớp này.</p>
          ) : (
            <>
              <input className="mb-2 w-full rounded border px-3 py-2" placeholder="Tìm tên của bạn" value={query} onChange={(e) => setQuery(e.target.value)} />
              <ul className="mb-3 max-h-80 overflow-auto rounded border">
                {entries.map((e) => (
                  <li key={e.id}>
                    <label className={`flex items-center gap-2 p-2 ${e.isBound ? "text-gray-400" : "cursor-pointer hover:bg-gray-50"}`}>
                      <input type="radio" name="entry" disabled={e.isBound} checked={selected === e.id} onChange={() => setSelected(e.id)} />
                      {e.fullName} {e.dateOfBirth && <span className="text-xs">({e.dateOfBirth})</span>}
                      {e.isBound && <span className="ml-auto text-xs">Đã liên kết</span>}
                    </label>
                  </li>
                ))}
              </ul>
              <button disabled={!selected} onClick={claim} className="min-h-[44px] rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">Đây là tôi</button>
            </>
          )}
        </section>
      )}
    </main>
  );
}
