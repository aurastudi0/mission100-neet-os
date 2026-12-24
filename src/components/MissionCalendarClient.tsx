"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { useMemorySafeObjectUrl } from "@/hooks/useMemorySafeObjectUrl";
import { useAutoViewport } from "@/hooks/useAutoViewport";
import {
  OWNER_USER_ID,
  useScheduleSync,
} from "@/hooks/useScheduleSync";
import { getSubjectTheme, SubjectArtwork } from "@/components/SubjectArtwork";

export interface LectureItem {
  id: string;
  sub_subject: string;
  chapter: string;
  topic: string;
  lecture_no: string;
  date: string;
  faculty: string;
  time: string;
  start_24: string;
  mode: string;
  isCustom?: boolean;
}

interface EffectiveLecture extends LectureItem {
  effectiveStart: string;
  isCompleted: boolean;
}

type DaySlide =
  | { kind: "class"; id: string; lecture: EffectiveLecture }
  | { kind: "workout"; id: string };

interface Props {
  lectures: LectureItem[];
  initialTodayIST: string;
}

const AUTO_SLIDE_MS = 6000;
const MONTH_NAMES = [
  "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
];
const SUBJECT_LIST = [
  "ALL",
  "Physics",
  "Physical Chemistry",
  "Organic Chemistry",
  "Inorganic Chemistry",
  "Botany",
  "Zoology",
];
const CUSTOM_SUBJECTS = [
  "Physics",
  "Physical Chemistry",
  "Organic Chemistry",
  "Inorganic Chemistry",
  "Botany",
  "Zoology",
  "Self Revision",
];

function shiftDateISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatReadableDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export default function MissionCalendarClient({ lectures, initialTodayIST }: Props) {
  // 1. Auto-Shift Responsive Viewport (Zero manual device toggle buttons)
  const { mode: viewportMode, isStandaloneApp } = useAutoViewport();

  // 2. 3-Layer Instant Cross-Device Server Sync
  const {
    overridesById,
    goalsByDate,
    syncStatus,
    syncError,
    saveClassOverride,
    saveDailyGoal,
    refreshNow,
  } = useScheduleSync(OWNER_USER_ID);

  // Pick initial active date: todayIST if within schedule, else first upcoming scheduled day
  const initialSelectedDate = useMemo(() => {
    const dates = Array.from(new Set(lectures.map((l) => l.date))).sort();
    if (dates.includes(initialTodayIST)) return initialTodayIST;
    const nextUpcoming = dates.find((d) => d >= initialTodayIST);
    return nextUpcoming ?? dates[dates.length - 1] ?? initialTodayIST;
  }, [lectures, initialTodayIST]);

  const [selectedDate, setSelectedDate] = useState(initialSelectedDate);
  const [calendarOpen, setCalendarOpen] = useState(false); // Hidden by default
  const [calYear, setCalYear] = useState(() => Number(initialSelectedDate.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(initialSelectedDate.slice(5, 7)) - 1);
  const [subjectFilter, setSubjectFilter] = useState("ALL");

  // Auto-Slide & Fullscreen state
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [autoSlideEnabled, setAutoSlideEnabled] = useState(true);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [editingPaused, setEditingPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideTickKey, setSlideTickKey] = useState(0);

  // Add custom class form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSub, setNewSub] = useState("Physics");
  const [newTime, setNewTime] = useState("18:00");
  const [newChapter, setNewChapter] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);

  // Physical goal form state (synced to selectedDate)
  const [draftGoalType, setDraftGoalType] = useState<"Run" | "Gym" | "Walking" | null>(null);
  const [draftDuration, setDraftDuration] = useState("");
  const [draftDistance, setDraftDistance] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingB2, setUploadingB2] = useState(false);
  const [remotePhotoUrl, setRemotePhotoUrl] = useState<string | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const previewUrl = useMemorySafeObjectUrl(selectedFile);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Index base lectures by date once
  const lecturesByDate = useMemo(() => {
    const map = new Map<string, LectureItem[]>();
    for (const lec of lectures) {
      const arr = map.get(lec.date) ?? [];
      arr.push(lec);
      map.set(lec.date, arr);
    }
    return map;
  }, [lectures]);

  // Index server-synced custom blocks by date
  const customBlocksByDate = useMemo(() => {
    const map = new Map<string, LectureItem[]>();
    for (const ov of Object.values(overridesById)) {
      if (!ov.is_custom_block) continue;
      const arr = map.get(ov.schedule_date) ?? [];
      arr.push({
        id: ov.lecture_id,
        sub_subject: ov.custom_sub_subject || "Self Revision",
        chapter: ov.custom_chapter || "Custom Revision Block",
        topic: "Synced Personal Study Block",
        lecture_no: "CUSTOM",
        date: ov.schedule_date,
        faculty: "Self Study",
        time: ov.custom_start_24 || "18:00",
        start_24: ov.custom_start_24 || "18:00",
        mode: "Custom",
        isCustom: true,
      });
      map.set(ov.schedule_date, arr);
    }
    return map;
  }, [overridesById]);

  const isClosed = useCallback(
    (iso: string) => iso < initialTodayIST,
    [initialTodayIST]
  );

  const getDayClasses = useCallback(
    (iso: string): EffectiveLecture[] => {
      const base = lecturesByDate.get(iso) ?? [];
      const custom = customBlocksByDate.get(iso) ?? [];
      return [...base, ...custom]
        .map((c) => {
          const ov = overridesById[c.id];
          return {
            ...c,
            effectiveStart: ov?.custom_start_24 || c.start_24 || "09:00",
            isCompleted: Boolean(ov?.is_completed),
          };
        })
        .sort((a, b) => a.effectiveStart.localeCompare(b.effectiveStart));
    },
    [lecturesByDate, customBlocksByDate, overridesById]
  );

  const selectedDayClasses = useMemo(
    () => getDayClasses(selectedDate),
    [getDayClasses, selectedDate]
  );
  const selectedClosed = isClosed(selectedDate);
  const selectedGoal = goalsByDate[selectedDate];

  // Unified slides for the selected day (all classes + Daily Physical Goal)
  const daySlides = useMemo<DaySlide[]>(() => {
    const classSlides: DaySlide[] = selectedDayClasses.map((lecture) => ({
      kind: "class",
      id: lecture.id,
      lecture,
    }));
    return [...classSlides, { kind: "workout", id: `workout-${selectedDate}` }];
  }, [selectedDayClasses, selectedDate]);

  // Keep activeSlideIdx safely within bounds when day changes
  useEffect(() => {
    setActiveSlideIdx(0);
    setSlideTickKey((k) => k + 1);
  }, [selectedDate]);

  useEffect(() => {
    if (activeSlideIdx >= daySlides.length) {
      setActiveSlideIdx(Math.max(0, daySlides.length - 1));
    }
  }, [daySlides.length, activeSlideIdx]);

  // Hydrate Physical Goal draft fields whenever selectedDate or server goal updates
  useEffect(() => {
    const g = goalsByDate[selectedDate];
    setDraftGoalType(g?.activity_type ?? null);
    setDraftDuration(g?.duration_minutes ? String(g.duration_minutes) : "");
    setDraftDistance(g?.distance_or_sets ?? "");
    setDraftNote(g?.note ?? "");
    setSelectedFile(null);
  }, [
    selectedDate,
    selectedGoal?.activity_type,
    selectedGoal?.duration_minutes,
    selectedGoal?.distance_or_sets,
    selectedGoal?.note,
    selectedGoal?.updated_at,
  ]);

  // Fetch signed Backblaze B2 read URL whenever synced photo_b2_key changes (cross-device photo sync!)
  useEffect(() => {
    const key = selectedGoal?.photo_b2_key;
    if (!key) {
      setRemotePhotoUrl(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/workout-photo/view?key=${encodeURIComponent(key)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!controller.signal.aborted && json?.url) {
          setRemotePhotoUrl(json.url);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [selectedGoal?.photo_b2_key]);

  // Auto-Slide Timer (smart pause on hover, editing, modal open, single slide, or tab hidden)
  const isAutoSlideRunning =
    autoSlideEnabled &&
    !hoverPaused &&
    !editingPaused &&
    !calendarOpen &&
    !showAddForm &&
    daySlides.length > 1;

  useEffect(() => {
    if (!isAutoSlideRunning) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setActiveSlideIdx((prev) => (prev + 1) % daySlides.length);
      setSlideTickKey((k) => k + 1);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(timer);
  }, [isAutoSlideRunning, daySlides.length]);

  // Single O(1) Keyboard listener (Escape closes calendar/add form; Left/Right arrows navigate slides)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (e.key === "Escape") {
        if (calendarOpen) setCalendarOpen(false);
        if (showAddForm) setShowAddForm(false);
        return;
      }
      if (isInput || calendarOpen) return;
      if (e.key === "ArrowRight") {
        setActiveSlideIdx((p) => (p + 1) % daySlides.length);
        setSlideTickKey((k) => k + 1);
      } else if (e.key === "ArrowLeft") {
        setActiveSlideIdx((p) => (p - 1 + daySlides.length) % daySlides.length);
        setSlideTickKey((k) => k + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calendarOpen, showAddForm, daySlides.length]);

  // True Fullscreen API sync listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageContainerRef.current) {
        await stageContainerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      notify("Fullscreen not supported in this browser");
    }
  };

  // All-Day Progress Calculations
  const totalTasksCount = selectedDayClasses.length + 1; // Classes + 1 Daily Physical Goal
  const completedClassesCount = selectedDayClasses.filter((c) => c.isCompleted).length;
  const completedGoalCount = selectedGoal?.activity_type ? 1 : 0;
  const completedTotal = completedClassesCount + completedGoalCount;
  const progressPct = totalTasksCount > 0 ? Math.round((completedTotal / totalTasksCount) * 100) : 0;

  // Server-synced Mutations
  const handleToggleClassDone = async (lecture: EffectiveLecture) => {
    if (selectedClosed) {
      notify("🔒 Closed date — read-only");
      return;
    }
    const nextDone = !lecture.isCompleted;
    const res = await saveClassOverride({
      lectureId: lecture.id,
      scheduleDate: lecture.date,
      customStart24: overridesById[lecture.id]?.custom_start_24 ?? lecture.effectiveStart,
      isCompleted: nextDone,
      isCustomBlock: Boolean(lecture.isCustom),
      customSubSubject: lecture.isCustom ? lecture.sub_subject : null,
      customChapter: lecture.isCustom ? lecture.chapter : null,
    });
    if (res.ok) {
      notify(nextDone ? "Marked Done & synced across devices ✓" : "Marked Pending & synced ✓");
    } else {
      notify(`Sync failed: ${res.error || "Check Supabase migration"}`);
    }
  };

  const handleTimeChange = async (lecture: EffectiveLecture, nextTime: string) => {
    if (selectedClosed || !nextTime) return;
    const res = await saveClassOverride({
      lectureId: lecture.id,
      scheduleDate: lecture.date,
      customStart24: nextTime,
      isCompleted: lecture.isCompleted,
      isCustomBlock: Boolean(lecture.isCustom),
      customSubSubject: lecture.isCustom ? lecture.sub_subject : null,
      customChapter: lecture.isCustom ? lecture.chapter : null,
    });
    if (res.ok) {
      notify("Start time synced across devices ✓");
    } else {
      notify(`Time sync failed: ${res.error || "Error"}`);
    }
  };

  const handleAddCustomClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedClosed || !newChapter.trim()) return;
    setSavingCustom(true);
    const id = `CUST-${selectedDate}-${Date.now()}`;
    const res = await saveClassOverride({
      lectureId: id,
      scheduleDate: selectedDate,
      customStart24: newTime,
      isCompleted: false,
      isCustomBlock: true,
      customSubSubject: newSub,
      customChapter: newChapter.trim(),
    });
    setSavingCustom(false);
    if (res.ok) {
      setNewChapter("");
      setShowAddForm(false);
      notify("Custom block saved & synced ✓");
    } else {
      notify(`Save failed: ${res.error || "Error"}`);
    }
  };

  const handleSaveGoal = async () => {
    if (selectedClosed) return;
    if (!draftGoalType) {
      notify("Select Run, Gym, or Walking first");
      return;
    }

    let photoB2Key = selectedGoal?.photo_b2_key ?? null;

    if (selectedFile) {
      setUploadingB2(true);
      try {
        const presignRes = await fetch("/api/workout-photo/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: OWNER_USER_ID,
            dateISO: selectedDate,
            contentType: selectedFile.type || "image/jpeg",
            fileSize: selectedFile.size,
          }),
        });
        if (!presignRes.ok) {
          const errJson = await presignRes.json().catch(() => ({}));
          throw new Error(errJson.error || "Presign failed");
        }
        const { uploadUrl, objectKey } = await presignRes.json();
        const putRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": selectedFile.type || "image/jpeg" },
          body: selectedFile,
        });
        if (!putRes.ok) throw new Error("B2 upload failed");
        photoB2Key = objectKey;
      } catch (err) {
        notify(`Photo upload skipped: ${(err as Error).message}`);
      } finally {
        setUploadingB2(false);
      }
    }

    const res = await saveDailyGoal({
      scheduleDate: selectedDate,
      activityType: draftGoalType,
      durationMinutes: draftDuration ? Number(draftDuration) : null,
      distanceOrSets: draftDistance.trim(),
      note: draftNote.trim(),
      photoB2Key,
    });

    if (res.ok) {
      setSelectedFile(null);
      notify(`${draftGoalType} goal synced across all devices ✓`);
    } else {
      notify(`Goal sync failed: ${res.error || "Error"}`);
    }
  };

  const goToDate = (iso: string) => {
    setSelectedDate(iso);
    setCalYear(Number(iso.slice(0, 4)));
    setCalMonth(Number(iso.slice(5, 7)) - 1);
  };

  // Touch swipe handlers for Phone/Tablet
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 42 || daySlides.length <= 1) return;
    if (delta < 0) {
      setActiveSlideIdx((p) => (p + 1) % daySlides.length);
    } else {
      setActiveSlideIdx((p) => (p - 1 + daySlides.length) % daySlides.length);
    }
    setSlideTickKey((k) => k + 1);
  };

  const currentSlide = daySlides[activeSlideIdx] ?? daySlides[0];
  const syncBadge =
    syncStatus === "synced"
      ? { dot: "bg-emerald-400", label: "SYNCED", cls: "text-emerald-300 border-emerald-500/25 bg-emerald-500/10" }
      : syncStatus === "saving" || syncStatus === "syncing"
      ? { dot: "bg-amber-400 animate-pulse", label: syncStatus === "saving" ? "SAVING" : "SYNCING", cls: "text-amber-300 border-amber-500/25 bg-amber-500/10" }
      : { dot: "bg-[#D71921]", label: syncStatus === "offline" ? "OFFLINE" : "SYNC ERR", cls: "text-rose-300 border-rose-500/30 bg-rose-500/10" };

  // Calendar grid math (only rendered when Calendar Drawer is open)
  const firstDay = new Date(calYear, calMonth, 1);
  const startDow = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  const deviceTag = isStandaloneApp
    ? "APP · AUTO"
    : viewportMode === "phone"
    ? "MOBILE · AUTO"
    : viewportMode === "tablet"
    ? "TABLET · AUTO"
    : "DESKTOP · AUTO";

  return (
    <div
      ref={stageContainerRef}
      className={`min-h-screen w-full flex flex-col justify-between bg-[#0B0B0D] text-zinc-100 transition-all ${
        viewportMode === "phone"
          ? "px-3 py-3 gap-3"
          : viewportMode === "tablet"
          ? "px-5 py-4 gap-4 max-w-5xl mx-auto"
          : "px-8 py-5 gap-4 max-w-[1440px] mx-auto"
      }`}
    >
      {/* TOP BAR: Brand + Auto-Shift Status + Live Sync + Calendar Drawer Trigger + Fullscreen */}
      <header className="rounded-2xl border border-white/10 bg-[#141417]/85 backdrop-blur-xl px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#D71921] flex items-center justify-center font-mono font-bold text-sm text-white shadow-lg shadow-[#D71921]/25">
            M1
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono font-bold text-xs sm:text-sm tracking-wider uppercase">
                MISSION 100
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 font-mono text-[10px] text-zinc-400">
                {deviceTag}
              </span>
            </div>
            <p className="font-mono text-[10px] sm:text-[11px] text-zinc-400">
              hi.helloaura.in · IST {initialTodayIST}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {/* Live Cross-Device Sync Pill */}
          <button
            type="button"
            onClick={refreshNow}
            title={syncError || "Click to force sync from server"}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] sm:text-xs transition ${syncBadge.cls}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${syncBadge.dot}`} />
            <span>{syncBadge.label}</span>
            <RefreshCw className={`w-3 h-3 ${syncStatus === "syncing" ? "animate-spin" : ""}`} />
          </button>

          {/* Quick Day Stepper */}
          <div className="inline-flex items-center rounded-xl bg-zinc-900 border border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => goToDate(shiftDateISO(selectedDate, -1))}
              aria-label="Previous day"
              className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => goToDate(initialSelectedDate)}
              className="px-2 py-1 font-mono text-[11px] font-bold text-zinc-100 hover:text-white"
            >
              {selectedDate === initialTodayIST ? "TODAY" : selectedDate.slice(5)}
            </button>
            <button
              type="button"
              onClick={() => goToDate(shiftDateISO(selectedDate, 1))}
              aria-label="Next day"
              className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Calendar Drawer Trigger (Calendar stays hidden until clicked) */}
          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-mono text-xs font-bold transition"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Calendar</span>
          </button>

          {/* True Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle Fullscreen"
            className="p-2 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/30 text-zinc-200 transition"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* ALL-DAY PROGRESS & COMPACT SHORT LIST STRIP */}
      <section className="rounded-2xl border border-white/10 bg-[#141417]/80 backdrop-blur-xl px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-mono font-bold text-sm sm:text-base tracking-wide text-white uppercase">
              {formatReadableDate(selectedDate)}
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                selectedClosed
                  ? "bg-[#D71921]/15 text-[#ff6b72] border-[#D71921]/40"
                  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              }`}
            >
              {selectedClosed ? "🔒 CLOSED" : "● LIVE EDIT"}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs text-zinc-300">
              <strong className="text-white">{completedTotal}</strong>/{totalTasksCount} DONE ·{" "}
              <strong className="text-emerald-400">{progressPct}%</strong>
            </span>
            {!selectedClosed && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-white/10 font-mono text-[11px] font-semibold text-zinc-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Block</span>
              </button>
            )}
          </div>
        </div>

        {/* All-Day Linear Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-zinc-800/90 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#D71921] via-amber-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Interactive Short List of All Day's Work (Click to jump slide) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {daySlides.map((slide, idx) => {
            const isActive = idx === activeSlideIdx;
            if (slide.kind === "class") {
              const theme = getSubjectTheme(slide.lecture.sub_subject);
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => {
                    setActiveSlideIdx(idx);
                    setSlideTickKey((k) => k + 1);
                  }}
                  className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border font-mono text-[11px] transition ${
                    isActive
                      ? "bg-white text-zinc-950 border-white font-bold shadow-md"
                      : slide.lecture.isCompleted
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:border-emerald-400/60"
                      : "bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/30"
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isActive ? "bg-[#D71921]" : theme.dot}`} />
                  <span>{theme.shortLabel}</span>
                  <span className="opacity-70">{slide.lecture.effectiveStart}</span>
                  {slide.lecture.isCompleted && <Check className="w-3 h-3 text-emerald-400" />}
                </button>
              );
            }

            const goalDone = Boolean(selectedGoal?.activity_type);
            const autoCrossed = selectedClosed && !goalDone;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => {
                  setActiveSlideIdx(idx);
                  setSlideTickKey((k) => k + 1);
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[11px] transition ${
                  isActive
                    ? "bg-emerald-400 text-zinc-950 border-emerald-300 font-bold"
                    : goalDone
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                    : autoCrossed
                    ? "bg-[#D71921]/20 text-[#ff6b72] border-[#D71921]/40"
                    : "bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/30"
                }`}
              >
                <Dumbbell className="w-3 h-3" />
                <span>
                  {goalDone
                    ? selectedGoal?.activity_type?.toUpperCase()
                    : autoCrossed
                    ? "✕ MISSED"
                    : "PHYSICAL GOAL"}
                </span>
                {goalDone && <Check className="w-3 h-3" />}
              </button>
            );
          })}
        </div>

        {/* Inline Add Custom Study Block Drawer */}
        {showAddForm && !selectedClosed && (
          <form
            onSubmit={handleAddCustomClass}
            className="p-3 rounded-2xl bg-zinc-900/95 border border-white/15 grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <select
              value={newSub}
              onChange={(e) => setNewSub(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs font-mono"
            >
              {CUSTOM_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs font-mono"
            />
            <input
              type="text"
              placeholder="Chapter / Revision Block..."
              value={newChapter}
              onChange={(e) => setNewChapter(e.target.value)}
              required
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs"
            />
            <button
              type="submit"
              disabled={savingCustom}
              className="px-4 py-2 rounded-xl bg-[#D71921] hover:bg-[#b9151c] text-white font-mono text-xs font-bold disabled:opacity-40"
            >
              {savingCustom ? "Saving..." : "Save & Sync"}
            </button>
          </form>
        )}
      </section>

      {/* CENTER AUTO-SLIDING FULL-SCREEN FOCUS STAGE */}
      <main
        className="flex-1 flex flex-col justify-center min-h-[420px]"
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {currentSlide && currentSlide.kind === "class" ? (
          (() => {
            const lec = currentSlide.lecture;
            const theme = getSubjectTheme(lec.sub_subject);
            return (
              <article
                key={`${currentSlide.id}-${slideTickKey}`}
                className={`relative overflow-hidden rounded-3xl border ${theme.ring} bg-[#141417]/90 backdrop-blur-2xl shadow-2xl flex flex-col`}
              >
                {/* Auto-Slide 6s Progress Bar */}
                <div className="h-1 w-full bg-white/5 overflow-hidden">
                  {isAutoSlideRunning && (
                    <div
                      key={`bar-${activeSlideIdx}-${slideTickKey}`}
                      className="h-full w-full bg-gradient-to-r from-[#D71921] to-white animate-slide-progress"
                    />
                  )}
                </div>

                {/* Ambient Subject Glow */}
                <div
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.glow} opacity-80`}
                />

                <div
                  className={`relative z-10 grid gap-6 ${
                    viewportMode === "desktop"
                      ? "grid-cols-12 p-8 items-center min-h-[420px]"
                      : viewportMode === "tablet"
                      ? "grid-cols-12 p-6 items-center min-h-[380px]"
                      : "grid-cols-1 p-5"
                  }`}
                >
                  {/* Custom Subject Vector Artwork Panel */}
                  <div
                    className={`${
                      viewportMode === "phone"
                        ? "h-36 rounded-2xl"
                        : "col-span-5 h-full min-h-[260px] rounded-3xl"
                    } border border-white/10 bg-zinc-950/70 flex flex-col items-center justify-center p-4 relative overflow-hidden`}
                  >
                    <span className="absolute top-3 left-3 font-mono text-[10px] tracking-widest text-zinc-400 uppercase">
                      SLIDE {String(activeSlideIdx + 1).padStart(2, "0")} /{" "}
                      {String(daySlides.length).padStart(2, "0")}
                    </span>
                    <SubjectArtwork
                      subject={lec.sub_subject}
                      className={viewportMode === "phone" ? "w-44 h-28" : "w-64 h-44"}
                    />
                    <span
                      className={`mt-2 px-3 py-1 rounded-full font-mono text-[11px] font-bold border ${theme.badge}`}
                    >
                      {lec.sub_subject.toUpperCase()}
                    </span>
                  </div>

                  {/* Lecture Content & Instant Server Controls */}
                  <div
                    className={`${
                      viewportMode === "phone" ? "" : "col-span-7"
                    } flex flex-col justify-between gap-4`}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
                        <span className="px-2.5 py-0.5 rounded-lg bg-white/5 border border-white/10 text-zinc-200">
                          {lec.lecture_no ? `LECTURE ${lec.lecture_no}` : "REVISION"}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-white/5 border border-white/10">
                          {lec.mode}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-white/5 border border-white/10">
                          {lec.faculty}
                        </span>
                      </div>

                      <h3 className="text-xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
                        {lec.chapter}
                      </h3>

                      {lec.topic && (
                        <p className="text-xs sm:text-sm text-zinc-300/90 leading-relaxed line-clamp-4">
                          {lec.topic}
                        </p>
                      )}
                    </div>

                    <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-950/80 border border-white/15 font-mono text-xs text-zinc-300">
                        <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>START</span>
                        <input
                          type="time"
                          disabled={selectedClosed}
                          value={lec.effectiveStart}
                          onFocus={() => setEditingPaused(true)}
                          onBlur={() => setEditingPaused(false)}
                          onChange={(e) => handleTimeChange(lec, e.target.value)}
                          className="bg-transparent text-white font-bold focus:outline-none disabled:opacity-40"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={selectedClosed}
                        onClick={() => handleToggleClassDone(lec)}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-mono text-xs sm:text-sm font-bold transition disabled:opacity-40 ${
                          lec.isCompleted
                            ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/25"
                            : "bg-white text-zinc-950 hover:bg-zinc-200"
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>{lec.isCompleted ? "COMPLETED ✓" : "MARK DONE"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })()
        ) : (
          /* PHYSICAL GOAL + BACKBLAZE B2 PHOTO SLIDE */
          <article className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-[#141417]/90 backdrop-blur-2xl shadow-2xl flex flex-col">
            <div className="h-1 w-full bg-white/5 overflow-hidden">
              {isAutoSlideRunning && (
                <div
                  key={`bar-workout-${slideTickKey}`}
                  className="h-full w-full bg-gradient-to-r from-emerald-400 to-[#D71921] animate-slide-progress"
                />
              )}
            </div>

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-500/20 via-[#D71921]/10 to-transparent" />

            <div
              className={`relative z-10 grid gap-6 ${
                viewportMode === "phone"
                  ? "grid-cols-1 p-5"
                  : "grid-cols-12 p-7 items-center min-h-[420px]"
              }`}
            >
              {/* Artwork or Live Synced Workout Photo */}
              <div
                className={`${
                  viewportMode === "phone"
                    ? "h-44 rounded-2xl"
                    : "col-span-5 h-full min-h-[280px] rounded-3xl"
                } border border-white/10 bg-zinc-950/75 flex flex-col items-center justify-center p-4 relative overflow-hidden`}
              >
                <span className="absolute top-3 left-3 z-10 px-2 py-0.5 rounded-md bg-black/60 font-mono text-[10px] tracking-widest text-zinc-300 uppercase">
                  DAILY DISCIPLINE · {String(activeSlideIdx + 1).padStart(2, "0")}/
                  {String(daySlides.length).padStart(2, "0")}
                </span>
                {previewUrl || remotePhotoUrl ? (
                  <img
                    src={previewUrl || remotePhotoUrl || ""}
                    alt="Workout proof"
                    className="w-full h-full object-cover rounded-2xl"
                  />
                ) : (
                  <>
                    <SubjectArtwork
                      subject="Workout"
                      className={viewportMode === "phone" ? "w-44 h-28" : "w-64 h-44"}
                    />
                    <span className="mt-2 px-3 py-1 rounded-full font-mono text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      PHYSICAL GOAL &amp; B2 PROOF
                    </span>
                  </>
                )}
              </div>

              {/* Physical Goal Controls */}
              <div className={`${viewportMode === "phone" ? "" : "col-span-7"} flex flex-col gap-3.5`}>
                {selectedClosed && !selectedGoal?.activity_type && (
                  <div className="p-3 rounded-2xl border border-[#D71921] bg-[#D71921]/15 text-[#ff7b81] font-mono text-xs font-bold">
                    ✕ AUTO-CROSSED · DATE CLOSED WITH NO PHYSICAL ACTIVITY
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  {(["Run", "Gym", "Walking"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      disabled={selectedClosed}
                      onClick={() => setDraftGoalType(g)}
                      className={`py-3 rounded-2xl border font-mono text-xs sm:text-sm font-bold transition disabled:opacity-40 ${
                        draftGoalType === g
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                          : "border-white/10 bg-zinc-900/80 text-zinc-300 hover:border-white/30"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    disabled={selectedClosed}
                    placeholder="Duration (min)"
                    value={draftDuration}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDuration(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-white/15 text-xs font-mono disabled:opacity-40"
                  />
                  <input
                    type="text"
                    disabled={selectedClosed}
                    placeholder="Distance / Sets"
                    value={draftDistance}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDistance(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-white/15 text-xs disabled:opacity-40"
                  />
                </div>

                <input
                  type="text"
                  disabled={selectedClosed}
                  placeholder="Session Note (e.g. 5km morning run)"
                  value={draftNote}
                  onFocus={() => setEditingPaused(true)}
                  onBlur={() => setEditingPaused(false)}
                  onChange={(e) => setDraftNote(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-white/15 text-xs disabled:opacity-40"
                />

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <label
                    className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-dashed border-white/25 font-mono text-xs cursor-pointer transition ${
                      selectedClosed ? "opacity-40 pointer-events-none" : "hover:border-[#D71921]"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{selectedFile ? selectedFile.name.slice(0, 22) : "Workout Photo (B2)"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={selectedClosed}
                      onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={selectedClosed || uploadingB2}
                    onClick={handleSaveGoal}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-mono text-xs sm:text-sm font-bold disabled:opacity-40 transition"
                  >
                    {uploadingB2 ? "Uploading..." : "Save & Sync Goal"}
                  </button>
                </div>
              </div>
            </div>
          </article>
        )}
      </main>

      {/* BOTTOM AUTO-SLIDE NAVIGATION DOCK */}
      <footer className="rounded-2xl border border-white/10 bg-[#141417]/80 backdrop-blur-xl px-4 py-2.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setAutoSlideEnabled((v) => !v);
            setSlideTickKey((k) => k + 1);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[11px] font-bold transition ${
            autoSlideEnabled
              ? "bg-[#D71921]/15 text-[#ff7b81] border-[#D71921]/35"
              : "bg-zinc-900 text-zinc-400 border-white/10"
          }`}
        >
          {autoSlideEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{autoSlideEnabled ? "AUTO-SLIDE ON" : "PAUSED"}</span>
        </button>

        {/* Dot Indicators */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {daySlides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${i + 1}`}
              onClick={() => {
                setActiveSlideIdx(i);
                setSlideTickKey((k) => k + 1);
              }}
              className={`h-2 rounded-full transition-all ${
                i === activeSlideIdx ? "w-6 bg-white" : "w-2 bg-zinc-600 hover:bg-zinc-400"
              }`}
            />
          ))}
        </div>

        {/* Manual Prev / Next */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveSlideIdx((p) => (p - 1 + daySlides.length) % daySlides.length);
              setSlideTickKey((k) => k + 1);
            }}
            aria-label="Previous slide"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSlideIdx((p) => (p + 1) % daySlides.length);
              setSlideTickKey((k) => k + 1);
            }}
            aria-label="Next slide"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>

      {/* HIDDEN-BY-DEFAULT 88-DAY CALENDAR DRAWER / MODAL */}
      {calendarOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          onClick={(e) => e.target === e.currentTarget && setCalendarOpen(false)}
        >
          <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl border border-white/15 bg-[#121216]/95 backdrop-blur-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h3 className="font-mono font-bold text-sm sm:text-base min-w-[155px] text-center">
                  {MONTH_NAMES[calMonth]} {calYear}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCalendarOpen(false)}
                aria-label="Close calendar"
                className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Subject Filter Pills */}
            <div className="px-5 py-2.5 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {SUBJECT_LIST.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubjectFilter(s)}
                  className={`shrink-0 px-2.5 py-1 rounded-full font-mono text-[11px] transition ${
                    subjectFilter === s
                      ? "bg-[#D71921] text-white font-bold"
                      : "bg-zinc-800/80 text-zinc-400 hover:text-white"
                  }`}
                >
                  {s === "ALL" ? "All Subjects" : s.replace(" Chemistry", "-Chem")}
                </button>
              ))}
            </div>

            {/* Calendar Month Grid */}
            <div className="p-4 overflow-y-auto">
              <div className="grid grid-cols-7 gap-1.5 mb-2 text-center font-mono text-[10px] text-zinc-500 uppercase tracking-widest">
                <div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
                <div className="text-[#D71921]">Sun</div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {Array.from({ length: startDow }).map((_, i) => (
                  <div key={`blank-${i}`} className="rounded-xl opacity-15" />
                ))}

                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const day = idx + 1;
                  const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const dayCls = getDayClasses(iso).filter(
                    (c) => subjectFilter === "ALL" || c.sub_subject === subjectFilter
                  );
                  const closed = isClosed(iso);
                  const goal = goalsByDate[iso];
                  const autoCrossed = closed && !goal?.activity_type;

                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        goToDate(iso);
                        setCalendarOpen(false);
                      }}
                      className={`text-left rounded-2xl p-2 border transition flex flex-col justify-between min-h-[68px] sm:min-h-[82px] ${
                        selectedDate === iso
                          ? "border-[#D71921] ring-2 ring-[#D71921]/30 bg-zinc-900"
                          : "border-white/10 bg-zinc-900/50 hover:border-white/30"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`font-mono text-xs font-bold ${
                            iso === initialTodayIST ? "text-[#D71921]" : "text-zinc-200"
                          }`}
                        >
                          {day}
                        </span>
                        {goal?.activity_type ? (
                          <span className="px-1 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/15 text-emerald-400">
                            ✓
                          </span>
                        ) : autoCrossed ? (
                          <span className="w-4 h-4 rounded bg-[#D71921] text-white flex items-center justify-center font-mono text-[10px] font-bold">
                            ✕
                          </span>
                        ) : null}
                      </div>

                      <div className="w-full mt-1">
                        {dayCls.length > 0 ? (
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-bold text-zinc-300">
                              {dayCls.length}C
                            </span>
                            <div className="flex gap-0.5">
                              {dayCls.slice(0, 4).map((c) => (
                                <span
                                  key={c.id}
                                  className={`w-1.5 h-1.5 rounded-full ${getSubjectTheme(c.sub_subject).dot}`}
                                />
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-[9px] text-zinc-600">REST</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl bg-white text-zinc-950 font-mono text-xs font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
