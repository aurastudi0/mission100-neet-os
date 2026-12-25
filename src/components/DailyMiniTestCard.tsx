"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Target,
} from "lucide-react";

export interface SavedMiniTestScore {
  correct: number;
  wrong: number;
  skipped: number;
  score: number;
  maxMarks: number;
  accuracy: number;
  totalQuestions: number;
}

interface DailyMiniTestCardProps {
  selectedDate: string;
  isLocked: boolean;
  syllabusChapters: string[];
  savedScore: SavedMiniTestScore | null;
  onSaveScore: (payload: SavedMiniTestScore) => Promise<void>;
}

function formatMMSS(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function DailyMiniTestCard({
  selectedDate,
  isLocked,
  syllabusChapters,
  savedScore,
  onSaveScore,
}: DailyMiniTestCardProps) {
  const isSunday = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return false;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
  }, [selectedDate]);

  const totalQuestions = isSunday ? 180 : 45;
  const maxMarks = totalQuestions * 4;
  const defaultSeconds = isSunday ? 180 * 60 : 45 * 60;

  const [expanded, setExpanded] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [correctStr, setCorrectStr] = useState("");
  const [wrongStr, setWrongStr] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset timer & inputs cleanly when date changes
  useEffect(() => {
    setRunning(false);
    setSecondsLeft(defaultSeconds);
    setCorrectStr(savedScore ? String(savedScore.correct) : "");
    setWrongStr(savedScore ? String(savedScore.wrong) : "");
  }, [selectedDate, defaultSeconds, savedScore]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const parsedCorrect = Math.min(totalQuestions, Math.max(0, parseInt(correctStr || "0", 10) || 0));
  const parsedWrong = Math.min(
    totalQuestions - parsedCorrect,
    Math.max(0, parseInt(wrongStr || "0", 10) || 0)
  );
  const parsedSkipped = Math.max(0, totalQuestions - parsedCorrect - parsedWrong);
  const liveScore = parsedCorrect * 4 - parsedWrong;
  const attempted = parsedCorrect + parsedWrong;
  const liveAccuracy = attempted > 0 ? Math.round((parsedCorrect / attempted) * 100) : 0;

  const handleSave = async () => {
    if (isLocked || saving) return;
    setSaving(true);
    try {
      await onSaveScore({
        correct: parsedCorrect,
        wrong: parsedWrong,
        skipped: parsedSkipped,
        score: liveScore,
        maxMarks,
        accuracy: liveAccuracy,
        totalQuestions,
      });
      setRunning(false);
      setExpanded(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="w-full max-w-[860px] mx-auto pt-1 pb-1">
      <div
        className={`aurora-glass rounded-[24px] border transition-all ${
          savedScore
            ? "border-emerald-400/25 bg-emerald-500/[0.05]"
            : "border-white/[0.09]"
        } px-3.5 py-3`}
      >
        {/* Compact Apple Header Row */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-w-0 flex-1 flex items-center gap-2.5 text-left"
          >
            <span
              className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${
                savedScore
                  ? "bg-emerald-500/20 border-emerald-400/30 text-emerald-300"
                  : "bg-indigo-500/15 border-indigo-400/25 text-indigo-300"
              }`}
            >
              <Target className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-[12.5px] font-semibold text-white tracking-tight">
                  {isSunday ? "2:00 PM · 180Q Full OMR Test" : "2:00 PM · 45Q Smart Mini-NEET"}
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[10px] font-mono text-zinc-300">
                  {savedScore
                    ? `${savedScore.score}/${savedScore.maxMarks} (${savedScore.accuracy}%)`
                    : isSunday
                    ? "180m · +4/-1"
                    : "45m · 15P+15C+15B"}
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-400 truncate mt-0.5">
                {savedScore
                  ? `✓ ${savedScore.correct} Right · ${savedScore.wrong} Wrong · ${savedScore.skipped} Skip`
                  : "NEET Biological Exam Clock · Tap to start timer & log score"}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label="Toggle Daily Mini Test"
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-medium text-zinc-200 transition active:scale-95"
          >
            <span>{expanded ? "Hide" : savedScore ? "Edit" : "Start"}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Expanded Timer + Syllabus + +4/-1 Score Logger */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-3">
            {/* Auto Syllabus Chips */}
            {syllabusChapters.length > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">
                  Today&apos;s Test Focus Chapters
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {syllabusChapters.slice(0, 6).map((ch) => (
                    <span
                      key={ch}
                      className="px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-[10.5px] text-zinc-300 truncate max-w-[200px]"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Live Countdown Clock */}
            <div className="rounded-2xl bg-black/30 border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-300" />
                <span className="font-mono text-lg font-bold tracking-wider text-white">
                  {formatMMSS(secondsLeft)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white text-zinc-950 text-[11px] font-semibold hover:bg-zinc-200 transition active:scale-95"
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{running ? "Pause" : "Run"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(defaultSeconds);
                  }}
                  aria-label="Reset timer"
                  className="p-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-300 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* +4 / -1 Score Entry */}
            <div className="grid grid-cols-3 gap-2">
              <label className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2">
                <span className="block text-[9.5px] font-mono text-emerald-300 mb-1">
                  RIGHT (+4)
                </span>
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

              <label className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2">
                <span className="block text-[9.5px] font-mono text-rose-300 mb-1">
                  WRONG (-1)
                </span>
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

              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 flex flex-col justify-between">
                <span className="text-[9.5px] font-mono text-zinc-400">SCORE</span>
                <span className="font-mono text-sm font-bold text-white">
                  {liveScore}/{maxMarks}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono text-zinc-400">
                Skipped: {parsedSkipped} · Accuracy: {liveAccuracy}%
              </span>
              <button
                type="button"
                disabled={isLocked || saving}
                onClick={handleSave}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition active:scale-95 ${
                  isLocked
                    ? "bg-white/[0.05] text-zinc-500 cursor-not-allowed"
                    : "bg-white text-zinc-950 hover:bg-zinc-200"
                }`}
              >
                {isLocked ? <Lock className="w-3 h-3" /> : <Check className="w-3.5 h-3.5" />}
                <span>{saving ? "Saving..." : "Save Score"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
