"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Tv,
  XCircle,
} from "lucide-react";
import {
  extractYouTubeVideoId,
  formatSecToMMSS,
  type BankQuestion,
  type LectureTimelinePayload,
} from "@/lib/questionBank";
import type { TvRemoteCommandType, TvSessionState } from "@/app/api/tv-session/route";

type BatteryMode = "eco" | "ultra" | "live";

interface BankSummary {
  bankId: string;
  subject: string;
  chapter: string;
  questionCount: number;
  subtopics: string[];
}

interface SignedQuizQuestion extends BankQuestion {
  signedImageUrl?: string | null;
  signedOptionImageUrls?: [string | null, string | null, string | null, string | null];
}

interface TvInitResponse {
  ok?: boolean;
  error?: string;
  session?: TvSessionState;
  timelines?: LectureTimelinePayload[];
  banks?: BankSummary[];
}

interface TvLiteResponse {
  ok?: boolean;
  session?: TvSessionState;
}

interface QuizPoolResponse {
  ok?: boolean;
  matchedSubtopicLabel?: string;
  questions?: SignedQuizQuestion[];
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2];
const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const BATTERY_MODE_KEY = "m100_phone_remote_battery_mode";

export function PhoneQuizRemote() {
  const searchParams = useSearchParams();
  const token = searchParams.get("t") || "";

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [session, setSession] = useState<TvSessionState | null>(null);
  const [timelines, setTimelines] = useState<LectureTimelinePayload[]>([]);
  const [banks, setBanks] = useState<BankSummary[]>([]);

  // Battery-Saver Mode: default "eco" (10s poll + 0% background sleep)
  const [batteryMode, setBatteryMode] = useState<BatteryMode>("eco");
  const [isTabVisible, setIsTabVisible] = useState(true);
  const [syncingNow, setSyncingNow] = useState(false);

  const [castUrl, setCastUrl] = useState("");
  const [castTitle, setCastTitle] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState("");

  // Active Quiz Gate State
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizTopic, setQuizTopic] = useState("");
  const [quizQuestions, setQuizQuestions] = useState<SignedQuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const lastOpenedGateKeyRef = useRef("");
  const askedIdsRef = useRef<Set<string>>(new Set());

  const apiUrl = useCallback(
    (extraQuery = "") => {
      const parts: string[] = [];
      if (extraQuery) parts.push(extraQuery);
      if (token) parts.push(`t=${encodeURIComponent(token)}`);
      return parts.length > 0 ? `/api/tv-session?${parts.join("&")}` : "/api/tv-session";
    },
    [token]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? "" : prev));
    }, 2800);
  }, []);

  // Restore saved battery mode
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(BATTERY_MODE_KEY);
      if (saved === "eco" || saved === "ultra" || saved === "live") {
        setBatteryMode(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const changeBatteryMode = (mode: BatteryMode) => {
    setBatteryMode(mode);
    try {
      window.localStorage.setItem(BATTERY_MODE_KEY, mode);
    } catch {
      // ignore
    }
    const label =
      mode === "ultra"
        ? "Ultra Saver (0% Auto-Poll, Manual Sync)"
        : mode === "eco"
          ? "Eco Mode (10s Sync + Screen-Off Sleep)"
          : "Live Mode (1.5s Instant Sync)";
    showToast(label);
  };

  const syncOnce = useCallback(async () => {
    setSyncingNow(true);
    try {
      const res = await fetch(apiUrl("lite=1"), { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as TvLiteResponse;
      if (json.session) {
        setSession(json.session);
        if (json.session.bankId && !selectedBankId) {
          setSelectedBankId(json.session.bankId);
        }
      }
    } catch {
      // ignore
    } finally {
      setSyncingNow(false);
    }
  }, [apiUrl, selectedBankId]);

  // Track screen visibility — stop all polling when phone screen is off or tab is hidden!
  useEffect(() => {
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      setIsTabVisible(visible);
      if (visible && !errorMsg) {
        void syncOnce();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [errorMsg, syncOnce]);

  const sendCommand = useCallback(
    async (
      commandType: TvRemoteCommandType,
      extra?: {
        value?: number;
        videoUrl?: string;
        title?: string;
        bankId?: string;
        subtopic?: string;
        markerKey?: string;
      }
    ) => {
      setSending(true);
      try {
        const res = await fetch(apiUrl(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "remote_command",
            commandType,
            ...extra,
          }),
        });
        const json = (await res.json()) as TvLiteResponse & { error?: string };
        if (res.ok && json.session) {
          setSession(json.session);
        } else if (json.error) {
          showToast(json.error);
        }
      } catch {
        showToast("TV-র সাথে সংযোগ ব্যর্থ হয়েছে");
      } finally {
        setSending(false);
      }
    },
    [apiUrl, showToast]
  );

  const openQuizForTopic = useCallback(
    async (subtopic: string, bankToUse: string) => {
      setQuizOpen(true);
      setQuizLoading(true);
      setQuizTopic(subtopic);
      setQuizQuestions([]);
      setQuizIndex(0);
      setSelectedOpt(null);
      setCorrectCount(0);
      setWrongCount(0);
      setQuestionElapsedSec(0);

      if (!bankToUse) {
        setQuizLoading(false);
        return;
      }

      try {
        const res = await fetch(apiUrl(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "get_quiz_pool",
            bankId: bankToUse,
            subtopic,
            count: 5,
            askedIds: Array.from(askedIdsRef.current),
          }),
        });
        const json = (await res.json()) as QuizPoolResponse;
        if (json.ok && Array.isArray(json.questions)) {
          setQuizQuestions(json.questions);
          if (json.matchedSubtopicLabel) {
            setQuizTopic(json.matchedSubtopicLabel);
          }
        }
      } catch {
        showToast("প্রশ্ন লোড করতে সমস্যা হয়েছে");
      } finally {
        setQuizLoading(false);
      }
    },
    [apiUrl, showToast]
  );

  // Initial load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl(), { cache: "no-store" });
        const json = (await res.json()) as TvInitResponse;
        if (cancelled) return;
        if (!res.ok || !json.ok) {
          setErrorMsg(
            json.error === "Unauthorized"
              ? "QR কোডের মেয়াদ শেষ হয়েছে — Fire TV থেকে নতুন QR স্ক্যান করুন।"
              : json.error || "Remote লোড করা যায়নি"
          );
          setLoading(false);
          return;
        }
        setSession(json.session ?? null);
        setTimelines(json.timelines ?? []);
        setBanks(json.banks ?? []);
        if (json.session?.bankId) {
          setSelectedBankId(json.session.bankId);
        } else if (json.banks && json.banks.length > 0) {
          setSelectedBankId(json.banks[0].bankId);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg((err as Error).message || "Network error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiUrl]);

  // Battery-aware polling: Ultra = 0 polling, Eco = 10s (only when screen ON), Live = 1.5s (only when screen ON)
  useEffect(() => {
    if (errorMsg || !isTabVisible || batteryMode === "ultra") return;
    const intervalMs = batteryMode === "eco" ? 10000 : 1500;
    const poll = window.setInterval(() => {
      void syncOnce();
    }, intervalMs);
    return () => window.clearInterval(poll);
  }, [errorMsg, isTabVisible, batteryMode, syncOnce]);

  // Auto-open Phone Quiz Gate whenever Fire TV broadcasts an active quizGate
  useEffect(() => {
    const gate = session?.quizGate;
    if (!gate?.active) return;
    const key = gate.markerKey || gate.triggeredAt || gate.subtopic;
    if (!key || lastOpenedGateKeyRef.current === key) return;
    lastOpenedGateKeyRef.current = key;
    const bankToUse = session?.bankId || selectedBankId || (banks[0]?.bankId ?? "");
    void openQuizForTopic(gate.subtopic || "Topic Check", bankToUse);
  }, [session?.quizGate, session?.bankId, selectedBankId, banks, openQuizForTopic]);

  // Per-question solve timer
  useEffect(() => {
    if (!quizOpen || quizLoading || selectedOpt !== null || quizQuestions.length === 0) return;
    const t = window.setInterval(() => {
      setQuestionElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [quizOpen, quizLoading, selectedOpt, quizQuestions.length]);

  const activeTimeline = useMemo(() => {
    if (!session) return null;
    if (session.timelineId) {
      const exact = timelines.find((t) => t.timelineId === session.timelineId);
      if (exact) return exact;
    }
    if (session.videoId) {
      return (
        timelines.find(
          (t) =>
            t.timelineId === `TIMELINE-YT-${session.videoId}` ||
            extractYouTubeVideoId(t.sourceUrl || "") === session.videoId
        ) ?? null
      );
    }
    return null;
  }, [session, timelines]);

  const ytTimelines = useMemo(
    () =>
      timelines.filter(
        (t) =>
          t.sourceType === "youtube" ||
          Boolean(extractYouTubeVideoId(t.sourceUrl || t.timelineId || ""))
      ),
    [timelines]
  );

  const handleCastToTv = async () => {
    const raw = castUrl.trim();
    const ytId = extractYouTubeVideoId(raw);
    if (!ytId) {
      showToast("সঠিক YouTube লিংক দিন");
      return;
    }
    await sendCommand("load_video", {
      videoUrl: raw,
      title: castTitle.trim() || `YouTube Lecture (${ytId})`,
      bankId: selectedBankId || undefined,
    });
    setCastUrl("");
    setCastTitle("");
    showToast("Fire TV-তে পাঠানো হয়েছে!");
  };

  const handleSelectOption = async (optIdx: number) => {
    if (selectedOpt !== null) return;
    const q = quizQuestions[quizIndex];
    if (!q) return;

    setSelectedOpt(optIdx);
    const isCorrect = optIdx === q.correctIndex;
    if (isCorrect) setCorrectCount((c) => c + 1);
    else setWrongCount((w) => w + 1);
    askedIdsRef.current.add(q.id);

    const bankToUse = session?.bankId || selectedBankId;
    if (bankToUse) {
      try {
        await fetch(apiUrl(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "quiz_attempt",
            bankId: bankToUse,
            questionId: q.id,
            isCorrect,
            solveTimeSec: Math.max(1, questionElapsedSec),
          }),
        });
      } catch {
        // non-blocking
      }
    }
  };

  const handleNextOrFinish = async () => {
    if (quizIndex + 1 < quizQuestions.length) {
      setQuizIndex((i) => i + 1);
      setSelectedOpt(null);
      setQuestionElapsedSec(0);
    } else {
      setQuizOpen(false);
      await sendCommand("finish_quiz");
      showToast("কুইজ শেষ! Fire TV আবার চালু হচ্ছে...");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] text-[#23271E] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <Tv className="w-10 h-10 text-[#2C3618] mx-auto animate-pulse" />
          <p className="text-sm font-semibold">Fire TV Remote কানেক্ট হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] text-[#23271E] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-3xl p-6 border border-[#E6E4DC] text-center space-y-3 shadow-sm">
          <AlertTriangle className="w-10 h-10 text-[#B91C1C] mx-auto" />
          <h1 className="text-lg font-bold">Connection Error</h1>
          <p className="text-sm text-[#5A5E52]">{errorMsg}</p>
        </div>
      </div>
    );
  }

  const pct =
    session && session.durationSec > 0
      ? Math.min(100, Math.round((session.currentSec / session.durationSec) * 100))
      : 0;
  const currentQ = quizQuestions[quizIndex] ?? null;

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#23271E] pb-10">
      {/* Sticky Mobile Header */}
      <header className="sticky top-0 z-20 bg-[#2C3618] text-[#F6F5F0] px-4 py-3 flex items-center justify-between gap-2 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#A8C66C]/20 border border-[#A8C66C]/40 flex items-center justify-center shrink-0">
            <Tv className="w-4 h-4 text-[#D9F0A3]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold tracking-wide text-[#D9F0A3]">
              MISSION 100 · TV REMOTE
            </div>
            <div className="text-[11px] text-white/80 truncate">
              {session?.title || "Fire TV Connected"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void syncOnce()}
          className="px-2.5 py-1.5 rounded-full bg-white/15 active:scale-95 text-[11px] font-bold flex items-center gap-1 shrink-0"
          title="Sync TV state now"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? "animate-spin" : ""}`} />
          Sync
        </button>
      </header>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#2C3618] text-white text-xs font-bold shadow-xl text-center">
          {toast}
        </div>
      )}

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {/* Battery Saver Mode Selector */}
        <section className="bg-white rounded-3xl p-3.5 border border-[#E6E4DC] shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#2C3618] flex items-center gap-1.5 uppercase">
              <BatteryCharging className="w-4 h-4 text-emerald-700" />
              Phone Battery Mode
            </span>
            <span className="text-[10px] font-semibold text-[#5A5E52]">
              Screen-Off Auto-Sleep ON
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => changeBatteryMode("ultra")}
              className={`py-2 rounded-xl text-[11px] font-bold transition ${
                batteryMode === "ultra"
                  ? "bg-emerald-700 text-white"
                  : "bg-[#F2F1EC] text-[#3F4238]"
              }`}
            >
              Ultra (Manual)
            </button>
            <button
              type="button"
              onClick={() => changeBatteryMode("eco")}
              className={`py-2 rounded-xl text-[11px] font-bold transition ${
                batteryMode === "eco"
                  ? "bg-[#2C3618] text-white"
                  : "bg-[#F2F1EC] text-[#3F4238]"
              }`}
            >
              Eco (10s)
            </button>
            <button
              type="button"
              onClick={() => changeBatteryMode("live")}
              className={`py-2 rounded-xl text-[11px] font-bold transition ${
                batteryMode === "live"
                  ? "bg-[#B91C1C] text-white"
                  : "bg-[#F2F1EC] text-[#3F4238]"
              }`}
            >
              Live (1.5s)
            </button>
          </div>
        </section>

        {/* Live Playback Remote Card */}
        <section className="bg-white rounded-3xl p-4 border border-[#E6E4DC] shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#5A5E52] uppercase">Now Playing on TV</span>
            <span className="text-xs font-mono font-bold text-[#2C3618]">
              {formatSecToMMSS(session?.currentSec || 0)} /{" "}
              {formatSecToMMSS(session?.durationSec || 0)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#ECEBE4] overflow-hidden">
            <div
              className="h-full bg-[#2C3618] transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendCommand("seek_delta", { value: -10 })}
              className="py-3.5 rounded-2xl bg-[#F2F1EC] active:scale-95 font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> -10s
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendCommand(session?.isPlaying ? "pause" : "play")}
              className="py-3.5 rounded-2xl bg-[#2C3618] text-white active:scale-95 font-extrabold text-sm flex items-center justify-center gap-1.5 shadow-sm"
            >
              {session?.isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              {session?.isPlaying ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendCommand("seek_delta", { value: 10 })}
              className="py-3.5 rounded-2xl bg-[#F2F1EC] active:scale-95 font-bold text-sm flex items-center justify-center gap-1.5"
            >
              +10s <RotateCw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1">
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => void sendCommand("rate", { value: rate })}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition ${
                  session?.playbackRate === rate
                    ? "bg-[#2C3618] text-white"
                    : "bg-[#F2F1EC] text-[#3F4238]"
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const topic = session?.title || "Quick Concept Check";
              void sendCommand("start_quiz", {
                subtopic: topic,
                markerKey: `phone-manual-${Date.now()}`,
                bankId: selectedBankId || undefined,
              });
            }}
            className="w-full py-3 rounded-2xl bg-[#B91C1C] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <Sparkles className="w-4 h-4" />
            Pause TV & Start Quiz Now
          </button>
        </section>

        {/* Cast YouTube URL to Fire TV */}
        <section className="bg-white rounded-3xl p-4 border border-[#E6E4DC] shadow-sm space-y-2.5">
          <h2 className="text-xs font-bold text-[#5A5E52] uppercase">Cast YouTube to Fire TV</h2>
          <input
            type="url"
            value={castUrl}
            onChange={(e) => setCastUrl(e.target.value)}
            placeholder="YouTube লিংক পেস্ট করুন..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#E6E4DC] text-sm focus:outline-none focus:ring-2 focus:ring-[#2C3618]"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={castTitle}
              onChange={(e) => setCastTitle(e.target.value)}
              placeholder="লেকচারের নাম (Optional)"
              className="flex-1 px-3.5 py-2 rounded-xl bg-[#F6F5F0] border border-[#E6E4DC] text-xs focus:outline-none focus:ring-2 focus:ring-[#2C3618]"
            />
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleCastToTv()}
              className="px-4 py-2 rounded-xl bg-[#2C3618] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Play on TV
            </button>
          </div>
        </section>

        {/* Chapter Q-Bank Selector */}
        <section className="bg-white rounded-3xl p-4 border border-[#E6E4DC] shadow-sm space-y-2">
          <label className="text-xs font-bold text-[#5A5E52] uppercase block">
            Active Chapter Question Bank
          </label>
          <select
            value={selectedBankId}
            onChange={(e) => {
              const nextBank = e.target.value;
              setSelectedBankId(nextBank);
              void sendCommand("rate", {
                value: session?.playbackRate || 1.5,
                bankId: nextBank,
              });
            }}
            className="w-full px-3 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#E6E4DC] text-sm font-medium"
          >
            <option value="">-- Select Q-Bank --</option>
            {banks.map((b) => (
              <option key={b.bankId} value={b.bankId}>
                {b.subject}: {b.chapter} ({b.questionCount} Qs)
              </option>
            ))}
          </select>
        </section>

        {/* Active Timeline Checkpoints */}
        {activeTimeline && activeTimeline.markers.length > 0 && (
          <section className="bg-white rounded-3xl p-4 border border-[#E6E4DC] shadow-sm space-y-2">
            <h2 className="text-xs font-bold text-[#5A5E52] uppercase">
              Lecture Checkpoints ({activeTimeline.markers.length})
            </h2>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {activeTimeline.markers.map((m, i) => (
                <div
                  key={`${m.timeSec}-${i}`}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#F6F5F0]"
                >
                  <button
                    type="button"
                    onClick={() => void sendCommand("seek", { value: m.timeSec })}
                    className="flex-1 text-left flex items-center gap-2 text-xs min-w-0"
                  >
                    <span className="font-mono font-bold text-[#B91C1C] shrink-0">
                      {formatSecToMMSS(m.timeSec)}
                    </span>
                    <span className="truncate font-medium">{m.subtopic}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void sendCommand("start_quiz", {
                        subtopic: m.subtopic,
                        markerKey: `cp-${m.timeSec}-${Date.now()}`,
                        bankId: selectedBankId || undefined,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#2C3618] text-white text-[11px] font-bold shrink-0"
                  >
                    Quiz
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quick Cast Saved YouTube Lectures */}
        {ytTimelines.length > 0 && (
          <section className="bg-white rounded-3xl p-4 border border-[#E6E4DC] shadow-sm space-y-2">
            <h2 className="text-xs font-bold text-[#5A5E52] uppercase">
              Saved YouTube Lectures ({ytTimelines.length})
            </h2>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {ytTimelines.map((tl) => {
                const ytId = extractYouTubeVideoId(tl.sourceUrl || tl.timelineId || "");
                if (!ytId) return null;
                return (
                  <button
                    key={tl.timelineId}
                    type="button"
                    onClick={() => {
                      const nextBank = tl.linkedBankId || selectedBankId;
                      if (nextBank) setSelectedBankId(nextBank);
                      void sendCommand("load_video", {
                        videoUrl: tl.sourceUrl || `https://www.youtube.com/watch?v=${ytId}`,
                        title: (tl.videoTitle || tl.chapter || tl.timelineId),
                        bankId: nextBank || undefined,
                      });
                      showToast(`Casting: ${(tl.videoTitle || tl.chapter || tl.timelineId)}`);
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-[#F6F5F0] hover:bg-[#ECEBE4] transition"
                  >
                    <div className="text-xs font-bold text-[#23271E] line-clamp-1">{(tl.videoTitle || tl.chapter || tl.timelineId)}</div>
                    <div className="text-[11px] text-[#5A5E52]">
                      {tl.markers.length} checkpoints · Tap to play on Fire TV
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Fullscreen No-Skip Phone Quiz Gate Modal */}
      {quizOpen && (
        <div className="fixed inset-0 z-50 bg-[#0E110C]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-3xl p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-[#EEF1E6] text-[#2C3618] text-[11px] font-extrabold uppercase truncate">
                {quizTopic || "Topic Quiz"}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F2F1EC] text-xs font-mono font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  {formatSecToMMSS(questionElapsedSec)}
                </span>
                {quizQuestions.length > 0 && (
                  <span className="text-xs font-bold text-[#5A5E52]">
                    {quizIndex + 1}/{quizQuestions.length}
                  </span>
                )}
              </div>
            </div>

            {quizLoading ? (
              <div className="py-12 text-center text-sm font-semibold text-[#5A5E52]">
                টপিক অনুযায়ী প্রশ্ন লোড হচ্ছে...
              </div>
            ) : !currentQ ? (
              <div className="py-6 text-center space-y-4">
                <p className="text-sm text-[#5A5E52]">
                  এই চ্যাপ্টারের জন্য এখনো কোনো Q-Bank সিলেক্ট করা নেই বা প্রশ্ন পাওয়া যায়নি।
                </p>
                <select
                  value={selectedBankId}
                  onChange={(e) => {
                    const b = e.target.value;
                    setSelectedBankId(b);
                    if (b) void openQuizForTopic(quizTopic, b);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#E6E4DC] text-sm"
                >
                  <option value="">-- Q-Bank সিলেক্ট করুন --</option>
                  {banks.map((b) => (
                    <option key={b.bankId} value={b.bankId}>
                      {b.subject}: {b.chapter} ({b.questionCount} Qs)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setQuizOpen(false);
                    void sendCommand("finish_quiz");
                  }}
                  className="w-full py-3 rounded-2xl bg-[#2C3618] text-white font-bold text-sm"
                >
                  Resume Fire TV
                </button>
              </div>
            ) : (
              <>
                <div className="text-sm font-semibold text-[#1B1E17] leading-relaxed">
                  {currentQ.prompt}
                </div>

                {currentQ.signedImageUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomImageUrl(currentQ.signedImageUrl || null)}
                    className="w-full rounded-2xl overflow-hidden border border-[#E6E4DC] bg-[#FAFAF7]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQ.signedImageUrl}
                      alt="Question Diagram"
                      className="w-full max-h-56 object-contain mx-auto"
                    />
                  </button>
                )}

                <div className="space-y-2">
                  {currentQ.options.map((optText, idx) => {
                    const isPicked = selectedOpt === idx;
                    const isRight = idx === currentQ.correctIndex;
                    let cls = "bg-[#F6F5F0] border-[#E6E4DC] text-[#23271E]";
                    if (selectedOpt !== null) {
                      if (isRight) cls = "bg-emerald-50 border-emerald-500 text-emerald-950";
                      else if (isPicked) cls = "bg-red-50 border-red-500 text-red-950";
                      else cls = "bg-[#F6F5F0]/60 border-[#E6E4DC] text-[#6B7062]";
                    }
                    const optImg = currentQ.signedOptionImageUrls?.[idx] ?? null;

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={selectedOpt !== null}
                        onClick={() => void handleSelectOption(idx)}
                        className={`w-full text-left p-3 rounded-2xl border-2 transition flex flex-col gap-2 ${cls}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="font-extrabold text-xs mt-0.5 shrink-0">
                            {OPTION_LETTERS[idx]}.
                          </span>
                          <span className="text-sm font-medium flex-1">{optText}</span>
                          {selectedOpt !== null && isRight && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          )}
                          {selectedOpt !== null && isPicked && !isRight && (
                            <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                          )}
                        </div>
                        {optImg && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={optImg}
                            alt={`Option ${OPTION_LETTERS[idx]}`}
                            className="max-h-28 object-contain rounded-lg bg-white p-1"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedOpt !== null && (
                  <div className="space-y-3 pt-1">
                    {selectedOpt !== currentQ.correctIndex && (
                      <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold">
                        ভুল উত্তর — Wrong Vault-এ অটো সেভ হয়েছে!
                      </div>
                    )}
                    {currentQ.explanation && (
                      <div className="p-3 rounded-xl bg-[#F6F5F0] text-xs text-[#3F4238] leading-relaxed">
                        <span className="font-bold">Explanation: </span>
                        {currentQ.explanation}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleNextOrFinish()}
                      className="w-full py-3.5 rounded-2xl bg-[#2C3618] text-white font-extrabold text-sm shadow-md"
                    >
                      {quizIndex + 1 < quizQuestions.length
                        ? `Next Question (${quizIndex + 2}/${quizQuestions.length})`
                        : `Finish (${correctCount}✓ / ${wrongCount}✗) & Resume Fire TV`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Diagram Zoom Lightbox */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomImageUrl}
            alt="Zoomed Diagram"
            className="max-w-full max-h-[88vh] object-contain rounded-xl bg-white p-2"
          />
        </div>
      )}
    </div>
  );
}
