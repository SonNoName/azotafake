"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Clock, RefreshCw, Trophy } from "lucide-react";
import {
  formatDurationVi,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from "@/lib/leaderboard";

export interface ExamLeaderboardProps {
  slug: string;
  currentAttemptId?: string;
  className?: string;
}

const REFRESH_COOLDOWN_SEC = 8;

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
        #1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-200 px-1.5 text-xs font-bold text-slate-800 dark:bg-slate-700 dark:text-slate-100">
        #2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-orange-100 px-1.5 text-xs font-bold text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
        #3
      </span>
    );
  }
  return (
    <span className="inline-flex h-6 min-w-6 items-center justify-center text-xs font-semibold text-slate-500 dark:text-slate-400">
      #{rank}
    </span>
  );
}

export function ExamLeaderboard({
  slug,
  currentAttemptId,
  className = "",
}: ExamLeaderboardProps) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const fetchLeaderboard = useCallback(
    async (isManual: boolean) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await fetch(`/api/thi/${slug}/leaderboard`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          setData(null);
          return;
        }
        const json = (await res.json()) as LeaderboardResponse & {
          error?: string;
        };
        if (!res.ok) {
          setError(json.error || "Không thể tải bảng xếp hạng.");
          return;
        }
        setData(json);
        if (isManual) {
          setCooldown(REFRESH_COOLDOWN_SEC);
        }
      } catch {
        setError("Lỗi kết nối khi tải bảng xếp hạng.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    void fetchLeaderboard(false);
  }, [fetchLeaderboard]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (loading) {
    return (
      <section
        className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 ${className}`}
      >
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Trophy className="h-4 w-4 text-amber-500" />
          Đang tải bảng xếp hạng...
        </div>
      </section>
    );
  }

  if (!data && !error) return null;

  const isHighlighted = (entry: LeaderboardEntry) =>
    entry.isCurrentUser ||
    Boolean(currentAttemptId && entry.attemptId === currentAttemptId);

  const showOutsideTopRow = Boolean(
    data?.visible &&
      data.currentUserEntry &&
      !data.entries.some((e) => e.attemptId === data.currentUserEntry?.attemptId)
  );

  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <Trophy className="h-4 w-4 text-amber-500" />
            Bảng xếp hạng
            {data?.visible && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {data.totalParticipants} thí sinh
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Xếp hạng theo điểm cao nhất, ưu tiên thời gian hoàn thành nhanh hơn
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing || cooldown > 0}
          onClick={() => void fetchLeaderboard(true)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
          />
          {cooldown > 0 ? `Cập nhật BXH (${cooldown}s)` : "Cập nhật BXH"}
        </button>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : !data?.visible ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
          {data?.hiddenReason || "Bảng xếp hạng hiện đang được ẩn."}
        </div>
      ) : data.entries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
          Chưa có thí sinh nào hoàn thành bài thi này.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Hạng</th>
                  <th className="px-3 py-2.5">Học sinh</th>
                  <th className="px-3 py-2.5">Mã đề / Lần</th>
                  <th className="px-3 py-2.5 text-right">Điểm số</th>
                  <th className="px-3 py-2.5 text-right">Thời gian làm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.entries.map((entry) => {
                  const mine = isHighlighted(entry);
                  return (
                    <tr
                      key={entry.attemptId}
                      className={
                        mine
                          ? "bg-blue-50/80 dark:bg-blue-950/40"
                          : "hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                      }
                    >
                      <td className="px-3 py-2.5">
                        <RankBadge rank={entry.rank} />
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{entry.studentName}</span>
                          {mine && (
                            <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Bạn
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                        Mã {entry.examCode} · Lần {entry.attemptNumber}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-blue-700 dark:text-blue-400">
                        {entry.score} / {data.maxPoints}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatDurationVi(entry.durationSeconds)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {showOutsideTopRow && data.currentUserEntry && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs dark:border-blue-800 dark:bg-blue-950/40">
              <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
                <Award className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>
                  Vị trí của bạn: Hạng #{data.currentUserEntry.rank} (
                  {data.currentUserEntry.studentName})
                </span>
              </div>
              <div className="flex items-center gap-3 font-semibold text-blue-800 dark:text-blue-300">
                <span>
                  {data.currentUserEntry.score} / {data.maxPoints} đ
                </span>
                <span className="font-mono">
                  {formatDurationVi(data.currentUserEntry.durationSeconds)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default ExamLeaderboard;
