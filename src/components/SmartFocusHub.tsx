"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Layers,
  Lock,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { getSubjectTheme } from "@/components/SubjectArtwork";
import type {
  BacklogLectureView,
  BacklogTier,
  RevisionItemView,
} from "@/components/BacklogClearSection";
import type { SavedMiniTestScore } from "@/components/DailyMiniTestCard";
import { Raptor3EngineSheet } from "@/components/Raptor3EngineSheet";
import { computeRaptorFlightTelemetry, type RaptorDayState, type RaptorLectureProgress, type RaptorLectureStep } from "@/lib/raptorEngine";

interface SmartFocusHubProps {
  selectedDate: string;
  initialTodayIST: string;
  nowMinutesIST: number;
  isLocked: boolean;
  isPhone: boolean;
  todayBacklog: BacklogLectureView[];
  overdueBacklog: BacklogLectureView[];
  allBacklog: BacklogLectureView[];
  lectureProgress?: Record<string, RaptorLectureProgress>;
  revisionItems: RevisionItemView[];
  testSyllabusChapters: string[];
  savedTestScore: SavedMiniTestScore | null;
  onToggleBacklog: (lecture: BacklogLectureView) => Promise<void>;
  onBulkCompleteChapter: (lectures: BacklogLectureView[], markDone: boolean) => Promise<void>;
  onToggleRevision: (item: RevisionItemView) => Promise<void>;
  onSaveTestScore: (payload: SavedMiniTestScore) => Promise<void>;
  todayRaptorSteps: RaptorLectureStep[];
  raptorState: RaptorDayState;
  onSaveRaptorState: (nextState: RaptorDayState, toastMsg?: string) => Promise<void>;
  onMarkRaptorLectureDone: (lectureId: string) => Promise<void>;
  inlineView?: "backlog" | "test" | "revision" | "raptor" | null;
  externalSubjectFilter?: string;
  externalSearchQuery?: string;
  onCloseInline?: () => void;
}

type ActiveSheet = null | "backlog" | "test" | "revision" | "raptor";

const TIER_META: Record<
  BacklogTier,
  { label: string; short: string; pillClass: string }
