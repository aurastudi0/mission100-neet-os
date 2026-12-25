"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Lock,
  RotateCcw,
  Target,
  X,
  Zap,
} from "lucide-react";
import { getSubjectTheme } from "@/components/SubjectArtwork";
import type { RevisionItemView } from "@/components/BacklogClearSection";
import type { SavedMiniTestScore } from "@/components/DailyMiniTestCard";
import type { ThermalTheme } from "@/lib/thermalHeat";

export interface QuickCheckInLecture {
  id: string;
  sub_subject: string;
  chapter: string;
  lecture_no: string;
  effectiveStart: string;
  isCompleted: boolean;
  is_backlog?: boolean;
}

interface QuickCheckInModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
  isLocked: boolean;
  isPhone: boolean;
  streakCount: number;
  progressPct: number;
  completedTotal: number;
  totalTasksCount: number;
  thermal: ThermalTheme;
  lectures: QuickCheckInLecture[];
  revisionItems: RevisionItemView[];
  savedTestScore: SavedMiniTestScore | null;
  activeWorkout: "Run" | "Gym" | "Walking" | null;
  onToggleLecture: (lectureId: string) => Promise<void>;
  onMarkAllPendingBatch: () => Promise<void>;
  onToggleRevision: (item: RevisionItemView) => Promise<void>;
  onSaveTestScore: (payload: SavedMiniTestScore) => Promise<void>;
  onQuickWorkout: (activity: "Run" | "Gym" | "Walking") => Promise<void>;
}

const WORKOUT_OPTIONS: Array<{
  type: "Run" | "Gym" | "Walking";
  label: string;
}> = [
  { type: "Run", label: "Run" },
  { type: "Gym", label: "Gym" },
  { type: "Walking", label: "Walk" },
];

