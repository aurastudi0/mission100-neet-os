"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Layers,
  Lock,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { getSubjectTheme } from "@/components/SubjectArtwork";
import type { RaptorLectureProgress } from "@/lib/raptorEngine";

export type BacklogTier = "bridge" | "foundation" | "high_yield" | "core";

export interface BacklogLectureView {
  id: string;
  sub_subject: string;
  chapter: string;
  topic: string;
  lecture_no: string;
  date: string;
  original_date?: string;
  faculty: string;
  time: string;
  start_24: string;
  priority_tier?: "live" | BacklogTier;
  isCompleted: boolean;
}

export interface RevisionItemView {
  id: string;
  tag: "R0" | "R3" | "R7";
  sub_subject: string;
  chapter: string;
  isRevised: boolean;
}

interface BacklogClearSectionProps {
  selectedDate: string;
  initialTodayIST: string;
  isLocked: boolean;
  isPhone: boolean;
  todayBacklog: BacklogLectureView[];
  overdueBacklog: BacklogLectureView[];
  allBacklog: BacklogLectureView[];
  lectureProgress?: Record<string, RaptorLectureProgress>;
  revisionItems: RevisionItemView[];
  onToggleBacklog: (lecture: BacklogLectureView) => Promise<void>;
  onBulkCompleteChapter: (lectures: BacklogLectureView[], markDone: boolean) => Promise<void>;
  onToggleRevision: (item: RevisionItemView) => Promise<void>;
}

const TIER_META: Record<
  BacklogTier,
  { label: string; short: string; pillClass: string; desc: string }
> = {
  bridge: {
    label: "Urgent Bridge",
    short: "BRIDGE",
    pillClass: "bg-amber-500/15 text-amber-300 border-amber-400/30",
    desc: "Live ক্লাস বুঝতে এগুলো সবার আগে শেষ করো",
  },
  foundation: {
    label: "Chem Foundation",
    short: "FOUNDATION",
    pillClass: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
    desc: "৮ ফেব্রুয়ারি Inorganic শুরু হওয়ার আগে ক্লিয়ার করো",
  },
  high_yield: {
    label: "High-Yield NEET",
    short: "HIGH-YIELD",
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    desc: "NEET-এ সবচেয়ে বেশি নম্বর আসে এই চ্যাপ্টারগুলো থেকে",
  },
  core: {
    label: "Core Sprint",
    short: "CORE",
    pillClass: "bg-white/[0.07] text-zinc-300 border-white/[0.14]",
    desc: "বাকি Class 11 সিলেবাস (মার্চ স্প্রিন্টে শেষ হবে)",
  },
};

const TIER_ORDER: BacklogTier[] = ["bridge", "foundation", "high_yield", "core"];

interface ChapterGroup {
  key: string;
  subSubject: string;
  chapter: string;
  tier: BacklogTier;
  lectures: BacklogLectureView[];
  doneCount: number;
  faculty: string;
}

function formatShortOrigDate(iso?: string): string {
  if (!iso) return "";
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3) return iso;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

