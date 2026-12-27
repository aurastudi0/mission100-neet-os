"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Flame,
  Gauge,
  Lock,
  Rocket,
  ShieldAlert,
  Sparkles,
  Trophy,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { DppAnalyzerCard } from "@/components/DppAnalyzerCard";
import {
  buildGeminiProNeetPrompt,
  computeRaptorFlightTelemetry,
  createStarterQuizPack,
  parseRaptorQuizPayload,
  type RaptorDayState,
  type RaptorGateRecord,
  type RaptorLectureStep,
  type RaptorQuizPack,
} from "@/lib/raptorEngine";

interface Raptor3EngineSheetProps {
  selectedDate: string;
  nowMinutesIST: number;
  isLocked: boolean;
  todaySteps: RaptorLectureStep[];
  raptorState: RaptorDayState;
  onSaveRaptorState: (nextState: RaptorDayState, toastMsg?: string) => Promise<void>;
  onMarkLectureDone?: (lectureId: string) => Promise<void>;
  onClose: () => void;
}

type RaptorTab = "flight" | "gate" | "log";

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function Raptor3EngineSheet({
  selectedDate,
  nowMinutesIST,
  isLocked,
  todaySteps,
  raptorState,
  onSaveRaptorState,
  onMarkLectureDone,
  onClose,
}: Raptor3EngineSheetProps) {
  const [tab, setTab] = useState<RaptorTab>("flight");
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [questionCount, setQuestionCount] = useState<number>(5);

  // Import & quiz state
  const [pasteBoxOpen, setPasteBoxOpen] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>("");
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);
  const [activePack, setActivePack] = useState<RaptorQuizPack | null>(null);
  const [qIndex, setQIndex] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, number>>({});
  const [finishedRecord, setFinishedRecord] = useState<RaptorGateRecord | null>(null);
  const [savingGate, setSavingGate] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flight = useMemo(
    () => computeRaptorFlightTelemetry(todaySteps, nowMinutesIST, raptorState),
    [todaySteps, nowMinutesIST, raptorState]
  );

  const activeStep = useMemo<RaptorLectureStep | null>(() => {
    if (selectedStepId) {
      const found = todaySteps.find((s) => s.id === selectedStepId);
      if (found) return found;
    }
    return flight.nextStep ?? todaySteps[0] ?? null;
  }, [selectedStepId, todaySteps, flight.nextStep]);

  const targetChapter =
    activeStep?.chapter || raptorState.telemetry.activeChapter || "NEET Current Chapter";
  const targetTopic = activeStep?.topic || targetChapter;
  const targetSubject = activeStep?.sub_subject || "NEET";

  const statusTone = useMemo(() => {
    if (flight.status === "ahead") {
      return "border-emerald-400/35 bg-emerald-500/12 text-emerald-200";
    }
    if (flight.status === "delayed") {
      return "border-rose-400/40 bg-rose-500/14 text-rose-200";
    }
    if (flight.status === "tight") {
      return "border-amber-400/35 bg-amber-500/12 text-amber-200";
    }
    return "border-cyan-400/35 bg-cyan-500/12 text-cyan-200";
  }, [flight.status]);

  async function handleLaunchGeminiPro(stepOverride?: RaptorLectureStep) {
    const ch = stepOverride?.chapter || targetChapter;
    const tp = stepOverride?.topic || targetTopic;
    const sub = stepOverride?.sub_subject || targetSubject;
    const prompt = buildGeminiProNeetPrompt({
      chapter: ch,
      topic: tp,
      subject: sub,
      questionCount,
    });

    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedBanner(
        `NTA NEET প্রম্পট কপি হয়েছে (${ch}) — Gemini Pro খুলে Ctrl+V + Enter চাপো!`
      );
    } catch {
      setCopiedBanner("Gemini Pro ওপেন হচ্ছে — প্রম্পট ম্যানুয়ালি কপি করে ব্যবহার করো।");
    }

    if (stepOverride) {
      setSelectedStepId(stepOverride.id);
    }
    setTab("gate");
    window.open("https://gemini.google.com/app", "_blank", "noopener,noreferrer");
  }

  function startQuizPack(pack: RaptorQuizPack) {
    setActivePack(pack);
    setQIndex(0);
    setSelectedChoice(null);
    setAnswersMap({});
    setFinishedRecord(null);
    setImportError(null);
    setPasteBoxOpen(false);
    setTab("gate");
  }

  async function handleOneClickClipboardImport() {
    setImportError(null);
    try {
      const clip = await navigator.clipboard.readText();
      const res = parseRaptorQuizPayload(clip, {
        chapter: targetChapter,
        topic: targetTopic,
        subject: targetSubject,
        source: "clipboard",
      });
      if (!res.ok) {
        setImportError(res.error);
        setPasteBoxOpen(true);
        return;
      }
      startQuizPack(res.pack);
    } catch {
      setImportError("ক্লিপবোর্ড অ্যাক্সেস পাওয়া যায়নি—নিচের বক্সে সরাসরি Ctrl+V করে পেস্ট করো।");
      setPasteBoxOpen(true);
    }
  }

  function handleManualPasteSubmit() {
    const res = parseRaptorQuizPayload(pasteText, {
      chapter: targetChapter,
      topic: targetTopic,
      subject: targetSubject,
      source: "gemini_pro",
    });
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    setPasteText("");
    startQuizPack(res.pack);
  }

  function handleJsonFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setImportError("ফাইল সাইজ ১ MB-র বেশি—শুধু NEET JSON কুইজ ফাইল আপলোড করো।");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      const res = parseRaptorQuizPayload(content, {
        chapter: targetChapter,
        topic: targetTopic,
        subject: targetSubject,
        source: "json_upload",
      });
      if (!res.ok) {
        setImportError(res.error);
        return;
      }
      startQuizPack(res.pack);
    };
    reader.onerror = () => {
      setImportError("ফাইলটি পড়া যায়নি—আবার চেষ্টা করো।");
    };
    reader.readAsText(file);
  }

  function handleSelectOption(optIdx: number) {
    if (!activePack || selectedChoice !== null) return;
    const currentQ = activePack.questions[qIndex];
    if (!currentQ) return;
    setSelectedChoice(optIdx);
    setAnswersMap((prev) => ({ ...prev, [currentQ.id]: optIdx }));
  }

  async function handleNextQuestion() {
    if (!activePack) return;
    if (qIndex + 1 < activePack.questions.length) {
      setQIndex((i) => i + 1);
      setSelectedChoice(null);
      return;
    }

    // Finalize Boss Gate score
    let correct = 0;
    let wrong = 0;
    for (const q of activePack.questions) {
      const chosen = answersMap[q.id];
      if (chosen === q.answerIndex) correct += 1;
      else if (chosen !== undefined) wrong += 1;
    }
    const total = activePack.questions.length;
    const marks = correct * 4 - wrong;
    const maxMarks = total * 4;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    const passed = accuracy >= 75 || (total <= 3 && correct >= 2);
    const xpEarned = passed ? 60 + correct * 20 : 15 + correct * 10;

    const record: RaptorGateRecord = {
      id: `gate-${selectedDate}-${Date.now()}`,
      chapter: activePack.chapter,
      topic: activePack.topic,
      lectureId: activeStep?.id,
      correct,
      total,
      marks,
      maxMarks,
      accuracy,
      xpEarned,
      passed,
      completedAt: new Date().toISOString(),
    };

    setFinishedRecord(record);

    if (!isLocked) {
      setSavingGate(true);
      try {
        const nextCombo = passed ? raptorState.combo + 1 : 0;
        const nextState: RaptorDayState = {
          ...raptorState,
          xp: raptorState.xp + xpEarned,
          combo: nextCombo,
          bestCombo: Math.max(raptorState.bestCombo, nextCombo),
          clearedGateIds: passed
            ? Array.from(new Set([...raptorState.clearedGateIds, activeStep?.id || record.id]))
            : raptorState.clearedGateIds,
          gates: [...raptorState.gates, record].slice(-24),
          updatedAt: new Date().toISOString(),
        };
        await onSaveRaptorState(
          nextState,
          passed
            ? `RAPTOR-3 Gate Cleared! +${xpEarned} XP (${accuracy}%)`
            : `Gate Logged (${accuracy}%) — রিভিশন করে আবার অ্যাটাক করো!`
        );
      } finally {
        setSavingGate(false);
      }
    }
  }

  async function handleUnlockAndCompleteStep() {
    if (!activeStep || isLocked || !onMarkLectureDone) return;
    await onMarkLectureDone(activeStep.id);
    setActivePack(null);
    setFinishedRecord(null);
    setTab("flight");
  }

  const currentQuestion = activePack ? activePack.questions[qIndex] ?? null : null;

  return (
    <>
      {/* Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Rocket className="w-4 h-4 text-orange-300 shrink-0" />
            <h2 className="text-[15px] font-semibold text-white tracking-tight truncate">
              RAPTOR-3 Engine
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-400/30 font-mono text-[10px] text-orange-200">
              {raptorState.xp} XP
            </span>
            {raptorState.combo > 0 && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/30 font-mono text-[10px] text-rose-200">
                <Flame className="w-3 h-3 text-rose-300" />
                x{raptorState.combo}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
            Delay Flight Computer · Gemini Pro Boss Gate · Auto-Unlock
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close RAPTOR-3 Engine"
          className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-300 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Segmented Tabs */}
      <div className="px-4 sm:px-5 pt-3 pb-2 flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex p-1 rounded-full bg-white/[0.06] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab("flight")}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
              tab === "flight" ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-white"
            }`}
          >
            Flight & Steps ({flight.remainingSteps} left)
          </button>
          <button
            type="button"
            onClick={() => setTab("gate")}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
              tab === "gate" ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-white"
            }`}
          >
            Boss Gate
          </button>
          <button
            type="button"
            onClick={() => setTab("log")}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
              tab === "log" ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-white"
            }`}
          >
            Log ({raptorState.gates.length})
          </button>
        </div>

        <span
          className={`px-2.5 py-1 rounded-full border font-mono text-[10px] font-semibold ${statusTone}`}
        >
          {flight.statusLabel}
        </span>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-5 pt-1 space-y-3">
        {/* === TAB 1: FLIGHT COMPUTER & ANIMATED STEPPER === */}
        {tab === "flight" && (
          <>
            {/* Flight Computer Telemetry Card */}
            <div className="rounded-2xl border border-white/[0.1] bg-gradient-to-br from-indigo-500/[0.09] via-white/[0.03] to-orange-500/[0.08] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-cyan-300" />
                  <span className="text-[12px] font-semibold text-white">
                    Live Trajectory · {selectedDate}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-zinc-300">
                  {flight.completedSteps}/{flight.totalSteps} Steps ({flight.progressPct}%)
                </span>
              </div>

              {/* Animated Step Progress Bar */}
              <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-orange-400 transition-all duration-700 ease-out"
                  style={{ width: `${Math.max(4, flight.progressPct)}%` }}
                />
              </div>

              {/* 4 Telemetry Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-black/30 border border-white/[0.07] px-2.5 py-2">
                  <p className="text-[9.5px] font-mono uppercase text-zinc-400">Remaining</p>
                  <p className="text-[14px] font-bold text-white mt-0.5">
                    {flight.remainingSteps} {flight.remainingSteps === 1 ? "Topic" : "Topics"}
                  </p>
                </div>
                <div className="rounded-xl bg-black/30 border border-white/[0.07] px-2.5 py-2">
                  <p className="text-[9.5px] font-mono uppercase text-zinc-400">2 PM Buffer</p>
                  <p
                    className={`text-[14px] font-bold mt-0.5 ${
                      flight.bufferTo2PMMinutes >= 45
                        ? "text-emerald-300"
                        : flight.bufferTo2PMMinutes >= 0
                        ? "text-amber-300"
                        : "text-rose-300"
                    }`}
                  >
                    {flight.bufferTo2PMMinutes >= 0
                      ? `+${flight.bufferTo2PMMinutes}m`
                      : `${flight.bufferTo2PMMinutes}m`}
                  </p>
                </div>
                <div className="rounded-xl bg-black/30 border border-white/[0.07] px-2.5 py-2">
                  <p className="text-[9.5px] font-mono uppercase text-zinc-400">Delay / Drift</p>
                  <p
                    className={`text-[14px] font-bold mt-0.5 ${
                      flight.driftMinutes === 0 ? "text-cyan-300" : "text-rose-300"
                    }`}
                  >
                    {flight.driftMinutes}m
                  </p>
                </div>
                <div className="rounded-xl bg-black/30 border border-white/[0.07] px-2.5 py-2">
                  <p className="text-[9.5px] font-mono uppercase text-zinc-400">Online + Offline</p>
                  <p className="text-[13.5px] font-bold text-orange-300 mt-0.5">
                    {raptorState.telemetry.onlineStudyMinutes}m + {raptorState.telemetry.offlineStudyMinutes}m
                  </p>
                </div>
              </div>

              <p className="text-[11.5px] text-zinc-300 leading-relaxed">{flight.recoveryNote}</p>

              {/* All-Laptop Live Activity Feed (Online + Offline + Extension Sync) */}
              {(raptorState.telemetry.recentActivities.length > 0 || raptorState.telemetry.lastSyncedAt) && (
                <div className="rounded-xl bg-black/35 border border-white/[0.08] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                      Laptop Auto-Tracker (Online & Offline)
                    </span>
                    <span className="text-[9.5px] font-mono text-zinc-400">
                      {raptorState.telemetry.shortsBlocked} Shorts blk
                      {raptorState.telemetry.lastSyncedAt
                        ? ` · Synced ${new Date(raptorState.telemetry.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                        : ""}
                    </span>
                  </div>
                  {raptorState.telemetry.recentActivities.length > 0 && (
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                      {raptorState.telemetry.recentActivities.slice(0, 6).map((act, i) => (
                        <div
                          key={`${act.app}-${act.title}-${i}`}
                          className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-white/[0.03]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shrink-0 ${
                                act.mode === "offline"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : act.mode === "drift"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-cyan-500/20 text-cyan-300"
                              }`}
                            >
                              {act.mode.toUpperCase()}
                            </span>
                            <span className="text-zinc-200 truncate">{act.title}</span>
                          </div>
                          <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                            {act.minutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {raptorState.telemetry.activeChapter && (
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono uppercase text-cyan-300">
                      Chrome Extension Live Radar
                    </p>
                    <p className="text-[12px] font-semibold text-white truncate">
                      {raptorState.telemetry.activeChapter}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchGeminiPro()}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-white text-zinc-950 text-[11px] font-semibold hover:bg-zinc-200 transition"
                  >
                    Gate Now
                  </button>
                </div>
              )}
            </div>

            {/* Active Lock-In Stepper */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                  Today&apos;s Mission Steps (Solve Gate → Unlock Next)
                </p>
                <div className="flex items-center gap-1">
                  {[3, 5, 7].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setQuestionCount(cnt)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono border transition ${
                        questionCount === cnt
                          ? "bg-white text-zinc-950 border-white font-semibold"
                          : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white"
                      }`}
                    >
                      {cnt}Q
                    </button>
                  ))}
                </div>
              </div>

              {todaySteps.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-center space-y-2">
                  <p className="text-[12.5px] text-zinc-300">
                    আজকের কোনো শিডিউলড লেকচার পাওয়া যায়নি—তবুও যেকোনো চ্যাপ্টারের Boss Gate চালাতে পারো।
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("gate")}
                    className="px-4 py-1.5 rounded-full bg-white text-zinc-950 text-[11.5px] font-semibold"
                  >
                    Open Boss Gate
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {todaySteps.map((step, idx) => {
                    const isNext = flight.nextStep?.id === step.id;
                    const gateCleared = raptorState.clearedGateIds.includes(step.id);
                    return (
                      <div
                        key={step.id}
                        className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition ${
                          step.isCompleted
                            ? "border-emerald-400/25 bg-emerald-500/[0.06]"
                            : isNext
                            ? "border-orange-400/45 bg-orange-500/[0.09] shadow-[0_0_20px_rgba(249,115,22,0.12)]"
                            : "border-white/[0.08] bg-white/[0.025]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${
                              step.isCompleted
                                ? "bg-emerald-400/20 text-emerald-300 border border-emerald-400/40"
                                : isNext
                                ? "bg-orange-400/25 text-orange-200 border border-orange-400/50 animate-pulse"
                                : "bg-white/[0.06] text-zinc-400 border border-white/[0.1]"
                            }`}
                          >
                            {step.isCompleted ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-semibold text-white truncate">
                              {step.chapter} · L{step.lecture_no}
                            </p>
                            <p className="text-[10.5px] text-zinc-400 truncate">
                              {step.sub_subject}
                              {step.is_backlog ? " · BK 1.5x" : " · Batch"}
                              {gateCleared ? " · Gate Cleared" : ""}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleLaunchGeminiPro(step)}
                          className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold transition ${
                            isNext
                              ? "bg-gradient-to-r from-orange-400 to-amber-300 text-zinc-950 hover:brightness-110"
                              : "bg-white/[0.08] text-zinc-200 hover:bg-white/[0.15]"
                          }`}
                        >
                          <Zap className="w-3 h-3" />
                          <span>{isNext ? "Solve Gate" : "Quiz"}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* === TAB 2: BOSS GATE (GEMINI PRO BRIDGE + UPLOAD/PASTE + QUIZ ARENA) === */}
        {tab === "gate" && (
          <div className="space-y-3">
            <DppAnalyzerCard defaultChapter={targetChapter} defaultSubject={targetSubject} />
            {/* Hidden .json upload input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,text/plain"
              onChange={handleJsonFileChange}
              className="hidden"
            />

            {copiedBanner && (
              <div className="rounded-2xl border border-cyan-400/35 bg-cyan-500/12 px-3 py-2 flex items-center justify-between gap-2 text-[11.5px] text-cyan-100">
                <span>{copiedBanner}</span>
                <button
                  type="button"
                  onClick={() => setCopiedBanner(null)}
                  className="text-cyan-200/70 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Import Action Strip */}
            {!activePack && (
              <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-3.5 space-y-3">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-orange-300">
                    Active Boss Gate Target
                  </p>
                  <p className="text-[14px] font-semibold text-white mt-0.5">{targetChapter}</p>
                  <p className="text-[11px] text-zinc-400 truncate">{targetTopic}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLaunchGeminiPro()}
                    className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 text-white text-[12px] font-semibold shadow-[0_0_20px_rgba(99,102,241,0.35)] hover:brightness-110 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>1. Launch Gemini Pro ({questionCount}Q)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOneClickClipboardImport}
                    className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white text-zinc-950 text-[12px] font-semibold hover:bg-zinc-200 transition"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>2. 1-Click Paste JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.07] border border-white/[0.12] text-zinc-100 text-[11.5px] font-semibold hover:bg-white/[0.12] transition"
                  >
                    <Upload className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Upload .json File</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => startQuizPack(createStarterQuizPack(targetChapter, targetSubject))}
                    className="flex items-center justify-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.07] border border-white/[0.12] text-zinc-100 text-[11.5px] font-semibold hover:bg-white/[0.12] transition"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>Instant Recall Gate</span>
                  </button>
                </div>

                {!pasteBoxOpen && (
                  <button
                    type="button"
                    onClick={() => setPasteBoxOpen(true)}
                    className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-2"
                  >
                    অথবা এখানে ম্যানুয়ালি JSON পেস্ট করো
                  </button>
                )}

                {pasteBoxOpen && (
                  <div className="space-y-2 pt-1">
                    <textarea
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      rows={5}
                      placeholder='Gemini Pro থেকে পাওয়া ```json { "questions": [...] } ``` এখানে পেস্ট করো...'
                      className="w-full rounded-xl bg-black/45 border border-white/[0.12] p-2.5 text-[11.5px] font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/50"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPasteBoxOpen(false);
                          setImportError(null);
                        }}
                        className="px-3 py-1.5 rounded-full bg-white/[0.07] text-[11px] text-zinc-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleManualPasteSubmit}
                        className="px-4 py-1.5 rounded-full bg-cyan-400 text-zinc-950 text-[11.5px] font-semibold"
                      >
                        Load Boss Gate
                      </button>
                    </div>
                  </div>
                )}

                {importError && (
                  <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-2 flex items-start gap-2 text-[11.5px] text-rose-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{importError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Active Quiz Question Arena */}
            {activePack && !finishedRecord && currentQuestion && (
              <div className="rounded-2xl border border-white/[0.12] bg-white/[0.03] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/35 font-mono text-[10px] text-indigo-200">
                    Q{qIndex + 1} / {activePack.questions.length} · {currentQuestion.topicTag}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePack(null)}
                    className="text-[11px] text-zinc-400 hover:text-white"
                  >
                    Exit Gate
                  </button>
                </div>

                {/* Question progress bar */}
                <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-cyan-400 transition-all duration-500"
                    style={{
                      width: `${Math.round(((qIndex + 1) / activePack.questions.length) * 100)}%`,
                    }}
                  />
                </div>

                <p className="text-[13.5px] font-medium text-white leading-relaxed">
                  {currentQuestion.question}
                </p>

                <div className="space-y-2">
                  {currentQuestion.options.map((opt, idx) => {
                    const isPicked = selectedChoice === idx;
                    const isCorrect = idx === currentQuestion.answerIndex;
                    let cls =
                      "border-white/[0.1] bg-white/[0.03] text-zinc-200 hover:border-cyan-400/40 hover:bg-white/[0.06]";
                    if (selectedChoice !== null) {
                      if (isCorrect) {
                        cls = "border-emerald-400/60 bg-emerald-500/15 text-emerald-100";
                      } else if (isPicked) {
                        cls = "border-rose-400/60 bg-rose-500/15 text-rose-100";
                      } else {
                        cls = "border-white/[0.06] bg-white/[0.015] text-zinc-500";
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={selectedChoice !== null}
                        onClick={() => handleSelectOption(idx)}
                        className={`w-full rounded-xl border px-3 py-2.5 text-left text-[12.5px] flex items-start gap-2.5 transition ${cls}`}
                      >
                        <span className="w-5 h-5 rounded-md bg-black/35 border border-white/[0.12] flex items-center justify-center font-mono text-[10.5px] font-bold shrink-0 mt-0.5">
                          {OPTION_LETTERS[idx]}
                        </span>
                        <span className="leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedChoice !== null && (
                  <div className="rounded-xl border border-white/[0.1] bg-black/35 p-3 space-y-2">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                      {selectedChoice === currentQuestion.answerIndex
                        ? "+4 Marks · Correct!"
                        : "-1 Mark · NCERT Proof"}
                    </p>
                    <p className="text-[12px] text-zinc-200 leading-relaxed">
                      {currentQuestion.explanation}
                    </p>
                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      className="w-full py-2 rounded-xl bg-white text-zinc-950 text-[12px] font-semibold hover:bg-zinc-200 transition"
                    >
                      {qIndex + 1 < activePack.questions.length
                        ? "Next Question →"
                        : "Finish & Claim Reward"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Animated Reward & Remaining Steps Card */}
            {finishedRecord && (
              <div
                className={`rounded-2xl border p-4 text-center space-y-3 ${
                  finishedRecord.passed
                    ? "border-emerald-400/45 bg-gradient-to-b from-emerald-500/15 via-cyan-500/10 to-black/30"
                    : "border-amber-400/40 bg-gradient-to-b from-amber-500/15 to-black/30"
                }`}
              >
                <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-white/10 border border-white/20">
                  {finishedRecord.passed ? (
                    <Trophy className="w-6 h-6 text-amber-300" />
                  ) : (
                    <Flame className="w-6 h-6 text-orange-300" />
                  )}
                </div>

                <div>
                  <p className="text-[15px] font-bold text-white">
                    {finishedRecord.passed
                      ? "TOPIC GATE CLEARED! Next Level Unlocked"
                      : "Almost There — Quick Revision Recommended"}
                  </p>
                  <p className="text-[12px] text-zinc-300 mt-0.5">
                    {finishedRecord.chapter} · {finishedRecord.correct}/{finishedRecord.total} Correct
                    ({finishedRecord.accuracy}%) · Score {finishedRecord.marks}/{finishedRecord.maxMarks}
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/40 border border-white/15 font-mono text-[11.5px] text-amber-200">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>+{finishedRecord.xpEarned} XP</span>
                  <span>·</span>
                  <span>
                    {Math.max(0, flight.remainingSteps - (finishedRecord.passed ? 1 : 0))} Steps Remaining
                  </span>
                </div>

                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  {finishedRecord.passed && activeStep && !activeStep.isCompleted && !isLocked && (
                    <button
                      type="button"
                      disabled={savingGate}
                      onClick={handleUnlockAndCompleteStep}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 text-[12px] font-semibold hover:brightness-110 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Mark Topic Done & Move Next</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActivePack(null);
                      setFinishedRecord(null);
                      setTab("flight");
                    }}
                    className="px-4 py-2 rounded-full bg-white/[0.1] text-white text-[12px] font-semibold hover:bg-white/[0.18] transition"
                  >
                    Back to Flight Plan
                  </button>
                </div>

                {isLocked && (
                  <p className="inline-flex items-center gap-1 text-[10.5px] text-zinc-400">
                    <Lock className="w-3 h-3" />
                    Today-Only IST Lock active — এই তারিখ শুধু রিড-অনলি।
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* === TAB 3: CLEARED GATES LOG === */}
        {tab === "log" && (
          <div className="space-y-2">
            {raptorState.gates.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 text-center text-[12px] text-zinc-400">
                আজ এখনো কোনো Boss Gate কমপ্লিট হয়নি। প্রথম টপিকটা শেষ করেই গেট আনলক করো!
              </div>
            ) : (
              [...raptorState.gates].reverse().map((g) => (
                <div
                  key={g.id}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold text-white truncate">{g.chapter}</p>
                    <p className="text-[10.5px] font-mono text-zinc-400">
                      {g.correct}/{g.total} ({g.accuracy}%) · {g.marks}/{g.maxMarks} marks
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full font-mono text-[10.5px] font-semibold ${
                      g.passed
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                        : "bg-amber-500/15 text-amber-300 border border-amber-400/30"
                    }`}
                  >
                    +{g.xpEarned} XP
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </>
  );
}