> = {
  bridge: {
    label: "Bridge",
    short: "BRIDGE",
    pillClass: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  },
  foundation: {
    label: "Foundation",
    short: "FOUNDATION",
    pillClass: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
  },
  high_yield: {
    label: "High-Yield",
    short: "HIGH-YIELD",
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  },
  core: {
    label: "Core",
    short: "CORE",
    pillClass: "bg-white/[0.07] text-zinc-300 border-white/[0.14]",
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
}

function formatShortDate(iso?: string): string {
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

function formatMMSS(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SmartFocusHub({
  selectedDate,
  initialTodayIST,
  nowMinutesIST,
  isLocked,
  isPhone,
  todayBacklog,
  overdueBacklog,
  allBacklog,
  lectureProgress,
  revisionItems,
  testSyllabusChapters,
  savedTestScore,
  onToggleBacklog,
  onBulkCompleteChapter,
  onToggleRevision,
  onSaveTestScore,
  todayRaptorSteps,
  raptorState,
  onSaveRaptorState,
  onMarkRaptorLectureDone,
  inlineView = null,
  externalSubjectFilter,
  externalSearchQuery = "",
  onCloseInline,
}: SmartFocusHubProps) {
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const effectiveSheet: ActiveSheet = inlineView ?? activeSheet;
  const [backlogTab, setBacklogTab] = useState<"today" | "vault">(inlineView === "backlog" ? "vault" : "today");
  const [tierFilter, setTierFilter] = useState<"all" | BacklogTier>("all");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [expandedChapterKey, setExpandedChapterKey] = useState<string | null>(null);
  const [dismissedNudgeKey, setDismissedNudgeKey] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyChapterKey, setBusyChapterKey] = useState<string | null>(null);

  // Test sheet state
  const isSunday = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return false;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
  }, [selectedDate]);

  const totalQuestions = isSunday ? 180 : 45;
  const maxMarks = totalQuestions * 4;
  const defaultSeconds = isSunday ? 180 * 60 : 45 * 60;

  const [secondsLeft, setSecondsLeft] = useState(defaultSeconds);
  const [timerRunning, setTimerRunning] = useState(false);
  const [correctStr, setCorrectStr] = useState("");
  const [wrongStr, setWrongStr] = useState("");
  const [savingTest, setSavingTest] = useState(false);

  useEffect(() => {
    setTimerRunning(false);
    setSecondsLeft(defaultSeconds);
    setCorrectStr(savedTestScore ? String(savedTestScore.correct) : "");
    setWrongStr(savedTestScore ? String(savedTestScore.wrong) : "");
  }, [selectedDate, defaultSeconds, savedTestScore]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (inlineView === "backlog") {
      setBacklogTab("vault");
    }
  }, [inlineView]);

  useEffect(() => {
    if (externalSubjectFilter) {
      setSubjectFilter(externalSubjectFilter);
    }
  }, [externalSubjectFilter]);

  // Close sheet on Escape
  useEffect(() => {
    if (!activeSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveSheet(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSheet]);

  const isTodaySelected = selectedDate === initialTodayIST;
  const todayBacklogDone = useMemo(
    () => todayBacklog.filter((l) => l.isCompleted).length,
    [todayBacklog]
  );
  const totalBacklogDone = useMemo(
    () => allBacklog.filter((l) => l.isCompleted).length,
    [allBacklog]
  );
  const overallPct =
    allBacklog.length > 0 ? Math.round((totalBacklogDone / allBacklog.length) * 100) : 0;

  const raptorFlight = useMemo(
    () => computeRaptorFlightTelemetry(todayRaptorSteps, nowMinutesIST, raptorState),
    [todayRaptorSteps, nowMinutesIST, raptorState]
  );

  const revisedCount = useMemo(
    () => revisionItems.filter((r) => r.isRevised).length,
    [revisionItems]
  );

  // Calm Apple Dynamic-Island Time-Aware Nudge (never blocks screen, 1-tap dismiss)
  const activeNudge = useMemo<{
    key: string;
    sheet: ActiveSheet;
    badge: string;
    text: string;
    cta: string;
    accentClass: string;
  } | null>(() => {
    if (!isTodaySelected) return null;
    // 1:50 PM (830) to 2:55 PM (895) IST -> 2:00 PM Exam Clock Window
    if (nowMinutesIST >= 830 && nowMinutesIST <= 895 && !savedTestScore) {
      return {
        key: `test-${selectedDate}`,
        sheet: "test",
        badge: "2:00 PM",
        text: isSunday ? "180Q Full OMR Window Open" : "45Q Mini-NEET Exam Window Open",
        cta: "Start",
        accentClass: "border-indigo-400/35 bg-indigo-500/12 text-indigo-100",
      };
    }
    // 8:30 PM (1230) to 11:30 PM (1410) IST -> Night Recall Window
    if (
      nowMinutesIST >= 1230 &&
      nowMinutesIST <= 1410 &&
      revisionItems.length > 0 &&
      revisedCount < revisionItems.length
    ) {
      return {
        key: `rev-${selectedDate}`,
        sheet: "revision",
        badge: "RECALL",
        text: `${revisionItems.length - revisedCount} chapters due for 20m Night Revision`,
        cta: "Revise",
        accentClass: "border-cyan-400/35 bg-cyan-500/12 text-cyan-100",
      };
    }
    return null;
  }, [
    isTodaySelected,
    nowMinutesIST,
    savedTestScore,
    selectedDate,
    isSunday,
    revisionItems.length,
    revisedCount,
  ]);

  // Lazy-compute 48-chapter Vault only when backlog vault tab is open
  const chapterGroups = useMemo<ChapterGroup[]>(() => {
    if (effectiveSheet !== "backlog" || backlogTab !== "vault") return [];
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
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)
    );
  }, [effectiveSheet, backlogTab, allBacklog]);

  const filteredChapters = useMemo(() => {
    const q = externalSearchQuery.trim().toLowerCase();
    return chapterGroups.filter((g) => {
      if (tierFilter !== "all" && g.tier !== tierFilter) return false;
      if (subjectFilter !== "ALL" && g.subSubject !== subjectFilter) return false;
      if (q) {
        const hit =
          g.chapter.toLowerCase().includes(q) ||
          g.subSubject.toLowerCase().includes(q) ||
          g.lectures.some(
            (l) =>
              l.topic.toLowerCase().includes(q) ||
              l.faculty.toLowerCase().includes(q) ||
              l.chapter.toLowerCase().includes(q)
          );
        if (!hit) return false;
      }
      return true;
    });
  }, [chapterGroups, tierFilter, subjectFilter, externalSearchQuery]);

  const vaultSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const g of chapterGroups) set.add(g.subSubject);
    return ["ALL", ...Array.from(set)];
  }, [chapterGroups]);

  const parsedCorrect = Math.min(totalQuestions, Math.max(0, parseInt(correctStr || "0", 10) || 0));
  const parsedWrong = Math.min(
    totalQuestions - parsedCorrect,
    Math.max(0, parseInt(wrongStr || "0", 10) || 0)
  );
  const parsedSkipped = Math.max(0, totalQuestions - parsedCorrect - parsedWrong);
  const liveScore = parsedCorrect * 4 - parsedWrong;
  const attempted = parsedCorrect + parsedWrong;
  const liveAccuracy = attempted > 0 ? Math.round((parsedCorrect / attempted) * 100) : 0;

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

  const handleSaveTest = async () => {
    if (isLocked || savingTest) return;
    setSavingTest(true);
    try {
      await onSaveTestScore({
        correct: parsedCorrect,
        wrong: parsedWrong,
        skipped: parsedSkipped,
        score: liveScore,
        maxMarks,
        accuracy: liveAccuracy,
        totalQuestions,
      });
      setTimerRunning(false);
      setActiveSheet(null);
    } finally {
      setSavingTest(false);
    }
  };

  return (
    <>
      {!inlineView && (
      <section className="w-full max-w-[860px] mx-auto pt-2 pb-1 space-y-2">
        {/* Gentle Time-Aware Dynamic Island Nudge (only during 2 PM Test or 8:30 PM Recall) */}
        {activeNudge && dismissedNudgeKey !== activeNudge.key && (
          <div
            className={`ios-fade-in rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 ${activeNudge.accentClass}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 font-mono text-[9px] font-bold shrink-0">
                {activeNudge.badge}
              </span>
              <span className="text-[11.5px] font-medium truncate">{activeNudge.text}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveSheet(activeNudge.sheet)}
                className="px-2.5 py-1 rounded-full bg-white text-zinc-950 text-[10.5px] font-semibold active:scale-95 transition"
              >
                {activeNudge.cta}
              </button>
              <button
                type="button"
                onClick={() => setDismissedNudgeKey(activeNudge.key)}
                aria-label="Dismiss reminder"
                className="p-1 rounded-full text-white/60 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 4 Whisper-Clean Liquid Glass Action Pills (Desktop 1-line, Phone 2x2) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {/* Pill 1: Backlog Clear */}
          <button
            type="button"
            onClick={() => {
              setBacklogTab("today");
              setActiveSheet("backlog");
            }}
            className="aurora-glass relative rounded-2xl border border-white/[0.1] hover:border-amber-400/35 px-2.5 py-2.5 flex flex-col items-start justify-between gap-1 text-left transition active:scale-[0.97]"
          >
            {isTodaySelected && overdueBacklog.length > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]" />
            )}
            <div className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="text-[11.5px] font-semibold text-white truncate">Backlog</span>
            </div>
            <div className="w-full flex items-center justify-between gap-1">
              <span className="font-mono text-[10px] text-zinc-400">
                {todayBacklogDone}/{todayBacklog.length} today
              </span>
              <span className="font-mono text-[9.5px] text-amber-300/90">{overallPct}%</span>
            </div>
          </button>

          {/* Pill 2: 2:00 PM Smart Test */}
          <button
            type="button"
            onClick={() => setActiveSheet("test")}
            className={`aurora-glass relative rounded-2xl border px-2.5 py-2.5 flex flex-col items-start justify-between gap-1 text-left transition active:scale-[0.97] ${
              savedTestScore
                ? "border-emerald-400/30 bg-emerald-500/[0.06]"
                : timerRunning
                ? "border-indigo-400/45 bg-indigo-500/[0.09]"
                : "border-white/[0.1] hover:border-indigo-400/35"
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Target
                className={`w-3.5 h-3.5 shrink-0 ${
                  savedTestScore ? "text-emerald-300" : "text-indigo-300"
                }`}
              />
              <span className="text-[11.5px] font-semibold text-white truncate">
                {isSunday ? "180Q OMR" : "2 PM Test"}
              </span>
            </div>
            <span className="font-mono text-[10px] text-zinc-400 truncate w-full">
              {timerRunning
                ? formatMMSS(secondsLeft)
                : savedTestScore
                ? `${savedTestScore.score}/${savedTestScore.maxMarks}`
                : isSunday
                ? "180m · +4/-1"
                : "45Q · 45m"}
            </span>
          </button>

          {/* Pill 3: Daily Revision */}
          <button
            type="button"
            onClick={() => setActiveSheet("revision")}
            className={`aurora-glass relative rounded-2xl border px-2.5 py-2.5 flex flex-col items-start justify-between gap-1 text-left transition active:scale-[0.97] ${
              revisionItems.length > 0 && revisedCount === revisionItems.length
                ? "border-emerald-400/30 bg-emerald-500/[0.06]"
                : "border-white/[0.1] hover:border-cyan-400/35"
            }`}
          >
            <div className="flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span className="text-[11.5px] font-semibold text-white truncate">Revision</span>
            </div>
            <span className="font-mono text-[10px] text-zinc-400 truncate w-full">
              {revisedCount}/{revisionItems.length} R0·R3·R7
            </span>
          </button>

          {/* Pill 4: RAPTOR-3 Engine (Flight Computer + Gemini Pro Boss Gate) */}
          <button
            type="button"
            onClick={() => setActiveSheet("raptor")}
            className={`aurora-glass relative rounded-2xl border px-2.5 py-2.5 flex flex-col items-start justify-between gap-1 text-left transition active:scale-[0.97] ${
              raptorFlight.status === "delayed"
                ? "border-rose-400/40 bg-rose-500/[0.08]"
                : raptorState.xp > 0
                ? "border-orange-400/35 bg-orange-500/[0.07]"
                : "border-white/[0.1] hover:border-orange-400/40"
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Rocket className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span className="text-[11.5px] font-semibold text-white truncate">Raptor-3</span>
            </div>
            <div className="w-full flex items-center justify-between gap-1">
              <span className="font-mono text-[10px] text-zinc-400 truncate">
                {raptorFlight.remainingSteps} left
              </span>
              <span className="font-mono text-[9.5px] text-orange-300/95 shrink-0">
                {raptorState.xp > 0 ? `${raptorState.xp}XP` : "Gate"}
              </span>
            </div>
          </button>
        </div>
      </section>
      )}

      {/* INLINE EDITORIAL MODE OR LAZY-MOUNTED MODAL SHEETS */}
      {effectiveSheet && (
        <div
          className={
            inlineView
              ? "w-full"
              : `ios-fade-in fixed inset-0 z-50 flex ${
                  isPhone
                    ? "items-end justify-center p-0 bg-black/55 backdrop-blur-md"
                    : "items-center justify-center p-4 bg-black/75 backdrop-blur-md"
                }`
          }
          onClick={(e) => {
            if (!inlineView && e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div
            className={
              inlineView
                ? "w-full flex flex-col"
                : `${
                    isPhone
                      ? "ios-sheet-up aurora-phone-glass w-full max-h-[88dvh] rounded-t-[32px] border-t border-x border-white/20"
                      : "aurora-glass w-full max-w-[680px] max-h-[85dvh] rounded-[28px] border border-white/15"
                  } overflow-hidden flex flex-col`
            }
          >
            {!inlineView && isPhone && (
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-white/25" />
              </div>
            )}

            {/* === SHEET 1: BACKLOG CLEAR + 48-CHAPTER VAULT === */}
            {effectiveSheet === "backlog" && (
              <>
                <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Flame className="w-4 h-4 text-amber-300" />
                      <h2 className="text-[15px] font-semibold text-white tracking-tight">
                        Backlog Clear
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.07] font-mono text-[10px] text-amber-300">
                        {totalBacklogDone}/{allBacklog.length} ({overallPct}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Recorded 1.5x · Smart Priority Sprint
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSheet(null)}
                    aria-label="Close"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Apple Segmented Toggle: Today | 48-Ch Vault */}
                <div className="px-4 sm:px-5 pt-3 pb-2 flex items-center justify-between gap-2">
                  <div className="inline-flex p-1 rounded-full bg-white/[0.06] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setBacklogTab("today")}
                      className={`px-3.5 py-1 rounded-full text-[11px] font-semibold transition ${
                        backlogTab === "today"
                          ? "bg-white text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Today ({todayBacklog.length}
                      {isTodaySelected && overdueBacklog.length > 0 ? `+${overdueBacklog.length}` : ""})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBacklogTab("vault")}
                      className={`inline-flex items-center gap-1 px-3.5 py-1 rounded-full text-[11px] font-semibold transition ${
                        backlogTab === "vault"
                          ? "bg-white text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      <span>All 48 Chapters</span>
                    </button>
                  </div>
                </div>

                {backlogTab === "today" ? (
                  <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-5 pt-1 space-y-2">
                    {isTodaySelected && overdueBacklog.length > 0 && (
                      <div className="space-y-1.5 mb-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-rose-300">
                          Carry-Over ({overdueBacklog.length})
                        </p>
                        {overdueBacklog.slice(0, 6).map((lec) => {
                          const isBusy = busyId === lec.id;
                          return (
                            <div
                              key={lec.id}
                              className="rounded-2xl border border-rose-400/25 bg-rose-500/[0.07] px-3 py-2 flex items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-[12px] font-semibold text-white truncate">
                                  {lec.chapter} · L{lec.lecture_no}
                                </p>
                                <p className="text-[10px] font-mono text-zinc-400">
                                  {getSubjectTheme(lec.sub_subject).shortLabel} · missed {formatShortDate(lec.date)}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isLocked || isBusy}
                                onClick={() => handleToggleOne(lec)}
                                className="shrink-0 px-3 py-1 rounded-full bg-white text-zinc-950 text-[11px] font-semibold"
                              >
                                {isBusy ? "..." : "Clear"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {todayBacklog.length === 0 ? (
                      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 text-center">
                        <p className="text-[12px] text-zinc-400">
                          এই তারিখে কোনো Auto-Scheduled ব্যাকলগ নেই। All 48 Chapters ট্যাব থেকে যেকোনো চ্যাপ্টার ক্লিয়ার করো।
                        </p>
                      </div>
                    ) : (
                      todayBacklog.map((lec) => {
                        const tier: BacklogTier =
                          lec.priority_tier && lec.priority_tier !== "live"
                            ? lec.priority_tier
                            : "core";
                        const isBusy = busyId === lec.id;
                        return (
                          <div
                            key={lec.id}
                            className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-3 ${
                              lec.isCompleted
                                ? "bg-emerald-500/[0.08] border-emerald-400/25"
                                : tier === "bridge"
                                ? "bg-amber-500/[0.06] border-amber-400/25"
                                : "bg-white/[0.04] border-white/[0.08]"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[8.5px] font-mono font-semibold ${TIER_META[tier].pillClass}`}
                                >
                                  {TIER_META[tier].short}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[9.5px] font-mono text-zinc-200">
                                  {getSubjectTheme(lec.sub_subject).shortLabel}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-400">
                                  <Clock className="w-2.5 h-2.5" />
                                  {lec.start_24}
                                </span>
                              </div>
                              <p
                                className={`text-[12.5px] font-semibold truncate ${
                                  lec.isCompleted ? "text-emerald-200 line-through opacity-80" : "text-white"
                                }`}
                              >
                                {lec.chapter} · L{lec.lecture_no}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate mt-0.5">{lec.topic}</p>
                            </div>
                            <button
                              type="button"
                              disabled={isLocked || isBusy}
                              onClick={() => handleToggleOne(lec)}
                              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold transition ${
                                isLocked
                                  ? "bg-white/[0.04] text-zinc-500 cursor-not-allowed"
                                  : lec.isCompleted
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                                  : "bg-white text-zinc-950 hover:bg-zinc-200"
                              }`}
                            >
                              {isLocked ? <Lock className="w-3 h-3" /> : <Check className="w-3.5 h-3.5" />}
                              <span>{isBusy ? "..." : lec.isCompleted ? "Cleared" : "Clear"}</span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <>
                    <div className="px-4 sm:px-5 pb-2 space-y-2 border-b border-white/[0.06]">
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={() => setTierFilter("all")}
                          className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap ${
                            tierFilter === "all" ? "bg-white text-zinc-950" : "bg-white/[0.06] text-zinc-400"
                          }`}
                        >
                          All ({chapterGroups.length})
                        </button>
                        {TIER_ORDER.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTierFilter(t)}
                            className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap ${
                              tierFilter === t ? "bg-white text-zinc-950" : "bg-white/[0.06] text-zinc-400"
                            }`}
                          >
                            {TIER_META[t].label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {vaultSubjects.map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => setSubjectFilter(sub)}
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono whitespace-nowrap ${
                              subjectFilter === sub
                                ? "bg-indigo-500/25 text-indigo-200 border border-indigo-400/35"
                                : "bg-white/[0.04] text-zinc-400 border border-white/[0.06]"
                            }`}
                          >
                            {sub === "ALL" ? "All" : getSubjectTheme(sub).shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-2">
                      {filteredChapters.map((group) => {
                        const isExpanded = expandedChapterKey === group.key;
                        const allDone = group.doneCount === group.lectures.length;
                        const isChapBusy = busyChapterKey === group.key;
                        return (
                          <div
                            key={group.key}
                            className={`rounded-2xl border overflow-hidden ${
                              allDone
                                ? "bg-emerald-500/[0.07] border-emerald-400/25"
                                : group.tier === "bridge"
                                ? "bg-amber-500/[0.06] border-amber-400/25"
                                : "bg-white/[0.03] border-white/[0.08]"
                            }`}
                          >
                            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedChapterKey(isExpanded ? null : group.key)}
                                className="min-w-0 flex-1 text-left flex items-start gap-2"
                              >
                                <span className="mt-0.5 text-zinc-400 shrink-0">
                                  {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 mb-0.5">
                                    <span className={`px-1.5 py-0.5 rounded border text-[8.5px] font-mono font-semibold ${TIER_META[group.tier].pillClass}`}>
                                      {TIER_META[group.tier].short}
                                    </span>
                                    <span className="text-[10px] font-mono text-zinc-400">
                                      {group.doneCount}/{group.lectures.length}
                                    </span>
                                  </div>
                                  <p className={`text-[12.5px] font-semibold truncate ${allDone ? "text-emerald-200 line-through opacity-80" : "text-white"}`}>
                                    {group.chapter}
                                  </p>
                                </div>
                              </button>
                              <button
                                type="button"
                                disabled={isLocked || isChapBusy}
                                onClick={() => handleBulkChapter(group)}
                                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10.5px] font-semibold ${
                                  isLocked
                                    ? "bg-white/[0.04] text-zinc-500 cursor-not-allowed"
                                    : allDone
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                                    : "bg-white/[0.1] hover:bg-white/[0.18] text-white border border-white/15"
                                }`}
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>{isChapBusy ? "..." : allDone ? "Done" : "Mark All"}</span>
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#E6E4DC] bg-white space-y-2.5 yt-fade-up">
                                <div className="grid grid-cols-3 gap-2.5 text-center">
                                  <div className="p-2 rounded-lg bg-[#FAF9F6] border border-[#E6E4DC]">
                                    <div className="text-[10px] text-[#5A5D54] uppercase font-semibold">Total</div>
                                    <div className="text-xs sm:text-sm font-bold text-[#18181B]">{group.lectures.length} Lecs</div>
                                  </div>
                                  <div className="p-2 rounded-lg bg-[#EEF1E6]">
                                    <div className="text-[10px] text-[#4A5D23] uppercase font-semibold">Completed</div>
                                    <div className="text-xs sm:text-sm font-bold text-[#2C3618]">{group.doneCount} Lecs</div>
                                  </div>
                                  <div className={`p-2 rounded-lg ${group.lectures.length - group.doneCount > 0 ? "bg-[#FDF2F2]" : "bg-[#EEF1E6]"}`}>
                                    <div className={`text-[10px] uppercase font-semibold ${group.lectures.length - group.doneCount > 0 ? "text-[#CC1D24]" : "text-[#4A5D23]"}`}>Remaining</div>
                                    <div className={`text-xs sm:text-sm font-bold ${group.lectures.length - group.doneCount > 0 ? "text-[#CC1D24]" : "text-[#2C3618]"}`}>{Math.max(0, group.lectures.length - group.doneCount)} Lecs</div>
                                  </div>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-[#F2F1EC] overflow-hidden">
                                  <div className="h-full bg-[#4A5D23] transition-all duration-300" style={{ width: `${group.lectures.length > 0 ? Math.round((group.doneCount / group.lectures.length) * 100) : 0}%` }} />
                                </div>
                                {group.lectures.map((lec) => {
                                  const isBusy = busyId === lec.id;
                                  return (
                                    <div
                                      key={lec.id}
                                      className="rounded-xl bg-black/25 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
                                    >
                                      <p className={`text-[11.5px] truncate flex-1 ${lec.isCompleted ? "text-emerald-300 line-through opacity-80" : "text-zinc-100"}`}>
                                        L{lec.lecture_no} · {lec.topic}
                                      {lectureProgress?.[lec.id] && !lec.isCompleted && (
                                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-[#CC1D24]/10 text-[#CC1D24] font-mono text-[9.5px] font-bold">
                                          ● {lectureProgress[lec.id].progressPct}% LIVE
                                        </span>
                                      )}
                                      </p>
                                      <button
                                        type="button"
                                        disabled={isLocked || isBusy}
                                        onClick={() => handleToggleOne(lec)}
                                        className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                                          isLocked
                                            ? "bg-white/[0.04] text-zinc-500"
                                            : lec.isCompleted
                                            ? "bg-emerald-500/20 text-emerald-300"
                                            : "bg-white text-zinc-950"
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
                  </>
                )}
              </>
            )}

            {/* === SHEET 2: 2:00 PM SMART MINI-NEET TEST === */}
            {effectiveSheet === "test" && (
              <>
                <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-indigo-300" />
                      <h2 className="text-[15px] font-semibold text-white">
                        {isSunday ? "2:00 PM · 180Q Full OMR Test" : "2:00 PM · 45Q Smart Mini-NEET"}
                      </h2>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {isSunday ? "180 Questions · 180 min · +4 / -1" : "15 Phy + 15 Chem + 15 Bio · 45 min · +4 / -1"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSheet(null)}
                    aria-label="Close"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
                  {testSyllabusChapters.length > 0 && (
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">
                        Today&apos;s Test Focus Chapters
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {testSyllabusChapters.slice(0, 6).map((ch) => (
                          <span
                            key={ch}
                            className="px-2.5 py-1 rounded-xl bg-white/[0.05] border border-white/[0.08] text-[11px] text-zinc-200 truncate max-w-[220px]"
                          >
                            {ch}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl bg-black/35 border border-white/[0.09] px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Clock className="w-5 h-5 text-indigo-300" />
                      <span className="font-mono text-2xl font-bold tracking-wider text-white">
                        {formatMMSS(secondsLeft)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTimerRunning((r) => !r)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-zinc-950 text-[12px] font-semibold hover:bg-zinc-200 active:scale-95 transition"
                      >
                        {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{timerRunning ? "Pause" : "Start"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setSecondsLeft(defaultSeconds);
                        }}
                        aria-label="Reset timer"
                        className="p-2 rounded-full bg-white/[0.08] text-zinc-300"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="rounded-2xl bg-white/[0.04] border border-white/[0.09] px-3 py-2.5">
                      <span className="block text-[10px] font-mono text-emerald-300 mb-1">RIGHT (+4)</span>
                      <input
                        type="number"
                        min={0}
                        max={totalQuestions}
                        disabled={isLocked}
                        value={correctStr}
                        onChange={(e) => setCorrectStr(e.target.value)}
                        placeholder="0"
                        className="w-full bg-transparent font-mono text-base font-bold text-white outline-none"
                      />
                    </label>
                    <label className="rounded-2xl bg-white/[0.04] border border-white/[0.09] px-3 py-2.5">
                      <span className="block text-[10px] font-mono text-rose-300 mb-1">WRONG (-1)</span>
                      <input
                        type="number"
                        min={0}
                        max={totalQuestions}
                        disabled={isLocked}
                        value={wrongStr}
                        onChange={(e) => setWrongStr(e.target.value)}
                        placeholder="0"
                        className="w-full bg-transparent font-mono text-base font-bold text-white outline-none"
                      />
                    </label>
                    <div className="rounded-2xl bg-white/[0.04] border border-white/[0.09] px-3 py-2.5 flex flex-col justify-between">
                      <span className="text-[10px] font-mono text-zinc-400">SCORE</span>
                      <span className="font-mono text-base font-bold text-white">
                        {liveScore}/{maxMarks}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Skipped: {parsedSkipped} · Accuracy: {liveAccuracy}%
                    </span>
                    <button
                      type="button"
                      disabled={isLocked || savingTest}
                      onClick={handleSaveTest}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12px] font-semibold transition ${
                        isLocked
                          ? "bg-white/[0.05] text-zinc-500 cursor-not-allowed"
                          : "bg-white text-zinc-950 hover:bg-zinc-200 active:scale-95"
                      }`}
                    >
                      {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Check className="w-4 h-4" />}
                      <span>{savingTest ? "Saving..." : "Save Score"}</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* === SHEET 3: DAILY ACTIVE REVISION (R0 · R3 · R7) === */}
            {effectiveSheet === "revision" && (
              <>
                <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-cyan-300" />
                      <h2 className="text-[15px] font-semibold text-white">
                        Daily Active Revision
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.07] font-mono text-[10px] text-cyan-300">
                        {revisedCount}/{revisionItems.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      R0 (আজকের রাত) · R3 (৩ দিন আগে) · R7 (৭ দিন আগে)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSheet(null)}
                    aria-label="Close"
                    className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 sm:p-5 overflow-y-auto space-y-2">
                  {revisionItems.length === 0 ? (
                    <p className="text-[12px] text-zinc-400 text-center py-4">
                      এই তারিখে কোনো রিভিশন আইটেম নেই।
                    </p>
                  ) : (
                    revisionItems.map((item) => {
                      const isBusy = busyId === item.id;
                      const tagStyle =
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
                          className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition active:scale-[0.98] ${
                            item.isRevised
                              ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-200"
                              : isLocked
                              ? "bg-white/[0.03] border-white/[0.06] text-zinc-500 cursor-not-allowed"
                              : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.09] text-white"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono font-bold shrink-0 ${tagStyle}`}>
                              {item.tag}
                            </span>
                            <div className="min-w-0">
                              <p className={`text-[12.5px] font-semibold truncate ${item.isRevised ? "line-through opacity-80" : ""}`}>
                                {item.chapter}
                              </p>
                              <p className="text-[10px] font-mono text-zinc-400">
                                {getSubjectTheme(item.sub_subject).shortLabel}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 w-6 h-6 rounded-full border flex items-center justify-center ${
                              item.isRevised
                                ? "bg-emerald-500/25 border-emerald-400/40 text-emerald-300"
                                : "border-white/15 text-transparent"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {/* === SHEET 4: RAPTOR-3 LOCK-IN & NEET BOSS GATE ENGINE === */}
            {effectiveSheet === "raptor" && (
              <Raptor3EngineSheet
                selectedDate={selectedDate}
                nowMinutesIST={nowMinutesIST}
                isLocked={isLocked}
                todaySteps={todayRaptorSteps}
                raptorState={raptorState}
                onSaveRaptorState={onSaveRaptorState}
                onMarkLectureDone={onMarkRaptorLectureDone}
                onClose={() => (onCloseInline ? onCloseInline() : setActiveSheet(null))}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