export function BacklogClearSection({
  selectedDate,
  initialTodayIST,
  isLocked,
  isPhone,
  todayBacklog,
  overdueBacklog,
  allBacklog,
  lectureProgress,
  revisionItems,
  onToggleBacklog,
  onBulkCompleteChapter,
  onToggleRevision,
}: BacklogClearSectionProps) {
  const [vaultOpen, setVaultOpen] = useState(false);
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  const [tierFilter, setTierFilter] = useState<"all" | BacklogTier>("all");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [expandedChapterKey, setExpandedChapterKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyChapterKey, setBusyChapterKey] = useState<string | null>(null);

  const totalBacklogCount = allBacklog.length;
  const totalBacklogDone = useMemo(
    () => allBacklog.filter((l) => l.isCompleted).length,
    [allBacklog]
  );
  const overallPct =
    totalBacklogCount > 0 ? Math.round((totalBacklogDone / totalBacklogCount) * 100) : 0;

  const todayDoneCount = useMemo(
    () => todayBacklog.filter((l) => l.isCompleted).length,
    [todayBacklog]
  );

  const isSunday = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return false;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
  }, [selectedDate]);

  const chapterGroups = useMemo<ChapterGroup[]>(() => {
    const map = new Map<string, ChapterGroup>();
    for (const lec of allBacklog) {
      const tier: BacklogTier =
        lec.priority_tier && lec.priority_tier !== "live" ? lec.priority_tier : "core";
      const key = `${lec.sub_subject}::${lec.chapter}`;
      const existing = map.get(key);
      if (existing) {
        existing.lectures.push(lec);
        if (lec.isCompleted) existing.doneCount += 1;
      } else {
        map.set(key, {
          key,
          subSubject: lec.sub_subject,
          chapter: lec.chapter,
          tier,
          lectures: [lec],
          doneCount: lec.isCompleted ? 1 : 0,
          faculty: lec.faculty,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)
    );
  }, [allBacklog]);

  const filteredChapters = useMemo(() => {
    return chapterGroups.filter((g) => {
      if (tierFilter !== "all" && g.tier !== tierFilter) return false;
      if (subjectFilter !== "ALL" && g.subSubject !== subjectFilter) return false;
      return true;
    });
  }, [chapterGroups, tierFilter, subjectFilter]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const g of chapterGroups) set.add(g.subSubject);
    return ["ALL", ...Array.from(set)];
  }, [chapterGroups]);

  const isTodaySelected = selectedDate === initialTodayIST;
  const visibleOverdue = showAllOverdue ? overdueBacklog : overdueBacklog.slice(0, 2);
  const revisedCount = useMemo(
    () => revisionItems.filter((r) => r.isRevised).length,
    [revisionItems]
  );

  const handleToggleOne = async (lec: BacklogLectureView) => {
    if (isLocked || busyId) return;
    setBusyId(lec.id);
    try {
      await onToggleBacklog(lec);
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkChapter = async (group: ChapterGroup) => {
    if (isLocked || busyChapterKey) return;
    const allDone = group.doneCount === group.lectures.length;
    setBusyChapterKey(group.key);
    try {
      await onBulkCompleteChapter(group.lectures, !allDone);
    } finally {
      setBusyChapterKey(null);
    }
  };

  const handleToggleRev = async (item: RevisionItemView) => {
    if (isLocked || busyId) return;
    setBusyId(item.id);
    try {
      await onToggleRevision(item);
    } finally {
      setBusyId(null);
    }
  };

  if (totalBacklogCount === 0) return null;

  return (
    <>
      <section className="w-full max-w-[860px] mx-auto pt-2 pb-1 space-y-2.5">
        {/* 1. AUTO-SCHEDULED BACKLOG CLEAR + DYNAMIC CARRY-OVER */}
        <div className="aurora-glass rounded-[26px] border border-white/[0.09] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center shrink-0">
                <Flame className="w-3.5 h-3.5 text-amber-300" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-[13px] font-semibold text-white tracking-tight truncate">
                    Backlog Clear
                  </h3>
                  {todayBacklog.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[10px] font-mono text-zinc-300">
                      {todayDoneCount}/{todayBacklog.length} today
                    </span>
                  )}
                  {isTodaySelected && overdueBacklog.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/30 text-[10px] font-mono text-rose-300">
                      +{overdueBacklog.length} carry-over
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] text-zinc-400 truncate">
                  {totalBacklogDone}/{totalBacklogCount} cleared ({overallPct}%) · Smart Priority Sprint
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setVaultOpen(true)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.11] text-[11px] font-medium text-zinc-200 transition active:scale-95"
            >
              <Layers className="w-3.5 h-3.5 text-amber-300" />
              <span>Vault ({chapterGroups.length} ch)</span>
            </button>
          </div>

          {/* Whisper-thin Global Backlog Progress Bar */}
          <div className="w-full h-1 rounded-full bg-white/[0.06] overflow-hidden mb-3">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-emerald-400 to-teal-300 transition-all duration-500"
              style={{ width: `${Math.max(overallPct, totalBacklogDone > 0 ? 2 : 0)}%` }}
            />
          </div>

          {isSunday && (
            <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 border border-indigo-400/25 flex items-center justify-between gap-2">
              <span className="text-[11px] text-indigo-200 font-medium">
                Sunday 2:00 PM – 5:20 PM · Weekly NEET OMR Mock Test + Error Log Protected
              </span>
              <span className="text-[9.5px] font-mono text-indigo-300 uppercase shrink-0">OMR</span>
            </div>
          )}

          {/* Dynamic Carry-Over (Missed past backlog auto-surfaced on Today) */}
          {isTodaySelected && visibleOverdue.length > 0 && (
            <div className="mb-2.5 space-y-1.5">
              {visibleOverdue.map((lec) => {
                const theme = getSubjectTheme(lec.sub_subject);
                const isBusy = busyId === lec.id;
                return (
                  <div
                    key={lec.id}
                    className="rounded-2xl border border-rose-400/25 bg-rose-500/[0.06] px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/30 text-[8.5px] font-mono font-semibold text-rose-200">
                          CARRY-OVER
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[9.5px] font-mono text-zinc-200">
                          {theme.shortLabel}
                        </span>
                        <span className="text-[9.5px] font-mono text-zinc-400">
                          from {formatShortOrigDate(lec.date)}
                        </span>
                      </div>
                      <p className="text-[12px] font-semibold text-white truncate">
                        {lec.chapter} · L{lec.lecture_no}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => handleToggleOne(lec)}
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition active:scale-95"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isBusy ? "..." : "Clear"}</span>
                    </button>
                  </div>
                );
              })}
              {overdueBacklog.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllOverdue((v) => !v)}
                  className="text-[10.5px] font-mono text-rose-300/90 hover:text-rose-200 px-1"
                >
                  {showAllOverdue
                    ? "Show fewer carry-overs"
                    : `+ Show ${overdueBacklog.length - 2} more carry-over lectures`}
                </button>
              )}
            </div>
          )}

          {/* Today's Auto-Scheduled Backlog Cards */}
          {todayBacklog.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] px-3.5 py-3 flex items-center justify-between gap-2">
              <p className="text-[11.5px] text-zinc-400">
                এই তারিখে কোনো Auto-Scheduled ব্যাকলগ নেই। Vault থেকে যেকোনো চ্যাপ্টার ক্লিয়ার করতে পারো।
              </p>
              <button
                type="button"
                onClick={() => setVaultOpen(true)}
                className="shrink-0 text-[11px] font-medium text-amber-300 hover:text-amber-200"
              >
                Open Vault →
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {todayBacklog.map((lec) => {
                const theme = getSubjectTheme(lec.sub_subject);
                const tier: BacklogTier =
                  lec.priority_tier && lec.priority_tier !== "live"
                    ? lec.priority_tier
                    : "core";
                const tierMeta = TIER_META[tier];
                const isBusy = busyId === lec.id;

                return (
                  <div
                    key={lec.id}
                    className={`rounded-2xl border px-3 py-2.5 transition-all flex items-center justify-between gap-3 ${
                      lec.isCompleted
                        ? "bg-emerald-500/[0.07] border-emerald-400/25"
                        : tier === "bridge"
                        ? "bg-amber-500/[0.06] border-amber-400/25"
                        : "bg-white/[0.03] border-white/[0.08]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-mono font-semibold tracking-wider ${tierMeta.pillClass}`}
                        >
                          {tierMeta.short}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] text-[9.5px] font-mono text-zinc-200">
                          {theme.shortLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-400">
                          <Clock className="w-2.5 h-2.5" />
                          {lec.start_24}
                        </span>
                        {lec.original_date && (
                          <span className="text-[9.5px] font-mono text-zinc-500">
                            · Orig {formatShortOrigDate(lec.original_date)}
                          </span>
                        )}
                      </div>

                      <p
                        className={`text-[12.5px] font-semibold leading-snug truncate ${
                          lec.isCompleted ? "text-emerald-200 line-through opacity-80" : "text-white"
                        }`}
                      >
                        {lec.chapter} · L{lec.lecture_no}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {lec.topic}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => handleToggleOne(lec)}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                        isLocked
                          ? "bg-white/[0.04] text-zinc-500 border border-white/[0.07] cursor-not-allowed"
                          : lec.isCompleted
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                          : "bg-white text-zinc-950 hover:bg-zinc-200"
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-3 h-3" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isBusy ? "..." : lec.isCompleted ? "Cleared" : "Clear"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. BUILT-IN DAILY SPACED REVISION TRACKER (R0 Night Recall · R3 · R7) */}
        {revisionItems.length > 0 && (
          <div className="aurora-glass rounded-[24px] border border-white/[0.08] px-3.5 py-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/25 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-3 h-3 text-cyan-300" />
                </span>
                <h4 className="text-[12.5px] font-semibold text-white tracking-tight">
                  Daily Active Revision
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] font-mono text-zinc-300">
                  {revisedCount}/{revisionItems.length}
                </span>
              </div>
              <span className="text-[10px] font-mono text-zinc-500">
                R0 · R3 · R7 Recall
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {revisionItems.map((item) => {
                const isBusy = busyId === item.id;
                const tagColors =
                  item.tag === "R0"
                    ? "text-cyan-300 bg-cyan-500/15 border-cyan-400/25"
                    : item.tag === "R3"
                    ? "text-violet-300 bg-violet-500/15 border-violet-400/25"
                    : "text-amber-300 bg-amber-500/15 border-amber-400/25";
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isLocked || isBusy}
                    onClick={() => handleToggleRev(item)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] transition active:scale-95 ${
                      item.isRevised
                        ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-200 line-through opacity-80"
                        : isLocked
                        ? "bg-white/[0.03] border-white/[0.06] text-zinc-500 cursor-not-allowed"
                        : "bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.09] text-zinc-100"
                    }`}
                  >
                    <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold border ${tagColors}`}>
                      {item.tag}
                    </span>
                    <span className="truncate max-w-[175px]">{item.chapter}</span>
                    {item.isRevised && <Check className="w-3 h-3 text-emerald-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* LIQUID FROSTED GLASS BACKLOG VAULT MODAL (ALL 48 CHAPTERS · 324 LECTURES) */}
      {vaultOpen && (
        <div
          className={`ios-fade-in fixed inset-0 z-50 flex ${
            isPhone
              ? "items-end justify-center p-0 bg-black/55 backdrop-blur-md"
              : "items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          }`}
          onClick={(e) => e.target === e.currentTarget && setVaultOpen(false)}
        >
          <div
            className={`${
              isPhone
                ? "ios-sheet-up aurora-phone-glass w-full max-h-[90dvh] rounded-t-[32px] border-t border-x border-white/20"
                : "aurora-glass w-full max-w-[720px] max-h-[86dvh] rounded-[28px] border border-white/15"
            } overflow-hidden flex flex-col`}
          >
            {isPhone && (
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-white/25" />
              </div>
            )}

            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <h2 className="text-[15px] font-semibold text-white tracking-tight">
                    Yakeen 3.0 Backlog Vault
                  </h2>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {totalBacklogDone} / {totalBacklogCount} cleared ({overallPct}%) · আগের ব্যাচে পড়া চ্যাপ্টার ১ ট্যাপে Skip/Done করো
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVaultOpen(false)}
                aria-label="Close Backlog Vault"
                className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.06] space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setTierFilter("all")}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap transition ${
                    tierFilter === "all"
                      ? "bg-white text-zinc-950"
                      : "bg-white/[0.06] text-zinc-400 hover:text-white"
                  }`}
                >
                  All ({chapterGroups.length})
                </button>
                {TIER_ORDER.map((t) => {
                  const cnt = chapterGroups.filter((g) => g.tier === t).length;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTierFilter(t)}
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap transition ${
                        tierFilter === t
                          ? "bg-white text-zinc-950"
                          : "bg-white/[0.06] text-zinc-400 hover:text-white"
                      }`}
                    >
                      {TIER_META[t].label} ({cnt})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {subjects.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSubjectFilter(sub)}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono whitespace-nowrap transition ${
                      subjectFilter === sub
                        ? "bg-indigo-500/25 text-indigo-200 border border-indigo-400/35"
                        : "bg-white/[0.04] text-zinc-400 border border-white/[0.06] hover:text-zinc-200"
                    }`}
                  >
                    {sub === "ALL" ? "All Subjects" : getSubjectTheme(sub).shortLabel}
                  </button>
                ))}
              </div>

              {!isTodaySelected && (
                <p className="text-[10.5px] text-amber-300/90 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Today-তে ফিরে গেলে ১ ট্যাপে চ্যাপ্টার বা লেকচার ক্লিয়ার করতে পারবে (Strict IST Lock)</span>
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-2">
              {filteredChapters.map((group) => {
                const isExpanded = expandedChapterKey === group.key;
                const allDone = group.doneCount === group.lectures.length;
                const theme = getSubjectTheme(group.subSubject);
                const tierMeta = TIER_META[group.tier];
                const isChapBusy = busyChapterKey === group.key;

                return (
                  <div
                    key={group.key}
                    className={`rounded-2xl border overflow-hidden transition ${
                      allDone
                        ? "bg-emerald-500/[0.07] border-emerald-400/25"
                        : group.tier === "bridge"
                        ? "bg-amber-500/[0.06] border-amber-400/25"
                        : "bg-white/[0.03] border-white/[0.08]"
                    }`}
                  >
                    <div className="px-3.5 py-3 flex items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedChapterKey(isExpanded ? null : group.key)
                        }
                        className="min-w-0 flex-1 text-left flex items-start gap-2"
                      >
                        <span className="mt-0.5 text-zinc-400 shrink-0">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[8.5px] font-mono font-semibold ${tierMeta.pillClass}`}
                            >
                              {tierMeta.short}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[9px] font-mono text-zinc-200">
                              {theme.shortLabel}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400">
                              {group.doneCount}/{group.lectures.length} lec
                            </span>
                          </div>
                          <p
                            className={`text-[12.5px] font-semibold leading-snug ${
                              allDone ? "text-emerald-200 line-through opacity-80" : "text-white"
                            }`}
                          >
                            {group.chapter}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={isLocked || isChapBusy}
                        onClick={() => handleBulkChapter(group)}
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10.5px] font-semibold transition active:scale-95 ${
                          isLocked
                            ? "bg-white/[0.04] text-zinc-500 border border-white/[0.07] cursor-not-allowed"
                            : allDone
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                            : "bg-white/[0.1] hover:bg-white/[0.18] text-white border border-white/15"
                        }`}
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>
                          {isChapBusy ? "Saving..." : allDone ? "Done" : "Mark All"}
                        </span>
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="px-3.5 pb-3 pt-1 border-t border-white/[0.06] space-y-1.5">
                        {group.lectures.map((lec) => {
                          const isBusy = busyId === lec.id;
                          return (
                            <div
                              key={lec.id}
                              className="rounded-xl bg-black/25 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[11.5px] font-medium truncate ${
                                    lec.isCompleted
                                      ? "text-emerald-300 line-through opacity-80"
                                      : "text-zinc-100"
                                  }`}
                                >
                                  L{lec.lecture_no} · {lec.topic}
                                  {lectureProgress?.[lec.id] && !lec.isCompleted && (
                                    <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#CC1D24]/10 text-[#CC1D24] font-mono text-[9.5px] font-bold">
                                      ● {lectureProgress[lec.id].progressPct}% LIVE
                                    </span>
                                  )}
                                </p>
                                <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                                  Scheduled: {lec.date} ({lec.start_24}) · Orig:{" "}
                                  {formatShortOrigDate(lec.original_date)}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isLocked || isBusy}
                                onClick={() => handleToggleOne(lec)}
                                className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold transition ${
                                  isLocked
                                    ? "bg-white/[0.04] text-zinc-500 cursor-not-allowed"
                                    : lec.isCompleted
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                                    : "bg-white text-zinc-950 hover:bg-zinc-200"
                                }`}
                              >
                                {isBusy ? "..." : lec.isCompleted ? "Cleared" : "Clear"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
