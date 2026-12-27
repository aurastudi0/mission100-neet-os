"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookHeart,
  Calendar,
  Camera,
  ClipboardList,
  Layers,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Images,
  Lock,
  LogOut,
  Maximize2,
  Menu,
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
import { QuickCheckInModal } from "@/components/QuickCheckInModal";
import { MaaDurgaWatermark, TrishulBrandLogo } from "@/components/MaaDurgaWatermark";
import { VisionBoardCard } from "@/components/VisionBoardCard";
import { ProofGalleryModal } from "@/components/ProofGalleryModal";
import { FitnessAndStudyProofs } from "@/components/FitnessAndStudyProofs";
import type { BacklogLectureView, RevisionItemView } from "@/components/BacklogClearSection";
import type { SavedMiniTestScore } from "@/components/DailyMiniTestCard";
import { SmartFocusHub } from "@/components/SmartFocusHub";
import { parseRaptorDayState, type RaptorDayState, type RaptorLectureStep } from "@/lib/raptorEngine";
import { DailyTasksVault } from "@/components/DailyTasksVault";
import { PrivateDiaryPanel } from "@/components/PrivateDiaryPanel";
import { AuroraImage } from "@/components/AuroraImage";
import { PhoneDrawerMenu } from "@/components/PhoneDrawerMenu";
import { compressWorkoutImage, formatKB } from "@/lib/compressImage";
import { getCurrentISTMinutes } from "@/lib/dateLock";
import { computeThermalTheme } from "@/lib/thermalHeat";

