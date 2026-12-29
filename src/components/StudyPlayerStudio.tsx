"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FastForward,
  Film,
  Link2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  Rewind,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import {
  createMarkerId,
  DIFFICULTY_META,
  enforceNonOverlappingMarkers,
  extractYouTubeVideoId,
  makePermanentVideoTimelineId,
  formatSecToMMSS,
  formatSolveTime,
  getNeetPaceMeta,
  makeChapterBankId,
  makeLectureTimelineId,
  QUESTION_TAG_META,
  resolveQuestionImageSrc,
  type BankQuestion,
  type ChapterQuestionBankPayload,
  type LectureTimelinePayload,
  type TimelineMarker,
} from "@/lib/questionBank";
import { matchQuestionsForTopic, type TopicMatchHint } from "@/lib/topicMatcher";

export interface StudyPlayerLectureOption {
  id: string;
  subject: string;
  chapter: string;
  topic: string;
  lectureNo: string;
  faculty: string;
  date: string;
}

interface StudyPlayerStudioProps {
  todayLectures: StudyPlayerLectureOption[];
  allLectures: StudyPlayerLectureOption[];
  banksById: Record<string, ChapterQuestionBankPayload>;
  timelinesById: Record<string, LectureTimelinePayload>;
  selectedDate: string;
  isLocked: boolean;
  onSaveTimeline: (payload: LectureTimelinePayload, toastMsg?: string) => Promise<void>;
  onSaveBank: (payload: ChapterQuestionBankPayload, toastMsg?: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

type QuizPaceMode = "sprint10" | "full" | "revision";

interface CaptureVideoElement extends HTMLVideoElement {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
}

interface AutoTimelineApiResponse {
  ok?: boolean;
  mode?: "gemini" | "fallback";
  detectedSubtopic?: string | null;
  topicFinished?: boolean;
  confidence?: number;
  summary?: string;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const SPEEDS = [1, 1.25, 1.5, 1.75, 2] as const;
const AUDIO_CHUNK_MS = 18 * 1000; // 18s fast multimodal loop (8s audio + live 640px board frame)
const AUDIO_RECORD_MS = 8 * 1000;
const NO_BANK_VALUE = "__AUTO_AI__";

function captureOfflineBoardFrame(vid: HTMLVideoElement | null): string {
  if (!vid || vid.videoWidth <= 0 || vid.videoHeight <= 0) return "";
  try {
    const w = 640;
    const h = Math.max(240, Math.round((vid.videoHeight / vid.videoWidth) * w));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(vid, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
    const idx = dataUrl.indexOf(",");
    return idx >= 0 ? dataUrl.slice(idx + 1) : "";
  } catch {
    return "";
  }
}

export function StudyPlayerStudio({
  todayLectures,
  allLectures,
  banksById,
  timelinesById,
  selectedDate,
  isLocked,
  onSaveTimeline,
  onSaveBank,
  onNotify,
}: StudyPlayerStudioProps) {
  const lectureList = useMemo(
    () => (todayLectures.length > 0 ? todayLectures : allLectures.slice(0, 60)),
    [todayLectures, allLectures]
  );

  const [selectedLectureId, setSelectedLectureId] = useState<string>(lectureList[0]?.id || "");
  const activeLecture = useMemo(
    () =>
      allLectures.find((l) => l.id === selectedLectureId) ??
      lectureList[0] ??
      null,
    [allLectures, lectureList, selectedLectureId]
  );

  const populatedBanks = useMemo(
    () =>
      Object.values(banksById)
        .filter((b) => b.questions.length > 0)
        .sort((a, b) => b.questions.length - a.questions.length),
    [banksById]
  );

  const lectureBankId = activeLecture
    ? makeChapterBankId(activeLecture.subject, activeLecture.chapter)
    : "";

  const [manualBankId, setManualBankId] = useState<string>(NO_BANK_VALUE);

  const activeBankId = useMemo(() => {
    if (manualBankId === NO_BANK_VALUE) return "";
    if (manualBankId && banksById[manualBankId]?.questions.length) {
      return manualBankId;
    }
    if (lectureBankId && banksById[lectureBankId]?.questions.length) {
      return lectureBankId;
    }
    return "";
  }, [manualBankId, lectureBankId, banksById]);

  const activeBank = activeBankId ? banksById[activeBankId] ?? null : null;

  // Local Video File or Attached Video Link State (Zero Upload!)
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string>("");
  const [attachedFileSize, setAttachedFileSize] = useState<number>(0);
  const [attachedLinkInput, setAttachedLinkInput] = useState<string>("");
  const [attachedVideoLink, setAttachedVideoLink] = useState<string>("");
  const [purgingBloat, setPurgingBloat] = useState<boolean>(false);

  const permanentIdMeta = useMemo(
    () =>
      makePermanentVideoTimelineId({
        url: attachedVideoLink || undefined,
        fileName: videoFileName || undefined,
        fileSize: attachedFileSize || undefined,
        fallbackLectureId: activeLecture?.id,
      }),
    [attachedVideoLink, videoFileName, attachedFileSize, activeLecture?.id]
  );

  const activeTimelineId =
    permanentIdMeta.timelineId || (activeLecture ? makeLectureTimelineId(activeLecture.id) : "");
  const savedTimeline = activeTimelineId
    ? timelinesById[activeTimelineId] ??
      (activeLecture ? timelinesById[makeLectureTimelineId(activeLecture.id)] ?? null : null)
    : null;
  const attachedYouTubeId = useMemo(
    () => extractYouTubeVideoId(attachedVideoLink),
    [attachedVideoLink]
  );

  const bankSubtopics = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();
    for (const q of activeBank?.questions ?? []) {
      const s = q.subtopic.trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        list.push(s);
      }
    }
    return list;
  }, [activeBank]);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [currentSec, setCurrentSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1.5);
  const [paceMode, setPaceMode] = useState<QuizPaceMode>("sprint10");

  // Auto-Timeline Engine State
  const [aiStatus, setAiStatus] = useState<string>("Ready — Load local .mp4/.webm to start");
  const [aiModeBadge, setAiModeBadge] = useState<"cached" | "ai_listening" | "auto_split">(
    "auto_split"
  );
  const [triggeredMarkerIds, setTriggeredMarkerIds] = useState<string[]>([]);
  const [askedQuestionIds, setAskedQuestionIds] = useState<string[]>([]);
  const lastGateClosedAtRef = useRef<number>(0);
  const [autoPopupEnabled, setAutoPopupEnabled] = useState<boolean>(true);
  const lastSeekAtRef = useRef<number>(0);
  const prevPlaybackSecRef = useRef<number>(0);

  // Active Auto-Pause Quiz Gate State
  const [activeGateSubtopic, setActiveGateSubtopic] = useState<string | null>(null);
  const [activeGateQuestions, setActiveGateQuestions] = useState<BankQuestion[]>([]);
  const [gateIndex, setGateIndex] = useState<number>(0);
  const [gateAnswers, setGateAnswers] = useState<Record<string, number>>({});
  const [gateElapsedSec, setGateElapsedSec] = useState<number>(0);
  const [gateSolveTimes, setGateSolveTimes] = useState<Record<string, number>>({});

  const playerStageRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunkTimerRef = useRef<number | null>(null);

  const togglePlayerFullscreen = useCallback(async () => {
    const stage = playerStageRef.current;
    if (!stage) return;
    try {
      if (document.fullscreenElement === stage) {
        await document.exitFullscreen();
      } else {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
        await stage.requestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen rejection
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      const stage = playerStageRef.current;
      // If user somehow entered native <video> fullscreen, upgrade to wrapper fullscreen so Quiz Gate stays visible!
      if (fsEl && videoRef.current && fsEl === videoRef.current && stage) {
        void document
          .exitFullscreen()
          .then(() => stage.requestFullscreen())
          .catch(() => {});
        return;
      }
      setIsFullscreen(Boolean(stage && fsEl === stage));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "f" || e.key === "F") && videoUrl) {
        e.preventDefault();
        void togglePlayerFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [videoUrl, togglePlayerFullscreen]);

  // Clean up object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Compute Effective Markers: ONLY real AI-detected or permanently saved markers!
  // Never inject fake 20-subtopic evenly-spaced timestamps from an unrelated Q-Bank!
  const effectiveMarkers = useMemo<TimelineMarker[]>(() => {
    if (savedTimeline && savedTimeline.markers.length > 0) {
      return enforceNonOverlappingMarkers(savedTimeline.markers, 20);
    }
    return [];
  }, [savedTimeline]);

  useEffect(() => {
    if (savedTimeline && savedTimeline.markers.length > 0) {
      setAiModeBadge("cached");
      setAiStatus(
        `Live AI Timeline Active (${savedTimeline.markers.length} real topics saved)`
      );
    } else if (videoUrl) {
      setAiModeBadge("ai_listening");
      setAiStatus(
        "🎙️ Gemini AI (Board + Voice) Ready — Play video to auto-create real timestamps every ~18s!"
      );
    } else {
      setAiModeBadge("auto_split");
      setAiStatus("Ready — Load local .mp4/.webm to start live AI Board + Audio timeline");
    }
  }, [savedTimeline, videoUrl]);

  const topicMatchHintCacheRef = useRef<Map<string, TopicMatchHint>>(new Map());

  const openQuizGateForSubtopic = useCallback(
    async (subtopic: string) => {
      if (!activeBank || activeBank.questions.length === 0) return;
      const askedSet = new Set(askedQuestionIds);
      const cacheKey = `${activeBank.bankId}::${subtopic.trim().toLowerCase()}`;
      let hint: TopicMatchHint | null = topicMatchHintCacheRef.current.get(cacheKey) ?? null;

      // Step 1: Fast local 2-level semantic match with strict domain concept anchors
      let matchRes = matchQuestionsForTopic(activeBank.questions, subtopic, {
        count: paceMode === "sprint10" ? 10 : 12,
        askedIds: askedSet,
        aiHint: hint,
      });

      // Step 2: If local confidence is under 0.85 and not yet AI-routed, query Intermediate AI Engine
      if (!hint && matchRes.confidence < 0.85) {
        try {
          const uniqueSubs = Array.from(
            new Set(activeBank.questions.map((q) => q.subtopic.trim()).filter(Boolean))
          );
          const resp = await fetch("/api/quiz-match", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              timestampLabel: subtopic,
              subject: activeBank.subject,
              chapter: activeBank.chapter,
              availableSubtopics: uniqueSubs,
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              ok?: boolean;
              matchedSubtopics?: string[];
              targetKeywords?: string[];
              excludeKeywords?: string[];
              refinedLabel?: string;
            };
            if (data.ok) {
              hint = {
                matchedSubtopics: data.matchedSubtopics,
                targetKeywords: data.targetKeywords,
                excludeKeywords: data.excludeKeywords,
                refinedLabel: data.refinedLabel,
              };
              topicMatchHintCacheRef.current.set(cacheKey, hint);
              matchRes = matchQuestionsForTopic(activeBank.questions, subtopic, {
                count: paceMode === "sprint10" ? 10 : 12,
                askedIds: askedSet,
                aiHint: hint,
              });
            }
          }
        } catch {
          // Graceful fallback to local semantic score
        }
      }

      const matching = matchRes.questions;
      if (matching.length === 0) return;

      let picked: BankQuestion[];
      if (paceMode === "revision") {
        const rev = matching.filter((q) => q.wrongCount > 0 || q.isImportant);
        picked = rev.length > 0 ? rev : matching.slice(0, 10);
      } else if (paceMode === "sprint10") {
        const unsolved = matching.filter((q) => q.solvedCount === 0);
        const pool = unsolved.length > 0 ? unsolved : matching;
        const order: Record<string, number> = { Easy: 0, Medium: 1, Hard: 2 };
        picked = [...pool]
          .sort((a, b) => (order[a.difficulty] ?? 1) - (order[b.difficulty] ?? 1))
          .slice(0, 10);
      } else {
        const unsolved = matching.filter((q) => q.solvedCount === 0);
        picked = (unsolved.length > 0 ? unsolved : matching).slice(0, 10);
      }

      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      setAskedQuestionIds((prev) => Array.from(new Set([...prev, ...picked.map((q) => q.id)])));
      setActiveGateSubtopic(matchRes.matchedSubtopicLabel || subtopic);
      setActiveGateQuestions(picked);
      setGateIndex(0);
      setGateAnswers({});
      setGateElapsedSec(0);
      setGateSolveTimes({});
    },
    [activeBank, askedQuestionIds, paceMode]
  );

  // Layer 2: Fast Multimodal Board Frame + 8s Audio AI Scanner (Works with OR without Q-Bank!)
  const sendMultimodalChunkToAi = useCallback(
    async (blob: Blob | null) => {
      const vid = videoRef.current;
      if (!vid || vid.paused) return;
      try {
        const frameBase64 = captureOfflineBoardFrame(vid);
        let audioBase64 = "";
        if (blob && blob.size >= 1500) {
          audioBase64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const s = typeof reader.result === "string" ? reader.result : "";
              const i = s.indexOf(",");
              resolve(i >= 0 ? s.slice(i + 1) : s);
            };
            reader.readAsDataURL(blob);
          });
        }
        if (!frameBase64 && !audioBase64) return;

        const existingMarkers = savedTimeline?.markers ?? [];
        const covered = existingMarkers.map((m) => m.subtopic);
        const nowSec = Math.round(vid.currentTime || 0);
        const cleanTitle = videoFileName
          ? videoFileName.replace(/\.[^.]+$/, "")
          : activeLecture?.chapter || "NEET Lecture";

        setAiModeBadge("ai_listening");
        setAiStatus(
          frameBase64
            ? "👁️ Gemini AI reading blackboard + teacher voice..."
            : "🎙️ Gemini AI listening to teacher..."
        );

        const res = await fetch("/api/auto-timeline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: audioBase64 || undefined,
            frameBase64: frameBase64 || undefined,
            mimeType: blob?.type || "audio/webm",
            videoTitle: cleanTitle,
            chapter: activeBank ? activeBank.chapter : cleanTitle,
            subject: activeBank ? activeBank.subject : "General",
            subtopics: bankSubtopics,
            currentSec: nowSec,
            alreadyCoveredSubtopics: covered,
          }),
        });
        const json = (await res.json()) as AutoTimelineApiResponse;
        if (json.mode === "gemini") {
          setAiModeBadge("ai_listening");
          const detected = String(json.detectedSubtopic || "").trim();
          if (detected) {
            setAiStatus(
              `✓ AI Detected: "${detected}"${json.summary ? ` — ${json.summary}` : ""}`
            );
            const isDup = existingMarkers.some(
              (m) =>
                m.subtopic.toLowerCase() === detected.toLowerCase() ||
                Math.abs(m.timeSec - nowSec) < 25
            );
            if (!isDup) {
              const newMarker: TimelineMarker = {
                id: createMarkerId(),
                timeSec: nowSec,
                subtopic: detected,
                source: "ai_audio",
                summary: json.summary,
                createdAt: new Date().toISOString(),
              };
              const nextPayload: LectureTimelinePayload = {
                version: 1,
                timelineId: activeTimelineId,
                lectureId: activeLecture?.id || activeTimelineId,
                subject: activeBank ? activeBank.subject : "General",
                chapter: activeBank ? activeBank.chapter : cleanTitle,
                sourceType: "offline",
                videoTitle: cleanTitle,
                durationSec: Math.round(durationSec),
                markers: [...existingMarkers, newMarker].sort(
                  (a, b) => a.timeSec - b.timeSec
                ),
                updatedAt: new Date().toISOString(),
              };
              setTriggeredMarkerIds((prev) => [...prev, newMarker.id]);
              if (!isLocked) {
                await onSaveTimeline(
                  nextPayload,
                  `AI Pinned "${detected}" at ${formatSecToMMSS(nowSec)} ✓`
                );
              }
              if (activeBank && json.topicFinished) {
                openQuizGateForSubtopic(detected);
              }
            }
          } else {
            setAiStatus("🎙️ Listening... waiting for clear topic on board or voice");
          }
        } else {
          setAiModeBadge("auto_split");
          setAiStatus(
            json.summary
              ? `⚠️ ${json.summary}`
              : "AI Standby — check GEMINI_API_KEY on Render"
          );
        }
      } catch {
        // Silent fallback — never interrupt study
      }
    },
    [
      activeLecture,
      activeBank,
      videoFileName,
      bankSubtopics,
      savedTimeline,
      activeTimelineId,
      durationSec,
      isLocked,
      onSaveTimeline,
      openQuizGateForSubtopic,
    ]
  );

  // Fast 18s Multimodal Scanner (8s Audio + Live Board Frame) — runs on ANY playing offline video!
  useEffect(() => {
    let active = true;
    let initialTimer: number | null = null;
    let stopRecordTimer: number | null = null;

    const stopScanner = () => {
      active = false;
      if (initialTimer) window.clearTimeout(initialTimer);
      if (stopRecordTimer) window.clearTimeout(stopRecordTimer);
      if (chunkTimerRef.current) {
        window.clearInterval(chunkTimerRef.current);
        chunkTimerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      recorderRef.current = null;
    };

    if (!isPlaying || !videoRef.current) {
      stopScanner();
      return;
    }

    const runOneCycle = () => {
      if (!active || !videoRef.current || videoRef.current.paused) return;
      const vid = videoRef.current as CaptureVideoElement;
      const streamFn = vid.captureStream ?? vid.mozCaptureStream;
      if (typeof MediaRecorder === "undefined" || !streamFn) {
        // Vision-only fallback if MediaRecorder unavailable
        void sendMultimodalChunkToAi(null);
        return;
      }
      try {
        const fullStream = streamFn.call(vid);
        const audioTracks = fullStream.getAudioTracks();
        if (audioTracks.length === 0) {
          void sendMultimodalChunkToAi(null);
          return;
        }
        const audioOnlyStream = new MediaStream(audioTracks);
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const rec = new MediaRecorder(audioOnlyStream, {
          mimeType,
          audioBitsPerSecond: 16000,
        });
        const chunks: Blob[] = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onstop = () => {
          const combined =
            chunks.length > 0
              ? new Blob(chunks.splice(0, chunks.length), { type: mimeType })
              : null;
          if (active) void sendMultimodalChunkToAi(combined);
        };
        recorderRef.current = rec;
        rec.start();
        stopRecordTimer = window.setTimeout(() => {
          if (rec.state === "recording") {
            try {
              rec.stop();
            } catch {
              // ignore
            }
          }
        }, AUDIO_RECORD_MS);
      } catch {
        void sendMultimodalChunkToAi(null);
      }
    };

    // First scan starts 3s after play, then every 18s!
    initialTimer = window.setTimeout(() => {
      runOneCycle();
      chunkTimerRef.current = window.setInterval(runOneCycle, AUDIO_CHUNK_MS);
    }, 3000);

    return stopScanner;
  }, [isPlaying, sendMultimodalChunkToAi]);

  // Monitor playback time & auto-trigger Quiz Gate on cached or auto-split checkpoints!
  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const now = vid.currentTime;
    const prev = prevPlaybackSecRef.current;
    prevPlaybackSecRef.current = now;
    setCurrentSec(now);

    // Never pop up if Auto-Popup is OFF, during rewind/scrubbing, or within 4s of any seek!
    if (!autoPopupEnabled) return;
    if (vid.seeking || Date.now() - lastSeekAtRef.current < 4000) return;
    const delta = now - prev;
    if (delta < 0 || delta > 3.5) return; // Ignore rewind or forward jump!

    if (activeGateSubtopic || effectiveMarkers.length === 0) return;
    if (Date.now() - lastGateClosedAtRef.current < 20_000) return;
    for (const marker of effectiveMarkers) {
      if (
        !triggeredMarkerIds.includes(marker.id) &&
        now >= marker.timeSec &&
        now <= marker.timeSec + 3
      ) {
        setTriggeredMarkerIds((prevIds) => [...prevIds, marker.id]);
        openQuizGateForSubtopic(marker.subtopic);
        break;
      }
    }
  };

  function handleSelectLocalVideo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setVideoFileName(file.name);
    setAttachedFileSize(file.size);
    setAttachedVideoLink("");
    setTriggeredMarkerIds([]);
    setAskedQuestionIds([]);
    setActiveGateSubtopic(null);

    // Auto-detect matching Chapter Question Bank from offline video filename!
    const cleanFile = file.name.toLowerCase().replace(/[^a-z0-9]+/g, " ");
    let bestBank: ChapterQuestionBankPayload | null = null;
    let bestScore = 0;
    for (const b of populatedBanks) {
      const words = `${b.subject} ${b.chapter}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4);
      let sc = 0;
      for (const w of words) {
        if (cleanFile.includes(w)) sc += 3;
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestBank = b;
      }
    }
    if (bestBank && bestScore >= 3) {
      setManualBankId(bestBank.bankId);
      onNotify(
        `অটো-লিংক হয়েছে: "${bestBank.subject} · ${bestBank.chapter}" (${bestBank.questions.length} Qs) — Play করলেই AI বোর্ড+অডিও টাইমলাইন ও কুইজ চলবে ✓`
      );
    } else {
      setManualBankId(NO_BANK_VALUE);
      onNotify(
        `Loaded "${file.name}" · Live AI Board + Voice Timeline মোড চালু! Play করলেই ~১০ সেকেন্ডে আসল টপিক টাইমস্ট্যাম্প তৈরি হবে ✓`
      );
    }
  }

  const activeGateQuestionId = activeGateQuestions[gateIndex]?.id ?? null;
  const isCurrentGateAnswered = Boolean(
    activeGateQuestionId && gateAnswers[activeGateQuestionId] !== undefined
  );

  useEffect(() => {
    setGateElapsedSec(0);
  }, [activeGateSubtopic, activeGateQuestionId]);

  useEffect(() => {
    if (!activeGateSubtopic || !activeGateQuestionId || isCurrentGateAnswered) return;
    const id = window.setInterval(() => {
      setGateElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeGateSubtopic, activeGateQuestionId, isCurrentGateAnswered]);

  async function handleGateAnswer(q: BankQuestion, chosenIdx: number) {
    if (gateAnswers[q.id] !== undefined) return;
    const solvedSec = Math.max(1, gateElapsedSec);
    setGateAnswers((prev) => ({ ...prev, [q.id]: chosenIdx }));
    setGateSolveTimes((prev) => ({ ...prev, [q.id]: solvedSec }));
    if (isLocked || !activeBank) return;
    const isRight = chosenIdx === q.correctIndex;
    const nextQuestions = activeBank.questions.map((item) =>
      item.id === q.id
        ? {
            ...item,
            solvedCount: item.solvedCount + 1,
            wrongCount: isRight ? item.wrongCount : item.wrongCount + 1,
            lastSolveTimeSec: solvedSec,
            bestSolveTimeSec: item.bestSolveTimeSec
              ? Math.min(item.bestSolveTimeSec, solvedSec)
              : solvedSec,
            totalSolveTimeSec: (item.totalSolveTimeSec ?? 0) + solvedSec,
            lastAttemptedDate: selectedDate,
          }
        : item
    );
    await onSaveBank(
      {
        ...activeBank,
        questions: nextQuestions,
        updatedAt: new Date().toISOString(),
      },
      isRight ? undefined : "Added to Wrong Vault"
    );
  }

  async function handleGateStar(qId: string) {
    if (isLocked || !activeBank) return;
    const nextQuestions = activeBank.questions.map((item) =>
      item.id === qId ? { ...item, isImportant: !item.isImportant } : item
    );
    await onSaveBank(
      { ...activeBank, questions: nextQuestions, updatedAt: new Date().toISOString() },
      "Updated Important ★"
    );
  }

  function handleAttachVideoLink() {
    const raw = attachedLinkInput.trim();
    if (!raw) return;
    setAttachedVideoLink(raw);
    setVideoFileName("");
    setAttachedFileSize(0);
    setTriggeredMarkerIds([]);
    setActiveGateSubtopic(null);
    if (raw.toLowerCase().endsWith(".mp4") || raw.toLowerCase().endsWith(".webm")) {
      setVideoUrl(raw);
    } else {
      setVideoUrl(null);
    }
    const meta = makePermanentVideoTimelineId({ url: raw });
    onNotify(`Linked permanent ID: ${meta.timelineId} ✓`);
  }

  async function handlePurgeRaptorBloat() {
    setPurgingBloat(true);
    try {
      const res = await fetch("/api/lecture-timeline?purgeRaptorBloat=1", {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok?: boolean; deletedCount?: number; error?: string };
      if (!res.ok || !data.ok) {
        onNotify(data.error || "Cleanup failed");
      } else {
        onNotify(`পুরনো ${data.deletedCount ?? 0}টি অপ্রয়োজনীয় RAPTOR লগ ডিলিট হয়েছে (Question Bank & Timeline ১০০% নিরাপদ) ✓`);
      }
    } catch {
      onNotify("Network error while cleaning RAPTOR bloat");
    } finally {
      setPurgingBloat(false);
    }
  }

  function handleResumeFromGate() {
    lastGateClosedAtRef.current = Date.now();
    setActiveGateSubtopic(null);
    setActiveGateQuestions([]);
    if (videoRef.current) {
      void videoRef.current.play();
    }
  }

  const currentGateQ = activeGateQuestions[gateIndex] ?? null;
  const gateSolvedValues = Object.values(gateSolveTimes);
  const gateAvgSec =
    gateSolvedValues.length > 0
      ? Math.round(gateSolvedValues.reduce((a, b) => a + b, 0) / gateSolvedValues.length)
      : null;

  return (
    <div className="space-y-5">
      {/* Top Controls Bar: Lecture Selector + Video Loader + Pace Mode */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-4 rounded-2xl bg-[#FAF9F6] border border-[#E6E4DC]">
        <div className="lg:col-span-5">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5A5D54] mb-1">
            Linked Chapter Question Bank (Auto-Detected from Video)
          </label>
          <select
            value={activeBankId || NO_BANK_VALUE}
            onChange={(e) => {
              const nextBid = e.target.value;
              setManualBankId(nextBid);
              if (nextBid !== NO_BANK_VALUE) {
                const matchedLec = allLectures.find(
                  (l) => makeChapterBankId(l.subject, l.chapter) === nextBid
                );
                if (matchedLec) setSelectedLectureId(matchedLec.id);
              }
              setTriggeredMarkerIds([]);
              setAskedQuestionIds([]);
              setActiveGateSubtopic(null);
            }}
            className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFDDD4] text-xs font-semibold text-[#18181B]"
          >
            <option value={NO_BANK_VALUE}>
              🤖 Live AI Board + Audio Timeline (No Q-Bank Linked)
            </option>
            {populatedBanks.length > 0 && (
              <optgroup label="Ready Question Banks (With Questions)">
                {populatedBanks.map((b) => (
                  <option key={b.bankId} value={b.bankId}>
                    ★ {b.subject} · {b.chapter} ({b.questions.length} Qs)
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Today's Scheduled Lectures">
              {lectureList.map((lec) => {
                const bid = makeChapterBankId(lec.subject, lec.chapter);
                const qCount = banksById[bid]?.questions.length ?? 0;
                return (
                  <option key={lec.id} value={bid}>
                    {lec.subject} · {lec.chapter} (L{lec.lectureNo}){qCount > 0 ? ` · ${qCount} Qs` : " · 0 Qs"}
                  </option>
                );
              })}
            </optgroup>
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5A5D54] mb-1">
            Auto-Quiz Pacing
          </label>
          <select
            value={paceMode}
            onChange={(e) => setPaceMode(e.target.value as QuizPaceMode)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFDDD4] text-xs font-semibold text-[#18181B]"
          >
            <option value="sprint10">Sprint Batch (10 Qs / Topic)</option>
            <option value="full">Full Topic Mastery (All Unsolved)</option>
            <option value="revision">Revision Mode (Wrong + ★ Only)</option>
          </select>
        </div>

        <div className="lg:col-span-4 flex items-end">
          <label className="w-full cursor-pointer flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-semibold shadow-sm transition">
            <Upload className="w-4 h-4" />
            <span className="truncate">{videoFileName || "Open Offline Lecture (.mp4 / .webm)"}</span>
            <input
              type="file"
              accept="video/mp4,video/webm,video/*"
              onChange={handleSelectLocalVideo}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Permanent Video Link Attachment Bar (YouTube / Vedstudy / Direct MP4) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 px-4 py-3 rounded-xl bg-white border border-[#E6E4DC]">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <Link2 className="w-4 h-4 text-[#4A5D23] shrink-0" />
          <input
            type="url"
            value={attachedLinkInput}
            onChange={(e) => setAttachedLinkInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAttachVideoLink();
              }
            }}
            placeholder="Paste YouTube, Vedstudy (stream.testuk.org) or Direct .mp4 Link..."
            className="w-full px-3 py-1.5 rounded-lg bg-[#FAF9F6] border border-[#E6E4DC] text-xs text-[#18181B]"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAttachVideoLink}
            disabled={!attachedLinkInput.trim()}
            className="px-3.5 py-1.5 rounded-lg bg-[#2C3618] hover:bg-[#3B4B1B] text-white text-xs font-semibold disabled:opacity-40 transition"
          >
            Attach Link
          </button>
          <span
            title="Permanent Unique ID — Never Deleted"
            className="px-2.5 py-1 rounded-lg bg-[#EEF1E6] text-[#2C3618] text-[10px] font-mono font-bold truncate max-w-[175px]"
          >
            {activeTimelineId}
          </span>
        </div>
      </div>

      {/* Zero-Button Auto-Timeline Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#E6E4DC]">
        <div className="flex items-center gap-2 text-xs text-[#18181B]">
          <Radio
            className={`w-4 h-4 shrink-0 ${
              aiModeBadge === "ai_listening"
                ? "text-[#CC1D24] animate-pulse"
                : "text-[#4A5D23]"
            }`}
          />
          <span className="font-semibold">
            {aiModeBadge === "cached"
              ? "CACHED TIMELINE"
              : aiModeBadge === "ai_listening"
              ? "ZERO-BUTTON AI LISTENING"
              : "AUTO-CHECKPOINT SYNC"}
          </span>
          <span className="text-[#5A5D54]">— {aiStatus}</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EEF1E6] text-[#2C3618]">
            {activeBank?.questions.length ?? 0} Bank Qs · {bankSubtopics.length} Sub-Topics
          </span>
          <button
            type="button"
            disabled={purgingBloat}
            onClick={() => void handlePurgeRaptorBloat()}
            title="Delete old unnecessary RAPTOR study-time logs (keeps Question Banks & Timelines 100% safe)"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF2F2] hover:bg-[#FCE4E4] border border-[#F5C6C8] text-[#CC1D24] text-[10px] font-semibold disabled:opacity-50 transition"
          >
            <Trash2 className="w-3 h-3" />
            <span>{purgingBloat ? "Cleaning..." : "Purge Old Bloat"}</span>
          </button>
        </div>
      </div>

      {/* Main Video Stage + Auto-Pause Quiz Gate Overlay (Supports True In-Fullscreen Quiz Popup!) */}
      <div
        ref={playerStageRef}
        className={`relative overflow-hidden bg-[#18181B] ${
          isFullscreen
            ? "w-screen h-screen flex flex-col rounded-none border-0"
            : "rounded-2xl border border-[#E6E4DC]"
        }`}
      >
        {!videoUrl && attachedYouTubeId ? (
          <div className={isFullscreen ? "relative flex-1 w-full h-full" : "relative aspect-video w-full"}>
            <iframe
              src={`https://www.youtube.com/embed/${attachedYouTubeId}?rel=0`}
              title="YouTube Lecture Player"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>
        ) : videoUrl ? (
          <div className={isFullscreen ? "relative flex flex-col flex-1 min-h-0 h-full" : "relative"}>
            <video
              ref={videoRef}
              src={videoUrl}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDurationSec(v.duration || 0);
                v.playbackRate = playbackRate;
              }}
              onSeeking={() => {
                lastSeekAtRef.current = Date.now();
              }}
              onDoubleClick={() => void togglePlayerFullscreen()}
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              controls
              controlsList="nofullscreen"
              className={
                isFullscreen
                  ? "w-full flex-1 min-h-0 object-contain bg-black"
                  : "w-full max-h-[480px] bg-black"
              }
            />

            {/* Speed & Seek Control Bar */}
            <div className="bg-white border-t border-[#E6E4DC] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    lastSeekAtRef.current = Date.now();
                    if (videoRef.current) videoRef.current.currentTime = Math.max(0, currentSec - 10);
                  }}
                  className="p-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B]"
                  title="-10s"
                >
                  <Rewind className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!videoRef.current) return;
                    if (videoRef.current.paused) void videoRef.current.play();
                    else videoRef.current.pause();
                  }}
                  className="px-4 py-2 rounded-full bg-[#2C3618] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? "Pause" : "Play"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    lastSeekAtRef.current = Date.now();
                    if (videoRef.current) videoRef.current.currentTime = Math.min(durationSec, currentSec + 10);
                  }}
                  className="p-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B]"
                  title="+10s"
                >
                  <FastForward className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-semibold text-[#5A5D54] ml-1">
                  {formatSecToMMSS(currentSec)} / {formatSecToMMSS(durationSec)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoPopupEnabled((v) => !v)}
                  title="Toggle automatic quiz popup during normal playback (rewind never triggers popup)"
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    autoPopupEnabled
                      ? "bg-[#EEF1E6] border-[#4A5D23] text-[#2C3618]"
                      : "bg-[#F2F1EC] border-[#DFDDD4] text-[#5A5D54]"
                  }`}
                >
                  Auto-Popup: {autoPopupEnabled ? "ON" : "OFF"}
                </button>
                {SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      setPlaybackRate(sp);
                      if (videoRef.current) videoRef.current.playbackRate = sp;
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                      playbackRate === sp
                        ? "bg-[#CC1D24] text-white"
                        : "bg-[#F2F1EC] text-[#3F4238] hover:bg-[#E6E4DC]"
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void togglePlayerFullscreen()}
                  title="Fullscreen with In-Player Quiz Popup (Shortcut: F)"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2C3618] hover:bg-[#3B4B1B] text-white text-xs font-bold transition"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>Exit</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Fullscreen</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-12 text-center bg-[#FAF9F6] space-y-3">
            <Film className="w-10 h-10 text-[#4A5D23] mx-auto" />
            <div className="font-editorial text-xl font-semibold text-[#18181B]">
              Zero-Lag Local Study Player (1.5x–2.0x)
            </div>
            <p className="text-xs text-[#5A5D54] max-w-md mx-auto leading-relaxed">
              উপরের সবুজ বাটন থেকে তোমার পিসির অফলাইন লেকচার (`.mp4`/`.webm`) সিলেক্ট করো। কোনো
              ভিডিও আপলোড হবে না — প্লে করলেই অটোমেটিক টাইমলাইন ও Question Bank সিঙ্ক চালু হবে!
            </p>
          </div>
        )}

        {/* AUTO-PAUSE IN-CLASS QUIZ GATE MODAL (Zero-Overlap Fixed Scrollable Layer) */}
        {activeGateSubtopic && currentGateQ && (
          <div
            role="dialog"
            aria-modal="true"
            className={`${
              isFullscreen ? "absolute" : "fixed"
            } inset-0 z-50 bg-black/65 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center overflow-y-auto`}
          >
            <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FAF9F6] border border-[#E6E4DC] p-4 sm:p-6 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E4DC]">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#CC1D24] inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> AUTO-PAUSE TOPIC GATE
                  </span>
                  <h3 className="font-editorial text-lg font-semibold text-[#18181B]">
                    {activeGateSubtopic} · Question {gateIndex + 1} of {activeGateQuestions.length}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const lockedSec = gateSolveTimes[currentGateQ.id];
                    const shownSec = lockedSec ?? gateElapsedSec;
                    const pace = getNeetPaceMeta(shownSec);
                    return (
                      <span
                        title="Individual Question Solve Timer"
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 ${pace.pillClass}`}
                      >
                        <Timer className={`w-3.5 h-3.5 ${lockedSec === undefined ? "animate-pulse" : ""}`} />
                        {lockedSec !== undefined
                          ? `${formatSolveTime(lockedSec)} · ${pace.label}`
                          : formatSecToMMSS(gateElapsedSec)}
                      </span>
                    );
                  })()}
                  {gateAvgSec !== null && (
                    <span className="px-2.5 py-1 rounded-full bg-[#F2F1EC] border border-[#DFDDD4] text-[11px] font-bold text-[#2C3618] tabular-nums">
                      Avg {formatSolveTime(gateAvgSec)}/Q
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-full bg-[#FDF2F2] border border-[#F5C6C8] text-[11px] font-bold text-[#CC1D24]">
                    No-Skip Boss Gate · Solve All {activeGateQuestions.length} Qs
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E6E4DC] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        (QUESTION_TAG_META[currentGateQ.tag] ?? QUESTION_TAG_META.nta_mcq).pillClass
                      }`}
                    >
                      {(QUESTION_TAG_META[currentGateQ.tag] ?? QUESTION_TAG_META.nta_mcq).short}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        (DIFFICULTY_META[currentGateQ.difficulty] ?? DIFFICULTY_META.Medium).pillClass
                      }`}
                    >
                      {currentGateQ.difficulty}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGateStar(currentGateQ.id)}
                    className="p-1.5 rounded-lg border border-[#E6E4DC] bg-[#FAF9F6] text-amber-600"
                    title="Star Important for Weekly Practice"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        currentGateQ.isImportant ? "fill-amber-500 text-amber-500" : ""
                      }`}
                    />
                  </button>
                </div>

                <p className="text-sm font-semibold text-[#18181B] leading-relaxed">
                  {currentGateQ.prompt}
                </p>

                {resolveQuestionImageSrc(currentGateQ.imageKey) && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={resolveQuestionImageSrc(currentGateQ.imageKey) || ""}
                    alt="Question diagram"
                    className="max-h-48 w-auto rounded-xl border border-[#E6E4DC] object-contain"
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentGateQ.options.map((opt, idx) => {
                    const chosen = gateAnswers[currentGateQ.id];
                    const answered = chosen !== undefined;
                    let cls =
                      "text-left px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition ";
                    if (!answered) {
                      cls += "bg-[#FAF9F6] border-[#E6E4DC] text-[#18181B] hover:border-[#4A5D23]";
                    } else if (idx === currentGateQ.correctIndex) {
                      cls += "bg-[#EEF1E6] border-[#4A5D23] text-[#2C3618] font-bold";
                    } else if (idx === chosen) {
                      cls += "bg-[#FDF2F2] border-[#CC1D24] text-[#CC1D24] font-bold";
                    } else {
                      cls += "bg-[#FAF9F6] border-[#E6E4DC] text-[#7B7E74] opacity-70";
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void handleGateAnswer(currentGateQ, idx)}
                        className={cls}
                      >
                        <span className="font-bold">{OPTION_LETTERS[idx]}.</span>
                        <span className="flex-1">{opt}</span>
                        {answered && idx === currentGateQ.correctIndex && (
                          <CheckCircle2 className="w-4 h-4 text-[#4A5D23]" />
                        )}
                        {answered && idx === chosen && idx !== currentGateQ.correctIndex && (
                          <XCircle className="w-4 h-4 text-[#CC1D24]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {gateAnswers[currentGateQ.id] !== undefined && (
                  <div className="p-3 rounded-xl bg-[#EEF1E6]/70 border border-[#C9D3B2] text-xs text-[#2C3618] space-y-1">
                    {gateSolveTimes[currentGateQ.id] !== undefined && (
                      <div className="font-bold text-[#4A5D23] tabular-nums">
                        ⏱ Solved in {formatSolveTime(gateSolveTimes[currentGateQ.id])} ({getNeetPaceMeta(gateSolveTimes[currentGateQ.id]).label})
                      </div>
                    )}
                    {currentGateQ.explanation && (
                      <div>
                        <strong>Concept:</strong> {currentGateQ.explanation}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={gateIndex === 0}
                  onClick={() => setGateIndex((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-full bg-[#F2F1EC] text-xs font-semibold text-[#18181B] disabled:opacity-40"
                >
                  ← Previous
                </button>
                {gateIndex + 1 < activeGateQuestions.length ? (
                  <button
                    type="button"
                    disabled={gateAnswers[currentGateQ.id] === undefined}
                    onClick={() => setGateIndex((i) => i + 1)}
                    className="px-5 py-2 rounded-full bg-[#4A5D23] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Next Question →
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={gateAnswers[currentGateQ.id] === undefined}
                    onClick={handleResumeFromGate}
                    className="px-5 py-2 rounded-full bg-[#CC1D24] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Topic Mastered · Resume Lecture →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Timeline Chips Strip (Click any checkpoint to jump or practice!) */}
      {effectiveMarkers.length > 0 && (
        <div className="rounded-2xl border border-[#E6E4DC] bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2C3618]">
              Auto-Synced Topic Timeline ({effectiveMarkers.length} Checkpoints)
            </h4>
            <span className="text-[11px] text-[#5A5D54]">
              Click any chip to jump &amp; test that sub-topic
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {effectiveMarkers.map((m) => {
              const done = triggeredMarkerIds.includes(m.id);
              return (
                <div
                  key={m.id}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition ${
                    done
                      ? "bg-[#EEF1E6] border-[#4A5D23] text-[#2C3618]"
                      : "bg-[#FAF9F6] border-[#E6E4DC] text-[#18181B] hover:border-[#4A5D23]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) videoRef.current.currentTime = m.timeSec;
                      if (activeBank) openQuizGateForSubtopic(m.subtopic);
                    }}
                    className="inline-flex items-center gap-2 text-left"
                  >
                    <span className="font-mono text-[11px] text-[#CC1D24]">
                      {formatSecToMMSS(m.timeSec)}
                    </span>
                    <span>{m.subtopic}</span>
                  </button>
                  {!isLocked && savedTimeline && (
                    <button
                      type="button"
                      title="Remove timestamp"
                      onClick={async () => {
                        const nextMarkers = (savedTimeline.markers ?? []).filter(
                          (x) => x.id !== m.id
                        );
                        await onSaveTimeline(
                          {
                            ...savedTimeline,
                            markers: nextMarkers,
                            updatedAt: new Date().toISOString(),
                          },
                          `Removed "${m.subtopic}"`
                        );
                      }}
                      className="text-[#9CA3AF] hover:text-[#CC1D24] font-bold px-1 leading-none"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