export function QuickCheckInModal({
  open,
  onClose,
  selectedDate,
  isLocked,
  isPhone,
  streakCount,
  progressPct,
  completedTotal,
  totalTasksCount,
  thermal,
  lectures,
  revisionItems,
  savedTestScore,
  activeWorkout,
  onToggleLecture,
  onMarkAllPendingBatch,
  onToggleRevision,
  onSaveTestScore,
  onQuickWorkout,
}: QuickCheckInModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [savingWorkout, setSavingWorkout] = useState<string | null>(null);
  const [correctStr, setCorrectStr] = useState("");
  const [wrongStr, setWrongStr] = useState("");
  const [savingTest, setSavingTest] = useState(false);

  const isSunday = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return false;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
  }, [selectedDate]);

  const totalQuestions = isSunday ? 180 : 45;
  const maxMarks = totalQuestions * 4;

  useEffect(() => {
    setCorrectStr(savedTestScore ? String(savedTestScore.correct) : "");
    setWrongStr(savedTestScore ? String(savedTestScore.wrong) : "");
  }, [savedTestScore, selectedDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const pendingBatchCount = useMemo(
    () => lectures.filter((l) => !l.is_backlog && !l.isCompleted).length,
    [lectures]
  );

  const revisedCount = useMemo(
    () => revisionItems.filter((r) => r.isRevised).length,
    [revisionItems]
  );

  if (!open) return null;

  const parsedCorrect = Math.min(totalQuestions, Math.max(0, parseInt(correctStr || "0", 10) || 0));
  const parsedWrong = Math.min(
    totalQuestions - parsedCorrect,
    Math.max(0, parseInt(wrongStr || "0", 10) || 0)
  );
  const parsedSkipped = Math.max(0, totalQuestions - parsedCorrect - parsedWrong);
  const liveScore = parsedCorrect * 4 - parsedWrong;
  const attempted = parsedCorrect + parsedWrong;
  const liveAccuracy = attempted > 0 ? Math.round((parsedCorrect / attempted) * 100) : 0;

  const handleToggleLec = async (id: string) => {
    if (isLocked || busyId) return;
    setBusyId(id);
    try {
      await onToggleLecture(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    if (isLocked || markingAll || pendingBatchCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllPendingBatch();
    } finally {
      setMarkingAll(false);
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

  const handleSaveScore = async () => {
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
    } finally {
      setSavingTest(false);
    }
  };

  const handleWorkoutClick = async (activity: "Run" | "Gym" | "Walking") => {
    if (isLocked || savingWorkout) return;
    setSavingWorkout(activity);
    try {
      await onQuickWorkout(activity);
    } finally {
      setSavingWorkout(null);
    }
  };

  return (
    <div
      className={`ios-fade-in fixed inset-0 z-[60] flex ${
        isPhone
          ? "items-end justify-center p-0 bg-black/60 backdrop-blur-md"
          : "items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="5-Minute Daily Check-In"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${
          isPhone
            ? "ios-sheet-up aurora-phone-glass w-full max-h-[88dvh] rounded-t-[32px] border-t border-x border-white/20"
            : "ios-tab-pop aurora-glass w-full max-w-[540px] max-h-[86dvh] rounded-[30px] border border-white/15"
        } overflow-hidden flex flex-col shadow-[0_32px_90px_rgba(0,0,0,0.82)]`}
      >
        {isPhone && (
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-10 h-1 rounded-full bg-white/25" />
          </div>
        )}

        {/* Header with Thermal Streak Status */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-white">
                5-Min Daily Check-In
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold tabular-nums transition-all duration-300 ${thermal.badgeClass}`}
              >
                <Flame className={`w-3 h-3 ${thermal.iconClass}`} />
                <span>{streakCount}d</span>
                <span className="opacity-80">· {thermal.shortLabel}</span>
              </span>
            </div>
            <p className="text-[11px] text-white/50 mt-0.5 tabular-nums">
              {completedTotal}/{totalTasksCount} done ({progressPct}%) · {thermal.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close check-in"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300 shrink-0 active:scale-90 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thermal Progress Bar */}
        <div className="h-[3px] w-full bg-white/[0.06] overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${thermal.barClass}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Scrollable 4-Pillar One-Screen Tracker */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. Today's Lectures & Backlog */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-wider text-zinc-400">
                1 · Today&apos;s Classes &amp; Backlog
              </span>
              {!isLocked && pendingBatchCount > 1 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-white transition active:scale-95"
                >
                  <CheckCheck className="w-3 h-3 text-emerald-300" />
                  <span>{markingAll ? "Saving..." : `Mark All Batch (${pendingBatchCount})`}</span>
                </button>
              )}
            </div>

            {lectures.length === 0 ? (
              <p className="text-[11.5px] text-zinc-400 rounded-2xl bg-white/[0.03] border border-white/[0.07] px-3 py-2.5">
                আজকের তালিকায় কোনো লেকচার নেই।
              </p>
            ) : (
              <div className="space-y-1.5">
                {lectures.map((lec) => {
                  const isBusy = busyId === lec.id;
                  return (
                    <button
                      key={lec.id}
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => handleToggleLec(lec.id)}
                      className={`w-full rounded-2xl border px-3 py-2 flex items-center justify-between gap-2.5 text-left transition active:scale-[0.985] ${
                        lec.isCompleted
                          ? "bg-emerald-500/[0.09] border-emerald-400/25"
                          : "bg-white/[0.035] border-white/[0.08] hover:border-white/[0.16]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[9px] font-mono text-zinc-200">
                            {getSubjectTheme(lec.sub_subject).shortLabel}
                          </span>
                          {lec.is_backlog && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[8.5px] font-mono text-amber-300">
                              BACKLOG
                            </span>
                          )}
                          <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono text-zinc-400">
                            <Clock className="w-2.5 h-2.5" />
                            {lec.effectiveStart}
                          </span>
                        </div>
                        <p
                          className={`text-[12px] font-medium truncate ${
                            lec.isCompleted ? "text-emerald-200 line-through opacity-80" : "text-white"
                          }`}
                        >
                          {lec.chapter} · L{lec.lecture_no}
                        </p>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition ${
                          lec.isCompleted
                            ? "bg-emerald-400 border-emerald-300 text-zinc-950"
                            : "border-white/25 text-transparent"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. 2:00 PM Test Quick Logger */}
          <div className="rounded-2xl border border-white/[0.09] bg-white/[0.03] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Target
                  className={`w-3.5 h-3.5 ${
                    savedTestScore ? "text-emerald-300" : "text-indigo-300"
                  }`}
                />
                <span className="text-[11.5px] font-semibold text-white">
                  2 · {isSunday ? "2:00 PM · 180Q Full OMR" : "2:00 PM · 45Q Mini-NEET"}
                </span>
              </div>
              {savedTestScore && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 font-mono text-[10px] text-emerald-300 tabular-nums">
                  ✓ {savedTestScore.score}/{savedTestScore.maxMarks} ({savedTestScore.accuracy}%)
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 items-center">
              <label className="rounded-xl bg-black/30 border border-white/[0.08] px-2.5 py-1.5">
                <span className="block text-[9px] font-mono text-emerald-300">RIGHT (+4)</span>
                <input
                  type="number"
                  min={0}
                  max={totalQuestions}
                  disabled={isLocked}
                  value={correctStr}
                  onChange={(e) => setCorrectStr(e.target.value)}
                  placeholder="0"
                  className="w-full bg-transparent font-mono text-sm font-bold text-white outline-none"
                />
              </label>

              <label className="rounded-xl bg-black/30 border border-white/[0.08] px-2.5 py-1.5">
                <span className="block text-[9px] font-mono text-rose-300">WRONG (-1)</span>
                <input
                  type="number"
                  min={0}
                  max={totalQuestions}
                  disabled={isLocked}
                  value={wrongStr}
                  onChange={(e) => setWrongStr(e.target.value)}
                  placeholder="0"
                  className="w-full bg-transparent font-mono text-sm font-bold text-white outline-none"
                />
              </label>

              <button
                type="button"
                disabled={isLocked || savingTest}
                onClick={handleSaveScore}
                className={`h-full rounded-xl px-3 py-2 text-[11px] font-semibold flex flex-col items-center justify-center transition active:scale-95 ${
                  isLocked
                    ? "bg-white/[0.05] text-zinc-500 cursor-not-allowed"
                    : "bg-white text-zinc-950 hover:bg-zinc-200"
                }`}
              >
                <span className="font-mono text-[10px] opacity-75">
                  {liveScore}/{maxMarks}
                </span>
                <span>{savingTest ? "Saving..." : savedTestScore ? "Update" : "Save"}</span>
              </button>
            </div>
          </div>

          {/* 3. R0 · R3 · R7 Revision Chips */}
          {revisionItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-zinc-400">
                  <RotateCcw className="w-3 h-3 text-cyan-300" />
                  3 · R0 · R3 · R7 Revision ({revisedCount}/{revisionItems.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {revisionItems.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => handleToggleRev(item)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition active:scale-95 ${
                        item.isRevised
                          ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                          : "bg-white/[0.04] border-white/[0.09] text-zinc-200 hover:border-cyan-400/35"
                      }`}
                    >
                      <span className="font-mono text-[9.5px] text-cyan-300">{item.tag}</span>
                      <span className="max-w-[150px] truncate">{item.chapter}</span>
                      {item.isRevised && <Check className="w-3 h-3 text-emerald-300 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. 1-Tap Daily Fitness */}
          <div className="space-y-2">
            <span className="text-[10.5px] font-mono uppercase tracking-wider text-zinc-400">
              4 · Daily Fitness (1-Tap)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {WORKOUT_OPTIONS.map((opt) => {
                const selected = activeWorkout === opt.type;
                const isSaving = savingWorkout === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    disabled={isLocked || Boolean(savingWorkout)}
                    onClick={() => handleWorkoutClick(opt.type)}
                    className={`rounded-2xl border px-3 py-2.5 flex items-center justify-center gap-1.5 text-[12px] font-semibold transition active:scale-95 ${
                      selected
                        ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
                        : "bg-white/[0.04] border-white/[0.09] text-zinc-200 hover:border-white/20"
                    }`}
                  >
                    {opt.type === "Gym" ? (
                      <Dumbbell className="w-3.5 h-3.5" />
                    ) : opt.type === "Run" ? (
                      <Zap className="w-3.5 h-3.5" />
                    ) : (
                      <Footprints className="w-3.5 h-3.5" />
                    )}
                    <span>{isSaving ? "..." : opt.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-between gap-2 bg-black/20">
          <span className="text-[10.5px] text-white/45">
            {isLocked ? (
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Today-Only IST Lock
              </span>
            ) : thermal.isAllDone ? (
              "🔥 Deep Hot! আজকের সব কাজ কমপ্লিট"
            ) : (
              "পরের রিমাইন্ডার ২ ঘণ্টা পর"
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full bg-white text-zinc-950 text-[11.5px] font-semibold hover:bg-zinc-200 active:scale-95 transition"
          >
            Done for now
          </button>
        </div>
      </div>
    </div>
  );
}
