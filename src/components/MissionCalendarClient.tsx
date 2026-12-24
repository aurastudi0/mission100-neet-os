"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Images,
  Lock,
  Maximize2,
  Mic,
  ShieldAlert,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { useMemorySafeObjectUrl } from "@/hooks/useMemorySafeObjectUrl";
import { useAutoViewport } from "@/hooks/useAutoViewport";
import {
  OWNER_USER_ID,
  useScheduleSync,
} from "@/hooks/useScheduleSync";
import { getSubjectTheme, SubjectArtwork } from "@/components/SubjectArtwork";
import { InstallAppButton } from "@/components/InstallAppButton";
import { ConfessionModal } from "@/components/ConfessionModal";
import { ProofGalleryModal } from "@/components/ProofGalleryModal";
import { compressWorkoutImage, formatKB } from "@/lib/compressImage";
import { getCurrentISTMinutes } from "@/lib/dateLock";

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

function parseTimeToMin(hhmm: string): number {
  const [h, m] = (hhmm || "09:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

export default function MissionCalendarClient({ lectures, initialTodayIST }: Props) {
  const { mode: viewportMode, isStandaloneApp } = useAutoViewport();
  const isPhone = viewportMode === "phone";

  const {
    overridesById,
    goalsByDate,
    syncStatus,
    syncError,
    confessionsByDate,
    saveClassOverride,
    saveDailyGoal,
    saveConfession,
    refreshNow,
  } = useScheduleSync(OWNER_USER_ID);

  // ALWAYS open on TODAY (initialTodayIST)
  const [selectedDate, setSelectedDate] = useState(initialTodayIST);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [confessionOpen, setConfessionOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");
  const [calYear, setCalYear] = useState(() => Number(initialTodayIST.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(initialTodayIST.slice(5, 7)) - 1);
  const [subjectFilter, setSubjectFilter] = useState("ALL");

  // Live IST minute clock for NEXT UP auto-focus & 9:30 PM Pre-Midnight Alert
  const [nowMinutesIST, setNowMinutesIST] = useState<number>(() => getCurrentISTMinutes());
  useEffect(() => {
    const id = setInterval(() => setNowMinutesIST(getCurrentISTMinutes()), 30000);
    return () => clearInterval(id);
  }, []);

  // Card Deck & Auto-Slide State (defaults to OFF for distraction-free study focus)
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [autoSlideEnabled, setAutoSlideEnabled] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [editingPaused, setEditingPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideTickKey, setSlideTickKey] = useState(0);
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);
  const [showSyncDetails, setShowSyncDetails] = useState(false);

  // Add custom class form (Today only)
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

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const autoFocusedDateRef = useRef<string | null>(null);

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
        topic: "Personal Study Block",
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

  // STRICT TODAY-ONLY RULE: Past (< today) AND Future (> today) are BOTH locked!
  const getDateStatus = useCallback(
    (iso: string): "past" | "today" | "future" => {
      if (iso < initialTodayIST) return "past";
      if (iso > initialTodayIST) return "future";
      return "today";
    },
    [initialTodayIST]
  );

  const dateStatus = getDateStatus(selectedDate);
  const isLocked = dateStatus !== "today";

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
  const selectedGoal = goalsByDate[selectedDate];

  // Nearest upcoming batch date (when Today is a prep/rest day)
  const nextScheduledDate = useMemo(() => {
    const dates = Array.from(new Set(lectures.map((l) => l.date))).sort();
    return dates.find((d) => d > selectedDate) ?? null;
  }, [lectures, selectedDate]);

  // Unified slides for selectedDate
  const daySlides = useMemo<DaySlide[]>(() => {
    const classSlides: DaySlide[] = selectedDayClasses.map((lecture) => ({
      kind: "class",
      id: lecture.id,
      lecture,
    }));
    return [...classSlides, { kind: "workout", id: `workout-${selectedDate}` }];
  }, [selectedDayClasses, selectedDate]);

  // Compute NEXT UP slide index (current or upcoming pending class on Today, else Physical Goal)
  const nextUpSlideIdx = useMemo(() => {
    if (selectedDate !== initialTodayIST) return -1;
    // Prefer first pending class whose start time is near/after current IST time (within 90 min window)
    const liveIdx = daySlides.findIndex(
      (s) =>
        s.kind === "class" &&
        !s.lecture.isCompleted &&
        parseTimeToMin(s.lecture.effectiveStart) + 90 >= nowMinutesIST
    );
    if (liveIdx >= 0) return liveIdx;
    // Else first remaining pending class
    const anyPendingClass = daySlides.findIndex(
      (s) => s.kind === "class" && !s.lecture.isCompleted
    );
    if (anyPendingClass >= 0) return anyPendingClass;
    // Else workout if not done
    if (!selectedGoal?.activity_type) return daySlides.length - 1;
    return -1;
  }, [daySlides, selectedDate, initialTodayIST, nowMinutesIST, selectedGoal?.activity_type]);

  // Auto-focus NEXT UP card once whenever switching to Today
  useEffect(() => {
    setExpandedSlideId(null);
    setShowAddForm(false);
    if (selectedDate === initialTodayIST && nextUpSlideIdx >= 0) {
      setActiveSlideIdx(nextUpSlideIdx);
      autoFocusedDateRef.current = selectedDate;
    } else {
      setActiveSlideIdx(0);
      autoFocusedDateRef.current = selectedDate;
    }
    setSlideTickKey((k) => k + 1);
  }, [selectedDate, initialTodayIST]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeSlideIdx >= daySlides.length) {
      setActiveSlideIdx(Math.max(0, daySlides.length - 1));
    }
  }, [daySlides.length, activeSlideIdx]);

  // Compute Discipline Streak (consecutive days with physical goal completed ending today or yesterday)
  const streakCount = useMemo(() => {
    let count = 0;
    let cursor = goalsByDate[initialTodayIST]?.activity_type
      ? initialTodayIST
      : shiftDateISO(initialTodayIST, -1);

    for (let i = 0; i < 120; i++) {
      if (goalsByDate[cursor]?.activity_type) {
        count += 1;
        cursor = shiftDateISO(cursor, -1);
      } else {
        break;
      }
    }
    return count;
  }, [goalsByDate, initialTodayIST]);

  // 7-Day Mistake Pattern Detector & Anti-Repeat Shield
  const { recentTagCounts, antiRepeatShield } = useMemo(() => {
    const counts: Record<string, number> = {};
    let latestRuleForTag: Record<string, string> = {};
    for (let i = 1; i <= 7; i++) {
      const d = shiftDateISO(initialTodayIST, -i);
      const c = confessionsByDate[d];
      if (!c) continue;
      counts[c.mistake_tag] = (counts[c.mistake_tag] || 0) + 1;
      if (c.next_day_rule && !latestRuleForTag[c.mistake_tag]) {
        latestRuleForTag[c.mistake_tag] = c.next_day_rule;
      }
    }
    const repeated = Object.entries(counts)
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])[0];
    const yesterdayConf = confessionsByDate[shiftDateISO(initialTodayIST, -1)];

    let shield: { tag: string; count: number; rule: string } | null = null;
    if (repeated) {
      shield = {
        tag: repeated[0],
        count: repeated[1],
        rule: latestRuleForTag[repeated[0]] || "Break this pattern today.",
      };
    } else if (yesterdayConf) {
      shield = {
        tag: yesterdayConf.mistake_tag,
        count: 1,
        rule: yesterdayConf.next_day_rule || yesterdayConf.confession_text,
      };
    }
    return { recentTagCounts: counts, antiRepeatShield: shield };
  }, [confessionsByDate, initialTodayIST]);

    // Hydrate Physical Goal draft fields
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

  // Fetch signed Backblaze B2 read URL for synced photo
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
        if (!controller.signal.aborted && json?.url) setRemotePhotoUrl(json.url);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [selectedGoal?.photo_b2_key]);

  const selectSlide = useCallback((idx: number) => {
    setActiveSlideIdx((prev) => {
      setSlideDir(idx >= prev ? "next" : "prev");
      return idx;
    });
    setSlideTickKey((k) => k + 1);
  }, []);

  const stepSlide = useCallback(
    (delta: number) => {
      setSlideDir(delta >= 0 ? "next" : "prev");
      setActiveSlideIdx((prev) => (prev + delta + daySlides.length) % daySlides.length);
      setSlideTickKey((k) => k + 1);
    },
    [daySlides.length]
  );

  // Auto-Slide Timer (only when user explicitly enables AUTO)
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
      notify("Fullscreen not supported");
    }
  };

  // All-Day Progress & Pre-Midnight 9:30 PM Alert
  const totalTasksCount = selectedDayClasses.length + 1;
  const completedClassesCount = selectedDayClasses.filter((c) => c.isCompleted).length;
  const completedGoalCount = selectedGoal?.activity_type ? 1 : 0;
  const completedTotal = completedClassesCount + completedGoalCount;
  const pendingCount = totalTasksCount - completedTotal;
  const progressPct = totalTasksCount > 0 ? Math.round((completedTotal / totalTasksCount) * 100) : 0;

  const showClosingAlert =
    selectedDate === initialTodayIST &&
    nowMinutesIST >= 21 * 60 + 30 && // 9:30 PM IST onwards
    pendingCount > 0;
  const minsLeftMidnight = Math.max(0, 24 * 60 - nowMinutesIST);
  const closingTimeLabel = `${Math.floor(minsLeftMidnight / 60)}h ${minsLeftMidnight % 60}m`;

  // Server-synced Mutations (STRICT TODAY-ONLY GUARD)
  const blockLockedAction = () => {
    notify(
      dateStatus === "past"
        ? "🔒 Past date is permanently closed"
        : "🔒 Future date unlocks on that morning"
    );
  };

  const handleToggleClassDone = async (lecture: EffectiveLecture) => {
    if (isLocked) return blockLockedAction();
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
      notify(nextDone ? "✓ Done & Synced" : "Marked Pending");
      if (nextDone && daySlides.length > 1) {
        setTimeout(() => stepSlide(1), 420);
      }
    } else {
      notify(`Sync failed: ${res.error || "Error"}`);
    }
  };

  const handleTimeChange = async (lecture: EffectiveLecture, nextTime: string) => {
    if (isLocked || !nextTime) return;
    const res = await saveClassOverride({
      lectureId: lecture.id,
      scheduleDate: lecture.date,
      customStart24: nextTime,
      isCompleted: lecture.isCompleted,
      isCustomBlock: Boolean(lecture.isCustom),
      customSubSubject: lecture.isCustom ? lecture.sub_subject : null,
      customChapter: lecture.isCustom ? lecture.chapter : null,
    });
    if (res.ok) notify("Time synced ✓");
    else notify(`Sync failed: ${res.error || "Error"}`);
  };

  const handleAddCustomClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || !newChapter.trim()) return;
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
      notify("Block saved & synced ✓");
    } else {
      notify(`Save failed: ${res.error || "Error"}`);
    }
  };

  const handleSaveGoal = async () => {
    if (isLocked) return blockLockedAction();
    if (!draftGoalType) {
      notify("Tap Run, Gym, or Walking first");
      return;
    }

    let photoB2Key = selectedGoal?.photo_b2_key ?? null;

    if (selectedFile) {
      setUploadingB2(true);
      try {
        const compressed = await compressWorkoutImage(selectedFile, 1280, 0.78);
        const formData = new FormData();
        formData.append("file", compressed.file);
        formData.append("userId", OWNER_USER_ID);
        formData.append("dateISO", selectedDate);

        const uploadRes = await fetch("/api/workout-photo/upload", {
          method: "POST",
          body: formData,
        });
        const uploadJson = await uploadRes.json().catch(() => ({}));
        if (!uploadRes.ok || !uploadJson.objectKey) {
          throw new Error(uploadJson.error || `Upload HTTP ${uploadRes.status}`);
        }
        photoB2Key = uploadJson.objectKey as string;
        if (compressed.compressedBytes < compressed.originalBytes) {
          notify(
            `HD Compressed ${formatKB(compressed.originalBytes)} → ${formatKB(compressed.compressedBytes)} ✓`
          );
        }
      } catch (err) {
        notify(`Photo upload error: ${(err as Error).message}`);
        setUploadingB2(false);
        return;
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
      notify(`✓ ${draftGoalType} Synced`);
    } else {
      notify(`Goal sync failed: ${res.error || "Error"}`);
    }
  };

  const goToDate = (iso: string) => {
    setSelectedDate(iso);
    setCalYear(Number(iso.slice(0, 4)));
    setCalMonth(Number(iso.slice(5, 7)) - 1);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 40 || daySlides.length <= 1) return;
    stepSlide(delta < 0 ? 1 : -1);
  };

  const syncDotCls =
    syncStatus === "synced"
      ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
      : syncStatus === "saving" || syncStatus === "syncing"
      ? "bg-amber-400 animate-pulse"
      : "bg-[#D71921] shadow-[0_0_8px_#D71921]";

  const syncBadge =
    syncStatus === "synced"
      ? { dot: syncDotCls, label: "SYNCED", cls: "text-emerald-300 border-emerald-500/25 bg-emerald-500/10" }
      : syncStatus === "saving" || syncStatus === "syncing"
      ? { dot: syncDotCls, label: syncStatus === "saving" ? "SAVING" : "SYNCING", cls: "text-amber-300 border-amber-500/25 bg-amber-500/10" }
      : { dot: syncDotCls, label: syncStatus === "offline" ? "OFFLINE" : "SYNC ERR", cls: "text-rose-300 border-rose-500/35 bg-rose-500/15" };

  // Calendar math
  const firstDay = new Date(calYear, calMonth, 1);
  const startDow = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  const prevIdx = daySlides.length > 1 ? (activeSlideIdx - 1 + daySlides.length) % daySlides.length : -1;
  const nextIdx = daySlides.length > 1 ? (activeSlideIdx + 1) % daySlides.length : -1;
  const currentSlide = daySlides[activeSlideIdx] ?? daySlides[0];
  const isCurrentNextUp = activeSlideIdx === nextUpSlideIdx && dateStatus === "today";

  // Desktop/Tablet Side Peek Card
  const renderPeekCard = (slideIndex: number, side: "left" | "right") => {
    if (slideIndex < 0 || slideIndex === activeSlideIdx || isPhone) return null;
    const slide = daySlides[slideIndex];
    if (!slide) return null;

    const isClass = slide.kind === "class";
    const subject = isClass ? slide.lecture.sub_subject : "Workout";
    const theme = getSubjectTheme(subject);
    const title = isClass
      ? slide.lecture.chapter
      : selectedGoal?.activity_type
      ? `${selectedGoal.activity_type} Done`
      : "Physical Goal";
    const subMeta = isClass ? slide.lecture.effectiveStart : "Run · Gym · Walk";
    const done = isClass ? slide.lecture.isCompleted : Boolean(selectedGoal?.activity_type);

    return (
      <button
        type="button"
        onClick={() => selectSlide(slideIndex)}
        aria-label={`Open ${title}`}
        className={`hidden md:flex flex-col justify-between text-left relative overflow-hidden rounded-[28px] border border-white/10 bg-[#121216]/75 backdrop-blur-xl p-5 transition-all duration-500 hover:opacity-90 hover:scale-[0.95] hover:border-white/25 ${
          viewportMode === "desktop" ? "w-[235px] h-[380px]" : "w-[170px] h-[340px]"
        } shrink-0 opacity-55 scale-[0.91] ${side === "left" ? "-mr-3" : "-ml-3"}`}
      >
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.glow} opacity-50`} />
        <div className="relative z-10 flex items-center justify-between">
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
          <SubjectArtwork subject={subject} className="w-32 h-24 opacity-90" />
        </div>
        <div className="relative z-10 space-y-1">
          <p className="font-semibold text-sm text-zinc-100 line-clamp-2 leading-snug">{title}</p>
          <p className="font-mono text-[10px] text-zinc-400">{subMeta}</p>
        </div>
      </button>
    );
  };

  return (
    <div
      ref={stageContainerRef}
      className={`min-h-[100dvh] w-full flex flex-col justify-between text-zinc-100 transition-all ${
        isPhone
          ? "px-3 py-2.5 gap-2.5"
          : viewportMode === "tablet"
          ? "px-5 py-3.5 gap-3 max-w-5xl mx-auto"
          : "px-8 py-4 gap-3.5 max-w-[1400px] mx-auto"
      }`}
    >
      {/* ===================================================================== */}
      {/* TOP BAR: Specialized Ultra-Visual Phone Bar vs Rich Desktop Bar       */}
      {/* ===================================================================== */}
      {isPhone ? (
        <header className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#E51D26] to-[#A81017] flex items-center justify-center font-mono font-bold text-xs text-white shadow-md shadow-[#D71921]/30">
              M1
            </div>
            {/* Streak Pill */}
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 font-mono text-[11px] font-bold">
              <Flame className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span>{streakCount}</span>
            </div>
            {/* Live Sync Orb */}
            <button
              type="button"
              onClick={() => {
                if (syncError) setShowSyncDetails((v) => !v);
                refreshNow();
              }}
              aria-label="Sync status"
              className="w-7 h-7 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center"
            >
              <span className={`w-2.5 h-2.5 rounded-full ${syncDotCls}`} />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Compact Date Jump */}
            <button
              type="button"
              onClick={() => goToDate(initialTodayIST)}
              className={`px-2.5 py-1.5 rounded-xl font-mono text-[11px] font-bold border ${
                dateStatus === "today"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                  : "bg-zinc-900 text-zinc-300 border-white/10"
              }`}
            >
              {dateStatus === "today" ? "TODAY" : selectedDate.slice(5)}
            </button>

            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              aria-label="Proof Photo Gallery"
              className="w-8 h-8 rounded-xl bg-zinc-900 border border-white/15 text-emerald-300 flex items-center justify-center active:scale-90 transition"
            >
              <Images className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setConfessionOpen(true)}
              aria-label="Daily Voice Confession"
              className={`w-8 h-8 rounded-xl border flex items-center justify-center transition ${
                confessionsByDate[selectedDate]
                  ? "bg-[#D71921]/25 border-[#D71921]/60 text-[#ff868c]"
                  : "bg-zinc-900 border-white/15 text-zinc-200"
              }`}
            >
              <Mic className="w-4 h-4" />
            </button>

            <InstallAppButton isStandaloneApp={isStandaloneApp} />

            {!isLocked && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                aria-label="Add study block"
                className="w-8 h-8 rounded-xl bg-zinc-900 border border-white/15 flex items-center justify-center text-white"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              aria-label="Open calendar"
              className="w-8 h-8 rounded-xl bg-white text-zinc-950 flex items-center justify-center shadow-sm"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </header>
      ) : (
        <header className="rounded-2xl border border-white/[0.08] bg-[#131318]/85 backdrop-blur-2xl px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E51D26] to-[#A81017] flex items-center justify-center font-mono font-bold text-sm text-white shadow-lg shadow-[#D71921]/30">
              M1
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-mono font-bold text-sm tracking-wider uppercase text-white">
                  MISSION 100
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 font-mono text-[10px] font-bold">
                  <Flame className="w-3 h-3 fill-amber-400 text-amber-400" />
                  <span>{streakCount} DAY STREAK</span>
                </span>
              </div>
              <p className="font-mono text-[11px] text-zinc-400">
                hi.helloaura.in · TODAY {initialTodayIST} · STRICT TODAY-ONLY LOCK
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (syncError) setShowSyncDetails((v) => !v);
                refreshNow();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono text-xs transition ${syncBadge.cls}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${syncBadge.dot}`} />
              <span>{syncBadge.label}</span>
              <RefreshCw className={`w-3 h-3 ${syncStatus === "syncing" ? "animate-spin" : ""}`} />
            </button>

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
                  dateStatus === "today"
                    ? "bg-[#D71921]/20 text-[#ff868c]"
                    : "text-zinc-200 hover:text-white"
                }`}
              >
                {dateStatus === "today" ? "TODAY" : selectedDate.slice(5)}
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

            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/15 hover:border-emerald-400/50 text-emerald-300 font-mono text-xs font-bold transition active:scale-95"
            >
              <Images className="w-3.5 h-3.5" />
              <span>Proofs</span>
            </button>

            <button
              type="button"
              onClick={() => setConfessionOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-xs font-bold transition ${
                confessionsByDate[selectedDate]
                  ? "bg-[#D71921]/20 border-[#D71921]/50 text-[#ff868c]"
                  : "bg-zinc-900 border-white/15 text-zinc-200 hover:border-white/35"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Confess</span>
            </button>

            <InstallAppButton isStandaloneApp={isStandaloneApp} />

            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-mono text-xs font-bold transition"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>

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
      )}

      {/* ANTI-REPEAT SHIELD (Shows yesterday's rule or 7-day repeated mistake pattern on Today) */}
      {dateStatus === "today" && antiRepeatShield && (
        <button
          type="button"
          onClick={() => setConfessionOpen(true)}
          className="w-full text-left rounded-xl border border-[#D71921]/40 bg-gradient-to-r from-[#D71921]/20 via-zinc-950/80 to-transparent px-3.5 py-2 flex items-center justify-between gap-2 transition hover:border-[#D71921]/70"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-[#ff6b72] shrink-0" />
            <span className="text-[11px] font-mono text-zinc-100 truncate">
              <strong className="text-[#ff868c]">
                {antiRepeatShield.count >= 2
                  ? `REPEAT ALERT (${antiRepeatShield.count}x): ${antiRepeatShield.tag}`
                  : `TODAY'S RULE (${antiRepeatShield.tag})`}
              </strong>{" "}
              — {antiRepeatShield.rule}
            </span>
          </span>
          <span className="font-mono text-[10px] text-zinc-400 shrink-0">MIRROR</span>
        </button>
      )}

            {/* PRE-MIDNIGHT 9:30 PM IST DAY-CLOSING ALERT */}
      {showClosingAlert && (
        <div className="rounded-xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-[#D71921]/20 to-amber-500/10 px-3.5 py-2 flex items-center justify-between gap-2 font-mono text-[11px] text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              <strong>{closingTimeLabel}</strong> left before lock · <strong>{pendingCount}</strong> left
            </span>
          </span>
          {nextUpSlideIdx >= 0 && (
            <button
              type="button"
              onClick={() => selectSlide(nextUpSlideIdx)}
              className="px-2.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 font-bold text-[10px] shrink-0"
            >
              FINISH →
            </button>
          )}
        </div>
      )}

      {/* Diagnostic Sync Error Strip */}
      {syncError && showSyncDetails && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 flex items-center justify-between gap-2 font-mono text-[11px] text-rose-200">
          <span className="truncate">{syncError}</span>
          <button type="button" onClick={() => setShowSyncDetails(false)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* DESKTOP/TABLET PROGRESS BAR & PILLS (Phone uses Story-Segments inside the Visual Card!) */}
      {!isPhone && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#131318]/80 backdrop-blur-xl px-4 py-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-mono font-bold text-sm tracking-wide text-white uppercase">
                {formatReadableDate(selectedDate)}
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                  dateStatus === "today"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                    : dateStatus === "past"
                    ? "bg-zinc-800 text-zinc-400 border-white/10"
                    : "bg-sky-500/15 text-sky-300 border-sky-400/35"
                }`}
              >
                {dateStatus === "today" ? "● TODAY · LIVE" : dateStatus === "past" ? "🔒 CLOSED · PAST" : "🔒 LOCKED · FUTURE"}
              </span>
              {selectedDayClasses.length === 0 && nextScheduledDate && (
                <button
                  type="button"
                  onClick={() => goToDate(nextScheduledDate)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 font-mono text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Preview Batch: {nextScheduledDate.slice(5)} →</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs text-zinc-400">
                <strong className="text-white">{completedTotal}</strong>/{totalTasksCount} ·{" "}
                <strong className="text-emerald-400">{progressPct}%</strong>
              </span>
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-mono text-[11px] font-semibold text-zinc-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Block</span>
                </button>
              )}
            </div>
          </div>

          <div className="h-1 w-full rounded-full bg-zinc-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#D71921] via-amber-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {daySlides.map((slide, idx) => {
              const isActive = idx === activeSlideIdx;
              const isNext = idx === nextUpSlideIdx && dateStatus === "today";
              if (slide.kind === "class") {
                const theme = getSubjectTheme(slide.lecture.sub_subject);
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => selectSlide(idx)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] transition-all ${
                      isActive
                        ? "bg-white text-zinc-950 border-white font-bold shadow-md"
                        : slide.lecture.isCompleted
                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                        : "bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/30"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-[#D71921]" : theme.dot}`} />
                    <span>{theme.shortLabel}</span>
                    <span className="opacity-70">{slide.lecture.effectiveStart}</span>
                    {isNext && !slide.lecture.isCompleted && <Zap className="w-3 h-3 text-amber-400" />}
                    {slide.lecture.isCompleted && <Check className="w-3 h-3 text-emerald-400" />}
                  </button>
                );
              }
              const goalDone = Boolean(selectedGoal?.activity_type);
              const autoCrossed = dateStatus === "past" && !goalDone;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => selectSlide(idx)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] transition-all ${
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
                  <span>{goalDone ? selectedGoal?.activity_type?.toUpperCase() : autoCrossed ? "✕ MISSED" : "GOAL"}</span>
                  {goalDone && <Check className="w-3 h-3" />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* INLINE ADD BLOCK FORM (Today Only — works on both Phone & Desktop) */}
      {showAddForm && !isLocked && (
        <form
          onSubmit={handleAddCustomClass}
          className="p-3 rounded-2xl bg-[#16161d] border border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-2"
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
            placeholder="Chapter / Study Block..."
            value={newChapter}
            onChange={(e) => setNewChapter(e.target.value)}
            required
            className="col-span-2 sm:col-span-1 px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs"
          />
          <button
            type="submit"
            disabled={savingCustom}
            className="col-span-2 sm:col-span-1 px-4 py-2 rounded-xl bg-[#D71921] hover:bg-[#b9151c] text-white font-mono text-xs font-bold disabled:opacity-40"
          >
            {savingCustom ? "Saving..." : "+ Add Today"}
          </button>
        </form>
      )}

      {/* ===================================================================== */}
      {/* CENTER STAGE: Specialized Full-Bleed Color Visual Card (Phone)        */}
      {/* vs Spatial 3D Card Deck (Desktop / Tablet)                            */}
      {/* ===================================================================== */}
      <main
        className="flex-1 flex items-center justify-center"
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="w-full flex items-center justify-center gap-3 sm:gap-5">
          {renderPeekCard(prevIdx, "left")}

          {currentSlide && currentSlide.kind === "class" ? (
            (() => {
              const lec = currentSlide.lecture;
              const theme = getSubjectTheme(lec.sub_subject);
              const isExpanded = expandedSlideId === currentSlide.id;

              /* SPECIALIZED VISUAL-FIRST PHONE CARD (Minimal text, Max color & visual imagery) */
              if (isPhone) {
                return (
                  <article
                    key={`${currentSlide.id}-${slideTickKey}`}
                    className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} relative w-full min-h-[70dvh] rounded-[34px] border overflow-hidden bg-gradient-to-b ${theme.phoneBg} shadow-[0_24px_70px_rgba(0,0,0,0.75)] flex flex-col justify-between p-4 ${
                      lec.isCompleted ? "border-emerald-400/60" : theme.ring
                    }`}
                  >
                    {/* Story-Style Color Progress Segments */}
                    <div className="relative z-10 flex items-center gap-1.5">
                      {daySlides.map((s, idx) => {
                        const sTheme =
                          s.kind === "class"
                            ? getSubjectTheme(s.lecture.sub_subject)
                            : getSubjectTheme("Workout");
                        const sDone =
                          s.kind === "class"
                            ? s.lecture.isCompleted
                            : Boolean(selectedGoal?.activity_type);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            aria-label={`Card ${idx + 1}`}
                            onClick={() => selectSlide(idx)}
                            className="h-1.5 flex-1 rounded-full bg-white/15 overflow-hidden"
                          >
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: sDone || idx === activeSlideIdx ? "100%" : "0%",
                                backgroundColor: sDone ? "#34d399" : sTheme.accent,
                                opacity: idx === activeSlideIdx ? 1 : 0.7,
                              }}
                            />
                          </button>
                        );
                      })}
                    </div>

                    {/* Top Visual Badges */}
                    <div className="relative z-10 flex items-center justify-between mt-3">
                      <span className={`px-3 py-1 rounded-full font-mono text-[11px] font-extrabold ${theme.pillSolid}`}>
                        {theme.shortLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isCurrentNextUp && !lec.isCompleted && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-extrabold">
                            <Zap className="w-3 h-3 fill-zinc-950" />
                            NEXT UP
                          </span>
                        )}
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/50 border border-white/15 text-zinc-300 font-mono text-[10px]">
                            <Lock className="w-3 h-3" />
                            {dateStatus === "past" ? "PAST" : "FUTURE"}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Giant Luminous Subject Visual Hero */}
                    <div className="relative z-10 flex-1 flex items-center justify-center py-4">
                      <SubjectArtwork subject={lec.sub_subject} className="w-72 h-48 drop-shadow-[0_0_32px_rgba(255,255,255,0.12)]" />
                    </div>

                    {/* Minimal Bold Title + Action */}
                    <div className="relative z-10 space-y-4">
                      <div className="space-y-1">
                        <h3 className="text-2xl font-extrabold tracking-tight text-white leading-tight line-clamp-2">
                          {lec.chapter}
                        </h3>
                        <div className="flex items-center gap-2 font-mono text-xs text-white/70">
                          <Clock className="w-3.5 h-3.5" />
                          <input
                            type="time"
                            disabled={isLocked}
                            value={lec.effectiveStart}
                            onFocus={() => setEditingPaused(true)}
                            onBlur={() => setEditingPaused(false)}
                            onChange={(e) => handleTimeChange(lec, e.target.value)}
                            className="bg-transparent font-bold text-white focus:outline-none disabled:opacity-60"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleToggleClassDone(lec)}
                        className={`w-full py-4 rounded-2xl font-mono text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 ${
                          lec.isCompleted
                            ? "bg-emerald-400 text-zinc-950 shadow-xl shadow-emerald-500/30"
                            : `${theme.pillSolid} shadow-xl`
                        }`}
                      >
                        <Check className="w-5 h-5" />
                        <span>
                          {isLocked
                            ? dateStatus === "past"
                              ? "LOCKED · PAST"
                              : "LOCKED · FUTURE"
                            : lec.isCompleted
                            ? "DONE ✓"
                            : "MARK DONE"}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              }

              /* DESKTOP & TABLET SPATIAL HERO CARD */
              return (
                <article
                  key={`${currentSlide.id}-${slideTickKey}`}
                  className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} relative overflow-hidden rounded-[32px] border transition-all duration-500 bg-[#141419]/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col justify-between ${
                    lec.isCompleted ? "border-emerald-400/55" : theme.ring
                  } ${viewportMode === "tablet" ? "w-[460px] min-h-[430px]" : "w-[540px] min-h-[450px]"}`}
                >
                  <div className="h-[3px] w-full bg-white/[0.06] overflow-hidden">
                    {isAutoSlideRunning && (
                      <div
                        key={`bar-${activeSlideIdx}-${slideTickKey}`}
                        className="h-full w-full animate-slide-progress"
                        style={{ background: `linear-gradient(90deg, ${theme.accent}, #ffffff)` }}
                      />
                    )}
                  </div>

                  <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.glow} opacity-65`} />

                  <div className="relative z-10 px-6 pt-5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-3 py-1 rounded-full font-mono text-[11px] font-bold border ${theme.badge}`}>
                        {lec.sub_subject.toUpperCase()}
                      </span>
                      {isCurrentNextUp && !lec.isCompleted && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-extrabold">
                          <Zap className="w-3 h-3 fill-zinc-950" />
                          NEXT UP
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {String(activeSlideIdx + 1).padStart(2, "0")}/{String(daySlides.length).padStart(2, "0")}
                    </span>
                  </div>

                  <div
                    onClick={() => setExpandedSlideId(isExpanded ? null : currentSlide.id)}
                    className="relative z-10 mx-6 my-3 rounded-2xl border border-white/[0.08] bg-zinc-950/75 flex items-center justify-center py-4 px-4 cursor-pointer group hover:border-white/20 transition"
                  >
                    <SubjectArtwork
                      subject={lec.sub_subject}
                      className="w-60 h-36 transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="absolute bottom-2.5 right-3 font-mono text-[10px] text-zinc-500 group-hover:text-zinc-300">
                      {isExpanded ? "COLLAPSE" : "TOPICS"}
                    </span>
                  </div>

                  <div className="relative z-10 px-6 pb-2 space-y-2">
                    <h3 className="text-2xl font-bold tracking-tight text-white leading-snug">{lec.chapter}</h3>
                    <p className="font-mono text-[11px] text-zinc-400">
                      {lec.faculty} · {lec.mode}
                    </p>
                    {lec.topic && (
                      <p className={`text-[13px] text-zinc-300/90 leading-relaxed ${isExpanded ? "" : "line-clamp-2"}`}>
                        {lec.topic}
                      </p>
                    )}
                  </div>

                  <div className="relative z-10 px-6 py-4 mt-2 border-t border-white/[0.08] bg-black/25 flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-white/15 font-mono text-xs text-zinc-300">
                      <Clock className="w-3.5 h-3.5 text-zinc-400" />
                      <input
                        type="time"
                        disabled={isLocked}
                        value={lec.effectiveStart}
                        onFocus={() => setEditingPaused(true)}
                        onBlur={() => setEditingPaused(false)}
                        onChange={(e) => handleTimeChange(lec, e.target.value)}
                        className="bg-transparent text-white font-bold focus:outline-none disabled:opacity-40"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleToggleClassDone(lec)}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-mono text-sm font-bold transition-all disabled:opacity-40 ${
                        lec.isCompleted
                          ? "bg-emerald-400 text-zinc-950 hover:bg-emerald-300 shadow-lg shadow-emerald-500/25"
                          : "bg-white text-zinc-950 hover:bg-zinc-200"
                      }`}
                    >
                      {isLocked ? <Lock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                      <span>
                        {isLocked
                          ? dateStatus === "past"
                            ? "CLOSED"
                            : "LOCKED"
                          : lec.isCompleted
                          ? "DONE ✓"
                          : "MARK DONE"}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })()
          ) : (
            /* PHYSICAL GOAL HERO CARD (Specialized Visual Phone vs Desktop) */
            <article
              key={`workout-${selectedDate}-${slideTickKey}`}
              className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} relative overflow-hidden rounded-[34px] border border-emerald-400/45 shadow-[0_24px_80px_rgba(0,0,0,0.7)] flex flex-col justify-between ${
                isPhone
                  ? "w-full min-h-[70dvh] bg-gradient-to-b from-[#063826] via-[#131318] to-[#0a0a0d] p-4"
                  : viewportMode === "tablet"
                  ? "w-[460px] min-h-[440px] bg-[#141419]/95 backdrop-blur-2xl"
                  : "w-[540px] min-h-[460px] bg-[#141419]/95 backdrop-blur-2xl"
              }`}
            >
              {/* Phone Story Progress Segments */}
              {isPhone ? (
                <div className="relative z-10 flex items-center gap-1.5 mb-2">
                  {daySlides.map((s, idx) => {
                    const sDone =
                      s.kind === "class"
                        ? s.lecture.isCompleted
                        : Boolean(selectedGoal?.activity_type);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => selectSlide(idx)}
                        className="h-1.5 flex-1 rounded-full bg-white/15 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: sDone || idx === activeSlideIdx ? "100%" : "0%",
                            backgroundColor: sDone ? "#34d399" : "#10b981",
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="h-[3px] w-full bg-white/[0.06] overflow-hidden">
                  {isAutoSlideRunning && (
                    <div
                      key={`bar-workout-${slideTickKey}`}
                      className="h-full w-full bg-gradient-to-r from-emerald-400 to-[#D71921] animate-slide-progress"
                    />
                  )}
                </div>
              )}

              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-500/20 via-[#D71921]/10 to-transparent opacity-70" />

              {/* Full-bleed Photo / Visual Poster */}
              <label
                onClick={(e) => {
                  if (isLocked && remotePhotoUrl) {
                    e.preventDefault();
                    setGalleryOpen(true);
                  }
                }}
                className={`relative z-10 block overflow-hidden border border-white/10 bg-zinc-950/75 cursor-pointer group ${
                  isPhone ? "h-56 rounded-3xl my-2" : "mx-6 mt-5 h-40 rounded-2xl"
                }`}
              >
                {previewUrl || remotePhotoUrl ? (
                  <img
                    src={previewUrl || remotePhotoUrl || ""}
                    alt="Workout proof"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center">
                    <SubjectArtwork subject="Workout" className={isPhone ? "w-64 h-40" : "w-56 h-32"} />
                  </div>
                )}
                {!isLocked && (
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-white font-mono text-[11px] font-bold">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{previewUrl || remotePhotoUrl ? "CHANGE" : "PHOTO"}</span>
                  </span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={isLocked}
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {/* Visual Activity Tiles + Compact Inputs */}
              <div className={`relative z-10 flex flex-col gap-3 ${isPhone ? "pt-2" : "px-6 pb-5 pt-3"}`}>
                {dateStatus === "past" && !selectedGoal?.activity_type && (
                  <div className="p-2.5 rounded-xl border border-[#D71921] bg-[#D71921]/20 text-[#ff7b81] font-mono text-[11px] font-bold text-center">
                    ✕ MISSED · CLOSED
                  </div>
                )}

                {dateStatus === "future" && (
                  <div className="p-2.5 rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-200 font-mono text-[11px] font-bold text-center">
                    🔒 UNLOCKS ON {selectedDate}
                  </div>
                )}

                {/* 3 Tactile Icon Activity Tiles */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "Run", icon: Flame },
                      { id: "Gym", icon: Dumbbell },
                      { id: "Walking", icon: Footprints },
                    ] as const
                  ).map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => setDraftGoalType(id)}
                      className={`py-3 rounded-2xl border flex flex-col items-center justify-center gap-1 font-mono text-xs font-bold transition disabled:opacity-40 ${
                        draftGoalType === id
                          ? "border-emerald-400 bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/25"
                          : "border-white/10 bg-zinc-900/80 text-zinc-200 hover:border-white/30"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{id}</span>
                    </button>
                  ))}
                </div>

                {/* Optional quick metrics (minimal on phone) */}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    disabled={isLocked}
                    placeholder="Min"
                    value={draftDuration}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDuration(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-zinc-950/85 border border-white/15 text-xs font-mono disabled:opacity-40"
                  />
                  <input
                    type="text"
                    disabled={isLocked}
                    placeholder="Km / Sets"
                    value={draftDistance}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDistance(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-zinc-950/85 border border-white/15 text-xs disabled:opacity-40"
                  />
                </div>

                {!isPhone && (
                  <input
                    type="text"
                    disabled={isLocked}
                    placeholder="Session Note"
                    value={draftNote}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftNote(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-zinc-950/85 border border-white/15 text-xs disabled:opacity-40"
                  />
                )}

                <button
                  type="button"
                  disabled={isLocked || uploadingB2}
                  onClick={handleSaveGoal}
                  className="w-full py-3.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-mono text-sm font-extrabold disabled:opacity-40 transition shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2"
                >
                  {isLocked ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>{dateStatus === "past" ? "LOCKED · PAST" : "LOCKED · FUTURE"}</span>
                    </>
                  ) : uploadingB2 ? (
                    <>
                      <Upload className="w-4 h-4 animate-bounce" />
                      <span>UPLOADING...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>SAVE &amp; SYNC</span>
                    </>
                  )}
                </button>
              </div>
            </article>
          )}

          {renderPeekCard(nextIdx, "right")}
        </div>
      </main>

      {/* BOTTOM TACTILE CARD DOCK */}
      <footer className="rounded-2xl border border-white/[0.08] bg-[#131318]/85 backdrop-blur-2xl px-3.5 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setAutoSlideEnabled((v) => !v);
            setSlideTickKey((k) => k + 1);
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] font-bold transition ${
            autoSlideEnabled
              ? "bg-[#D71921]/20 text-[#ff868c] border-[#D71921]/40"
              : "bg-zinc-900 text-zinc-400 border-white/10"
          }`}
        >
          {autoSlideEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{autoSlideEnabled ? "AUTO" : "PLAY"}</span>
        </button>

        {/* Color-Coded Visual Card Switcher Orbs/Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {daySlides.map((s, i) => {
            const active = i === activeSlideIdx;
            const theme =
              s.kind === "class"
                ? getSubjectTheme(s.lecture.sub_subject)
                : getSubjectTheme("Workout");
            const done =
              s.kind === "class"
                ? s.lecture.isCompleted
                : Boolean(selectedGoal?.activity_type);

            if (isPhone) {
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => selectSlide(i)}
                  aria-label={theme.shortLabel}
                  className={`h-3 rounded-full transition-all ${active ? "w-7" : "w-3 opacity-60"}`}
                  style={{ backgroundColor: done ? "#34d399" : theme.accent }}
                />
              );
            }

            return (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSlide(i)}
                className={`px-2.5 py-1 rounded-full font-mono text-[10px] font-bold transition-all ${
                  active
                    ? "bg-white text-zinc-950 scale-105"
                    : done
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-zinc-800/90 text-zinc-400 hover:text-white"
                }`}
              >
                {theme.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => stepSlide(-1)}
            aria-label="Previous card"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepSlide(1)}
            aria-label="Next card"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>

      {/* HIDDEN-BY-DEFAULT 88-DAY CALENDAR DRAWER */}
      {calendarOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          onClick={(e) => e.target === e.currentTarget && setCalendarOpen(false)}
        >
          <div className="ios-sheet-up w-full max-w-4xl max-h-[90vh] rounded-3xl border border-white/15 bg-[#121216]/95 backdrop-blur-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else setCalMonth((m) => m - 1);
                  }}
                  className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h3 className="font-mono font-bold text-sm sm:text-base min-w-[145px] text-center">
                  {MONTH_NAMES[calMonth]} {calYear}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else setCalMonth((m) => m + 1);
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
                className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white flex items-center justify-center"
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
                  className={`shrink-0 px-2.5 py-1 rounded-full font-mono text-[11px] ${
                    subjectFilter === s
                      ? "bg-[#D71921] text-white font-bold"
                      : "bg-zinc-800/80 text-zinc-400 hover:text-white"
                  }`}
                >
                  {s === "ALL" ? "All" : s.replace(" Chemistry", "-Chem")}
                </button>
              ))}
            </div>

            <div className="p-4 overflow-y-auto">
              <div className="grid grid-cols-7 gap-1.5 mb-2 text-center font-mono text-[10px] text-zinc-500 uppercase">
                <div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div>
                <div className="text-[#D71921]">S</div>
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
                  const st = getDateStatus(iso);
                  const goal = goalsByDate[iso];
                  const autoCrossed = st === "past" && !goal?.activity_type;

                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        goToDate(iso);
                        setCalendarOpen(false);
                      }}
                      className={`text-left rounded-2xl p-2 border transition flex flex-col justify-between min-h-[62px] sm:min-h-[80px] ${
                        selectedDate === iso
                          ? "border-[#D71921] ring-2 ring-[#D71921]/30 bg-zinc-900"
                          : st === "today"
                          ? "border-emerald-400/50 bg-emerald-500/10"
                          : "border-white/10 bg-zinc-900/50 hover:border-white/30"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`font-mono text-xs font-bold ${
                            st === "today" ? "text-emerald-300" : "text-zinc-200"
                          }`}
                        >
                          {day}
                        </span>
                        {goal?.activity_type ? (
                          <span className="px-1 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300">
                            ✓
                          </span>
                        ) : autoCrossed ? (
                          <span className="w-4 h-4 rounded bg-[#D71921] text-white flex items-center justify-center font-mono text-[10px] font-bold">
                            ✕
                          </span>
                        ) : st === "future" ? (
                          <Lock className="w-2.5 h-2.5 text-zinc-500" />
                        ) : null}
                      </div>

                      <div className="w-full mt-1">
                        {dayCls.length > 0 ? (
                          <div className="flex gap-0.5 flex-wrap">
                            {dayCls.slice(0, 4).map((c) => (
                              <span
                                key={c.id}
                                className={`w-2 h-2 rounded-full ${getSubjectTheme(c.sub_subject).dot}`}
                              />
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-[8px] text-zinc-600">—</span>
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

      {/* DAILY VOICE CONFESSION & HONEST MIRROR MODAL */}
      <ConfessionModal
        open={confessionOpen}
        onClose={() => setConfessionOpen(false)}
        selectedDate={selectedDate}
        dateStatus={dateStatus}
        existing={confessionsByDate[selectedDate]}
        recentTagCounts={recentTagCounts}
        onSave={saveConfession}
        notify={notify}
      />

            {/* INTERACTIVE SLIDING PROOF PHOTO GALLERY */}
      <ProofGalleryModal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        goalsByDate={goalsByDate}
        initialDate={selectedDate}
        todayIST={initialTodayIST}
      />

            {/* TOAST */}
      {toast && (
        <div className="fixed bottom-16 right-4 z-50 px-4 py-2 rounded-2xl bg-white text-zinc-950 font-mono text-xs font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
