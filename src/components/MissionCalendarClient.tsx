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
  Sparkles,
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
import { InstallAppButton } from "@/components/InstallAppButton";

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

  // ALWAYS open on TODAY (initialTodayIST) so the user immediately sees Today's Discipline OS
  const [selectedDate, setSelectedDate] = useState(initialTodayIST);
  const [calendarOpen, setCalendarOpen] = useState(false); // Hidden by default
  const [calYear, setCalYear] = useState(() => Number(initialTodayIST.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(initialTodayIST.slice(5, 7)) - 1);
  const [subjectFilter, setSubjectFilter] = useState("ALL");

  // Nearest upcoming batch class date (shown as a quick jump pill when Today is a rest/prep day)
  const nextScheduledDate = useMemo(() => {
    const dates = Array.from(new Set(lectures.map((l) => l.date))).sort();
    return dates.find((d) => d > selectedDate) ?? null;
  }, [lectures, selectedDate]);

  // Card Deck & Auto-Slide State
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [autoSlideEnabled, setAutoSlideEnabled] = useState(true);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [editingPaused, setEditingPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideTickKey, setSlideTickKey] = useState(0);
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);
  const [showSyncDetails, setShowSyncDetails] = useState(false);

  // Add custom class form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSub, setNewSub] = useState("Physics");
  const [newTime, setNewTime] = useState("18:00");
  const [newChapter, setNewChapter] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);

  // Physical goal form state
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
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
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

  // Reset active card index cleanly when date changes
  useEffect(() => {
    setActiveSlideIdx(0);
    setExpandedSlideId(null);
    setSlideTickKey((k) => k + 1);
  }, [selectedDate]);

  useEffect(() => {
    if (activeSlideIdx >= daySlides.length) {
      setActiveSlideIdx(Math.max(0, daySlides.length - 1));
    }
  }, [daySlides.length, activeSlideIdx]);

  // Hydrate Physical Goal draft fields from server state
  useEffect(() => {
    setDraftGoalType(selectedGoal?.activity_type ?? null);
    setDraftDuration(selectedGoal?.duration_minutes ? String(selectedGoal.duration_minutes) : "");
    setDraftDistance(selectedGoal?.distance_or_sets ?? "");
    setDraftNote(selectedGoal?.note ?? "");
    setSelectedFile(null);
  }, [
    selectedDate,
    selectedGoal?.activity_type,
    selectedGoal?.duration_minutes,
    selectedGoal?.distance_or_sets,
    selectedGoal?.note,
    selectedGoal?.updated_at,
  ]);

  // Fetch signed Backblaze B2 read URL whenever synced photo_b2_key changes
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

  const selectSlide = useCallback((idx: number) => {
    setActiveSlideIdx(idx);
    setSlideTickKey((k) => k + 1);
  }, []);

  const stepSlide = useCallback(
    (delta: number) => {
      setActiveSlideIdx((prev) => (prev + delta + daySlides.length) % daySlides.length);
      setSlideTickKey((k) => k + 1);
    },
    [daySlides.length]
  );

  // Auto-Slide Timer (smart pause on hover, editing, expanded view, modal open, or tab hidden)
  const isAutoSlideRunning =
    autoSlideEnabled &&
    !hoverPaused &&
    !editingPaused &&
    !calendarOpen &&
    !showAddForm &&
    !expandedSlideId &&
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

  // Single O(1) Keyboard listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (e.key === "Escape") {
        if (expandedSlideId) setExpandedSlideId(null);
        else if (calendarOpen) setCalendarOpen(false);
        else if (showAddForm) setShowAddForm(false);
        return;
      }
      if (isInput || calendarOpen) return;
      if (e.key === "ArrowRight") stepSlide(1);
      else if (e.key === "ArrowLeft") stepSlide(-1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calendarOpen, showAddForm, expandedSlideId, stepSlide]);

  // True Fullscreen API listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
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
  const totalTasksCount = selectedDayClasses.length + 1;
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
      notify(nextDone ? "Completed & synced across devices ✓" : "Marked pending & synced ✓");
      // Cognitive momentum: auto-advance to next pending card after completing
      if (nextDone && daySlides.length > 1) {
        setTimeout(() => stepSlide(1), 450);
      }
    } else {
      notify(`Sync failed: ${res.error || "Run sync_migration.sql in Supabase"}`);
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
    if (res.ok) notify("Start time synced ✓");
    else notify(`Time sync failed: ${res.error || "Error"}`);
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
      notify("Study block saved & synced ✓");
    } else {
      notify(`Save failed: ${res.error || "Run sync_migration.sql in Supabase"}`);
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
      notify(`Goal sync failed: ${res.error || "Run sync_migration.sql in Supabase"}`);
    }
  };

  const goToDate = (iso: string) => {
    setSelectedDate(iso);
    setCalYear(Number(iso.slice(0, 4)));
    setCalMonth(Number(iso.slice(5, 7)) - 1);
  };

  // Touch swipe handlers
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 42 || daySlides.length <= 1) return;
    stepSlide(delta < 0 ? 1 : -1);
  };

  const syncBadge =
    syncStatus === "synced"
      ? { dot: "bg-emerald-400", label: "SYNCED", cls: "text-emerald-300 border-emerald-500/25 bg-emerald-500/10" }
      : syncStatus === "saving" || syncStatus === "syncing"
      ? { dot: "bg-amber-400 animate-pulse", label: syncStatus === "saving" ? "SAVING" : "SYNCING", cls: "text-amber-300 border-amber-500/25 bg-amber-500/10" }
      : { dot: "bg-[#D71921]", label: syncStatus === "offline" ? "OFFLINE" : "SYNC ERR", cls: "text-rose-300 border-rose-500/35 bg-rose-500/15" };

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

  const prevIdx = daySlides.length > 1 ? (activeSlideIdx - 1 + daySlides.length) % daySlides.length : -1;
  const nextIdx = daySlides.length > 1 ? (activeSlideIdx + 1) % daySlides.length : -1;
  const currentSlide = daySlides[activeSlideIdx] ?? daySlides[0];

  // Helper to render a serene preview side-card (Left / Right of the active hero card)
  const renderPeekCard = (slideIndex: number, side: "left" | "right") => {
    if (slideIndex < 0 || slideIndex === activeSlideIdx || viewportMode === "phone") return null;
    const slide = daySlides[slideIndex];
    if (!slide) return null;

    const isClass = slide.kind === "class";
    const subject = isClass ? slide.lecture.sub_subject : "Workout";
    const theme = getSubjectTheme(subject);
    const title = isClass
      ? slide.lecture.chapter
      : selectedGoal?.activity_type
      ? `${selectedGoal.activity_type} Completed`
      : "Daily Physical Goal";
    const subMeta = isClass
      ? `${slide.lecture.effectiveStart} · ${slide.lecture.faculty}`
      : "Run · Gym · Walking";
    const done = isClass ? slide.lecture.isCompleted : Boolean(selectedGoal?.activity_type);

    return (
      <button
        type="button"
        onClick={() => selectSlide(slideIndex)}
        aria-label={`Select ${title}`}
        className={`hidden md:flex flex-col justify-between text-left relative overflow-hidden rounded-[28px] border border-white/10 bg-[#121216]/75 backdrop-blur-xl p-5 transition-all duration-500 hover:opacity-90 hover:scale-[0.95] hover:border-white/25 ${
          viewportMode === "desktop" ? "w-[240px] h-[380px]" : "w-[175px] h-[340px]"
        } shrink-0 opacity-55 scale-[0.91] ${side === "left" ? "-mr-3" : "-ml-3"}`}
      >
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.glow} opacity-45`} />
        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${theme.badge}`}>
            {theme.shortLabel}
          </span>
          {done && (
            <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
              <Check className="w-3 h-3" />
            </span>
          )}
        </div>

        <div className="relative z-10 flex items-center justify-center my-2">
          <SubjectArtwork subject={subject} className="w-32 h-24 opacity-85" />
        </div>

        <div className="relative z-10 space-y-1">
          <p className="font-semibold text-sm text-zinc-100 line-clamp-2 leading-snug">{title}</p>
          <p className="font-mono text-[10px] text-zinc-400 truncate">{subMeta}</p>
        </div>
      </button>
    );
  };

  return (
    <div
      ref={stageContainerRef}
      className={`min-h-[100dvh] w-full flex flex-col justify-between text-zinc-100 transition-all ${
        viewportMode === "phone"
          ? "px-3 py-3 gap-2.5"
          : viewportMode === "tablet"
          ? "px-5 py-3.5 gap-3 max-w-5xl mx-auto"
          : "px-8 py-4 gap-3.5 max-w-[1400px] mx-auto"
      }`}
    >
      {/* TOP GLASS BAR */}
      <header className="rounded-2xl border border-white/[0.08] bg-[#131318]/85 backdrop-blur-2xl px-3.5 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E51D26] to-[#A81017] flex items-center justify-center font-mono font-bold text-sm text-white shadow-lg shadow-[#D71921]/30">
            M1
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono font-bold text-xs sm:text-sm tracking-wider uppercase text-white">
                MISSION 100
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 font-mono text-[10px] text-zinc-400">
                {deviceTag}
              </span>
            </div>
            <p className="font-mono text-[10px] sm:text-[11px] text-zinc-400">
              hi.helloaura.in · TODAY {initialTodayIST}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {/* Live Cross-Device Sync Pill */}
          <button
            type="button"
            onClick={() => {
              if (syncError) setShowSyncDetails((v) => !v);
              refreshNow();
            }}
            title={syncError || "Synced with server — click to refresh"}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] sm:text-xs transition ${syncBadge.cls}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${syncBadge.dot}`} />
            <span>{syncBadge.label}</span>
            <RefreshCw className={`w-3 h-3 ${syncStatus === "syncing" ? "animate-spin" : ""}`} />
          </button>

          {/* Quick Day Stepper */}
          <div className="inline-flex items-center rounded-xl bg-zinc-900/90 border border-white/10 p-0.5">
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
              onClick={() => goToDate(initialTodayIST)}
              className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold transition ${
                selectedDate === initialTodayIST
                  ? "bg-[#D71921]/20 text-[#ff868c]"
                  : "text-zinc-200 hover:text-white"
              }`}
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

          <InstallAppButton isStandaloneApp={isStandaloneApp} />

          {/* Calendar Drawer Trigger */}
          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-mono text-xs font-bold transition shadow-sm"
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

      {/* Diagnostic Sync Error Strip (only shown if server returns an error) */}
      {syncError && showSyncDetails && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 flex items-center justify-between gap-2 font-mono text-[11px] text-rose-200">
          <span>
            <strong>Server Sync Error:</strong> {syncError} (Run <code>supabase/sync_migration.sql</code> in Supabase SQL Editor)
          </span>
          <button type="button" onClick={() => setShowSyncDetails(false)} className="text-rose-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ALL-DAY PROGRESS & COMPACT PILL STRIP */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#131318]/80 backdrop-blur-xl px-4 py-2.5 space-y-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-mono font-bold text-xs sm:text-sm tracking-wide text-white uppercase">
              {formatReadableDate(selectedDate)}
            </h2>
            {selectedDate === initialTodayIST && (
              <span className="px-2 py-0.5 rounded-full bg-[#D71921]/20 border border-[#D71921]/40 font-mono text-[10px] font-bold text-[#ff868c]">
                TODAY
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                selectedClosed
                  ? "bg-zinc-800 text-zinc-400 border-white/10"
                  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              }`}
            >
              {selectedClosed ? "🔒 LOCKED" : "● LIVE"}
            </span>
            {selectedDayClasses.length === 0 && nextScheduledDate && (
              <button
                type="button"
                onClick={() => goToDate(nextScheduledDate)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 font-mono text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 transition"
              >
                <Sparkles className="w-3 h-3" />
                <span>Next Batch: {nextScheduledDate.slice(5)} →</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs text-zinc-400">
              <strong className="text-white">{completedTotal}</strong>/{totalTasksCount} ·{" "}
              <strong className="text-emerald-400">{progressPct}%</strong>
            </span>
            {!selectedClosed && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-mono text-[11px] font-semibold text-zinc-100 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Block</span>
              </button>
            )}
          </div>
        </div>

        {/* All-Day Progress Bar */}
        <div className="h-1 w-full rounded-full bg-zinc-800/90 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#D71921] via-amber-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Interactive Short Task Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {daySlides.map((slide, idx) => {
            const isActive = idx === activeSlideIdx;
            if (slide.kind === "class") {
              const theme = getSubjectTheme(slide.lecture.sub_subject);
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => selectSlide(idx)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] transition-all ${
                    isActive
                      ? "bg-white text-zinc-950 border-white font-bold shadow-md scale-[1.02]"
                      : slide.lecture.isCompleted
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:border-emerald-400/60"
                      : "bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/30"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-[#D71921]" : theme.dot}`} />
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
                onClick={() => selectSlide(idx)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] transition-all ${
                  isActive
                    ? "bg-emerald-400 text-zinc-950 border-emerald-300 font-bold shadow-md scale-[1.02]"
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

        {/* Inline Add Custom Block Form */}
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
                <option key={s} value={s}>{s}</option>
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
              placeholder="Chapter / Self-Study Block..."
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

      {/* PREMIUM SPATIAL 3D CARD DECK STAGE */}
      <main
        className="flex-1 flex items-center justify-center py-1"
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="w-full flex items-center justify-center gap-3 sm:gap-5">
          {/* Left Adjacent Peek Card */}
          {renderPeekCard(prevIdx, "left")}

          {/* ACTIVE FOCUSED HERO CARD */}
          {currentSlide && currentSlide.kind === "class" ? (
            (() => {
              const lec = currentSlide.lecture;
              const theme = getSubjectTheme(lec.sub_subject);
              const isExpanded = expandedSlideId === currentSlide.id;

              return (
                <article
                  key={`${currentSlide.id}-${slideTickKey}`}
                  className={`animate-card-reveal relative overflow-hidden rounded-[32px] border transition-all duration-500 bg-[#141419]/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col justify-between ${
                    lec.isCompleted ? "border-emerald-400/50" : theme.ring
                  } ${
                    viewportMode === "phone"
                      ? "w-full min-h-[430px]"
                      : viewportMode === "tablet"
                      ? "w-[460px] min-h-[430px]"
                      : "w-[540px] min-h-[450px]"
                  }`}
                >
                  {/* Top Auto-Slide 6s Countdown Hairline */}
                  <div className="h-[3px] w-full bg-white/[0.06] overflow-hidden">
                    {isAutoSlideRunning && (
                      <div
                        key={`bar-${activeSlideIdx}-${slideTickKey}`}
                        className="h-full w-full animate-slide-progress"
                        style={{
                          background: `linear-gradient(90deg, ${theme.accent}, #ffffff)`,
                        }}
                      />
                    )}
                  </div>

                  {/* Ambient Top Radial Subject Aura */}
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.glow} opacity-65`}
                  />

                  {/* Card Header: Subject Pill + Card Counter + Expand */}
                  <div className="relative z-10 px-6 pt-5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-3 py-1 rounded-full font-mono text-[11px] font-bold border ${theme.badge}`}
                      >
                        {lec.sub_subject.toUpperCase()}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {lec.lecture_no ? `LEC ${lec.lecture_no}` : "BLOCK"} · {lec.mode}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {String(activeSlideIdx + 1).padStart(2, "0")}/
                      {String(daySlides.length).padStart(2, "0")}
                    </span>
                  </div>

                  {/* Center Visual Hero Artwork Box */}
                  <div
                    onClick={() => setExpandedSlideId(isExpanded ? null : currentSlide.id)}
                    className="relative z-10 mx-6 my-3 rounded-2xl border border-white/[0.08] bg-zinc-950/75 flex items-center justify-center py-4 px-4 cursor-pointer group hover:border-white/20 transition"
                  >
                    <SubjectArtwork
                      subject={lec.sub_subject}
                      className="w-52 h-32 sm:w-60 sm:h-36 transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="absolute bottom-2.5 right-3 font-mono text-[10px] text-zinc-500 group-hover:text-zinc-300 transition">
                      {isExpanded ? "TAP TO COLLAPSE" : "TAP FOR FULL TOPICS"}
                    </span>
                  </div>

                  {/* Card Typography & Details */}
                  <div className="relative z-10 px-6 pb-2 space-y-2">
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                      {lec.chapter}
                    </h3>
                    <p className="font-mono text-[11px] text-zinc-400">
                      Faculty: <span className="text-zinc-200">{lec.faculty}</span>
                    </p>
                    {lec.topic && (
                      <p
                        className={`text-xs sm:text-[13px] text-zinc-300/90 leading-relaxed ${
                          isExpanded ? "" : "line-clamp-2"
                        }`}
                      >
                        {lec.topic}
                      </p>
                    )}
                  </div>

                  {/* Card Footer Actions (Fitts's Law generous touch targets) */}
                  <div className="relative z-10 px-6 py-4 mt-2 border-t border-white/[0.08] bg-black/25 flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-white/15 font-mono text-xs text-zinc-300">
                      <Clock className="w-3.5 h-3.5 text-zinc-400" />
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
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-mono text-xs sm:text-sm font-bold transition-all disabled:opacity-40 ${
                        lec.isCompleted
                          ? "bg-emerald-400 text-zinc-950 hover:bg-emerald-300 shadow-lg shadow-emerald-500/25"
                          : "bg-white text-zinc-950 hover:bg-zinc-200 shadow-lg shadow-white/10"
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      <span>{lec.isCompleted ? "DONE ✓" : "MARK DONE"}</span>
                    </button>
                  </div>
                </article>
              );
            })()
          ) : (
            /* DAILY PHYSICAL GOAL HERO CARD */
            <article
              key={`workout-${selectedDate}-${slideTickKey}`}
              className={`animate-card-reveal relative overflow-hidden rounded-[32px] border border-emerald-400/35 bg-[#141419]/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col justify-between ${
                viewportMode === "phone"
                  ? "w-full min-h-[440px]"
                  : viewportMode === "tablet"
                  ? "w-[460px] min-h-[440px]"
                  : "w-[540px] min-h-[460px]"
              }`}
            >
              <div className="h-[3px] w-full bg-white/[0.06] overflow-hidden">
                {isAutoSlideRunning && (
                  <div
                    key={`bar-workout-${slideTickKey}`}
                    className="h-full w-full bg-gradient-to-r from-emerald-400 to-[#D71921] animate-slide-progress"
                  />
                )}
              </div>

              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-500/20 via-[#D71921]/10 to-transparent opacity-70" />

              <div className="relative z-10 px-6 pt-5 flex items-center justify-between">
                <span className="px-3 py-1 rounded-full font-mono text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                  DAILY PHYSICAL DISCIPLINE
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {String(activeSlideIdx + 1).padStart(2, "0")}/
                  {String(daySlides.length).padStart(2, "0")}
                </span>
              </div>

              {/* Artwork or Synced Workout Photo */}
              <div className="relative z-10 mx-6 my-3 h-36 rounded-2xl border border-white/[0.08] bg-zinc-950/75 flex items-center justify-center overflow-hidden">
                {previewUrl || remotePhotoUrl ? (
                  <img
                    src={previewUrl || remotePhotoUrl || ""}
                    alt="Workout proof"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <SubjectArtwork subject="Workout" className="w-56 h-32" />
                )}
              </div>

              <div className="relative z-10 px-6 pb-5 flex flex-col gap-3">
                {selectedClosed && !selectedGoal?.activity_type && (
                  <div className="p-2.5 rounded-xl border border-[#D71921] bg-[#D71921]/15 text-[#ff7b81] font-mono text-[11px] font-bold">
                    ✕ AUTO-CROSSED · DATE CLOSED WITH NO ACTIVITY
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  {(["Run", "Gym", "Walking"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      disabled={selectedClosed}
                      onClick={() => setDraftGoalType(g)}
                      className={`py-2.5 rounded-xl border font-mono text-xs font-bold transition disabled:opacity-40 ${
                        draftGoalType === g
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-sm"
                          : "border-white/10 bg-zinc-900/80 text-zinc-300 hover:border-white/30"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    disabled={selectedClosed}
                    placeholder="Duration (min)"
                    value={draftDuration}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDuration(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-zinc-950/90 border border-white/15 text-xs font-mono disabled:opacity-40"
                  />
                  <input
                    type="text"
                    disabled={selectedClosed}
                    placeholder="Distance / Sets"
                    value={draftDistance}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDistance(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-zinc-950/90 border border-white/15 text-xs disabled:opacity-40"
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
                  className="px-3 py-2 rounded-xl bg-zinc-950/90 border border-white/15 text-xs disabled:opacity-40"
                />

                <div className="flex items-center gap-2 pt-1">
                  <label
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-dashed border-white/25 font-mono text-[11px] cursor-pointer transition ${
                      selectedClosed ? "opacity-40 pointer-events-none" : "hover:border-[#D71921]"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span className="truncate">
                      {selectedFile ? selectedFile.name.slice(0, 18) : "Proof Photo (B2)"}
                    </span>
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
                    className="px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-mono text-xs font-bold disabled:opacity-40 transition shadow-lg shadow-emerald-500/20"
                  >
                    {uploadingB2 ? "Uploading..." : "Save & Sync"}
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* Right Adjacent Peek Card */}
          {renderPeekCard(nextIdx, "right")}
        </div>
      </main>

      {/* BOTTOM TACTILE CARD DOCK (Selecting any button smoothly opens that card) */}
      <footer className="rounded-2xl border border-white/[0.08] bg-[#131318]/85 backdrop-blur-2xl px-4 py-2.5 flex items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <button
          type="button"
          onClick={() => {
            setAutoSlideEnabled((v) => !v);
            setSlideTickKey((k) => k + 1);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[11px] font-bold transition ${
            autoSlideEnabled
              ? "bg-[#D71921]/15 text-[#ff868c] border-[#D71921]/35"
              : "bg-zinc-900 text-zinc-400 border-white/10"
          }`}
        >
          {autoSlideEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{autoSlideEnabled ? "AUTO" : "PAUSED"}</span>
        </button>

        {/* Interactive Card Selector Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {daySlides.map((s, i) => {
            const active = i === activeSlideIdx;
            const label =
              s.kind === "class"
                ? getSubjectTheme(s.lecture.sub_subject).shortLabel
                : "GOAL";
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSlide(i)}
                className={`px-2.5 py-1 rounded-full font-mono text-[10px] font-bold transition-all ${
                  active
                    ? "bg-white text-zinc-950 shadow-sm scale-105"
                    : "bg-zinc-800/90 text-zinc-400 hover:text-white hover:bg-zinc-700"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Prev / Next Card Arrows */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepSlide(-1)}
            aria-label="Previous card"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepSlide(1)}
            aria-label="Next card"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 transition"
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
        <div className="fixed bottom-16 right-5 z-50 px-4 py-2.5 rounded-2xl bg-white text-zinc-950 font-mono text-xs font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
