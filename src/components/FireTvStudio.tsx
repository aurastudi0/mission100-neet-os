"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Gamepad2,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  RotateCw,
  Smartphone,
  Sparkles,
  Tv,
  XCircle,
  Youtube,
} from "lucide-react";
import {
  extractYouTubeVideoId,
  formatSecToMMSS,
  type BankQuestion,
  type LectureTimelinePayload,
} from "@/lib/questionBank";
import type { TvQuizGateState, TvSessionState } from "@/app/api/tv-session/route";

type TvControlMode = "tv_remote" | "hybrid" | "phone_only";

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
  qrRemoteUrl?: string;
  qrImageUrl?: string;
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

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate: () => number;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  destroy: () => void;
}

interface YTPlayerStateEvent {
  data: number;
}

interface YTNamespace {
  Player: new (
    elementId: string,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: YTPlayerStateEvent) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2];
const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const CONTROL_MODE_STORAGE_KEY = "m100_tv_control_mode";

export function FireTvStudio({ onClose }: { onClose?: () => void } = {}) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [timelines, setTimelines] = useState<LectureTimelinePayload[]>([]);
  const [banks, setBanks] = useState<BankSummary[]>([]);
  const [qrImageUrl, setQrImageUrl] = useState("");
  const [qrRemoteUrl, setQrRemoteUrl] = useState("");

  // Multi-Mode Control: Fire TV Bluetooth Remote / Hybrid (Both) / Phone Only
  const [controlMode, setControlMode] = useState<TvControlMode>("hybrid");
  const [alwaysTvOn, setAlwaysTvOn] = useState(false);

  const [videoId, setVideoId] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [title, setTitle] = useState("Fire TV Study Mode");
  const [timelineId, setTimelineId] = useState("");
  const [bankId, setBankId] = useState("");

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.5);
  const [quizGate, setQuizGate] = useState<TvQuizGateState | null>(null);

  // Direct On-Screen TV Quiz State (for TV Bluetooth Remote & Hybrid modes)
  const [tvQuizLoading, setTvQuizLoading] = useState(false);
  const [tvQuizTopic, setTvQuizTopic] = useState("");
  const [tvQuizQuestions, setTvQuizQuestions] = useState<SignedQuizQuestion[]>([]);
  const [tvQuizIndex, setTvQuizIndex] = useState(0);
  const [tvSelectedOpt, setTvSelectedOpt] = useState<number | null>(null);
  const [tvCorrectCount, setTvCorrectCount] = useState(0);
  const [tvWrongCount, setTvWrongCount] = useState(0);
  const [tvQuestionElapsedSec, setTvQuestionElapsedSec] = useState(0);

  const [urlInput, setUrlInput] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showQrModal, setShowQrModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [toast, setToast] = useState("");

  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const lastLoadedVideoIdRef = useRef("");
  const lastProcessedSeqRef = useRef(0);
  const lastTimeSecRef = useRef(0);
  const triggeredMarkersRef = useRef<Set<string>>(new Set());
  const askedIdsRef = useRef<Set<string>>(new Set());
  const lastLoadedTvQuizKeyRef = useRef("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    videoId: "",
    videoUrl: "",
    title: "Fire TV Study Mode",
    timelineId: "",
    bankId: "",
    currentSec: 0,
    durationSec: 0,
    playbackRate: 1.5,
    isPlaying: false,
    quizGate: null as TvQuizGateState | null,
    controlMode: "hybrid" as TvControlMode,
  });

  useEffect(() => {
    stateRef.current = {
      videoId,
      videoUrl,
      title,
      timelineId,
      bankId,
      currentSec,
      durationSec,
      playbackRate,
      isPlaying,
      quizGate,
      controlMode,
    };
  }, [
    videoId,
    videoUrl,
    title,
    timelineId,
    bankId,
    currentSec,
    durationSec,
    playbackRate,
    isPlaying,
    quizGate,
    controlMode,
  ]);

  // Restore saved control mode
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONTROL_MODE_STORAGE_KEY);
      if (saved === "tv_remote" || saved === "hybrid" || saved === "phone_only") {
        setControlMode(saved);
      }
      if (window.localStorage.getItem("m100_always_tv") === "1") {
        setAlwaysTvOn(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? "" : prev));
    }, 3200);
  }, []);

  const handleToggleAlwaysTv = () => {
    const next = !alwaysTvOn;
    setAlwaysTvOn(next);
    try {
      if (next) {
        window.localStorage.setItem("m100_always_tv", "1");
        window.sessionStorage.removeItem("m100_force_desktop");
        showToast("Enabled! এই ডিভাইসে hi.helloaura.in খুললেই সরাসরি TV Mode চালু হবে।");
      } else {
        window.localStorage.removeItem("m100_always_tv");
        showToast("Disabled! এখন থেকে স্বাভাবিক Dashboard খুলবে।");
      }
    } catch {
      // ignore
    }
  };

  const handleChangeControlMode = (mode: TvControlMode) => {
    setControlMode(mode);
    try {
      window.localStorage.setItem(CONTROL_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    const label =
      mode === "tv_remote"
        ? "TV Bluetooth Remote Only (0% Phone Battery)"
        : mode === "hybrid"
          ? "Hybrid Mode (TV Remote + Phone Both)"
          : "Phone QR Remote Mode";
    showToast(`Mode: ${label}`);
  };

  const ytTimelines = useMemo(
    () =>
      timelines.filter(
        (t) =>
          t.sourceType === "youtube" ||
          Boolean(extractYouTubeVideoId(t.sourceUrl || t.timelineId || ""))
      ),
    [timelines]
  );

  const activeTimeline = useMemo(() => {
    if (timelineId) {
      const exact = timelines.find((t) => t.timelineId === timelineId);
      if (exact) return exact;
    }
    if (videoId) {
      const byYt = timelines.find(
        (t) =>
          t.timelineId === `TIMELINE-YT-${videoId}` ||
          extractYouTubeVideoId(t.sourceUrl || "") === videoId
      );
      if (byYt) return byYt;
    }
    return null;
  }, [timelines, timelineId, videoId]);

  const sendHeartbeat = useCallback(
    async (overrides?: Partial<typeof stateRef.current>) => {
      const cur = { ...stateRef.current, ...(overrides ?? {}) };
      try {
        await fetch("/api/tv-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "tv_heartbeat",
            videoType: "youtube",
            videoId: cur.videoId,
            videoUrl: cur.videoUrl,
            title: cur.title,
            timelineId: cur.timelineId,
            bankId: cur.bankId,
            currentSec: Math.round(cur.currentSec),
            durationSec: Math.round(cur.durationSec),
            playbackRate: cur.playbackRate,
            isPlaying: cur.isPlaying,
            quizGate: cur.quizGate,
          }),
        });
      } catch {
        // Silent retry
      }
    },
    []
  );

  // Load On-Screen TV Quiz questions when quizGate opens in tv_remote or hybrid mode
  const loadOnScreenTvQuiz = useCallback(
    async (subtopic: string, bankToUse: string) => {
      setTvQuizLoading(true);
      setTvQuizTopic(subtopic);
      setTvQuizQuestions([]);
      setTvQuizIndex(0);
      setTvSelectedOpt(null);
      setTvCorrectCount(0);
      setTvWrongCount(0);
      setTvQuestionElapsedSec(0);

      if (!bankToUse) {
        setTvQuizLoading(false);
        return;
      }

      try {
        const res = await fetch("/api/tv-session", {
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
          setTvQuizQuestions(json.questions);
          if (json.matchedSubtopicLabel) {
            setTvQuizTopic(json.matchedSubtopicLabel);
          }
        }
      } catch {
        showToast("টিভিতে প্রশ্ন লোড করতে সমস্যা হয়েছে");
      } finally {
        setTvQuizLoading(false);
      }
    },
    [showToast]
  );

  // Auto-load On-Screen TV Quiz when quizGate activates in tv_remote or hybrid mode
  useEffect(() => {
    if (!quizGate?.active) {
      lastLoadedTvQuizKeyRef.current = "";
      return;
    }
    if (controlMode === "phone_only") return;
    const key = quizGate.markerKey || quizGate.triggeredAt || quizGate.subtopic;
    if (!key || lastLoadedTvQuizKeyRef.current === key) return;
    lastLoadedTvQuizKeyRef.current = key;
    const bankToUse = bankId || (banks[0]?.bankId ?? "");
    void loadOnScreenTvQuiz(quizGate.subtopic || "Topic Check", bankToUse);
  }, [quizGate, controlMode, bankId, banks, loadOnScreenTvQuiz]);

  // Per-question timer for On-Screen TV Quiz
  useEffect(() => {
    if (
      !quizGate?.active ||
      controlMode === "phone_only" ||
      tvQuizLoading ||
      tvSelectedOpt !== null ||
      tvQuizQuestions.length === 0
    ) {
      return;
    }
    const t = window.setInterval(() => {
      setTvQuestionElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [quizGate?.active, controlMode, tvQuizLoading, tvSelectedOpt, tvQuizQuestions.length]);

  const handleTvSelectOption = useCallback(
    async (optIdx: number) => {
      if (tvSelectedOpt !== null) return;
      const q = tvQuizQuestions[tvQuizIndex];
      if (!q) return;

      setTvSelectedOpt(optIdx);
      const isCorrect = optIdx === q.correctIndex;
      if (isCorrect) setTvCorrectCount((c) => c + 1);
      else setTvWrongCount((w) => w + 1);
      askedIdsRef.current.add(q.id);

      const bankToUse = stateRef.current.bankId || (banks[0]?.bankId ?? "");
      if (bankToUse) {
        try {
          await fetch("/api/tv-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "quiz_attempt",
              bankId: bankToUse,
              questionId: q.id,
              isCorrect,
              solveTimeSec: Math.max(1, tvQuestionElapsedSec),
            }),
          });
        } catch {
          // non-blocking
        }
      }
    },
    [tvSelectedOpt, tvQuizQuestions, tvQuizIndex, banks, tvQuestionElapsedSec]
  );

  const resumeFromGate = useCallback(() => {
    setQuizGate(null);
    playerRef.current?.playVideo();
    setIsPlaying(true);
    void sendHeartbeat({ isPlaying: true, quizGate: null });
  }, [sendHeartbeat]);

  const handleTvNextOrFinish = useCallback(() => {
    if (tvQuizIndex + 1 < tvQuizQuestions.length) {
      setTvQuizIndex((i) => i + 1);
      setTvSelectedOpt(null);
      setTvQuestionElapsedSec(0);
    } else {
      resumeFromGate();
      showToast("কুইজ সম্পূর্ণ! লেকচার আবার চালু হচ্ছে...");
    }
  }, [tvQuizIndex, tvQuizQuestions.length, resumeFromGate, showToast]);

  // Keyboard / Bluetooth Remote shortcuts (1/2/3/4 for A/B/C/D, Enter for Next) during TV Quiz
  useEffect(() => {
    if (!quizGate?.active || controlMode === "phone_only") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (tvSelectedOpt === null) {
        if (e.key === "1") void handleTvSelectOption(0);
        else if (e.key === "2") void handleTvSelectOption(1);
        else if (e.key === "3") void handleTvSelectOption(2);
        else if (e.key === "4") void handleTvSelectOption(3);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleTvNextOrFinish();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quizGate?.active, controlMode, tvSelectedOpt, handleTvSelectOption, handleTvNextOrFinish]);

  // Initial data fetch
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/tv-session", { cache: "no-store" });
        const json = (await res.json()) as TvInitResponse;
        if (cancelled) return;
        if (!res.ok || !json.ok) {
          setErrorMsg(json.error || "TV Session লোড করা যায়নি");
          setLoading(false);
          return;
        }
        setTimelines(json.timelines ?? []);
        setBanks(json.banks ?? []);
        setQrImageUrl(json.qrImageUrl ?? "");
        setQrRemoteUrl(json.qrRemoteUrl ?? "");
        if (json.session) {
          const s = json.session;
          lastProcessedSeqRef.current = s.commandSeq || 0;
          if (s.videoId) setVideoId(s.videoId);
          if (s.videoUrl) setVideoUrl(s.videoUrl);
          if (s.title) setTitle(s.title);
          if (s.timelineId) setTimelineId(s.timelineId);
          if (s.bankId) setBankId(s.bankId);
          else if (json.banks && json.banks.length > 0) setBankId(json.banks[0].bankId);
          if (s.playbackRate) setPlaybackRate(s.playbackRate);
          setQuizGate(s.quizGate ?? null);
        } else if (json.banks && json.banks.length > 0) {
          setBankId(json.banks[0].bankId);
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
  }, []);

  // Load YouTube IFrame API once
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.YT && typeof window.YT.Player === "function") {
      setYtReady(true);
      return;
    }
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      setYtReady(true);
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
  }, []);

  // Mount or switch YouTube player
  useEffect(() => {
    if (!ytReady || !videoId) return;
    if (playerRef.current && playerReadyRef.current) {
      if (lastLoadedVideoIdRef.current !== videoId) {
        lastLoadedVideoIdRef.current = videoId;
        triggeredMarkersRef.current = new Set();
        lastTimeSecRef.current = 0;
        playerRef.current.loadVideoById(videoId, 0);
        try {
          playerRef.current.setPlaybackRate(stateRef.current.playbackRate);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!window.YT || typeof window.YT.Player !== "function") return;
    lastLoadedVideoIdRef.current = videoId;
    triggeredMarkersRef.current = new Set();
    lastTimeSecRef.current = 0;

    const player = new window.YT.Player("mission100-tv-yt-player", {
      videoId,
      playerVars: {
        autoplay: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        enablejsapi: 1,
        iv_load_policy: 3,
      },
      events: {
        onReady: () => {
          playerReadyRef.current = true;
          try {
            player.setPlaybackRate(stateRef.current.playbackRate);
          } catch {
            // ignore
          }
        },
        onStateChange: (e: YTPlayerStateEvent) => {
          const playing = e.data === 1;
          setIsPlaying(playing);
          try {
            const cur = player.getCurrentTime() || 0;
            const dur = player.getDuration() || 0;
            setCurrentSec(cur);
            setDurationSec(dur);
          } catch {
            // ignore
          }
        },
      },
    });
    playerRef.current = player;
  }, [ytReady, videoId]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
        playerReadyRef.current = false;
      }
    };
  }, []);

  // 1-second time ticker + Auto-Checkpoint Quiz Gate watcher
  useEffect(() => {
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current) return;
      try {
        const cur = p.getCurrentTime() || 0;
        const dur = p.getDuration() || 0;
        const pState = p.getPlayerState();
        const playingNow = pState === 1;
        setCurrentSec(cur);
        if (dur > 0) setDurationSec(dur);
        setIsPlaying(playingNow);

        const prev = lastTimeSecRef.current;
        lastTimeSecRef.current = cur;

        if (
          playingNow &&
          !stateRef.current.quizGate?.active &&
          activeTimeline &&
          activeTimeline.markers.length > 0 &&
          cur > prev &&
          cur - prev <= 4
        ) {
          for (const m of activeTimeline.markers) {
            if (m.timeSec <= 5) continue;
            const mKey = `${activeTimeline.timelineId}:${m.timeSec}:${m.subtopic}`;
            if (triggeredMarkersRef.current.has(mKey)) continue;
            if (prev < m.timeSec && cur >= m.timeSec) {
              triggeredMarkersRef.current.add(mKey);
              p.pauseVideo();
              const gate: TvQuizGateState = {
                active: true,
                subtopic: m.subtopic,
                markerKey: mKey,
                triggeredAt: new Date().toISOString(),
              };
              setIsPlaying(false);
              setQuizGate(gate);
              showToast(`Quiz Gate: ${m.subtopic}`);
              if (stateRef.current.controlMode !== "tv_remote") {
                void sendHeartbeat({
                  isPlaying: false,
                  currentSec: cur,
                  durationSec: dur,
                  quizGate: gate,
                });
              }
              break;
            }
          }
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTimeline, sendHeartbeat, showToast]);

  // 3-second heartbeat (paused when in tv_remote-only mode to save bandwidth)
  useEffect(() => {
    if (controlMode === "tv_remote") return;
    const hb = window.setInterval(() => {
      if (stateRef.current.videoId) {
        void sendHeartbeat();
      }
    }, 3000);
    return () => window.clearInterval(hb);
  }, [controlMode, sendHeartbeat]);

  // 1.5-second Phone Remote command polling (paused in tv_remote-only mode)
  useEffect(() => {
    if (controlMode === "tv_remote") return;
    const poll = window.setInterval(async () => {
      try {
        const res = await fetch("/api/tv-session?lite=1", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as TvLiteResponse;
        const session = json.session;
        if (!session) return;

        if (session.bankId && session.bankId !== stateRef.current.bankId) {
          setBankId(session.bankId);
        }

        const cmd = session.lastCommand;
        if (!cmd || cmd.seq <= lastProcessedSeqRef.current) return;
        lastProcessedSeqRef.current = cmd.seq;

        const p = playerRef.current;
        if (cmd.type === "play") {
          setQuizGate(null);
          p?.playVideo();
          setIsPlaying(true);
          showToast("Phone Remote: Play");
        } else if (cmd.type === "pause") {
          p?.pauseVideo();
          setIsPlaying(false);
          showToast("Phone Remote: Pause");
        } else if (cmd.type === "seek" && typeof cmd.value === "number") {
          p?.seekTo(Math.max(0, cmd.value), true);
          lastTimeSecRef.current = Math.max(0, cmd.value);
          setCurrentSec(Math.max(0, cmd.value));
          showToast(`Seek: ${formatSecToMMSS(cmd.value)}`);
        } else if (cmd.type === "seek_delta" && typeof cmd.value === "number") {
          const cur = p && playerReadyRef.current ? p.getCurrentTime() : stateRef.current.currentSec;
          const nextSec = Math.max(0, cur + cmd.value);
          p?.seekTo(nextSec, true);
          lastTimeSecRef.current = nextSec;
          setCurrentSec(nextSec);
          showToast(`${cmd.value > 0 ? "+" : ""}${cmd.value}s`);
        } else if (cmd.type === "rate" && typeof cmd.value === "number") {
          setPlaybackRate(cmd.value);
          try {
            p?.setPlaybackRate(cmd.value);
          } catch {
            // ignore
          }
          showToast(`Speed: ${cmd.value}x`);
        } else if (cmd.type === "load_video" && cmd.videoUrl) {
          const nextYtId = extractYouTubeVideoId(cmd.videoUrl);
          if (nextYtId) {
            setVideoId(nextYtId);
            setVideoUrl(cmd.videoUrl);
            setTitle(cmd.videoTitle || `YouTube Lecture (${nextYtId})`);
            setTimelineId(`TIMELINE-YT-${nextYtId}`);
            if (cmd.bankId) setBankId(cmd.bankId);
            setQuizGate(null);
            showToast(`Cast from Phone: ${cmd.videoTitle || nextYtId}`);
          }
        } else if (cmd.type === "start_quiz") {
          p?.pauseVideo();
          setIsPlaying(false);
          const gate: TvQuizGateState = {
            active: true,
            subtopic: cmd.subtopic || "Topic Check",
            markerKey: cmd.markerKey || `remote-${cmd.seq}`,
            triggeredAt: cmd.issuedAt || new Date().toISOString(),
          };
          setQuizGate(gate);
          showToast(`Quiz Started: ${gate.subtopic}`);
        } else if (cmd.type === "finish_quiz") {
          setQuizGate(null);
          p?.playVideo();
          setIsPlaying(true);
          showToast("Phone Quiz Complete! Resuming...");
        }
      } catch {
        // ignore
      }
    }, 1500);
    return () => window.clearInterval(poll);
  }, [controlMode, showToast]);

  const handleLoadUrl = () => {
    const raw = urlInput.trim();
    const ytId = extractYouTubeVideoId(raw);
    if (!ytId) {
      showToast("সঠিক YouTube লিংক বা ১১-অক্ষরের Video ID দিন");
      return;
    }
    const matchingTl = timelines.find(
      (t) => t.timelineId === `TIMELINE-YT-${ytId}` || extractYouTubeVideoId(t.sourceUrl || "") === ytId
    );
    const nextTitle = matchingTl?.videoTitle || `YouTube Lecture (${ytId})`;
    const nextBank = matchingTl?.linkedBankId || bankId;
    setVideoId(ytId);
    setVideoUrl(raw);
    setTitle(nextTitle);
    setTimelineId(matchingTl?.timelineId || `TIMELINE-YT-${ytId}`);
    if (nextBank) setBankId(nextBank);
    setQuizGate(null);
    setUrlInput("");
    if (controlMode !== "tv_remote") {
      void sendHeartbeat({
        videoId: ytId,
        videoUrl: raw,
        title: nextTitle,
        timelineId: matchingTl?.timelineId || `TIMELINE-YT-${ytId}`,
        bankId: nextBank,
        currentSec: 0,
        quizGate: null,
      });
    }
  };

  const handleSelectTimeline = (tl: LectureTimelinePayload) => {
    const ytId = extractYouTubeVideoId(tl.sourceUrl || tl.timelineId || "");
    if (!ytId) {
      showToast("এই টাইমলাইনটি YouTube ভিডিওর নয়");
      return;
    }
    const nextBank = tl.linkedBankId || bankId;
    setVideoId(ytId);
    setVideoUrl(tl.sourceUrl || `https://www.youtube.com/watch?v=${ytId}`);
    setTitle((tl.videoTitle || tl.chapter || tl.timelineId));
    setTimelineId(tl.timelineId);
    if (nextBank) setBankId(nextBank);
    setQuizGate(null);
    if (controlMode !== "tv_remote") {
      void sendHeartbeat({
        videoId: ytId,
        videoUrl: tl.sourceUrl || `https://www.youtube.com/watch?v=${ytId}`,
        title: (tl.videoTitle || tl.chapter || tl.timelineId),
        timelineId: tl.timelineId,
        bankId: nextBank,
        currentSec: 0,
        quizGate: null,
      });
    }
  };

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p || !playerReadyRef.current) return;
    if (isPlaying) {
      p.pauseVideo();
      setIsPlaying(false);
    } else {
      setQuizGate(null);
      p.playVideo();
      setIsPlaying(true);
    }
  };

  const seekBy = (delta: number) => {
    const p = playerRef.current;
    if (!p || !playerReadyRef.current) return;
    const next = Math.max(0, (p.getCurrentTime() || 0) + delta);
    p.seekTo(next, true);
    lastTimeSecRef.current = next;
    setCurrentSec(next);
  };

  const seekToSec = (sec: number) => {
    const p = playerRef.current;
    if (!p || !playerReadyRef.current) return;
    p.seekTo(Math.max(0, sec), true);
    lastTimeSecRef.current = Math.max(0, sec);
    setCurrentSec(Math.max(0, sec));
  };

  const changeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    try {
      playerRef.current?.setPlaybackRate(rate);
    } catch {
      // ignore
    }
    if (controlMode !== "tv_remote") {
      void sendHeartbeat({ playbackRate: rate });
    }
  };

  const triggerManualQuiz = (subtopicLabel?: string) => {
    const p = playerRef.current;
    p?.pauseVideo();
    setIsPlaying(false);
    const gate: TvQuizGateState = {
      active: true,
      subtopic: subtopicLabel || title || "Topic Check",
      markerKey: `tv-manual-${Date.now()}`,
      triggeredAt: new Date().toISOString(),
    };
    setQuizGate(gate);
    if (controlMode !== "tv_remote") {
      void sendHeartbeat({ isPlaying: false, quizGate: gate });
    }
    showToast(
      controlMode === "phone_only"
        ? "ফোনে কুইজ পাঠানো হয়েছে!"
        : "টিভিতে কুইজ শুরু হয়েছে!"
    );
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Silk fallback
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0E110C] text-[#F4F3EE] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Tv className="w-12 h-12 text-[#A8C66C] animate-pulse" />
          <p className="text-lg font-medium">Fire TV Study Mode লোড হচ্ছে...</p>
        </div>
      </div>
    );
  }

  const currentTvQ = tvQuizQuestions[tvQuizIndex] ?? null;

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-[#0E110C] text-[#F4F3EE] flex flex-col select-none"
    >
      {/* Top TV Header Bar with 3-Mode Control Switcher */}
      <header className="px-5 py-3 border-b border-white/10 bg-[#151A12] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] flex items-center gap-2 text-sm font-semibold transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Close TV
            </button>
          ) : (
            <Link
              href="/?desktop=1"
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] flex items-center gap-2 text-sm font-semibold transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </Link>
          )}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#2C3618] border border-[#A8C66C]/40 text-[#D9F0A3] text-xs font-bold tracking-wide">
            <Tv className="w-4 h-4" />
            FIRE TV OS
          </div>
          <h1 className="text-sm md:text-base font-bold truncate max-w-[26vw]">{title}</h1>
        </div>

        {/* 3-Mode Switcher: TV Bluetooth Remote / Hybrid / Phone Only */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-black/50 border border-white/15">
          <button
            type="button"
            onClick={() => handleChangeControlMode("tv_remote")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition ${
              controlMode === "tv_remote"
                ? "bg-[#A8C66C] text-[#0E110C]"
                : "text-white/75 hover:bg-white/10"
            }`}
            title="Zero phone battery drain — use Fire TV Bluetooth remote only"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            TV Remote
          </button>
          <button
            type="button"
            onClick={() => handleChangeControlMode("hybrid")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition ${
              controlMode === "hybrid"
                ? "bg-[#A8C66C] text-[#0E110C]"
                : "text-white/75 hover:bg-white/10"
            }`}
            title="Use both Fire TV remote and Phone QR remote together"
          >
            <Layers className="w-3.5 h-3.5" />
            Both
          </button>
          <button
            type="button"
            onClick={() => handleChangeControlMode("phone_only")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition ${
              controlMode === "phone_only"
                ? "bg-[#A8C66C] text-[#0E110C]"
                : "text-white/75 hover:bg-white/10"
            }`}
            title="Solve quizzes on Phone QR Remote"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Phone
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAlwaysTv}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition ${
              alwaysTvOn
                ? "bg-[#A8C66C] text-[#0E110C] border-[#A8C66C]"
                : "bg-white/10 text-white/80 border-white/15 hover:bg-white/20"
            }`}
            title="Auto-open Fire TV Mode whenever hi.helloaura.in opens on this device"
          >
            {alwaysTvOn ? "Auto-TV: ON" : "Auto-TV: OFF"}
          </button>
          {controlMode !== "tv_remote" && (
            <button
              type="button"
              onClick={() => setShowQrModal((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#2C3618] hover:bg-[#3A4720] border border-[#A8C66C]/40 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] flex items-center gap-2 text-xs font-semibold text-[#E8F5C8] transition"
            >
              <QrCode className="w-4 h-4" />
              QR
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] text-xs font-semibold transition"
          >
            {showSidebar ? "Theater" : "Panel"}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="mx-5 mt-3 px-4 py-2.5 rounded-xl bg-red-950/70 border border-red-500/40 text-red-200 text-sm">
          {errorMsg}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#2C3618] border border-[#A8C66C] text-[#F4F3EE] text-sm font-semibold shadow-2xl">
          {toast}
        </div>
      )}

      {/* Main TV Split Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        {/* Left: Clean YouTube Stage + D-Pad Control Dock */}
        <div className={showSidebar ? "lg:col-span-8 flex flex-col gap-3" : "lg:col-span-12 flex flex-col gap-3"}>
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl">
            {videoId ? (
              <div id="mission100-tv-yt-player" className="w-full h-full" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center gap-4">
                <div className="w-20 h-20 rounded-3xl bg-[#2C3618] border border-[#A8C66C]/40 flex items-center justify-center">
                  <Youtube className="w-10 h-10 text-[#D9F0A3]" />
                </div>
                <div className="max-w-lg space-y-2">
                  <h2 className="text-2xl font-bold">Fire TV-তে লেকচার শুরু করুন</h2>
                  <p className="text-sm text-white/70">
                    {controlMode === "tv_remote"
                      ? "TV Bluetooth Remote মোড চালু আছে (ফোন ব্যাটারি ০% খরচ)। ডানদিক থেকে যেকোনো Saved Lecture সিলেক্ট করুন!"
                      : "ডানদিক থেকে Saved Lecture সিলেক্ট করুন অথবা ফোনে QR স্ক্যান করে YouTube Cast করুন।"}
                  </p>
                </div>
                {controlMode !== "tv_remote" && qrImageUrl && (
                  <div className="bg-white p-3 rounded-2xl shadow-xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrImageUrl} alt="Phone Remote QR" className="w-36 h-36" />
                  </div>
                )}
              </div>
            )}

            {/* Active Quiz Gate Overlay: Phone-Only OR Direct On-Screen TV Quiz (Bluetooth Remote Ready!) */}
            {quizGate?.active && controlMode === "phone_only" && (
              <div className="absolute inset-0 z-30 bg-[#0E110C]/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center gap-5">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#B91C1C]/20 border border-[#F87171]/50 text-[#FCA5A5] text-sm font-bold">
                  <Radio className="w-4 h-4 animate-pulse" />
                  NO-SKIP QUIZ GATE ACTIVE ON PHONE
                </div>
                <h2 className="text-2xl md:text-3xl font-extrabold max-w-2xl text-[#F4F3EE]">
                  {quizGate.subtopic}
                </h2>
                <p className="text-white/75 max-w-xl text-sm md:text-base">
                  ফোনে কুইজটি সম্পূর্ণ করুন — শেষ হলেই Fire TV অটোমেটিক আবার চলবে! অথবা নিচে ক্লিক করে টিভিতেই কুইজ দিন।
                </p>
                <div className="flex flex-wrap items-center justify-center gap-4">
                  {qrImageUrl && (
                    <div className="bg-white p-2.5 rounded-2xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qrImageUrl} alt="Scan for Quiz" className="w-32 h-32" />
                    </div>
                  )}
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode("tv_remote")}
                      className="px-6 py-3 rounded-2xl bg-[#A8C66C] hover:bg-[#B8D67C] text-[#0E110C] font-bold text-sm focus:outline-none focus:ring-4 focus:ring-white transition"
                    >
                      Solve on TV with Bluetooth Remote
                    </button>
                    <button
                      type="button"
                      onClick={resumeFromGate}
                      className="px-6 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition"
                    >
                      Resume TV Manually
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Big D-Pad Remote Control Dock */}
          <div className="p-4 rounded-2xl bg-[#151A12] border border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!videoId}
                className="px-5 py-3 rounded-xl bg-[#A8C66C] hover:bg-[#B8D67C] disabled:opacity-40 text-[#0E110C] font-extrabold text-sm flex items-center gap-2 focus:outline-none focus:ring-4 focus:ring-white transition"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                onClick={() => seekBy(-10)}
                disabled={!videoId}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 font-bold text-sm flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition"
              >
                <RotateCcw className="w-4 h-4" /> -10s
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                disabled={!videoId}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 font-bold text-sm flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition"
              >
                +10s <RotateCw className="w-4 h-4" />
              </button>
              <span className="ml-2 text-sm font-mono text-white/80">
                {formatSecToMMSS(currentSec)} / {formatSecToMMSS(durationSec)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => changeSpeed(rate)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:ring-4 focus:ring-[#A8C66C] transition ${
                    playbackRate === rate
                      ? "bg-[#A8C66C] text-[#0E110C]"
                      : "bg-white/10 hover:bg-white/20 text-white/85"
                  }`}
                >
                  {rate}x
                </button>
              ))}
              <button
                type="button"
                onClick={() => triggerManualQuiz()}
                disabled={!videoId}
                className="ml-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] hover:bg-[#DC2626] disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-white transition"
              >
                <Sparkles className="w-4 h-4" />
                Ask Quiz Now
              </button>
            </div>
          </div>
        </div>

        {/* Right: Mode Info / QR + Q-Bank + Saved Timelines */}
        {showSidebar && (
          <aside className="lg:col-span-4 flex flex-col gap-3 max-h-[82vh] overflow-y-auto pr-1">
            {controlMode === "tv_remote" ? (
              <div className="p-4 rounded-2xl bg-[#1C2416] border border-[#A8C66C]/40 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#D9F0A3]">
                  <Gamepad2 className="w-4 h-4" />
                  BLUETOOTH TV REMOTE MODE (0% PHONE BATTERY)
                </div>
                <p className="text-xs text-white/80 leading-relaxed">
                  ফোন ছাড়াই Fire TV-র Bluetooth রিমোট (Up/Down/OK) দিয়েই কুইজ দিন। ভুল উত্তর সরাসরি Wrong Vault-এ সেভ হবে!
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[#151A12] border border-white/10 flex items-center gap-4">
                {qrImageUrl && (
                  <div className="bg-white p-2 rounded-xl shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrImageUrl} alt="Phone Remote QR" className="w-24 h-24" />
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#D9F0A3]">
                    <Smartphone className="w-4 h-4" />
                    {controlMode === "hybrid" ? "HYBRID: TV REMOTE + PHONE" : "PHONE QUIZ REMOTE"}
                  </div>
                  <p className="text-xs text-white/75 leading-relaxed">
                    ফোনে Eco Battery Mode আছে — স্ক্রিন বন্ধ থাকলে ০% ব্যাটারি খরচ! অথবা টিভি রিমোট দিয়েও উত্তর দিতে পারবেন।
                  </p>
                </div>
              </div>
            )}

            {/* Direct YouTube URL Loader */}
            <div className="p-4 rounded-2xl bg-[#151A12] border border-white/10 space-y-2.5">
              <label className="text-xs font-bold text-white/70 uppercase tracking-wider">
                Play YouTube URL / Video ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleLoadUrl();
                  }}
                  placeholder="https://youtube.com/watch?v=..."
                  className="flex-1 px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-4 focus:ring-[#A8C66C]"
                />
                <button
                  type="button"
                  onClick={handleLoadUrl}
                  className="px-4 py-2.5 rounded-xl bg-[#A8C66C] text-[#0E110C] font-bold text-sm focus:outline-none focus:ring-4 focus:ring-white"
                >
                  Load
                </button>
              </div>

              <div className="pt-1">
                <label className="text-[11px] font-semibold text-white/60 block mb-1">
                  Linked Chapter Question Bank
                </label>
                <select
                  value={bankId}
                  onChange={(e) => {
                    setBankId(e.target.value);
                    if (controlMode !== "tv_remote") {
                      void sendHeartbeat({ bankId: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:ring-4 focus:ring-[#A8C66C]"
                >
                  <option value="">-- Select Q-Bank for Quizzes --</option>
                  {banks.map((b) => (
                    <option key={b.bankId} value={b.bankId}>
                      {b.subject}: {b.chapter} ({b.questionCount} Qs)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Active Timeline Markers */}
            {activeTimeline && activeTimeline.markers.length > 0 && (
              <div className="p-4 rounded-2xl bg-[#151A12] border border-[#A8C66C]/30 space-y-2">
                <div className="text-xs font-bold text-[#D9F0A3] uppercase tracking-wider">
                  Active Checkpoints ({activeTimeline.markers.length})
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {activeTimeline.markers.map((m, idx) => (
                    <div
                      key={`${m.timeSec}-${idx}`}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5 hover:bg-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => seekToSec(m.timeSec)}
                        className="flex-1 text-left text-xs flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#A8C66C] rounded-lg px-1 py-0.5"
                      >
                        <span className="font-mono text-[#D9F0A3] font-bold shrink-0">
                          {formatSecToMMSS(m.timeSec)}
                        </span>
                        <span className="truncate text-white/90">{m.subtopic}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerManualQuiz(m.subtopic)}
                        className="px-2.5 py-1 rounded-lg bg-[#2C3618] hover:bg-[#3A4720] text-[#D9F0A3] text-[11px] font-bold focus:outline-none focus:ring-2 focus:ring-white"
                      >
                        Quiz
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Saved YouTube Timelines List */}
            <div className="p-4 rounded-2xl bg-[#151A12] border border-white/10 space-y-2">
              <div className="text-xs font-bold text-white/70 uppercase tracking-wider">
                Saved YouTube Lectures ({ytTimelines.length})
              </div>
              {ytTimelines.length === 0 ? (
                <p className="text-xs text-white/50">
                  এখনো কোনো YouTube টাইমলাইন সেভ নেই। উপরে লিংক দিন বা ফোন থেকে Cast করুন।
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {ytTimelines.map((tl) => (
                    <button
                      key={tl.timelineId}
                      type="button"
                      onClick={() => handleSelectTimeline(tl)}
                      className={`w-full text-left p-2.5 rounded-xl border transition focus:outline-none focus:ring-4 focus:ring-[#A8C66C] ${
                        timelineId === tl.timelineId
                          ? "bg-[#2C3618] border-[#A8C66C]"
                          : "bg-white/5 hover:bg-white/10 border-white/10"
                      }`}
                    >
                      <div className="text-xs font-bold text-white line-clamp-1">{(tl.videoTitle || tl.chapter || tl.timelineId)}</div>
                      <div className="text-[11px] text-white/60 mt-0.5">
                        {tl.markers.length} checkpoints · {tl.subject || "YouTube"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Fullscreen Direct On-Screen TV Quiz Modal (Bluetooth D-Pad Remote Friendly!) */}
      {quizGate?.active && controlMode !== "phone_only" && (
        <div className="fixed inset-0 z-50 bg-[#0E110C]/95 backdrop-blur-md flex items-center justify-center p-4 md:p-8 overflow-y-auto">
          <div className="w-full max-w-4xl bg-[#151A12] border-2 border-[#A8C66C]/50 rounded-3xl p-6 md:p-8 shadow-2xl space-y-5 max-h-[94vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="px-3.5 py-1.5 rounded-full bg-[#2C3618] border border-[#A8C66C]/50 text-[#D9F0A3] text-xs font-extrabold uppercase">
                  {tvQuizTopic || quizGate.subtopic}
                </span>
                <span className="text-xs text-white/60 font-semibold">
                  Use Fire TV Bluetooth Remote (Up / Down / OK)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-sm font-mono font-bold text-[#D9F0A3]">
                  <Clock className="w-4 h-4" />
                  {formatSecToMMSS(tvQuestionElapsedSec)}
                </span>
                {tvQuizQuestions.length > 0 && (
                  <span className="text-sm font-bold text-white/80">
                    Q {tvQuizIndex + 1} / {tvQuizQuestions.length}
                  </span>
                )}
              </div>
            </div>

            {tvQuizLoading ? (
              <div className="py-16 text-center text-lg font-semibold text-white/80">
                টপিক অনুযায়ী প্রশ্ন লোড হচ্ছে...
              </div>
            ) : !currentTvQ ? (
              <div className="py-10 text-center space-y-4">
                <p className="text-base text-white/80">
                  এই চ্যাপ্টারের জন্য এখনো কোনো Q-Bank সিলেক্ট করা নেই বা প্রশ্ন পাওয়া যায়নি।
                </p>
                <div className="max-w-md mx-auto">
                  <select
                    value={bankId}
                    onChange={(e) => {
                      const nextB = e.target.value;
                      setBankId(nextB);
                      if (nextB) void loadOnScreenTvQuiz(quizGate.subtopic, nextB);
                    }}
                    className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/20 text-sm text-white focus:outline-none focus:ring-4 focus:ring-[#A8C66C]"
                  >
                    <option value="">-- Select Q-Bank --</option>
                    {banks.map((b) => (
                      <option key={b.bankId} value={b.bankId}>
                        {b.subject}: {b.chapter} ({b.questionCount} Qs)
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={resumeFromGate}
                  className="px-8 py-3.5 rounded-2xl bg-[#A8C66C] text-[#0E110C] font-extrabold text-base focus:outline-none focus:ring-4 focus:ring-white"
                >
                  Resume Fire TV Lecture
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className={currentTvQ.signedImageUrl ? "md:col-span-7 space-y-4" : "md:col-span-12 space-y-4"}>
                  <p className="text-lg md:text-xl font-bold text-white leading-relaxed">
                    {currentTvQ.prompt}
                  </p>

                  <div className="grid grid-cols-1 gap-3">
                    {currentTvQ.options.map((optText, idx) => {
                      const isPicked = tvSelectedOpt === idx;
                      const isRight = idx === currentTvQ.correctIndex;
                      let cls =
                        "bg-white/10 hover:bg-white/15 border-white/15 text-white";
                      if (tvSelectedOpt !== null) {
                        if (isRight)
                          cls =
                            "bg-emerald-900/70 border-emerald-400 text-emerald-100";
                        else if (isPicked)
                          cls = "bg-red-900/70 border-red-400 text-red-100";
                        else cls = "bg-white/5 border-white/10 text-white/50";
                      }
                      const optImg = currentTvQ.signedOptionImageUrls?.[idx] ?? null;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={tvSelectedOpt !== null}
                          onClick={() => void handleTvSelectOption(idx)}
                          className={`w-full text-left p-4 rounded-2xl border-2 transition focus:outline-none focus:ring-4 focus:ring-[#A8C66C] flex flex-col gap-2 ${cls}`}
                        >
                          <div className="flex items-start gap-3">
                            <span className="w-7 h-7 rounded-lg bg-black/40 flex items-center justify-center font-extrabold text-sm text-[#D9F0A3] shrink-0">
                              {OPTION_LETTERS[idx]}
                            </span>
                            <span className="text-base font-medium flex-1">{optText}</span>
                            {tvSelectedOpt !== null && isRight && (
                              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                            )}
                            {tvSelectedOpt !== null && isPicked && !isRight && (
                              <XCircle className="w-6 h-6 text-red-400 shrink-0" />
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
                </div>

                {currentTvQ.signedImageUrl && (
                  <div className="md:col-span-5 bg-white rounded-2xl p-3 border border-white/20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentTvQ.signedImageUrl}
                      alt="Question Diagram"
                      className="w-full max-h-72 object-contain mx-auto"
                    />
                  </div>
                )}

                {tvSelectedOpt !== null && (
                  <div className="md:col-span-12 space-y-3 pt-2 border-t border-white/10">
                    {tvSelectedOpt !== currentTvQ.correctIndex && (
                      <div className="px-4 py-2.5 rounded-xl bg-amber-950/70 border border-amber-400/50 text-amber-200 text-sm font-semibold">
                        ভুল উত্তর — সরাসরি Wrong Vault-এ সেভ হয়ে গেছে!
                      </div>
                    )}
                    {currentTvQ.explanation && (
                      <div className="p-4 rounded-2xl bg-white/5 text-sm text-white/85 leading-relaxed">
                        <span className="font-bold text-[#D9F0A3]">Explanation: </span>
                        {currentTvQ.explanation}
                      </div>
                    )}
                    <button
                      type="button"
                      autoFocus
                      onClick={handleTvNextOrFinish}
                      className="w-full py-4 rounded-2xl bg-[#A8C66C] hover:bg-[#B8D67C] text-[#0E110C] font-extrabold text-base focus:outline-none focus:ring-4 focus:ring-white transition"
                    >
                      {tvQuizIndex + 1 < tvQuizQuestions.length
                        ? `Next Question (${tvQuizIndex + 2}/${tvQuizQuestions.length}) — Press OK`
                        : `Finish (${tvCorrectCount}✓ / ${tvWrongCount}✗) & Resume Fire TV — Press OK`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Big QR Modal for Easy Distance Scanning */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="bg-[#151A12] border border-[#A8C66C]/50 rounded-3xl p-8 max-w-md w-full text-center space-y-4">
            <h2 className="text-xl font-extrabold text-[#D9F0A3]">Phone Quiz Remote স্ক্যান করুন</h2>
            {qrImageUrl && (
              <div className="bg-white p-4 rounded-2xl inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrImageUrl} alt="Phone Remote QR Large" className="w-56 h-56" />
              </div>
            )}
            <p className="text-xs text-white/70 break-all">{qrRemoteUrl}</p>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="w-full py-3 rounded-xl bg-[#A8C66C] text-[#0E110C] font-bold text-sm focus:outline-none focus:ring-4 focus:ring-white"
            >
              Close QR
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