export interface LectureItem {
  id: string;
  sub_subject: string;
  chapter: string;
  topic: string;
  lecture_no: string;
  date: string;
  original_date?: string;
  faculty: string;
  time: string;
  start_24: string;
  mode: string;
  isCustom?: boolean;
  is_backlog?: boolean;
  priority_tier?: "live" | "bridge" | "foundation" | "high_yield" | "core";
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
const QUICK_CHECKIN_DELAY_MS = 30_000;
const QUICK_CHECKIN_REPEAT_MS = 2 * 60 * 60 * 1000;
const QUICK_CHECKIN_STORAGE_KEY = "mission100_checkin_last_shown_v135";
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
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
    confessionsByDate,
    mediaProofsByDate,
    tasksByDate,
    diaryByDate,
    signedUrlsByKey,
    syncStatus,
    syncError,
    saveClassOverride,
    saveDailyGoal,
    saveConfession,
    uploadMediaProof,
    deleteMediaProof,
    createDailyTask,
    toggleDailyTaskDone,
    deleteDailyTask,
    saveDiary,
    refreshNow,
  } = useScheduleSync(OWNER_USER_ID);

  // ALWAYS open on TODAY (initialTodayIST)
  const [selectedDate, setSelectedDate] = useState(initialTodayIST);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [confessionOpen, setConfessionOpen] = useState(false);
  const [quickCheckInOpen, setQuickCheckInOpen] = useState(false);
  const sessionLoadedAtRef = useRef<number>(Date.now());
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeDayTab, setActiveDayTab] = useState<"schedule" | "tasks" | "diary">("schedule");
  const [uploadingClassProofId, setUploadingClassProofId] = useState<string | null>(null);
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

  const selectedDayLiveClasses = useMemo(
    () => selectedDayClasses.filter((c) => !c.is_backlog),
    [selectedDayClasses]
  );

  const selectedDayBacklog = useMemo<BacklogLectureView[]>(
    () =>
      selectedDayClasses
        .filter((c) => Boolean(c.is_backlog))
        .map((c) => ({
          id: c.id,
          sub_subject: c.sub_subject,
          chapter: c.chapter,
          topic: c.topic,
          lecture_no: c.lecture_no,
          date: c.date,
          original_date: c.original_date,
          faculty: c.faculty,
          time: c.time,
          start_24: c.effectiveStart,
          priority_tier: c.priority_tier,
          isCompleted: c.isCompleted,
        })),
    [selectedDayClasses]
  );

  const allBacklogLectures = useMemo<BacklogLectureView[]>(
    () =>
      lectures
        .filter((c) => Boolean(c.is_backlog))
        .map((c) => ({
          id: c.id,
          sub_subject: c.sub_subject,
          chapter: c.chapter,
          topic: c.topic,
          lecture_no: c.lecture_no,
          date: c.date,
          original_date: c.original_date,
          faculty: c.faculty,
          time: c.time,
          start_24: overridesById[c.id]?.custom_start_24 || c.start_24 || "16:30",
          priority_tier: c.priority_tier,
          isCompleted: Boolean(overridesById[c.id]?.is_completed),
        })),
    [lectures, overridesById]
  );
  const selectedGoal = goalsByDate[selectedDate];
  const selectedDayProofs = useMemo(
    () => mediaProofsByDate[selectedDate] ?? [],
    [mediaProofsByDate, selectedDate]
  );
  const selectedDayTasks = useMemo(
    () => tasksByDate[selectedDate] ?? [],
    [tasksByDate, selectedDate]
  );

  // Nearest upcoming batch date (when Today is a prep/rest day)
  const nextScheduledDate = useMemo(() => {
    const dates = Array.from(new Set(lectures.map((l) => l.date))).sort();
    return dates.find((d) => d > selectedDate) ?? null;
  }, [lectures, selectedDate]);

  // Unified slides for selectedDate (Daily Batch + Today's Backlog + Custom Study Blocks + Workout)
  const daySlides = useMemo<DaySlide[]>(() => {
    const classSlides: DaySlide[] = selectedDayClasses.map((lecture) => ({
      kind: "class",
      id: lecture.id,
      lecture,
    }));
    return [...classSlides, { kind: "workout", id: `workout-${selectedDate}` }];
  }, [selectedDayClasses, selectedDate]);

  const handleToggleBacklog = useCallback(
    async (lec: BacklogLectureView) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই Backlog Clear করা যাবে");
        return;
      }
      const nextDone = !lec.isCompleted;
      const res = await saveClassOverride({
        lectureId: lec.id,
        scheduleDate: initialTodayIST,
        customStart24: lec.start_24,
        isCompleted: nextDone,
        isCustomBlock: false,
      });
      if (res.ok) {
        notify(nextDone ? `Backlog Cleared: ${lec.chapter} L${lec.lecture_no}` : `Marked pending: ${lec.chapter} L${lec.lecture_no}`);
      } else {
        notify(res.error || "Could not update backlog");
      }
    },
    [isLocked, initialTodayIST, saveClassOverride, notify]
  );

  const overdueBacklog = useMemo<BacklogLectureView[]>(
    () =>
      allBacklogLectures.filter(
        (l) => !l.isCompleted && l.date < selectedDate
      ),
    [allBacklogLectures, selectedDate]
  );

  const revisionItems = useMemo<RevisionItemView[]>(() => {
    const items: RevisionItemView[] = [];
    const seen = new Set<string>();
    const addFromDate = (targetDate: string, tag: "R0" | "R3" | "R7") => {
      const dayLecs = lecturesByDate.get(targetDate) ?? [];
      for (const l of dayLecs) {
        const key = `${tag}:${l.sub_subject}:${l.chapter}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const slug = `${l.sub_subject}-${l.chapter}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42);
        const revId = `REV-${selectedDate}-${tag}-${slug}`;
        items.push({
          id: revId,
          tag,
          sub_subject: l.sub_subject,
          chapter: l.chapter,
          isRevised: Boolean(overridesById[revId]?.is_completed),
        });
      }
    };
    addFromDate(selectedDate, "R0");
    addFromDate(shiftDateISO(selectedDate, -3), "R3");
    addFromDate(shiftDateISO(selectedDate, -7), "R7");
    return items.slice(0, 10);
  }, [lecturesByDate, selectedDate, overridesById]);

  const savedMiniTestScore = useMemo<SavedMiniTestScore | null>(() => {
    const rec = overridesById[`MINITEST-${selectedDate}`];
    if (!rec?.custom_chapter) return null;
    try {
      const parsed = JSON.parse(rec.custom_chapter) as Partial<SavedMiniTestScore>;
      if (typeof parsed.score !== "number" || typeof parsed.maxMarks !== "number") return null;
      return {
        correct: parsed.correct ?? 0,
        wrong: parsed.wrong ?? 0,
        skipped: parsed.skipped ?? 0,
        score: parsed.score,
        maxMarks: parsed.maxMarks,
        accuracy: parsed.accuracy ?? 0,
        totalQuestions: parsed.totalQuestions ?? 45,
      };
    } catch {
      return null;
    }
  }, [overridesById, selectedDate]);

  const testSyllabusChapters = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const c of selectedDayClasses) set.add(c.chapter);
    for (const r of revisionItems) set.add(r.chapter);
    return Array.from(set);
  }, [selectedDayClasses, revisionItems]);

  const handleSaveMiniTestScore = useCallback(
    async (payload: SavedMiniTestScore) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই টেস্ট স্কোর সেভ করা যাবে");
        return;
      }
      const res = await saveClassOverride({
        lectureId: `MINITEST-${selectedDate}`,
        scheduleDate: initialTodayIST,
        customStart24: "14:00",
        isCompleted: true,
        isCustomBlock: false,
        customSubSubject: payload.totalQuestions === 180 ? "Full OMR 180Q" : "Mini-NEET 45Q",
        customChapter: JSON.stringify(payload),
      });
      if (res.ok) {
        notify(`2:00 PM Test Saved: ${payload.score}/${payload.maxMarks} (${payload.accuracy}%)`);
      } else {
        notify(res.error || "Could not save test score");
      }
    },
    [isLocked, selectedDate, initialTodayIST, saveClassOverride, notify]
  );

  const selectedDayRaptorState = useMemo<RaptorDayState>(() => {
    const ov = overridesById[`RAPTOR3-${selectedDate}`];
    return parseRaptorDayState(ov?.custom_chapter);
  }, [overridesById, selectedDate]);

  const selectedDayRaptorSteps = useMemo<RaptorLectureStep[]>(() => {
    return selectedDayClasses.map((c) => {
      const [hh, mm] = (c.effectiveStart || c.start_24 || "08:00").split(":").map(Number);
      const startMin = Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : undefined;
      return {
        id: c.id,
        chapter: c.chapter,
        topic: c.topic || c.chapter,
        sub_subject: c.sub_subject,
        lecture_no: String(c.lecture_no ?? "1"),
        isCompleted: c.isCompleted,
        is_backlog: Boolean(c.is_backlog),
        start_min: startMin,
      };
    });
  }, [selectedDayClasses]);

  const handleSaveRaptorState = useCallback(
    async (nextState: RaptorDayState, toastMsg?: string) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই RAPTOR-3 গেট সেভ করা যাবে");
        return;
      }
      const res = await saveClassOverride({
        lectureId: `RAPTOR3-${selectedDate}`,
        scheduleDate: initialTodayIST,
        customStart24: "08:00",
        isCompleted: nextState.clearedGateIds.length > 0,
        isCustomBlock: false,
        customSubSubject: "RAPTOR-3 Engine",
        customChapter: JSON.stringify(nextState),
      });
      if (res.ok) {
        if (toastMsg) notify(toastMsg);
      } else {
        notify(res.error || "Could not save RAPTOR-3 progress");
      }
    },
    [isLocked, selectedDate, initialTodayIST, saveClassOverride, notify]
  );

  const handleMarkRaptorLectureDone = useCallback(
    async (lectureId: string) => {
      if (isLocked) return;
      const lec = selectedDayClasses.find((x) => x.id === lectureId);
      if (!lec || lec.isCompleted) return;
      const res = await saveClassOverride({
        lectureId: lec.id,
        scheduleDate: initialTodayIST,
        customStart24: overridesById[lec.id]?.custom_start_24 ?? lec.effectiveStart,
        isCompleted: true,
        isCustomBlock: Boolean(lec.isCustom),
        customSubSubject: lec.isCustom ? lec.sub_subject : null,
        customChapter: lec.isCustom ? lec.chapter : null,
      });
      if (res.ok) {
        notify(`Unlocked Next Step · ✓ ${lec.chapter} L${lec.lecture_no}`);
      } else {
        notify(res.error || "Sync failed");
      }
    },
    [isLocked, selectedDayClasses, initialTodayIST, overridesById, saveClassOverride, notify]
  );

  const handleToggleRevision = useCallback(
    async (item: RevisionItemView) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই Revision মার্ক করা যাবে");
        return;
      }
      const nextRev = !item.isRevised;
      const res = await saveClassOverride({
        lectureId: item.id,
        scheduleDate: initialTodayIST,
        customStart24: "21:00",
        isCompleted: nextRev,
        isCustomBlock: false,
      });
      if (res.ok) {
        notify(nextRev ? `Revised (${item.tag}): ${item.chapter}` : `Revision pending: ${item.chapter}`);
      } else {
        notify(res.error || "Could not save revision");
      }
    },
    [isLocked, initialTodayIST, saveClassOverride, notify]
  );

  const handleBulkCompleteChapter = useCallback(
    async (chapterLectures: BacklogLectureView[], markDone: boolean) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই চ্যাপ্টার আপডেট করা যাবে");
        return;
      }
      const targets = chapterLectures.filter((l) => l.isCompleted !== markDone);
      if (targets.length === 0) return;
      let okCount = 0;
      const CHUNK = 4;
      for (let i = 0; i < targets.length; i += CHUNK) {
        const batch = targets.slice(i, i + CHUNK);
        const results = await Promise.all(
          batch.map((lec) =>
            saveClassOverride({
              lectureId: lec.id,
              scheduleDate: initialTodayIST,
              customStart24: lec.start_24,
              isCompleted: markDone,
              isCustomBlock: false,
            })
          )
        );
        okCount += results.filter((r) => r.ok).length;
      }
      if (okCount > 0) {
        const chName = chapterLectures[0]?.chapter || "Chapter";
        notify(markDone ? `Chapter Cleared (${okCount} lec): ${chName}` : `Chapter Reopened: ${chName}`);
      }
    },
    [isLocked, initialTodayIST, saveClassOverride, notify]
  );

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

  // Smart Multi-Pillar Discipline Streak (Classes/Backlog, 2 PM Test, Revision, or Fitness)
  const streakCount = useMemo(() => {
    const activeDates = new Set<string>();
    for (const [d, g] of Object.entries(goalsByDate)) {
      if (g?.activity_type) activeDates.add(d);
    }
    for (const ov of Object.values(overridesById)) {
      if (ov.is_completed && ov.schedule_date) {
        activeDates.add(ov.schedule_date);
      }
    }

    let count = 0;
    let cursor = activeDates.has(initialTodayIST)
      ? initialTodayIST
      : shiftDateISO(initialTodayIST, -1);

    for (let i = 0; i < 120; i++) {
      if (activeDates.has(cursor)) {
        count += 1;
        cursor = shiftDateISO(cursor, -1);
      } else {
        break;
      }
    }
    return count;
  }, [goalsByDate, overridesById, initialTodayIST]);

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

  // Instant pre-signed Backblaze B2 read URL (0ms waterfall; fallback fetch only if absent)
  useEffect(() => {
    const key = selectedGoal?.photo_b2_key;
    if (!key) {
      setRemotePhotoUrl(null);
      return;
    }
    if (signedUrlsByKey[key]) {
      setRemotePhotoUrl(signedUrlsByKey[key]);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/workout-photo/view?key=${encodeURIComponent(key)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { url?: string } | null) => {
        if (!controller.signal.aborted && json?.url) setRemotePhotoUrl(json.url);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [selectedGoal?.photo_b2_key, signedUrlsByKey]);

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
    !quickCheckInOpen &&
    !phoneMenuOpen &&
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
      if (isInput || calendarOpen || quickCheckInOpen) return;
      if (e.key === "ArrowRight") stepSlide(1);
      else if (e.key === "ArrowLeft") stepSlide(-1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calendarOpen, quickCheckInOpen, showAddForm, expandedSlideId, stepSlide]);

  // True Fullscreen API listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Redirect even if network hiccups
    } finally {
      window.location.assign("/login");
    }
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

  // All-Day Multi-Pillar Progress (Classes + Backlog + 2 PM Test + Revision + Workout) & Thermal Color Engine
  const completedClassesCount = selectedDayClasses.filter((c) => c.isCompleted).length;
  const completedGoalCount = selectedGoal?.activity_type ? 1 : 0;
  const completedTestCount = savedMiniTestScore ? 1 : 0;
  const hasRevisionTrack = revisionItems.length > 0;
  const completedRevisionCount =
    hasRevisionTrack && revisionItems.every((r) => r.isRevised) ? 1 : 0;
  const anyRevisionDone = revisionItems.some((r) => r.isRevised);

  const totalTasksCount = selectedDayClasses.length + 1 + 1 + (hasRevisionTrack ? 1 : 0);
  const completedTotal =
    completedClassesCount + completedGoalCount + completedTestCount + completedRevisionCount;
  const pendingCount = Math.max(0, totalTasksCount - completedTotal);
  const progressPct = totalTasksCount > 0 ? Math.round((completedTotal / totalTasksCount) * 100) : 0;

  const thermalTheme = useMemo(
    () =>
      computeThermalTheme({
        completedTotal,
        totalTasks: totalTasksCount,
        hasClassOrBacklogDone: completedClassesCount > 0,
        hasTestDone: completedTestCount > 0,
        hasRevisionDone: anyRevisionDone,
        hasWorkoutDone: completedGoalCount > 0,
      }),
    [
      completedTotal,
      totalTasksCount,
      completedClassesCount,
      completedTestCount,
      anyRevisionDone,
      completedGoalCount,
    ]
  );

  // Bulletproof 5-Min Daily Check-In Auto-Popup: 30s after open/login, then repeats every 2 hours (survives re-renders & mobile sleep)
  const popupGuardRef = useRef({
    isToday: true,
    isLocked: false,
    quickCheckInOpen: false,
    isAllDone: false,
    anyModalOpen: false,
  });
  popupGuardRef.current = {
    isToday: selectedDate === initialTodayIST,
    isLocked,
    quickCheckInOpen,
    isAllDone: thermalTheme.isAllDone,
    anyModalOpen: calendarOpen || confessionOpen || galleryOpen || phoneMenuOpen || showAddForm,
  };

  const closeQuickCheckIn = useCallback(() => {
    setQuickCheckInOpen(false);
    try {
      localStorage.setItem(QUICK_CHECKIN_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    sessionLoadedAtRef.current = Date.now();

    const checkAndTrigger = () => {
      const g = popupGuardRef.current;
      if (!g.isToday || g.isLocked || g.quickCheckInOpen || g.isAllDone || g.anyModalOpen) return;
      if (typeof document !== "undefined" && document.hidden) return;

      const now = Date.now();
      let lastShown = 0;
      try {
        const raw = localStorage.getItem(QUICK_CHECKIN_STORAGE_KEY);
        const parsed = raw ? Number(raw) : 0;
        if (Number.isFinite(parsed) && parsed > 0) lastShown = parsed;
      } catch {
        lastShown = 0;
      }

      // Fresh open (or >= 2h since last show): trigger 30s after load. Otherwise repeat 2h after last show.
      const dueAt =
        lastShown > 0 && now - lastShown < QUICK_CHECKIN_REPEAT_MS
          ? lastShown + QUICK_CHECKIN_REPEAT_MS
          : sessionLoadedAtRef.current + QUICK_CHECKIN_DELAY_MS;

      if (now >= dueAt) {
        try {
          localStorage.setItem(QUICK_CHECKIN_STORAGE_KEY, String(now));
        } catch {
          // Ignore storage errors
        }
        setQuickCheckInOpen(true);
      }
    };

    const initialTimer = window.setTimeout(checkAndTrigger, QUICK_CHECKIN_DELAY_MS + 150);
    const heartbeat = window.setInterval(checkAndTrigger, 5000);
    const onResume = () => checkAndTrigger();

    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("focus", onResume);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("focus", onResume);
    };
  }, []);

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

  const handleQuickToggleLecture = useCallback(
    async (lectureId: string) => {
      if (isLocked) return;
      const lec = selectedDayClasses.find((x) => x.id === lectureId);
      if (!lec) return;
      const nextDone = !lec.isCompleted;
      const res = await saveClassOverride({
        lectureId: lec.id,
        scheduleDate: initialTodayIST,
        customStart24: overridesById[lec.id]?.custom_start_24 ?? lec.effectiveStart,
        isCompleted: nextDone,
        isCustomBlock: Boolean(lec.isCustom),
        customSubSubject: lec.isCustom ? lec.sub_subject : null,
        customChapter: lec.isCustom ? lec.chapter : null,
      });
      if (res.ok) {
        notify(nextDone ? `✓ ${lec.chapter} L${lec.lecture_no}` : `Pending: ${lec.chapter}`);
      } else {
        notify(res.error || "Sync failed");
      }
    },
    [isLocked, selectedDayClasses, initialTodayIST, overridesById, saveClassOverride, notify]
  );

  const handleMarkAllPendingBatch = useCallback(async () => {
    if (isLocked) return;
    const pendingBatch = selectedDayClasses.filter((l) => !l.is_backlog && !l.isCompleted);
    if (pendingBatch.length === 0) return;
    const results = await Promise.all(
      pendingBatch.map((lec) =>
        saveClassOverride({
          lectureId: lec.id,
          scheduleDate: initialTodayIST,
          customStart24: overridesById[lec.id]?.custom_start_24 ?? lec.effectiveStart,
          isCompleted: true,
          isCustomBlock: Boolean(lec.isCustom),
          customSubSubject: lec.isCustom ? lec.sub_subject : null,
          customChapter: lec.isCustom ? lec.chapter : null,
        })
      )
    );
    const okCount = results.filter((r) => r.ok).length;
    if (okCount > 0) notify(`✓ ${okCount} Batch Lectures Marked Done`);
  }, [isLocked, selectedDayClasses, initialTodayIST, overridesById, saveClassOverride, notify]);

  const handleQuickWorkout = useCallback(
    async (activity: "Run" | "Gym" | "Walking") => {
      if (isLocked) return;
      const res = await saveDailyGoal({
        scheduleDate: initialTodayIST,
        activityType: activity,
        durationMinutes: selectedGoal?.duration_minutes ?? null,
        distanceOrSets: selectedGoal?.distance_or_sets ?? "",
        note: selectedGoal?.note ?? "",
        photoB2Key: selectedGoal?.photo_b2_key ?? null,
      });
      if (res.ok) {
        notify(`✓ ${activity} logged for Today`);
      } else {
        notify(res.error || "Could not save workout");
      }
    },
    [isLocked, initialTodayIST, saveDailyGoal, selectedGoal, notify]
  );

  const handleClassProofUpload = async (lecture: EffectiveLecture, fileList: FileList | null) => {
    if (isLocked) return blockLockedAction();
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 5);
    setUploadingClassProofId(lecture.id);
    let uploaded = 0;
    try {
      for (const file of files) {
        const compressed = await compressWorkoutImage(file, 1280, 0.78);
        const res = await uploadMediaProof({
          dateISO: selectedDate,
          category: "Study",
          file: compressed.file,
          caption: `${lecture.sub_subject} · ${lecture.chapter}`.slice(0, 140),
        });
        if (res.ok) uploaded += 1;
        else notify(res.error || "Proof upload failed");
      }
      if (uploaded > 0) {
        notify(`✓ ${uploaded} ${lecture.sub_subject} Proof${uploaded > 1 ? "s" : ""} Saved`);
      }
    } catch (err) {
      notify((err as Error).message || "Compression error");
    } finally {
      setUploadingClassProofId(null);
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
      ? "bg-indigo-300/60"
      : syncStatus === "saving" || syncStatus === "syncing"
      ? "bg-cyan-400 animate-pulse shadow-[0_0_8px_#22d3ee]"
      : "bg-rose-500 shadow-[0_0_8px_#f43f5e]";

  const syncBadge =
    syncStatus === "synced"
      ? { dot: syncDotCls, label: "", cls: "text-indigo-200/70 border-white/[0.09] bg-white/[0.04] hover:bg-white/[0.1] hover:text-white" }
      : syncStatus === "saving" || syncStatus === "syncing"
      ? { dot: syncDotCls, label: syncStatus === "saving" ? "SAVING" : "SYNCING", cls: "text-cyan-200 border-cyan-400/35 bg-cyan-500/15" }
      : { dot: syncDotCls, label: syncStatus === "offline" ? "OFFLINE" : "RETRY", cls: "text-rose-200 border-rose-500/40 bg-rose-500/20" };

  // Calendar math
  const firstDay = new Date(calYear, calMonth, 1);
  const startDow = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  const prevIdx = daySlides.length > 1 ? (activeSlideIdx - 1 + daySlides.length) % daySlides.length : -1;
  const nextIdx = daySlides.length > 1 ? (activeSlideIdx + 1) % daySlides.length : -1;
  const currentSlide = daySlides[activeSlideIdx] ?? daySlides[0];
  const isCurrentNextUp = activeSlideIdx === nextUpSlideIdx && dateStatus === "today";

  // Wide-Desktop Side Peek Card (only on xl screens so 860px editorial card breathes cleanly)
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
      : "Physical Proof";
    const subMeta = isClass ? slide.lecture.effectiveStart : "Run · Gym · Walk";
    const done = isClass ? slide.lecture.isCompleted : Boolean(selectedGoal?.activity_type);

    return (
      <button
        type="button"
        onClick={() => selectSlide(slideIndex)}
        aria-label={`Open ${title}`}
        className={`hidden xl:flex flex-col justify-between text-left relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#111115]/70 backdrop-blur-xl p-4 w-[180px] h-[360px] shrink-0 opacity-45 scale-[0.92] transition-all duration-500 hover:opacity-85 hover:scale-[0.96] hover:border-white/20 ${
          side === "left" ? "-mr-2" : "-ml-2"
        }`}
      >
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.glow} opacity-40`} />
        <div className="relative z-10 flex items-center justify-between">
          <span className="px-2 py-0.5 rounded-full font-mono text-[9px] font-semibold bg-white/[0.06] border border-white/[0.1] text-zinc-300">
            {theme.shortLabel}
          </span>
          {done && (
            <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
              <Check className="w-3 h-3" />
            </span>
          )}
        </div>
        <div className="relative z-10 flex items-center justify-center my-2">
          <SubjectArtwork subject={subject} className="w-28 h-20 opacity-85" />
        </div>
        <div className="relative z-10 space-y-1">
          <p className="font-medium text-xs text-zinc-100 line-clamp-2 leading-snug">{title}</p>
          <p className="font-mono text-[10px] text-zinc-500">{subMeta}</p>
        </div>
      </button>
    );
  };

  return (
    <div
      ref={stageContainerRef}
      className={`relative min-h-[100dvh] w-full flex flex-col justify-between text-zinc-100 transition-all ${
        isPhone
          ? "px-4 pt-3 pb-24 gap-4"
          : viewportMode === "tablet"
          ? "px-5 py-3 gap-2.5 max-w-5xl mx-auto"
          : "px-8 py-3.5 gap-3 max-w-[1360px] mx-auto"
      }`}
    >
      {/* APPLE VISIONOS LIVING MIDNIGHT AURORA + MICRO-STARFIELD BACKDROP (Thermal-Reactive, GPU-Safe) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 -z-10 overflow-hidden"
      >
        <MaaDurgaWatermark />
        <div
          className="aurora-orb-a absolute -top-28 -left-24 w-[480px] h-[480px] sm:w-[680px] sm:h-[680px] rounded-full blur-3xl transition-all duration-1000"
          style={{ background: thermalTheme.ambientOrbA }}
        />
        <div
          className="aurora-orb-b absolute -bottom-28 -right-24 w-[460px] h-[460px] sm:w-[660px] sm:h-[660px] rounded-full blur-3xl transition-all duration-1000"
          style={{ background: thermalTheme.ambientOrbB }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[320px] rounded-full blur-3xl opacity-40"
          style={{
            background:
              "radial-gradient(ellipse, rgba(99,102,241,0.12) 0%, rgba(15,23,42,0) 70%)",
          }}
        />
      </div>

      {/* ===================================================================== */}
      {/* TOP BAR: Calm Monochrome Frosted Glass (Apple / Dieter Rams restraint) */}
      {/* ===================================================================== */}
      {isPhone ? (
        <header className="flex items-center justify-between gap-3 py-0.5">
          {/* Left: Apple Liquid Glass Menu + Calm Date Focus */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setPhoneMenuOpen(true)}
              aria-label="Open menu"
              className="relative w-10 h-10 rounded-full aurora-phone-glass border border-white/[0.15] text-white flex items-center justify-center active:scale-90 transition shrink-0"
            >
              <Menu className="w-4 h-4" />
              {(syncStatus === "error" || syncStatus === "offline") && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#FF453A]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => goToDate(initialTodayIST)}
              className="text-left min-w-0 active:opacity-75 transition"
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    dateStatus === "today"
                      ? "bg-[#30D158] shadow-[0_0_8px_#30D158]"
                      : dateStatus === "past"
                      ? "bg-white/35"
                      : "bg-[#64D2FF]"
                  }`}
                />
                <span className="text-sm font-semibold tracking-[-0.02em] text-white truncate tabular-nums">
                  {dateStatus === "today" ? "Today" : selectedDate.slice(5)}
                </span>
              </div>
              <p className="text-[11px] text-white/50 truncate tabular-nums">
                {formatReadableDate(selectedDate)}
              </p>
            </button>
          </div>

          {/* Right: Streak + Calendar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQuickCheckInOpen(true)}
              title={`${thermalTheme.label} · Tap for 5-Min Check-In`}
              aria-label="Open 5-minute daily check-in"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold tabular-nums transition-all duration-300 active:scale-95 ${thermalTheme.badgeClass}`}
            >
              <Flame className={`w-3.5 h-3.5 ${thermalTheme.iconClass}`} />
              <span>{streakCount}d</span>
            </button>

            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              aria-label="Open calendar"
              className="w-10 h-10 rounded-full bg-white text-[#05060C] flex items-center justify-center shadow-md active:scale-90 transition"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </header>
      ) : (
        <header className="aurora-glass rounded-full border border-white/[0.11] px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <TrishulBrandLogo size="sm" />
            <div className="flex items-center gap-2.5">
              <h1 className="font-semibold text-sm tracking-[-0.02em] text-white">
                Yakeen 3.0
              </h1>
              <button
                type="button"
                onClick={() => setQuickCheckInOpen(true)}
                title={`${thermalTheme.label} · Click for 5-Min Check-In`}
                aria-label="Open 5-minute daily check-in"
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums transition-all duration-300 active:scale-95 ${thermalTheme.badgeClass}`}
              >
                <Flame className={`w-3 h-3 ${thermalTheme.iconClass}`} />
                <span>{streakCount}d</span>
                <span className="text-[9.5px] font-mono opacity-85">· {thermalTheme.shortLabel}</span>
              </button>
              <span className="hidden lg:inline text-[11px] text-white/35">
                IST Lock
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Quiet Sync UX: Icon-only when idle synced; expands only on active sync/error */}
            <button
              type="button"
              title={syncStatus === "synced" ? "Cloud synced · Click to refresh" : syncBadge.label}
              aria-label={syncStatus === "synced" ? "Cloud synced, click to refresh" : syncBadge.label}
              onClick={() => {
                if (syncError) setShowSyncDetails((v) => !v);
                refreshNow();
              }}
              className={`relative inline-flex items-center gap-1.5 ${
                syncBadge.label ? "px-2.5 py-1.5" : "p-2"
              } rounded-full border text-xs font-medium transition ${syncBadge.cls}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === "syncing" || syncStatus === "saving" ? "animate-spin" : ""}`} />
              {syncBadge.label ? (
                <span>{syncBadge.label}</span>
              ) : (
                <span className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${syncBadge.dot}`} />
              )}
            </button>

            <div className="inline-flex items-center rounded-full bg-white/[0.05] border border-white/[0.09] p-0.5">
              <button
                type="button"
                onClick={() => goToDate(shiftDateISO(selectedDate, -1))}
                aria-label="Previous day"
                className="p-1.5 rounded-full hover:bg-white/[0.08] text-white/60 hover:text-white transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => goToDate(initialTodayIST)}
                className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums transition ${
                  dateStatus === "today"
                    ? "bg-white/[0.12] text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {dateStatus === "today" ? "Today" : selectedDate.slice(5)}
              </button>
              <button
                type="button"
                onClick={() => goToDate(shiftDateISO(selectedDate, 1))}
                aria-label="Next day"
                className="p-1.5 rounded-full hover:bg-white/[0.08] text-white/60 hover:text-white transition"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white/85 text-xs font-medium transition active:scale-95"
            >
              <Images className="w-3.5 h-3.5 text-white/60" />
              <span>Proofs</span>
            </button>

            <button
              type="button"
              onClick={() => setConfessionOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white/85 text-xs font-medium transition active:scale-95"
            >
              <Mic className="w-3.5 h-3.5 text-white/60" />
              <span>Confess</span>
              {confessionsByDate[selectedDate] && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF453A]" />
              )}
            </button>

            <InstallAppButton isStandaloneApp={isStandaloneApp} />

            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#05060C] hover:bg-[#E5E5EA] text-xs font-semibold transition shadow-sm active:scale-95"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle Fullscreen"
              className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white/75 transition"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              title="Lock & Sign Out"
              aria-label="Lock and Sign Out"
              className="p-1.5 rounded-full bg-white/[0.06] hover:bg-[#FF453A]/20 border border-white/[0.1] hover:border-[#FF453A]/35 text-white/60 hover:text-[#FF8A80] transition disabled:opacity-40"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>
      )}

      {/* ANTI-REPEAT SHIELD (Shows yesterday's rule or 7-day repeated mistake pattern on Today) */}
      {dateStatus === "today" && antiRepeatShield && (
        <button
          type="button"
          onClick={() => setConfessionOpen(true)}
          className="w-full text-left rounded-xl border border-[#D71921]/30 bg-gradient-to-r from-[#D71921]/15 via-[#121216]/80 to-transparent px-3.5 py-1.5 flex items-center justify-between gap-2 transition hover:border-[#D71921]/60"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-3.5 h-3.5 text-[#ff6b72] shrink-0" />
            <span className="text-[11px] font-mono text-zinc-200 truncate">
              <strong className="text-[#ff868c]">
                {antiRepeatShield.count >= 2
                  ? `REPEAT ALERT (${antiRepeatShield.count}x): ${antiRepeatShield.tag}`
                  : `TODAY'S RULE (${antiRepeatShield.tag})`}
              </strong>{" "}
              — {antiRepeatShield.rule}
            </span>
          </span>
          <span className="font-mono text-[10px] text-zinc-500 shrink-0">MIRROR</span>
        </button>
      )}

      {/* PRE-MIDNIGHT 9:30 PM IST DAY-CLOSING ALERT */}
      {showClosingAlert && (
        <div className="rounded-xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-[#D71921]/15 to-transparent px-3.5 py-1.5 flex items-center justify-between gap-2 font-mono text-[11px] text-amber-200">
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
              className="px-2.5 py-0.5 rounded-full bg-white text-zinc-950 font-bold text-[10px] shrink-0"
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

      {/* DESKTOP/TABLET WHISPER-THIN AMBIENT PROGRESS RIBBON (replaces bulky second box) */}
      {!isPhone && (
        <section className="w-full max-w-[860px] mx-auto px-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-mono font-semibold text-xs tracking-[0.1em] text-zinc-200 uppercase">
                {formatReadableDate(selectedDate)}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border ${
                  dateStatus === "today"
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                    : dateStatus === "past"
                    ? "bg-white/[0.04] text-zinc-400 border-white/[0.09]"
                    : "bg-sky-500/10 text-sky-300 border-sky-400/25"
                }`}
              >
                {dateStatus === "today" ? "● LIVE" : dateStatus === "past" ? "🔒 PAST" : "🔒 FUTURE"}
              </span>
              {selectedDayClasses.length === 0 && nextScheduledDate && (
                <button
                  type="button"
                  onClick={() => goToDate(nextScheduledDate)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] font-mono text-[10px] text-zinc-300 transition"
                >
                  <Sparkles className="w-3 h-3 text-sky-400" />
                  <span>Batch {nextScheduledDate.slice(5)} →</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
                        className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[10px] transition-all ${
                          isActive
                            ? "bg-white text-zinc-950 border-white font-bold"
                            : slide.lecture.isCompleted
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                            : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white"
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-zinc-950" : theme.dot}`} />
                        <span>{theme.shortLabel}</span>
                        {slide.lecture.is_backlog && (
                          <span className={`text-[8px] font-bold ${isActive ? "text-amber-700" : "text-amber-300"}`}>
                            BK
                          </span>
                        )}
                        {isNext && !slide.lecture.isCompleted && <Zap className="w-2.5 h-2.5 text-amber-400" />}
                        {slide.lecture.isCompleted && <Check className="w-2.5 h-2.5 text-emerald-400" />}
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
                      className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[10px] transition-all ${
                        isActive
                          ? "bg-white text-zinc-950 border-white font-bold"
                          : goalDone
                          ? "bg-emerald-500/12 text-emerald-300 border-emerald-500/30"
                          : autoCrossed
                          ? "bg-[#D71921]/15 text-[#ff7b81] border-[#D71921]/30"
                          : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white"
                      }`}
                    >
                      <Dumbbell className="w-2.5 h-2.5" />
                      <span>{goalDone ? selectedGoal?.activity_type?.toUpperCase() : autoCrossed ? "MISSED" : "GOAL"}</span>
                      {goalDone && <Check className="w-2.5 h-2.5" />}
                    </button>
                  );
                })}
              </div>

              <span className="font-mono text-[11px] text-zinc-500">
                <strong className="text-zinc-200">{completedTotal}</strong>/{totalTasksCount} ·{" "}
                <strong className={thermalTheme.textClass}>{progressPct}%</strong>
              </span>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] font-mono text-[10px] font-semibold text-zinc-200 transition"
                >
                  <Plus className="w-3 h-3" />
                  <span>Block</span>
                </button>
              )}
            </div>
          </div>

          <div className="h-[2px] w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${thermalTheme.barClass}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </section>
      )}

      {/* APPLE TOP SLIDE-DOWN STUDY BLOCK SHEET (Today Only — Smooth Animated Overlay) */}
      {showAddForm && !isLocked && (
        <div
          className="ios-fade-in fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-md sm:px-4 sm:pt-8"
          role="dialog"
          aria-modal="true"
          aria-label="Add Study Block"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddForm(false);
          }}
        >
          <form
            onSubmit={handleAddCustomClass}
            className="ios-sheet-down aurora-phone-glass w-full sm:max-w-[520px] rounded-b-[34px] sm:rounded-[34px] border-b sm:border border-white/[0.16] p-6 sm:p-7 space-y-5 shadow-[0_32px_90px_rgba(0,0,0,0.8)]"
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.02em] text-white">
                  Add Study Block
                </h3>
                <p className="text-xs text-white/50 mt-0.5 tabular-nums">
                  Today · {formatReadableDate(selectedDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label="Close study block sheet"
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white/80 flex items-center justify-center active:scale-90 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Tap Apple Subject Pills */}
            <div className="space-y-2">
              <span className="block text-[11px] font-medium text-white/50 pl-0.5">
                Subject
              </span>
              <div className="flex flex-wrap gap-2">
                {CUSTOM_SUBJECTS.map((s) => {
                  const active = newSub === s;
                  const shortName = s.replace(" Chemistry", " Chem");
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setNewSub(s)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition active:scale-95 ${
                        active
                          ? "bg-white text-[#05060C] border-white shadow-sm"
                          : "bg-white/[0.05] text-white/70 border-white/[0.1] hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Spacious Time & Chapter Inputs */}
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-white/50 pl-0.5">
                  Start Time (IST)
                </label>
                <div className="flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-white/[0.05] border border-white/[0.12] focus-within:border-white/35 transition">
                  <Clock className="w-4 h-4 text-white/55 shrink-0" />
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-white tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-white/50 pl-0.5">
                  Chapter or Study Goal
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Electrostatics PYQs · 50 Qs"
                  value={newChapter}
                  onChange={(e) => setNewChapter(e.target.value)}
                  required
                  className="w-full px-4 py-3.5 rounded-2xl bg-white/[0.05] border border-white/[0.12] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.07] transition"
                />
              </div>
            </div>

            {/* Primary Pure White CTA */}
            <button
              type="submit"
              disabled={savingCustom || !newChapter.trim()}
              className="w-full py-4 rounded-2xl bg-white hover:bg-[#E5E5EA] text-[#05060C] text-sm font-semibold tracking-[-0.01em] shadow-[0_10px_30px_rgba(255,255,255,0.14)] disabled:opacity-40 transition active:scale-[0.98] flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{savingCustom ? "Saving Block..." : "Add to Today"}</span>
            </button>

            {/* Subtle iOS Pull Handle */}
            <div className="flex justify-center pt-0.5 sm:hidden">
              <span className="w-10 h-1 rounded-full bg-white/20" />
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DIRECT 3-TAB DAY SWITCHER (Desktop & Tablet; Phone uses Bottom Dock)  */}
      {/* ===================================================================== */}
      {!isPhone && (
      <nav
        aria-label="Day workspace tabs"
        className="w-full max-w-[860px] mx-auto grid grid-cols-3 gap-1 p-1 rounded-full aurora-glass border border-white/[0.1]"
      >
        <button
          type="button"
          onClick={() => setActiveDayTab("schedule")}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold transition-all ${
            activeDayTab === "schedule"
              ? "bg-white/[0.14] text-white border border-white/[0.16] shadow-sm"
              : "text-white/55 hover:text-white border border-transparent"
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Schedule &amp; Proofs</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDayTab("tasks")}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold transition-all ${
            activeDayTab === "tasks"
              ? "bg-white/[0.14] text-white border border-white/[0.16] shadow-sm"
              : "text-white/55 hover:text-white border border-transparent"
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Tasks Vault</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums shrink-0 ${
              activeDayTab === "tasks"
                ? "bg-white/20 text-white"
                : "bg-white/[0.08] text-white/65"
            }`}
          >
            {selectedDayTasks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDayTab("diary")}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold transition-all ${
            activeDayTab === "diary"
              ? "bg-white/[0.14] text-white border border-white/[0.16] shadow-sm"
              : "text-white/55 hover:text-white border border-transparent"
          }`}
        >
          <BookHeart className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Private Diary</span>
          {diaryByDate[selectedDate]?.body_text && (
            <span className="w-1.5 h-1.5 rounded-full bg-white/80 shrink-0" />
          )}
        </button>
      </nav>
      )}

      {activeDayTab === "tasks" ? (
        <section className={`flex-1 w-full max-w-[860px] mx-auto py-1 ${isPhone ? "ios-tab-pop" : ""}`}>
          <DailyTasksVault
            selectedDate={selectedDate}
            dateStatus={dateStatus}
            tasks={selectedDayTasks}
            preSignedUrls={signedUrlsByKey}
            onCreateTask={createDailyTask}
            onToggleDone={toggleDailyTaskDone}
            onDeleteTask={deleteDailyTask}
            onNotify={notify}
          />
        </section>
      ) : activeDayTab === "diary" ? (
        <section className={`flex-1 w-full max-w-[860px] mx-auto py-1 ${isPhone ? "ios-tab-pop" : ""}`}>
          <PrivateDiaryPanel
            selectedDate={selectedDate}
            dateStatus={dateStatus}
            entry={diaryByDate[selectedDate]}
            onShiftDate={(delta) => goToDate(shiftDateISO(selectedDate, delta))}
            onSaveDiary={saveDiary}
            onNotify={notify}
          />
        </section>
      ) : (
        <>
      {/* ===================================================================== */}
      {/* CENTER STAGE: Specialized Full-Bleed Color Visual Card (Phone)        */}
      {/* vs Luxury 2-Column Apple Editorial Split Card (Desktop / Tablet)      */}
      {/* ===================================================================== */}
      <main
        className="flex-1 flex items-center justify-center py-1"
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="w-full flex items-center justify-center gap-4">
          {renderPeekCard(prevIdx, "left")}

          {currentSlide && currentSlide.kind === "class" ? (
            (() => {
              const lec = currentSlide.lecture;
              const theme = getSubjectTheme(lec.sub_subject);
              const isExpanded = expandedSlideId === currentSlide.id;

              /* SPECIALIZED VISUAL-FIRST PHONE CARD */
              if (isPhone) {
                return (
                  <article
                    key={`${currentSlide.id}-${slideTickKey}`}
                    className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} relative w-full min-h-[70dvh] rounded-[34px] border overflow-hidden bg-gradient-to-b ${theme.phoneBg} shadow-[0_24px_70px_rgba(0,0,0,0.75)] flex flex-col justify-between p-4 ${
                      lec.isCompleted ? "border-emerald-400/50" : theme.ring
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
                            className="h-1 flex-1 rounded-full bg-white/15 overflow-hidden"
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
                      <div className="flex items-center gap-1.5">
                        <span className={`px-3 py-1 rounded-full font-mono text-[11px] font-bold border ${theme.badge}`}>
                          {theme.shortLabel}
                        </span>
                        {lec.is_backlog && (
                          <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono text-[9.5px] font-bold">
                            BACKLOG 1.5x
                          </span>
                        )}
                      </div>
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
                        <h3 className="text-2xl font-bold tracking-tight text-white leading-tight line-clamp-2">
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

                      {(() => {
                        const lp = selectedDayRaptorState.telemetry.lectureProgress?.[lec.id];
                        if (!lp) return null;
                        const pct = lec.isCompleted ? 100 : Math.min(100, Math.max(2, lp.progressPct));
                        const minsNow = Math.round((lp.currentSec || 0) / 60);
                        const minsTot = Math.round((lp.durationSec || 0) / 60);
                        return (
                          <div className="rounded-xl bg-[#EEF1E6] border border-[#D8DEC8] px-3 py-2 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                              <span className="text-[#2C3618] uppercase">
                                {lp.mode === "offline" ? "OFFLINE AUTO" : "ONLINE AUTO"} · {pct}%
                              </span>
                              <span className="text-[#4A5D23]">
                                {minsTot > 0 ? `${minsNow}m / ${minsTot}m` : lec.isCompleted ? "AUTO DONE ✓" : "LIVE"}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#DCE2CE] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${lec.isCompleted ? "bg-[#4A5D23]" : "bg-[#CC1D24]"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div className="flex items-center gap-2">
                        {!isLocked && (
                          <label className="inline-flex items-center justify-center gap-1.5 px-4 py-4 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-mono text-xs font-bold cursor-pointer shrink-0 transition active:scale-95">
                            <Camera className="w-4 h-4 text-cyan-300" />
                            <span>{uploadingClassProofId === lec.id ? "..." : "Proof"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                handleClassProofUpload(lec, e.target.files);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => handleToggleClassDone(lec)}
                          className={`flex-1 py-4 rounded-2xl font-mono text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 ${
                            lec.isCompleted
                              ? "bg-emerald-500/20 border border-emerald-400/55 text-emerald-200"
                              : "bg-white text-zinc-950 shadow-xl"
                          }`}
                        >
                        <Check className="w-4 h-4" />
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
                    </div>
                  </article>
                );
              }

              /* DESKTOP & TABLET LUXURY 2-COLUMN EDITORIAL SPLIT CLASS CARD */
              return (
                <article
                  key={`${currentSlide.id}-${slideTickKey}`}
                  className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} aurora-glass relative overflow-hidden rounded-[32px] border border-indigo-300/20 w-full ${
                    viewportMode === "tablet" ? "max-w-[720px]" : "max-w-[860px]"
                  }`}
                >
                  {isAutoSlideRunning && (
                    <div className="absolute top-0 left-0 right-0 z-20 h-[2px] bg-white/[0.06] overflow-hidden">
                      <div
                        key={`bar-${activeSlideIdx}-${slideTickKey}`}
                        className="h-full w-full animate-slide-progress"
                        style={{ background: `linear-gradient(90deg, ${theme.accent}, #ffffff)` }}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-12 h-[420px] overflow-hidden">
                    {/* LEFT 6 COLS: Luminous Subject Artwork Gallery Frame */}
                    <div
                      onClick={() => setExpandedSlideId(isExpanded ? null : currentSlide.id)}
                      className="col-span-6 relative overflow-hidden border-r border-white/[0.07] bg-zinc-950/80 flex flex-col justify-between p-6 cursor-pointer group"
                    >
                      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.glow} opacity-60`} />

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-3 py-1 rounded-full font-mono text-[10px] font-bold border ${theme.badge}`}>
                            {lec.sub_subject.toUpperCase()}
                          </span>
                          {lec.is_backlog && (
                            <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono text-[9.5px] font-bold">
                              BACKLOG 1.5x
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {String(activeSlideIdx + 1).padStart(2, "0")} / {String(daySlides.length).padStart(2, "0")}
                        </span>
                      </div>

                      <div className="relative z-10 flex-1 flex items-center justify-center py-4">
                        <SubjectArtwork
                          subject={lec.sub_subject}
                          className="w-64 h-44 transition-transform duration-700 group-hover:scale-105"
                        />
                      </div>

                      <div className="relative z-10 flex items-center justify-between">
                        {isCurrentNextUp && !lec.isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-extrabold">
                            <Zap className="w-3 h-3 fill-zinc-950" />
                            NEXT UP
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] text-zinc-500">
                            {lec.lecture_no}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-zinc-500 group-hover:text-zinc-300 transition">
                          {isExpanded ? "LESS" : "TOPICS"}
                        </span>
                      </div>
                    </div>

                    {/* RIGHT 6 COLS: Airy Editorial Details & Controls */}
                    <div className="col-span-6 relative p-7 flex flex-col justify-between gap-4 overflow-hidden">
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full blur-3xl bg-gradient-to-br ${theme.glow} opacity-25`}
                      />
                      <div className="relative z-10 space-y-3">
                        <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-500">
                          {lec.mode} · {lec.faculty}
                        </p>
                        <h3 className="text-2xl lg:text-[26px] font-semibold tracking-tight text-white leading-snug">
                          {lec.chapter}
                        </h3>
                        {lec.topic && (
                          <p className={`text-sm text-zinc-400 leading-relaxed ${isExpanded ? "" : "line-clamp-3"}`}>
                            {lec.topic}
                          </p>
                        )}
                      </div>

                      {/* Calm Frosted Study Focus Strip (fills editorial void without altering 420px card layout) */}
                      <div className="relative z-10 rounded-2xl bg-white/[0.025] border border-white/[0.06] px-3.5 py-2.5 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-white/[0.06] font-mono text-[10px] text-zinc-300">
                            {lec.time || "Recorded 1.5x"}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/[0.05] font-mono text-[10px] text-zinc-400">
                            {lec.isCustom ? "Custom Block" : `Lecture ${lec.lecture_no}`}
                          </span>
                          {lec.priority_tier && lec.priority_tier !== "live" && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/25 font-mono text-[9.5px] uppercase text-amber-300">
                              {lec.priority_tier.replace("_", " ")}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-white/45 truncate">
                          {lec.isCompleted
                            ? "✓ Completed & synced · Ready for R0 Night Recall"
                            : "Watch at 1.5x · Keep 2:00 PM window protected for Test"}
                        </p>
                        {(() => {
                          const lp = selectedDayRaptorState.telemetry.lectureProgress?.[lec.id];
                          if (!lp) return null;
                          const pct = lec.isCompleted ? 100 : Math.min(100, Math.max(2, lp.progressPct));
                          const minsNow = Math.round((lp.currentSec || 0) / 60);
                          const minsTot = Math.round((lp.durationSec || 0) / 60);
                          return (
                            <div className="pt-1.5 space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                                <span className="text-[#2C3618] uppercase">
                                  ● {lp.mode === "offline" ? "OFFLINE" : "ONLINE"} PROGRESS · {pct}%
                                </span>
                                <span className="text-[#4A5D23]">
                                  {minsTot > 0 ? `${minsNow}m / ${minsTot}m` : lec.isCompleted ? "AUTO COMPLETED ✓" : "TRACKING"}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#E6E4DC] overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${lec.isCompleted ? "bg-[#4A5D23]" : "bg-[#CC1D24]"}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="space-y-3 pt-4 border-t border-white/[0.07]">
                        <div className="flex items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] font-mono text-xs text-zinc-300">
                            <Clock className="w-3.5 h-3.5 text-zinc-400" />
                            <input
                              type="time"
                              disabled={isLocked}
                              value={lec.effectiveStart}
                              onFocus={() => setEditingPaused(true)}
                              onBlur={() => setEditingPaused(false)}
                              onChange={(e) => handleTimeChange(lec, e.target.value)}
                              className="bg-transparent text-white font-semibold focus:outline-none disabled:opacity-40"
                            />
                          </label>

                          {!isLocked && (
                            <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.14] text-white text-xs font-semibold cursor-pointer transition active:scale-95 shrink-0">
                              <Camera className="w-3.5 h-3.5 text-cyan-300" />
                              <span>{uploadingClassProofId === lec.id ? "Uploading..." : "+ Proof"}</span>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  handleClassProofUpload(lec, e.target.files);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          )}

                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleToggleClassDone(lec)}
                            className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold transition-all active:scale-[0.98] disabled:opacity-40 ${
                              lec.isCompleted
                                ? "bg-emerald-500/18 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25"
                                : "bg-white text-zinc-950 hover:bg-zinc-200 shadow-sm"
                            }`}
                          >
                            {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                            <span>
                              {isLocked
                                ? dateStatus === "past"
                                  ? "CLOSED"
                                  : "LOCKED"
                                : lec.isCompleted
                                ? "COMPLETED ✓"
                                : "MARK DONE"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })()
          ) : isPhone ? (
            /* PHONE PHYSICAL GOAL VISUAL CARD (Uncropped 4:3 Portrait Frame + Calm Luxury Glass) */
            <article
              key={`workout-phone-${selectedDate}-${slideTickKey}`}
              className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} relative w-full min-h-[70dvh] rounded-[34px] border border-white/[0.12] bg-gradient-to-b from-[#0b231b] via-[#111115] to-[#0a0a0d] shadow-[0_24px_70px_rgba(0,0,0,0.75)] flex flex-col justify-between p-4`}
            >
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
                      className="h-1 flex-1 rounded-full bg-white/15 overflow-hidden"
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

              <label
                onClick={(e) => {
                  if (isLocked && remotePhotoUrl) {
                    e.preventDefault();
                    setGalleryOpen(true);
                  }
                }}
                className="relative z-10 block h-56 w-full rounded-3xl overflow-hidden border border-white/10 bg-[#080c1c] cursor-pointer my-2 shrink-0"
              >
                {previewUrl || remotePhotoUrl || selectedGoal?.photo_b2_key ? (
                  <AuroraImage
                    src={previewUrl || remotePhotoUrl}
                    alt="Workout proof"
                    priority
                    className="w-full h-full object-cover object-top"
                    containerClassName="relative w-full h-full"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center">
                    <SubjectArtwork subject="Workout" className="w-64 h-40" />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />
                {!isLocked && (
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white font-mono text-[10px] font-semibold">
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

              <div className="relative z-10 flex flex-col gap-3 pt-1">
                {dateStatus === "past" && !selectedGoal?.activity_type && (
                  <div className="p-2 rounded-xl border border-[#D71921]/40 bg-[#D71921]/15 text-[#ff7b81] font-mono text-[11px] font-semibold text-center">
                    ✕ MISSED · CLOSED
                  </div>
                )}

                {dateStatus === "future" && (
                  <div className="p-2 rounded-xl border border-sky-400/30 bg-sky-500/10 text-sky-200 font-mono text-[11px] font-semibold text-center">
                    🔒 UNLOCKS ON {selectedDate}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "Run", icon: Flame, activeCls: "border-cyan-400/65 bg-cyan-500/20 text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.18)]" },
                      { id: "Gym", icon: Dumbbell, activeCls: "border-orange-400/65 bg-orange-500/20 text-orange-100 shadow-[0_0_20px_rgba(251,146,60,0.18)]" },
                      { id: "Walking", icon: Footprints, activeCls: "border-emerald-400/65 bg-emerald-500/20 text-emerald-100 shadow-[0_0_20px_rgba(52,211,153,0.18)]" },
                    ] as const
                  ).map(({ id, icon: Icon, activeCls }) => (
                    <button
                      key={id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => setDraftGoalType(id)}
                      className={`py-3 rounded-2xl border flex flex-col items-center justify-center gap-1 font-mono text-xs font-semibold transition disabled:opacity-40 ${
                        draftGoalType === id
                          ? activeCls
                          : "border-white/[0.09] bg-white/[0.04] text-indigo-200/65"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{id}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    disabled={isLocked}
                    placeholder="Min"
                    value={draftDuration}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDuration(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25 disabled:opacity-40"
                  />
                  <input
                    type="text"
                    disabled={isLocked}
                    placeholder="Km / Sets"
                    value={draftDistance}
                    onFocus={() => setEditingPaused(true)}
                    onBlur={() => setEditingPaused(false)}
                    onChange={(e) => setDraftDistance(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25 disabled:opacity-40"
                  />
                </div>

                <button
                  type="button"
                  disabled={isLocked || uploadingB2}
                  onClick={handleSaveGoal}
                  className="w-full py-3.5 rounded-2xl bg-white hover:bg-zinc-200 text-zinc-950 font-mono text-xs font-extrabold disabled:opacity-40 transition shadow-lg flex items-center justify-center gap-2 active:scale-[0.98]"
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
          ) : (
            /* DESKTOP & TABLET LUXURY 2-COLUMN APPLE EDITORIAL SPLIT WORKOUT CARD */
            <article
              key={`workout-desktop-${selectedDate}-${slideTickKey}`}
              className={`${slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"} aurora-glass relative overflow-hidden rounded-[32px] border border-indigo-300/20 w-full ${
                viewportMode === "tablet" ? "max-w-[720px]" : "max-w-[860px]"
              }`}
            >
              {isAutoSlideRunning && (
                <div className="absolute top-0 left-0 right-0 z-20 h-[2px] bg-white/[0.06] overflow-hidden">
                  <div
                    key={`bar-workout-${slideTickKey}`}
                    className="h-full w-full bg-gradient-to-r from-emerald-400 to-white animate-slide-progress"
                  />
                </div>
              )}

              <div className="grid grid-cols-12 h-[430px] overflow-hidden">
                {/* LEFT 6 COLS: Strict Fixed-Height Portrait-Safe Photo Frame (zero card stretching!) */}
                <label
                  onClick={(e) => {
                    if (isLocked && remotePhotoUrl) {
                      e.preventDefault();
                      setGalleryOpen(true);
                    }
                  }}
                  className="col-span-6 relative h-[430px] max-h-[430px] overflow-hidden border-r border-white/[0.08] bg-[#080c1c] cursor-pointer group block"
                >
                  {previewUrl || remotePhotoUrl || selectedGoal?.photo_b2_key ? (
                    <AuroraImage
                      src={previewUrl || remotePhotoUrl}
                      alt="Workout proof"
                      priority
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03]"
                      containerClassName="relative w-full h-[430px] max-h-[430px] overflow-hidden"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950/35 via-zinc-950 to-zinc-950 p-6">
                      <SubjectArtwork subject="Workout" className="w-64 h-44 opacity-90" />
                      <p className="mt-3 font-mono text-[11px] text-zinc-500">
                        {isLocked ? "No proof photo recorded" : "Tap to attach daily proof photo"}
                      </p>
                    </div>
                  )}

                  {/* Subtle cinematic bottom scrim for effortless badge contrast */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                  {/* Top-Left Floating Frosted Status Pill */}
                  <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 font-mono text-[10px] font-semibold text-zinc-100">
                    <span className={`w-1.5 h-1.5 rounded-full ${selectedGoal?.activity_type ? "bg-emerald-400" : "bg-zinc-400"}`} />
                    <span>
                      {selectedGoal?.activity_type
                        ? `${selectedGoal.activity_type.toUpperCase()}${selectedGoal.duration_minutes ? ` · ${selectedGoal.duration_minutes} MIN` : ""}`
                        : "PHYSICAL PROOF"}
                    </span>
                  </div>

                  {/* Bottom-Right Floating Action Pill */}
                  {!isLocked ? (
                    <span className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/65 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white font-mono text-[11px] font-semibold transition">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{previewUrl || remotePhotoUrl ? "Change Photo" : "Add Photo"}</span>
                    </span>
                  ) : remotePhotoUrl ? (
                    <span className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-zinc-100 font-mono text-[11px] font-semibold">
                      <Images className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Open Gallery</span>
                    </span>
                  ) : null}

                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={isLocked}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>

                {/* RIGHT 6 COLS: Airy Spacious Controls (Zero harsh neon fill) */}
                <div className="col-span-6 h-[430px] p-5 lg:p-6 flex flex-col justify-between gap-3 overflow-y-auto no-scrollbar">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-zinc-500">
                          DAILY DISCIPLINE
                        </p>
                        <h3 className="text-xl font-semibold tracking-tight text-white mt-0.5">
                          {selectedGoal?.activity_type ? `${selectedGoal.activity_type} Logged` : "Physical Goal"}
                        </h3>
                      </div>
                      {isLocked && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] font-mono text-[10px] text-zinc-400">
                          <Lock className="w-3 h-3" />
                          {dateStatus === "past" ? "READ-ONLY" : "LOCKED"}
                        </span>
                      )}
                    </div>

                    {dateStatus === "past" && !selectedGoal?.activity_type && (
                      <div className="p-2.5 rounded-xl border border-[#D71921]/35 bg-[#D71921]/12 text-[#ff7b81] font-mono text-[11px] font-semibold text-center">
                        ✕ MISSED · PERMANENTLY CLOSED
                      </div>
                    )}

                    {dateStatus === "future" && (
                      <div className="p-2.5 rounded-xl border border-sky-400/25 bg-sky-500/10 text-sky-200 font-mono text-[11px] font-semibold text-center">
                        🔒 UNLOCKS ON {selectedDate}
                      </div>
                    )}

                    {/* 3 Refined Luminance-Glass Activity Tiles */}
                    <div className="grid grid-cols-3 gap-2.5">
                      {(
                        [
                          { id: "Run", icon: Flame, activeCls: "border-cyan-400/65 bg-cyan-500/20 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.18)]", iconCls: "text-cyan-300" },
                          { id: "Gym", icon: Dumbbell, activeCls: "border-orange-400/65 bg-orange-500/20 text-orange-100 shadow-[0_0_24px_rgba(251,146,60,0.18)]", iconCls: "text-orange-300" },
                          { id: "Walking", icon: Footprints, activeCls: "border-emerald-400/65 bg-emerald-500/20 text-emerald-100 shadow-[0_0_24px_rgba(52,211,153,0.18)]", iconCls: "text-emerald-300" },
                        ] as const
                      ).map(({ id, icon: Icon, activeCls, iconCls }) => {
                        const selected = draftGoalType === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={isLocked}
                            onClick={() => setDraftGoalType(id)}
                            className={`py-3.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 font-mono text-xs font-semibold transition-all disabled:opacity-40 ${
                              selected
                                ? activeCls
                                : "border-white/[0.09] bg-white/[0.04] text-indigo-200/65 hover:bg-white/[0.08] hover:text-white"
                            }`}
                          >
                            <Icon className={`w-4 h-4 ${selected ? iconCls : "text-indigo-300/45"}`} />
                            <span>{id}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Clean Minimalist Metric Inputs */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-zinc-500 pl-1">
                          Duration (Min)
                        </span>
                        <input
                          type="number"
                          disabled={isLocked}
                          placeholder="e.g. 50"
                          value={draftDuration}
                          onFocus={() => setEditingPaused(true)}
                          onBlur={() => setEditingPaused(false)}
                          onChange={(e) => setDraftDuration(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] text-xs font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25 disabled:opacity-40 transition"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-zinc-500 pl-1">
                          Km / Sets
                        </span>
                        <input
                          type="text"
                          disabled={isLocked}
                          placeholder="e.g. 5km or Push"
                          value={draftDistance}
                          onFocus={() => setEditingPaused(true)}
                          onBlur={() => setEditingPaused(false)}
                          onChange={(e) => setDraftDistance(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25 disabled:opacity-40 transition"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-zinc-500 pl-1">
                        Session Note
                      </span>
                      <input
                        type="text"
                        disabled={isLocked}
                        placeholder="How did the session feel?"
                        value={draftNote}
                        onFocus={() => setEditingPaused(true)}
                        onBlur={() => setEditingPaused(false)}
                        onChange={(e) => setDraftNote(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25 disabled:opacity-40 transition"
                      />
                    </div>
                  </div>

                  {/* Crisp Pure White Primary CTA */}
                  <button
                    type="button"
                    disabled={isLocked || uploadingB2}
                    onClick={handleSaveGoal}
                    className="w-full py-3.5 rounded-2xl bg-white hover:bg-zinc-200 text-zinc-950 font-mono text-xs font-extrabold tracking-wide disabled:opacity-40 transition shadow-lg flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    {isLocked ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>{dateStatus === "past" ? "LOCKED · PAST" : "LOCKED · FUTURE"}</span>
                      </>
                    ) : uploadingB2 ? (
                      <>
                        <Upload className="w-3.5 h-3.5 animate-bounce" />
                        <span>COMPRESSING &amp; UPLOADING...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>SAVE &amp; SYNC</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </article>
          )}

          {renderPeekCard(nextIdx, "right")}
        </div>
      </main>

      {/* BOTTOM CARD DOCK (Desktop & Tablet only; Phone uses card story-bar + native swipe) */}
      {isPhone ? null : (
        <footer className="aurora-glass w-full max-w-[860px] mx-auto rounded-2xl border border-indigo-300/15 px-3.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setAutoSlideEnabled((v) => !v);
              setSlideTickKey((k) => k + 1);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border font-mono text-[10px] font-semibold transition ${
              autoSlideEnabled
                ? "bg-white/[0.12] text-white border-white/25"
                : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-zinc-200"
            }`}
          >
            {autoSlideEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{autoSlideEnabled ? "AUTO" : "PLAY"}</span>
          </button>

          {/* Color-Coded Visual Card Switcher Pills */}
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

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => selectSlide(i)}
                  className={`px-3 py-1 rounded-full font-mono text-[10px] font-semibold transition-all ${
                    active
                      ? "bg-white text-zinc-950"
                      : done
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-white/[0.05] text-zinc-400 hover:text-white"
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
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => stepSlide(1)}
              aria-label="Next card"
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 transition"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </footer>
      )}

      {/* ZERO-OVERLOAD APPLE SMART FOCUS DOCK (Backlog · 2 PM Test · Revision Lazy Sheets) */}
      <SmartFocusHub
        selectedDate={selectedDate}
        initialTodayIST={initialTodayIST}
        nowMinutesIST={nowMinutesIST}
        isLocked={isLocked}
        isPhone={isPhone}
        todayBacklog={selectedDayBacklog}
        overdueBacklog={overdueBacklog}
        allBacklog={allBacklogLectures}
                    lectureProgress={selectedDayRaptorState.telemetry.lectureProgress}
        revisionItems={revisionItems}
        testSyllabusChapters={testSyllabusChapters}
        savedTestScore={savedMiniTestScore}
        onToggleBacklog={handleToggleBacklog}
        onBulkCompleteChapter={handleBulkCompleteChapter}
        onToggleRevision={handleToggleRevision}
        onSaveTestScore={handleSaveMiniTestScore}
        todayRaptorSteps={selectedDayRaptorSteps}
        raptorState={selectedDayRaptorState}
        onSaveRaptorState={handleSaveRaptorState}
        onMarkRaptorLectureDone={handleMarkRaptorLectureDone}
      />

      {/* 3-SLOT FITNESS 2D PROOF CARDS (Gym · Run · Walking) + STUDY MULTI-PHOTO WALL */}
      <section className="w-full max-w-[960px] mx-auto pt-2 pb-4 space-y-4">
        <VisionBoardCard />
        <FitnessAndStudyProofs
          selectedDate={selectedDate}
          dateStatus={dateStatus}
          isPhone={isPhone}
          selectedGoal={selectedGoal}
          dayProofs={selectedDayProofs}
          preSignedUrls={signedUrlsByKey}
          onUploadProof={uploadMediaProof}
          onDeleteProof={deleteMediaProof}
          onNotify={notify}
          onOpenGallery={() => setGalleryOpen(true)}
        />
      </section>
        </>
      )}

      {/* HIDDEN-BY-DEFAULT 88-DAY CALENDAR DRAWER */}
      {calendarOpen && (
        <div
          className={`ios-fade-in fixed inset-0 z-50 flex ${
            isPhone
              ? "items-end justify-center p-0 bg-black/45 backdrop-blur-md"
              : "items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          }`}
          onClick={(e) => e.target === e.currentTarget && setCalendarOpen(false)}
        >
          {isPhone ? (
            /* PHONE-ONLY BREATHABLE LIQUID FROSTED GLASS BOTTOM SHEET CALENDAR */
            <div className="ios-sheet-up aurora-phone-glass w-full max-h-[88dvh] rounded-t-[32px] border-t border-x border-white/20 overflow-hidden flex flex-col">
              {/* Subtle iOS Grab Handle */}
              <div className="flex justify-center pt-3 pb-1">
                <span className="w-10 h-1 rounded-full bg-white/15" />
              </div>

              {/* Month Navigation Header */}
              <div className="px-5 py-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 0) {
                        setCalMonth(11);
                        setCalYear((y) => y - 1);
                      } else setCalMonth((m) => m - 1);
                    }}
                    aria-label="Previous month"
                    className="w-9 h-9 rounded-2xl bg-white/[0.06] border border-white/[0.1] text-zinc-200 flex items-center justify-center active:scale-90 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h3 className="font-mono font-bold text-sm tracking-[0.1em] text-white min-w-[140px] text-center">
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
                    aria-label="Next month"
                    className="w-9 h-9 rounded-2xl bg-white/[0.06] border border-white/[0.1] text-zinc-200 flex items-center justify-center active:scale-90 transition"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setCalendarOpen(false)}
                  aria-label="Close calendar"
                  className="w-9 h-9 rounded-2xl bg-white/[0.06] border border-white/[0.1] text-zinc-300 flex items-center justify-center active:scale-90 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Calm Aurora Subject Filter Pills */}
              <div className="px-5 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {SUBJECT_LIST.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSubjectFilter(s)}
                    className={`shrink-0 px-3 py-1.5 rounded-full font-mono text-[10px] font-semibold transition active:scale-95 ${
                      subjectFilter === s
                        ? "bg-white text-[#05060C] shadow-sm"
                        : "bg-white/[0.05] border border-white/[0.09] text-white/60"
                    }`}
                  >
                    {s === "ALL" ? "All" : s.replace(" Chemistry", "-Chem")}
                  </button>
                ))}
              </div>

              {/* Clean Airy 7-Column Calendar Grid (Zero Red X Spam) */}
              <div className="px-4 pb-3 overflow-y-auto no-scrollbar">
                <div className="grid grid-cols-7 gap-1.5 mb-2.5 text-center font-mono text-[10px] font-semibold text-indigo-200/45 uppercase">
                  <div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div>
                  <div className="text-rose-400/80">S</div>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: startDow }).map((_, i) => (
                    <div key={`blank-${i}`} className="h-[52px]" />
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const day = idx + 1;
                    const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                    const dayCls = getDayClasses(iso).filter(
                      (c) => subjectFilter === "ALL" || c.sub_subject === subjectFilter
                    );
                    const st = getDateStatus(iso);
                    const goal = goalsByDate[iso];
                    const isDone = Boolean(goal?.activity_type);
                    const isMissed = st === "past" && !isDone;
                    const isToday = st === "today";
                    const isSelected = selectedDate === iso;
                    const hasProofOrTask =
                      (tasksByDate[iso]?.length ?? 0) > 0 || (mediaProofsByDate[iso]?.length ?? 0) > 0;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => {
                          goToDate(iso);
                          setCalendarOpen(false);
                        }}
                        className={`relative h-[52px] rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all active:scale-90 ${
                          isSelected
                            ? "border-violet-400 bg-violet-500/25 ring-2 ring-violet-400/35 text-white shadow-lg shadow-violet-500/20"
                            : isToday
                            ? "border-emerald-400/70 bg-gradient-to-br from-emerald-500/25 to-cyan-500/15 text-emerald-100 shadow-[0_0_16px_rgba(52,211,153,0.22)]"
                            : isDone
                            ? "border-emerald-400/25 bg-emerald-500/[0.08] text-emerald-200"
                            : isMissed
                            ? "border-white/[0.08] bg-white/[0.04] text-zinc-400"
                            : "border-white/[0.12] bg-white/[0.07] text-zinc-100"
                        }`}
                      >
                        {/* Tiny corner violet dot when day has saved Proofs or Tasks */}
                        {hasProofOrTask && (
                          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-violet-400 shadow-[0_0_6px_#a78bfa]" />
                        )}

                        <span
                          className={`font-mono text-[13px] leading-none ${
                            isToday || isSelected ? "font-bold" : "font-semibold"
                          }`}
                        >
                          {day}
                        </span>

                        {/* Clean Minimal Status / Subject Dots Row */}
                        <div className="flex items-center justify-center gap-0.5 h-2">
                          {isDone ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                          ) : isMissed ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500/45" />
                          ) : null}

                          {dayCls.slice(0, 3).map((c) => (
                            <span
                              key={c.id}
                              className={`w-1.5 h-1.5 rounded-full ${getSubjectTheme(c.sub_subject).dot}`}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clean Footer Legend + Jump Today */}
              <div className="px-5 py-3.5 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 font-mono text-[10px] text-indigo-200/55">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Done
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500/55" />
                    Missed
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                    Saved
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    goToDate(initialTodayIST);
                    setCalendarOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 font-mono text-[11px] font-bold active:scale-95 transition"
                >
                  Today
                </button>
              </div>
            </div>
          ) : (
            /* DESKTOP & TABLET CALENDAR MODAL (UNCHANGED) */
            <div className="ios-sheet-up aurora-glass w-full max-w-4xl max-h-[90vh] rounded-[32px] border border-white/[0.14] overflow-hidden flex flex-col shadow-2xl">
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
                        ? "bg-white text-[#05060C] font-semibold"
                        : "bg-white/[0.06] text-white/60 hover:text-white"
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
                    const cellTaskCount = (tasksByDate[iso] ?? []).length;
                    const cellProofCount = (mediaProofsByDate[iso] ?? []).length;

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

                        <div className="w-full mt-1 flex items-center justify-between gap-1">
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
                          {(cellTaskCount > 0 || cellProofCount > 0) && (
                            <span className="font-mono text-[8px] px-1 rounded bg-violet-500/25 text-violet-200">
                              {cellTaskCount > 0 ? `${cellTaskCount}T` : `${cellProofCount}P`}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5-MIN DAILY CHECK-IN AUTO-POPUP (30s after login, repeats every 2h) */}
      <QuickCheckInModal
        open={quickCheckInOpen}
        onClose={closeQuickCheckIn}
        selectedDate={selectedDate}
        isLocked={isLocked}
        isPhone={isPhone}
        streakCount={streakCount}
        progressPct={progressPct}
        completedTotal={completedTotal}
        totalTasksCount={totalTasksCount}
        thermal={thermalTheme}
        lectures={selectedDayClasses}
        revisionItems={revisionItems}
        savedTestScore={savedMiniTestScore}
        activeWorkout={selectedGoal?.activity_type ?? null}
        onToggleLecture={handleQuickToggleLecture}
        onMarkAllPendingBatch={handleMarkAllPendingBatch}
        onToggleRevision={handleToggleRevision}
        onSaveTestScore={handleSaveMiniTestScore}
        onQuickWorkout={handleQuickWorkout}
      />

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
        mediaProofsByDate={mediaProofsByDate}
        preSignedUrls={signedUrlsByKey}
        initialDate={selectedDate}
        todayIST={initialTodayIST}
      />

      {/* PHONE-ONLY LEFT SLIDE-IN NAVIGATION DRAWER */}
      {isPhone && (
        <PhoneDrawerMenu
          open={phoneMenuOpen}
          onClose={() => setPhoneMenuOpen(false)}
          streakCount={streakCount}
          thermal={thermalTheme}
          selectedDate={selectedDate}
          dateStatus={dateStatus}
          isLocked={isLocked}
          hasConfession={Boolean(confessionsByDate[selectedDate])}
          syncStatus={syncStatus}
          isStandaloneApp={isStandaloneApp}
          loggingOut={loggingOut}
          onShiftDate={(delta) => goToDate(shiftDateISO(selectedDate, delta))}
          onGoToday={() => goToDate(initialTodayIST)}
          onOpenCalendar={() => setCalendarOpen(true)}
          onOpenGallery={() => setGalleryOpen(true)}
          onOpenConfession={() => setConfessionOpen(true)}
          onAddStudyBlock={() => {
            setActiveDayTab("schedule");
            setShowAddForm(true);
          }}
          onSyncNow={() => {
            if (syncError) setShowSyncDetails((v) => !v);
            refreshNow();
          }}
          onLogout={handleLogout}
        />
      )}

      {/* PHONE-ONLY FLOATING THUMB-ZONE BOTTOM NAVIGATION DOCK */}
      {isPhone && (
        <nav
          aria-label="Phone bottom navigation"
          className="fixed bottom-3 left-4 right-4 z-40 aurora-phone-glass rounded-full border border-white/[0.16] p-1.5 grid grid-cols-3 gap-1"
        >
          <button
            type="button"
            onClick={() => setActiveDayTab("schedule")}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-full text-[11px] font-semibold transition-all active:scale-95 ${
              activeDayTab === "schedule"
                ? "bg-white/[0.14] border border-white/[0.18] text-white shadow-sm"
                : "text-white/50 hover:text-white border border-transparent"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDayTab("tasks")}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-full text-[11px] font-semibold transition-all active:scale-95 ${
              activeDayTab === "tasks"
                ? "bg-white/[0.14] border border-white/[0.18] text-white shadow-sm"
                : "text-white/50 hover:text-white border border-transparent"
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Tasks</span>
            {selectedDayTasks.length > 0 && (
              <span
                className={`absolute top-1.5 right-5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold tabular-nums ${
                  activeDayTab === "tasks"
                    ? "bg-white text-[#05060C]"
                    : "bg-white/[0.14] text-white/85"
                }`}
              >
                {selectedDayTasks.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveDayTab("diary")}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-full text-[11px] font-semibold transition-all active:scale-95 ${
              activeDayTab === "diary"
                ? "bg-white/[0.14] border border-white/[0.18] text-white shadow-sm"
                : "text-white/50 hover:text-white border border-transparent"
            }`}
          >
            <BookHeart className="w-4 h-4" />
            <span>Diary</span>
            {diaryByDate[selectedDate]?.body_text && (
              <span className="absolute top-2 right-7 w-1.5 h-1.5 rounded-full bg-white/85" />
            )}
          </button>
        </nav>
      )}

      {/* TOAST */}
      {toast && (
        <div
          className={`fixed z-50 px-4 py-2 rounded-2xl bg-white text-zinc-950 font-mono text-xs font-bold shadow-2xl ${
            isPhone ? "bottom-24 left-4 right-4 text-center" : "bottom-16 right-4"
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
