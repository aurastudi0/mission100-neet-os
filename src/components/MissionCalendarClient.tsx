"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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
  QrCode,
  RefreshCw,
  Upload,
  X,
  ArrowLeft,
  BookMarked,
  BookOpenCheck,
  CheckCircle2,
  Cpu,
  Feather,
  Film,
  PlaySquare,
  Radar,
  Search,
  Target,
  Timer,
  Trash2,
  Tv,
  UserCheck,
} from "lucide-react";
import { useAutoViewport } from "@/hooks/useAutoViewport";
import { isSmartTvUserAgent } from "@/lib/tvDetect";
import {
  OWNER_USER_ID,
  useScheduleSync,
} from "@/hooks/useScheduleSync";
import { getSubjectTheme } from "@/components/SubjectArtwork";
import { InstallAppButton } from "@/components/InstallAppButton";
import { ConfessionModal } from "@/components/ConfessionModal";
import { QuickCheckInModal } from "@/components/QuickCheckInModal";
import { MaaDurgaWatermark, TrishulBrandLogo } from "@/components/MaaDurgaWatermark";
import { ProofGalleryModal } from "@/components/ProofGalleryModal";
import { FireTvStudio } from "@/components/FireTvStudio";
import { FitnessAndStudyProofs } from "@/components/FitnessAndStudyProofs";
import type { BacklogLectureView, RevisionItemView } from "@/components/BacklogClearSection";
import type { SavedMiniTestScore } from "@/components/DailyMiniTestCard";
import { SmartFocusHub } from "@/components/SmartFocusHub";
import { parseRaptorDayState, type RaptorDayState, type RaptorLectureStep } from "@/lib/raptorEngine";
import { DailyTasksVault } from "@/components/DailyTasksVault";
import { PrivateDiaryPanel } from "@/components/PrivateDiaryPanel";
import { PhoneDrawerMenu } from "@/components/PhoneDrawerMenu";
import { QuestionBankStudio } from "@/components/QuestionBankStudio";
import {
  StudyPlayerStudio,
  type StudyPlayerLectureOption,
} from "@/components/StudyPlayerStudio";
import {
  formatSecToMMSS,
  makeChapterBankId,
  parseChapterBank,
  parseLectureTimeline,
  type ChapterOption,
  type ChapterQuestionBankPayload,
  type LectureTimelinePayload,
} from "@/lib/questionBank";
import { compressWorkoutImage, formatKB } from "@/lib/compressImage";
import { getCurrentISTMinutes } from "@/lib/dateLock";
import { computeThermalTheme } from "@/lib/thermalHeat";
import { isNonStudyOrSongSession } from "@/lib/autoLectureMatch";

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

const AUTO_SLIDE_MS = 10_000;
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
  const [tvPopupOpen, setTvPopupOpen] = useState(false);
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  type NavKey = "schedule" | "backlog" | "qbank" | "player" | "test2pm" | "revision" | "tasks" | "diary" | "raptor";
  const [activeNav, setActiveNav] = useState<NavKey>("schedule");
  const setActiveDayTab = useCallback((tab: "schedule" | "tasks" | "diary") => {
    setActiveNav(tab);
  }, []);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [ytLoaderWidth, setYtLoaderWidth] = useState(0);
  const [ytLoaderOpacity, setYtLoaderOpacity] = useState(0);
  const ytLoaderTimersRef = useRef<number[]>([]);
  const [focusTimerRunning, setFocusTimerRunning] = useState(false);
  const [focusTimerSeconds, setFocusTimerSeconds] = useState(75 * 60);

  const triggerYouTubeLoader = useCallback(() => {
    ytLoaderTimersRef.current.forEach((t) => window.clearTimeout(t));
    ytLoaderTimersRef.current = [];
    setYtLoaderWidth(0);
    setYtLoaderOpacity(1);
    const t1 = window.setTimeout(() => setYtLoaderWidth(85), 25);
    const t2 = window.setTimeout(() => setYtLoaderWidth(100), 190);
    const t3 = window.setTimeout(() => setYtLoaderOpacity(0), 360);
    ytLoaderTimersRef.current = [t1, t2, t3];
  }, []);

  const openNavView = useCallback(
    (nav: NavKey) => {
      triggerYouTubeLoader();
      setActiveNav(nav);
      setSidebarExpanded(nav !== "schedule");
    },
    [triggerYouTubeLoader]
  );

  useEffect(() => {
    if (!focusTimerRunning) return;
    const id = window.setInterval(() => {
      setFocusTimerSeconds((prev) => {
        if (prev <= 1) {
          setFocusTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusTimerRunning]);

  useEffect(() => {
    return () => {
      ytLoaderTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  const [uploadingClassProofId, setUploadingClassProofId] = useState<string | null>(null);
  const [, setSlideDir] = useState<"next" | "prev">("next");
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
  const [autoSlideEnabled, setAutoSlideEnabled] = useState(true);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [editingPaused, setEditingPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideTickKey, setSlideTickKey] = useState(0);
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);
  const [showSyncDetails, setShowSyncDetails] = useState(false);
  const [deletingSlideId, setDeletingSlideId] = useState<string | null>(null);
  const [qrModal, setQrModal] = useState<{
    open: boolean;
    loading: boolean;
    lectureTitle: string;
    qrImageUrl: string;
    captureUrl: string;
    error: string;
    initialProofCount: number;
    received: boolean;
  } | null>(null);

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
      const base = (lecturesByDate.get(iso) ?? []).filter(
        (c) => overridesById[c.id]?.custom_chapter !== "__HIDDEN_SLIDE__"
      );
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

  async function handleDeleteCustomSlide(lec: LectureItem) {
    if (isLocked) {
      notify("Strict Today-Only IST Lock: আজকের তারিখের স্লাইডই ডিলিট করা যাবে");
      return;
    }
    setDeletingSlideId(lec.id);
    try {
      const qs = new URLSearchParams({
        lectureId: lec.id,
        scheduleDate: selectedDate,
        isCustom: lec.isCustom ? "true" : "false",
      });
      const res = await fetch(`/api/schedule?${qs.toString()}`, { method: "DELETE" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        notify(data.error || "Slide delete failed");
        return;
      }
      setActiveSlideIdx(0);
      await refreshNow();
      notify(`Slide deleted ✓`);
    } catch {
      notify("Network error while deleting slide");
    } finally {
      setDeletingSlideId(null);
    }
  }

  const openQrProofModal = useCallback(
    async (lec: { sub_subject: string; chapter: string }) => {
      if (isLocked) {
        notify("Strict Today-Only IST Lock: আজকের তারিখের জন্যই QR Proof চালু হবে");
        return;
      }
      const caption = `${lec.sub_subject} · ${lec.chapter}`.slice(0, 140);
      setQrModal({
        open: true,
        loading: true,
        lectureTitle: caption,
        qrImageUrl: "",
        captureUrl: "",
        error: "",
        initialProofCount: selectedDayProofs.length,
        received: false,
      });
      try {
        const res = await fetch("/api/proof-capture/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dateISO: selectedDate,
            caption,
            category: "Study",
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          qrImageUrl?: string;
          captureUrl?: string;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.qrImageUrl) {
          setQrModal((prev) =>
            prev
              ? { ...prev, loading: false, error: json.error || "Could not create QR code" }
              : null
          );
          return;
        }
        setQrModal((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                qrImageUrl: json.qrImageUrl || "",
                captureUrl: json.captureUrl || "",
              }
            : null
        );
      } catch {
        setQrModal((prev) =>
          prev ? { ...prev, loading: false, error: "Network error generating QR code" } : null
        );
      }
    },
    [isLocked, notify, selectedDate, selectedDayProofs.length]
  );

  // Poll server every 3s while QR Proof Modal is open so phone upload auto-syncs into Daily Proofs
  useEffect(() => {
    if (!qrModal?.open || qrModal.received) return;
    const id = window.setInterval(() => {
      void refreshNow();
    }, 3000);
    return () => window.clearInterval(id);
  }, [qrModal?.open, qrModal?.received, refreshNow]);

  // Auto-detect when phone proof arrives
  useEffect(() => {
    if (!qrModal?.open || qrModal.received) return;
    if (selectedDayProofs.length > qrModal.initialProofCount) {
      setQrModal((prev) => (prev ? { ...prev, received: true } : null));
      notify("Live Phone Proof Received ✓ Daily Proofs updated!");
    }
  }, [qrModal?.open, qrModal?.received, qrModal?.initialProofCount, selectedDayProofs.length, notify]);

  // Auto-Slide Timer (10s default ON, pauses on hover/edit/modal)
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
      notify(nextDone ? "✓ Target Done! Scan QR with phone to capture live proof" : "Marked Pending");
      if (nextDone) {
        void openQrProofModal(lecture);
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

  // v16 User Layout v2: Subject + Search filtered slides for Top Stacked Deck
  const filteredDeckSlides = useMemo<DaySlide[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const studyOnlySlides = daySlides.filter((s) => {
      if (s.kind === "workout") return true;
      if (s.lecture.isCustom && isNonStudyOrSongSession(s.lecture.chapter)) return false;
      return true;
    });
    const matched = studyOnlySlides.filter((s) => {
      if (s.kind === "workout") {
        return subjectFilter === "ALL" && !q;
      }
      const subOk = subjectFilter === "ALL" || s.lecture.sub_subject === subjectFilter;
      const qOk =
        !q ||
        s.lecture.chapter.toLowerCase().includes(q) ||
        s.lecture.topic.toLowerCase().includes(q) ||
        s.lecture.sub_subject.toLowerCase().includes(q) ||
        s.lecture.faculty.toLowerCase().includes(q);
      return subOk && qOk;
    });
    return matched.length > 0 ? matched : studyOnlySlides;
  }, [daySlides, subjectFilter, searchQuery]);

  const safeDeckIdx =
    filteredDeckSlides.length > 0
      ? Math.min(activeSlideIdx, filteredDeckSlides.length - 1)
      : 0;
  const activeDeckSlide = filteredDeckSlides[safeDeckIdx] ?? filteredDeckSlides[0];

  const stepDeck = useCallback(
    (delta: number) => {
      if (filteredDeckSlides.length <= 1) return;
      triggerYouTubeLoader();
      setSlideDir(delta >= 0 ? "next" : "prev");
      setActiveSlideIdx((prev) => {
        const len = filteredDeckSlides.length;
        const cur = prev >= len ? 0 : prev;
        return (cur + delta + len) % len;
      });
      setSlideTickKey((k) => k + 1);
    },
    [filteredDeckSlides.length, triggerYouTubeLoader]
  );

  // Mission 112 Days counter (2026-12-25 to 2027-04-15)
  const missionDayInfo = useMemo(() => {
    const startMs = Date.UTC(2026, 11, 25);
    const [y, m, d] = initialTodayIST.split("-").map(Number);
    const todayMs = Date.UTC(y || 2026, (m || 12) - 1, d || 27);
    const diffDays = Math.floor((todayMs - startMs) / 86_400_000) + 1;
    const dayNum = Math.min(112, Math.max(1, diffDays));
    const pct = Math.min(100, Math.max(1, Math.round((dayNum / 112) * 100)));
    return { dayNum, pct };
  }, [initialTodayIST]);

  const headerDateShort = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return selectedDate;
    const dt = new Date(Date.UTC(y, m - 1, d));
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${days[dt.getUTCDay()]}, ${d} ${months[dt.getUTCMonth()]}`;
  }, [selectedDate]);

  const backlogRemainingCount = useMemo(
    () => allBacklogLectures.filter((l) => !l.isCompleted).length,
    [allBacklogLectures]
  );

  const allChapterOptions = useMemo<ChapterOption[]>(() => {
    const map = new Map<string, ChapterOption>();
    for (const lec of lectures) {
      const subject = lec.sub_subject || "General";
      const chapter = lec.chapter || "General";
      const bankId = makeChapterBankId(subject, chapter);
      const existing = map.get(bankId);
      if (existing) {
        existing.lectureCount += 1;
      } else {
        map.set(bankId, { subject, chapter, bankId, lectureCount: 1 });
      }
    }
    return Array.from(map.values());
  }, [lectures]);

  const questionBanksById = useMemo<Record<string, ChapterQuestionBankPayload>>(() => {
    const map: Record<string, ChapterQuestionBankPayload> = {};
    for (const [key, ov] of Object.entries(overridesById)) {
      if (!key.startsWith("QBANK-")) continue;
      const parsed = parseChapterBank(ov.custom_chapter);
      if (parsed) {
        map[parsed.bankId] = parsed;
      }
    }
    return map;
  }, [overridesById]);

  const totalQuestionBankCount = useMemo(() => {
    let total = 0;
    for (const b of Object.values(questionBanksById)) {
      total += b.questions.length;
    }
    return total;
  }, [questionBanksById]);

  const handleSaveQuestionBank = useCallback(
    async (payload: ChapterQuestionBankPayload, toastMsg?: string) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই Question Bank সেভ করা যাবে");
        return;
      }
      const res = await saveClassOverride({
        lectureId: payload.bankId,
        scheduleDate: initialTodayIST,
        customStart24: "08:00",
        isCompleted: payload.questions.length > 0,
        isCustomBlock: false,
        customSubSubject: payload.subject,
        customChapter: JSON.stringify(payload),
      });
      if (res.ok) {
        if (toastMsg) notify(toastMsg);
      } else {
        notify(res.error || "Could not save Question Bank");
      }
    },
    [isLocked, initialTodayIST, saveClassOverride, notify]
  );

  const timelinesById = useMemo<Record<string, LectureTimelinePayload>>(() => {
    const map: Record<string, LectureTimelinePayload> = {};
    for (const [key, ov] of Object.entries(overridesById)) {
      if (!key.startsWith("TIMELINE-")) continue;
      const parsed = parseLectureTimeline(ov.custom_chapter);
      if (parsed) {
        map[parsed.timelineId] = parsed;
      }
    }
    return map;
  }, [overridesById]);

  const handleSaveLectureTimeline = useCallback(
    async (payload: LectureTimelinePayload, toastMsg?: string) => {
      if (isLocked) {
        notify("Today-Only Lock: শুধুমাত্র আজকের তারিখেই Lecture Timeline সেভ করা যাবে");
        return;
      }
      const res = await saveClassOverride({
        lectureId: payload.timelineId,
        scheduleDate: initialTodayIST,
        customStart24: "08:00",
        isCompleted: payload.markers.length > 0,
        isCustomBlock: false,
        customSubSubject: payload.subject,
        customChapter: JSON.stringify(payload),
      });
      if (res.ok) {
        if (toastMsg) notify(toastMsg);
      } else {
        notify(res.error || "Could not save Lecture Timeline");
      }
    },
    [isLocked, initialTodayIST, saveClassOverride, notify]
  );

  const todayPlayerLectures = useMemo<StudyPlayerLectureOption[]>(
    () =>
      selectedDayClasses.map((c) => ({
        id: c.id,
        subject: c.sub_subject || "General",
        chapter: c.chapter || "General",
        topic: c.topic || c.chapter || "Lecture",
        lectureNo: c.lecture_no || "",
        faculty: c.faculty || "",
        date: c.date || selectedDate,
      })),
    [selectedDayClasses, selectedDate]
  );

  const allPlayerLectures = useMemo<StudyPlayerLectureOption[]>(
    () =>
      lectures.map((c) => ({
        id: c.id,
        subject: c.sub_subject || "General",
        chapter: c.chapter || "General",
        topic: c.topic || c.chapter || "Lecture",
        lectureNo: c.lecture_no || "",
        faculty: c.faculty || "",
        date: c.date || "",
      })),
    [lectures]
  );

  const secondaryHeaderMeta = useMemo(() => {
    switch (activeNav) {
      case "backlog":
        return {
          kicker: "Smart Priority Sprint",
          title: `${allBacklogLectures.length} Backlog Lectures · Bridge Queue`,
        };
      case "qbank":
        return {
          kicker: "Master Chapter Question Bank · v18 Image-Ready",
          title: "Topic-Tagged MCQs, Ctrl+V Diagrams & Wrong Vault",
        };
      case "player":
        return {
          kicker: "Zero-Button Auto-Timeline Player · Phase 2",
          title: "Local Video + Auto Topic Quiz Gate",
        };
      case "test2pm":
        return {
          kicker: "Daily 2:00 PM Exam Clock",
          title: "660+ All-Weather 3-Round Mini-NEET",
        };
      case "revision":
        return {
          kicker: "Reverse Revision Engine",
          title: "1-Page Brain Sheets & Mistake Loops",
        };
      case "tasks":
        return {
          kicker: "Daily Tasks & PDF Vault",
          title: "Today's Actionable Checklist & PDFs",
        };
      case "diary":
        return {
          kicker: "Private Clarity Diary",
          title: "Unfiltered Daily Reflection",
        };
      case "raptor":
        return {
          kicker: "RAPTOR-3 Flight Computer & DPP AI",
          title: "Live Telemetry, 2:00 PM Buffer & Boss Gate",
        };
      default:
        return { kicker: "Discipline OS", title: "Today's 1.5x Deck" };
    }
  }, [activeNav, allBacklogLectures.length]);

  return (
    <div
      ref={stageContainerRef}
      className="min-h-[100dvh] flex flex-col relative bg-[#FAF9F6] text-[#18181B]"
    >
      {/* Sacred Maa Durga Trishul SVG Watermark */}
      <MaaDurgaWatermark />

      {/* YouTube Top Red Progress Loader */}
      <div
        className="yt-top-loader"
        style={{
          width: `${ytLoaderWidth}%`,
          opacity: ytLoaderOpacity,
        }}
        aria-hidden="true"
      />

      {/* Sticky YouTube-Style Top Masthead (User Layout v2) */}
      <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur-md border-b border-[#E6E4DC] px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Hamburger + Trishul Brand Home */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (isPhone) {
                setPhoneMenuOpen(true);
              } else {
                setSidebarExpanded((v) => !v);
              }
            }}
            title={isPhone ? "Open Menu" : "Expand / Collapse Sidebar"}
            aria-label={isPhone ? "Open menu" : "Toggle sidebar"}
            className="relative w-10 h-10 rounded-full hover:bg-[#F2F1EC] active:scale-95 flex items-center justify-center transition shrink-0"
          >
            <Menu className="w-5 h-5 text-[#18181B]" />
            {(syncStatus === "error" || syncStatus === "offline") && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#CC1D24]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => openNavView("schedule")}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <TrishulBrandLogo size="sm" />
            <div className="leading-tight hidden sm:block min-w-0">
              <div className="text-[15px] font-bold tracking-tight text-[#18181B] flex items-center gap-1.5">
                <span>Mission 100</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#EEF1E6] text-[#4A5D23]">
                  OS v19
                </span>
              </div>
              <div className="text-[11px] text-[#5A5D54] truncate">
                Yakeen NEET 3.0 · 2027
              </div>
            </div>
          </button>
        </div>

        {/* Center: Search Pill (Desktop / Tablet) */}
        <div className="flex-1 max-w-xl hidden md:flex items-center">
          <div className="relative w-full flex items-center">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveSlideIdx(0);
              }}
              placeholder="Search 521 lectures, chapters, faculty, or RAPTOR packs..."
              className="w-full h-10 pl-4 pr-16 rounded-full bg-[#FAF9F6] border border-[#DFDDD4] text-sm text-[#18181B] placeholder:text-[#7B7E74] focus:outline-none focus:border-[#4A5D23] focus:bg-white transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveSlideIdx(0);
                }}
                aria-label="Clear search"
                className="absolute right-11 text-[#7B7E74] hover:text-[#18181B] p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <div className="absolute right-1.5 w-8 h-8 rounded-full bg-[#F2F1EC] flex items-center justify-center text-[#5A5D54] pointer-events-none">
              <Search className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quiet Cloud Sync */}
          <button
            type="button"
            title={syncStatus === "synced" ? "Cloud synced · Click to refresh" : syncBadge.label}
            aria-label="Refresh cloud sync"
            onClick={() => {
              if (syncError) setShowSyncDetails((v) => !v);
              refreshNow();
            }}
            className="hidden sm:inline-flex relative w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] border border-[#E6E4DC] items-center justify-center text-[#5A5D54] transition"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                syncStatus === "syncing" || syncStatus === "saving" ? "animate-spin text-[#4A5D23]" : ""
              }`}
            />
            <span
              className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                syncStatus === "synced"
                  ? "bg-[#4A5D23]"
                  : syncStatus === "error" || syncStatus === "offline"
                  ? "bg-[#CC1D24]"
                  : "bg-amber-500 animate-pulse"
              }`}
            />
          </button>

          {/* IST Date Switcher Pill */}
          <div className="flex items-center bg-[#F2F1EC] rounded-full p-0.5 border border-[#E6E4DC]">
            <button
              type="button"
              onClick={() => {
                triggerYouTubeLoader();
                goToDate(shiftDateISO(selectedDate, -1));
              }}
              aria-label="Previous day"
              className="w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-[#5A5D54] transition"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerYouTubeLoader();
                goToDate(initialTodayIST);
              }}
              className="px-2 sm:px-2.5 h-7 rounded-full text-xs font-semibold flex items-center gap-1.5 text-[#18181B] hover:bg-white transition tabular-nums"
              title="Jump to Today (IST)"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  dateStatus === "today" ? "bg-[#4A5D23]" : "bg-[#CC1D24]"
                }`}
              />
              <span className="truncate max-w-[92px] sm:max-w-none">{headerDateShort}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerYouTubeLoader();
                goToDate(shiftDateISO(selectedDate, 1));
              }}
              aria-label="Next day"
              className="w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-[#5A5D54] transition"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Streak Pill (Opens 5-Min Quick Check-In Modal) */}
          <button
            type="button"
            onClick={() => setQuickCheckInOpen(true)}
            title={`${thermalTheme.label} · Click for 5-Min Check-In`}
            className="hidden sm:flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#FDF2F2] hover:bg-[#FCE4E4] border border-[#F5C6C8] text-[#CC1D24] text-xs font-semibold transition active:scale-95"
          >
            <Flame className="w-4 h-4 fill-[#CC1D24] text-[#CC1D24]" />
            <span>
              {streakCount}d {thermalTheme.shortLabel}
            </span>
          </button>

          {/* Compact Desktop Utility Buttons (Proofs, Confess, Add Block, Install, Fullscreen, Logout) */}
          <div className="hidden xl:flex items-center gap-1">
            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              title="Proof Photo Gallery"
              aria-label="Proof Photo Gallery"
              className="w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] border border-[#E6E4DC] flex items-center justify-center text-[#3F4238] transition"
            >
              <Images className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfessionOpen(true)}
              title="Daily Voice Confession & Honest Mirror"
              aria-label="Daily Voice Confession"
              className="relative w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] border border-[#E6E4DC] flex items-center justify-center text-[#3F4238] transition"
            >
              <Mic className="w-4 h-4" />
              {confessionsByDate[selectedDate] && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#CC1D24]" />
              )}
            </button>
            {!isLocked && (
              <button
                type="button"
                onClick={() => {
                  setActiveNav("schedule");
                  setShowAddForm(true);
                }}
                title="Add Custom Study Block"
                aria-label="Add Custom Study Block"
                className="w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#EEF1E6] border border-[#E6E4DC] flex items-center justify-center text-[#2C3618] transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
            <InstallAppButton isStandaloneApp={isStandaloneApp} />
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
              aria-label="Toggle Fullscreen"
              className="w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] border border-[#E6E4DC] flex items-center justify-center text-[#3F4238] transition"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              title="Lock & Sign Out"
              aria-label="Lock and Sign Out"
              className="w-9 h-9 rounded-full bg-[#F2F1EC] hover:bg-[#FDF2F2] border border-[#E6E4DC] hover:border-[#F5C6C8] flex items-center justify-center text-[#5A5D54] hover:text-[#CC1D24] transition disabled:opacity-40"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {/* Always-Visible TV Mode Button (PC, Tablet, Fire TV, Phone) */}
          <button
            type="button"
            onClick={() => setTvPopupOpen(true)}
            title="Open Fire TV Study Mode"
            aria-label="Open Fire TV Study Mode"
            className="flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#EEF1E6] hover:bg-[#DFE6CF] border border-[#C9D3B2] text-[#2C3618] text-xs font-bold active:scale-95 transition shrink-0"
          >
            <Tv className="w-4 h-4" />
            <span>TV</span>
          </button>

          {/* Primary RAPTOR-3 CTA */}
          <button
            type="button"
            onClick={() => openNavView("raptor")}
            className="flex items-center gap-1.5 px-3 sm:px-3.5 h-9 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-semibold shadow-sm active:scale-95 transition"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">RAPTOR-3</span>
          </button>
        </div>
      </header>

      {/* Main Workspace: Collapsible YouTube Left Sidebar + Content Stage */}
      <div className="flex flex-1 min-h-0 relative z-10">
        {/* Left Collapsible Sidebar (Desktop lg+) */}
        <aside
          className={`yt-sidebar shrink-0 bg-white border-r border-[#E6E4DC] hidden lg:flex flex-col justify-between py-3 px-2.5 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto no-scrollbar ${
            sidebarExpanded ? "w-60" : "w-[74px]"
          }`}
        >
          <div className="space-y-1">
            {sidebarExpanded && (
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#7B7E74]">
                Discipline Deck
              </div>
            )}

            <button
              type="button"
              onClick={() => openNavView("schedule")}
              title="Today's 1.5x Deck"
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "schedule"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <PlaySquare className="w-5 h-5 shrink-0 text-[#4A5D23]" />
              {sidebarExpanded && <span className="truncate">Today&apos;s 1.5x Deck</span>}
            </button>

            <button
              type="button"
              onClick={() => openNavView("backlog")}
              title={`Backlog Sprint (${backlogRemainingCount} left)`}
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "backlog"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <Layers className="w-5 h-5 shrink-0" />
              {sidebarExpanded && (
                <span className="truncate">Backlog Sprint ({backlogRemainingCount})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openNavView("qbank")}
              title={`Question Bank (${totalQuestionBankCount} Qs)`}
              className={`w-full flex items-center ${
                sidebarExpanded ? "justify-between" : "justify-center"
              } gap-3 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "qbank"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <span className="flex items-center gap-3.5 min-w-0">
                <BookMarked className="w-5 h-5 shrink-0 text-[#4A5D23]" />
                {sidebarExpanded && <span className="truncate">Question Bank</span>}
              </span>
              {sidebarExpanded && totalQuestionBankCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#EEF1E6] text-[#2C3618] text-[10px] font-bold tabular-nums">
                  {totalQuestionBankCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openNavView("player")}
              title="Auto-Timeline Study Player"
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "player"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <Film className="w-5 h-5 shrink-0 text-[#CC1D24]" />
              {sidebarExpanded && <span className="truncate">Study Player</span>}
            </button>

            <button
              type="button"
              onClick={() => openNavView("test2pm")}
              title="2:00 PM Test Window"
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "test2pm"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <Target className="w-5 h-5 shrink-0 text-[#CC1D24]" />
              {sidebarExpanded && <span className="truncate">2:00 PM Test Window</span>}
            </button>

            <button
              type="button"
              onClick={() => openNavView("revision")}
              title="Reverse Revision"
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "revision"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <BookOpenCheck className="w-5 h-5 shrink-0" />
              {sidebarExpanded && <span className="truncate">Reverse Revision</span>}
            </button>

            <div className="my-3 border-t border-[#E6E4DC]" />

            {sidebarExpanded && (
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#7B7E74]">
                Vault &amp; Reflection
              </div>
            )}

            <button
              type="button"
              onClick={() => openNavView("tasks")}
              title="Tasks & PDF Vault"
              className={`w-full flex items-center ${
                sidebarExpanded ? "justify-between" : "justify-center"
              } gap-3 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "tasks"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <span className="flex items-center gap-3.5 min-w-0">
                <ClipboardList className="w-5 h-5 shrink-0" />
                {sidebarExpanded && <span className="truncate">Tasks &amp; PDF Vault</span>}
              </span>
              {sidebarExpanded && selectedDayTasks.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#F2F1EC] text-[#2C3618] text-[10px] font-bold tabular-nums">
                  {selectedDayTasks.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openNavView("diary")}
              title="Clarity Diary"
              className={`w-full flex items-center ${
                sidebarExpanded ? "justify-between" : "justify-center"
              } gap-3 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "diary"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <span className="flex items-center gap-3.5 min-w-0">
                <Feather className="w-5 h-5 shrink-0" />
                {sidebarExpanded && <span className="truncate">Clarity Diary</span>}
              </span>
              {sidebarExpanded && diaryByDate[selectedDate]?.body_text && (
                <span className="w-2 h-2 rounded-full bg-[#4A5D23] shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => openNavView("raptor")}
              title="RAPTOR-3 & DPP AI"
              className={`w-full flex items-center ${
                sidebarExpanded ? "" : "justify-center"
              } gap-3.5 px-3 py-2.5 rounded-xl text-sm transition ${
                activeNav === "raptor"
                  ? "font-semibold bg-[#EEF1E6] text-[#2C3618]"
                  : "font-medium text-[#3F4238] hover:bg-[#F2F1EC]"
              }`}
            >
              <Radar className="w-5 h-5 shrink-0" />
              {sidebarExpanded && <span className="truncate">RAPTOR-3 &amp; DPP AI</span>}
            </button>

            {sidebarExpanded && (
              <>
                <div className="my-3 border-t border-[#E6E4DC]" />
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#7B7E74]">
                  Quick Tools
                </div>
                <button
                  type="button"
                  onClick={() => setGalleryOpen(true)}
                  className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl text-xs font-medium text-[#3F4238] hover:bg-[#F2F1EC] transition"
                >
                  <Images className="w-4 h-4 shrink-0 text-[#5A5D54]" />
                  <span className="truncate">Proofs Gallery</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTvPopupOpen(true)}
                  className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl text-xs font-bold text-[#2C3618] bg-[#EEF1E6]/70 hover:bg-[#DFE6CF] border border-[#C9D3B2]/60 transition"
                >
                  <Tv className="w-4 h-4 shrink-0 text-[#2C3618]" />
                  <span className="truncate">Fire TV Mode</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfessionOpen(true)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#3F4238] hover:bg-[#F2F1EC] transition"
                >
                  <span className="flex items-center gap-3.5 min-w-0">
                    <Mic className="w-4 h-4 shrink-0 text-[#5A5D54]" />
                    <span className="truncate">Confess Mirror</span>
                  </span>
                  {confessionsByDate[selectedDate] && (
                    <span className="w-2 h-2 rounded-full bg-[#CC1D24]" />
                  )}
                </button>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav("schedule");
                      setShowAddForm(true);
                    }}
                    className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl text-xs font-medium text-[#2C3618] hover:bg-[#EEF1E6] transition"
                  >
                    <Plus className="w-4 h-4 shrink-0 text-[#4A5D23]" />
                    <span className="truncate">Add Study Block</span>
                  </button>
                )}
              </>
            )}
          </div>

          {sidebarExpanded && (
            <div className="mt-4 p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E6E4DC]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#4A5D23]">
                  Mission 112 Days
                </span>
                <span className="text-[11px] font-bold text-[#18181B]">
                  Day {missionDayInfo.dayNum}/112
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#E6E4DC] overflow-hidden mb-2">
                <div
                  className="h-full bg-[#4A5D23] rounded-full transition-all duration-300"
                  style={{ width: `${missionDayInfo.pct}%` }}
                />
              </div>
              <p className="text-[11px] text-[#5A5D54] leading-relaxed">
                08:00 AM–12:40 PM Recorded 1.5x · 2:00 PM Test 100% Free.
              </p>
            </div>
          )}
        </aside>

        {/* Primary Content Stage */}
        <main
          className={`flex-1 min-w-0 px-4 sm:px-8 py-5 max-w-[1380px] mx-auto w-full ${
            isPhone ? "pb-24" : ""
          }`}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* Contextual Alerts (Anti-Repeat Shield, 9:30 PM Closing Alert, Sync Error) */}
          <div className="max-w-5xl space-y-2 mb-4">
            {dateStatus === "today" && antiRepeatShield && (
              <button
                type="button"
                onClick={() => setConfessionOpen(true)}
                className="w-full text-left rounded-xl border border-[#F5C6C8] bg-[#FDF2F2] px-3.5 py-2 flex items-center justify-between gap-2 transition hover:border-[#CC1D24]"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-[#CC1D24] shrink-0" />
                  <span className="text-xs text-[#18181B] truncate">
                    <strong className="text-[#CC1D24]">
                      {antiRepeatShield.count >= 2
                        ? `REPEAT ALERT (${antiRepeatShield.count}x): ${antiRepeatShield.tag}`
                        : `TODAY'S RULE (${antiRepeatShield.tag})`}
                    </strong>{" "}
                    — {antiRepeatShield.rule}
                  </span>
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#CC1D24] shrink-0">
                  MIRROR
                </span>
              </button>
            )}

            {showClosingAlert && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-900">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>{closingTimeLabel}</strong> left before IST lock ·{" "}
                    <strong>{pendingCount}</strong> left
                  </span>
                </span>
                {nextUpSlideIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      openNavView("schedule");
                      selectSlide(nextUpSlideIdx);
                    }}
                    className="px-3 py-1 rounded-full bg-[#2C3618] text-white font-semibold text-[11px] shrink-0"
                  >
                    FINISH →
                  </button>
                )}
              </div>
            )}

            {syncError && showSyncDetails && (
              <div className="rounded-xl border border-[#F5C6C8] bg-[#FDF2F2] px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-[#CC1D24]">
                <span className="truncate">{syncError}</span>
                <button type="button" onClick={() => setShowSyncDetails(false)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Subject Filter Chips Row (User Layout v2) */}
          <section className="mb-6 flex flex-wrap items-center justify-between gap-3 max-w-5xl">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
              {SUBJECT_LIST.map((sub) => {
                const active = subjectFilter === sub;
                const label =
                  sub === "ALL"
                    ? "All Subjects"
                    : sub === "Physical Chemistry"
                    ? "Physical Chem"
                    : sub === "Inorganic Chemistry"
                    ? "Inorganic Chem"
                    : sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => {
                      triggerYouTubeLoader();
                      setSubjectFilter(sub);
                      setActiveSlideIdx(0);
                    }}
                    className={`yt-chip px-3.5 py-1.5 rounded-lg text-xs shrink-0 ${
                      active
                        ? "font-semibold bg-[#2C3618] text-white"
                        : "font-medium bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {!isLocked && activeNav === "schedule" && (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EEF1E6] hover:bg-[#DFE6CE] text-[#2C3618] text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5 text-[#4A5D23]" />
                <span>Add Block</span>
              </button>
            )}
          </section>

          {/* =============================================================== */}
          {/* SCREEN 1: HOME DECK VIEW (Exact User Layout v2 Wireframe!)       */}
          {/* =============================================================== */}
          {activeNav === "schedule" ? (
            <div className="space-y-7">
              {/* TOP: Stacked Interactive Lecture Card Deck */}
              <section
                className="max-w-5xl"
                onMouseEnter={() => setHoverPaused(true)}
                onMouseLeave={() => setHoverPaused(false)}
              >
                <div className="deck-stage">
                  {filteredDeckSlides.length > 2 && (
                    <div className="deck-peek-2 hidden sm:block" />
                  )}
                  {filteredDeckSlides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => stepDeck(1)}
                      aria-label="Advance to next lecture card"
                      title="Click to advance to next lecture card"
                      className="deck-peek-1 hidden sm:block"
                    />
                  )}

                  {activeDeckSlide && activeDeckSlide.kind === "class" ? (
                    (() => {
                      const lec = activeDeckSlide.lecture;
                      const liveProg =
                        selectedDayRaptorState.telemetry.lectureProgress?.[lec.id];
                      const progressPct = lec.isCompleted
                        ? 100
                        : liveProg?.progressPct ?? 0;
                      const thumbSrc = liveProg?.thumbnailKey
                        ? `/api/qbank/image?key=${encodeURIComponent(liveProg.thumbnailKey)}`
                        : liveProg?.thumbnailUrl || null;
                      const watchedText =
                        liveProg && liveProg.durationSec > 0
                          ? `${formatSecToMMSS(liveProg.currentSec)} / ${formatSecToMMSS(
                              liveProg.durationSec
                            )}`
                          : null;
                      const tierLabel = (
                        lec.isCustom
                          ? "CUSTOM"
                          : lec.priority_tier || (lec.is_backlog ? "BACKLOG" : "DAILY")
                      ).toUpperCase();
                      const timerMin = String(Math.floor(focusTimerSeconds / 60)).padStart(
                        2,
                        "0"
                      );
                      const timerSec = String(focusTimerSeconds % 60).padStart(2, "0");

                      return (
                        <div
                          key={`${activeDeckSlide.id}-${slideTickKey}`}
                          className="deck-active-card deck-pop overflow-hidden"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-12">
                            {/* Olive Left Visual Panel (Auto-Downloaded YouTube Study Thumbnail + Progress Bar) */}
                            <div className="md:col-span-5 v15-olive-panel bg-gradient-to-br from-[#2C3618] via-[#3A491E] to-[#4A5D23] p-6 text-white flex flex-col justify-between min-h-[235px] relative overflow-hidden">
                              {thumbSrc && (
                                <>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={thumbSrc}
                                    alt={lec.chapter}
                                    loading="lazy"
                                    className="absolute inset-0 w-full h-full object-cover opacity-55"
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/35" />
                                </>
                              )}
                              <div className="relative z-10 flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider shadow-sm ${
                                    lec.isCompleted
                                      ? "bg-[#4A5D23] border border-white/25"
                                      : "bg-[#CC1D24]"
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full bg-white ${
                                      lec.isCompleted ? "" : "animate-pulse"
                                    }`}
                                  />
                                  {lec.isCompleted
                                    ? "COMPLETED ✓"
                                    : liveProg && liveProg.progressPct > 0
                                    ? `LIVE · ${liveProg.progressPct}%`
                                    : "NEXT UP · 1.5x"}
                                </span>
                                <span className="v15-olive-muted text-xs font-medium">
                                  Lec {lec.lecture_no} · {tierLabel}
                                </span>
                              </div>

                              <div className="relative z-10 my-4">
                                <div className="v15-olive-kicker text-[11px] uppercase tracking-[0.14em] font-semibold mb-1.5">
                                  {lec.sub_subject}
                                </div>
                                <h1 className="font-editorial text-2xl font-semibold leading-snug text-white drop-shadow-sm">
                                  {lec.chapter}
                                </h1>
                              </div>

                              <div className="relative z-10 flex items-center justify-between gap-2 text-xs v15-olive-muted">
                                <span className="flex items-center gap-1.5 truncate">
                                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{lec.faculty}</span>
                                </span>
                                <span className="font-semibold text-white shrink-0 tabular-nums">
                                  {watchedText || lec.time || lec.effectiveStart}
                                </span>
                              </div>

                              {/* YouTube Red Progress Scrub Bar (Connected to Live Study Auto-Progress!) */}
                              <div className="absolute z-10 bottom-0 left-0 right-0 h-2 bg-white/25">
                                <div
                                  className="h-full bg-[#CC1D24] transition-all duration-300"
                                  style={{ width: `${Math.max(progressPct, lec.isCompleted ? 100 : 4)}%` }}
                                />
                              </div>
                            </div>

                            {/* Right Details & Deck Navigation */}
                            <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4 bg-white">
                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                  <span className="text-xs font-semibold text-[#4A5D23] bg-[#EEF1E6] px-2.5 py-1 rounded-md">
                                    {lec.is_backlog
                                      ? "Recorded 1.5x · Backlog Priority Sprint"
                                      : lec.isCustom
                                      ? "Custom Study Block · Self-Scheduled"
                                      : "Recorded 1.5x · Daily Batch"}
                                  </span>

                                  <div className="flex items-center gap-2">
                                    {liveProg && !lec.isCompleted && (
                                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#FDF2F2] text-[#CC1D24]">
                                        ● {liveProg.progressPct}% Watched
                                      </span>
                                    )}
                                    <span
                                      className={`text-xs font-semibold ${
                                        lec.isCompleted
                                          ? "text-[#4A5D23]"
                                          : isLocked
                                          ? "text-[#CC1D24]"
                                          : "text-[#5A5D54]"
                                      }`}
                                    >
                                      {lec.isCompleted
                                        ? "Completed ✓"
                                        : isLocked
                                        ? "Locked (Read-Only)"
                                        : "Pending Focus"}
                                    </span>
                                  </div>
                                </div>

                                <p className="text-sm text-[#3F4238] leading-relaxed">
                                  {lec.topic || lec.chapter}
                                </p>

                                {liveProg && liveProg.durationSec > 0 && (
                                  <div className="mt-3 p-2.5 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] space-y-1.5">
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                                      <span className="text-[#2C3618] tabular-nums">
                                        ⏱ Watched {formatSecToMMSS(liveProg.currentSec)} /{" "}
                                        {formatSecToMMSS(liveProg.durationSec)} ({progressPct}%)
                                      </span>
                                      {liveProg.videoUrl && (
                                        <a
                                          href={liveProg.videoUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="text-[#CC1D24] hover:underline font-bold"
                                        >
                                          Resume Video ↗
                                        </a>
                                      )}
                                    </div>
                                    <div className="w-full h-2 rounded-full bg-[#E6E4DC] overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-[#CC1D24] transition-all duration-300"
                                        style={{ width: `${Math.min(100, Math.max(progressPct, 2))}%` }}
                                      />
                                    </div>
                                  </div>
                                )}

                                {!isLocked && (
                                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#5A5D54]">
                                    <label className="inline-flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-[#4A5D23]" />
                                      <span>Slot:</span>
                                      <input
                                        type="time"
                                        value={lec.effectiveStart}
                                        onFocus={() => setEditingPaused(true)}
                                        onBlur={() => setEditingPaused(false)}
                                        onChange={(e) => handleTimeChange(lec, e.target.value)}
                                        className="px-2 py-0.5 rounded-md bg-[#FAF9F6] border border-[#E6E4DC] text-xs font-semibold text-[#18181B]"
                                      />
                                    </label>
                                    {liveProg?.title && (
                                      <span className="text-[11px] text-[#5A5D54] truncate max-w-[240px]">
                                        Auto-sync: {liveProg.title}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-3 pt-3 border-t border-[#F0EFEA]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleClassDone(lec)}
                                    className={`px-4 py-2 rounded-full text-white text-xs font-semibold flex items-center gap-2 shadow-sm active:scale-95 transition ${
                                      lec.isCompleted
                                        ? "bg-[#4A5D23] hover:bg-[#3B4B1B]"
                                        : "bg-[#CC1D24] hover:bg-[#A8141B]"
                                    }`}
                                  >
                                    {isLocked ? (
                                      <Lock className="w-3.5 h-3.5" />
                                    ) : (
                                      <CheckCircle2 className="w-4 h-4" />
                                    )}
                                    <span>
                                      {lec.isCompleted
                                        ? "Completed (Undo)"
                                        : "Mark Lecture Done"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFocusTimerRunning((r) => {
                                        const next = !r;
                                        notify(
                                          next
                                            ? "75m Recorded 1.5x Focus Session started"
                                            : "Focus Timer paused"
                                        );
                                        return next;
                                      });
                                    }}
                                    className="px-4 py-2 rounded-full bg-[#EEF1E6] hover:bg-[#DFE6CE] text-[#2C3618] text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition tabular-nums"
                                  >
                                    <Timer className="w-4 h-4 text-[#4A5D23]" />
                                    <span>
                                      {focusTimerRunning
                                        ? `${timerMin}:${timerSec} Running`
                                        : focusTimerSeconds < 75 * 60
                                        ? `Resume ${timerMin}:${timerSec}`
                                        : "Start 75m Block"}
                                    </span>
                                  </button>

                                  <label
                                    className={`px-3.5 py-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B] text-xs font-medium flex items-center gap-1.5 active:scale-95 transition ${
                                      isLocked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                                    }`}
                                  >
                                    <Camera className="w-3.5 h-3.5" />
                                    <span>
                                      {uploadingClassProofId === lec.id
                                        ? "Uploading..."
                                        : "Study Proof"}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      disabled={isLocked || uploadingClassProofId === lec.id}
                                      onChange={(e) => {
                                        void handleClassProofUpload(lec, e.target.files);
                                        e.target.value = "";
                                      }}
                                      className="hidden"
                                    />
                                  </label>

                                  {!isLocked && (
                                    <button
                                      type="button"
                                      onClick={() => void openQrProofModal(lec)}
                                      title="Scan QR with phone to capture live photo proof"
                                      className="px-3.5 py-2 rounded-full bg-[#EEF1E6] hover:bg-[#DFE6CE] border border-[#D4DFBE] text-[#2C3618] text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition"
                                    >
                                      <QrCode className="w-3.5 h-3.5 text-[#4A5D23]" />
                                      <span>QR Proof</span>
                                    </button>
                                  )}

                                  {!isLocked && (
                                    <button
                                      type="button"
                                      disabled={deletingSlideId === lec.id}
                                      onClick={() => void handleDeleteCustomSlide(lec)}
                                      title={lec.isCustom ? "Delete this custom slide" : "Remove this scheduled slide from Today's deck"}
                                      className="px-3.5 py-2 rounded-full bg-[#FDF2F2] hover:bg-[#FCE4E4] border border-[#F5C6C8] text-[#CC1D24] text-xs font-semibold flex items-center gap-1.5 active:scale-95 disabled:opacity-50 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>
                                        {deletingSlideId === lec.id ? "Deleting..." : "Delete Slide"}
                                      </span>
                                    </button>
                                  )}
                                </div>

                                {/* Deck Stepper Controls */}
                                <div className="flex items-center justify-between gap-2 text-xs text-[#5A5D54]">
                                  <span className="font-semibold text-[#2C3618]">
                                    Card {safeDeckIdx + 1} of {filteredDeckSlides.length} ·{" "}
                                    {autoSlideEnabled ? "Auto-Slide 10s ON" : "Auto-Slide Paused"}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setAutoSlideEnabled((v) => !v)}
                                      title={autoSlideEnabled ? "Pause Auto-Slide" : "Enable Auto-Slide"}
                                      className={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                                        autoSlideEnabled
                                          ? "bg-[#EEF1E6] text-[#4A5D23]"
                                          : "bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#5A5D54]"
                                      }`}
                                    >
                                      {autoSlideEnabled ? (
                                        <Pause className="w-3.5 h-3.5" />
                                      ) : (
                                        <Play className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => stepDeck(-1)}
                                      aria-label="Previous Card"
                                      className="w-7 h-7 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#18181B] transition"
                                    >
                                      <ChevronLeft className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => stepDeck(1)}
                                      aria-label="Next Card"
                                      className="w-7 h-7 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#18181B] transition"
                                    >
                                      <ChevronRight className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    /* Workout Discipline Card inside the same Stacked Deck Pattern */
                    <div
                      key={`workout-${selectedDate}-${slideTickKey}`}
                      className="deck-active-card deck-pop overflow-hidden"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12">
                        <div className="md:col-span-5 v15-olive-panel bg-gradient-to-br from-[#2C3618] via-[#3A491E] to-[#4A5D23] p-6 text-white flex flex-col justify-between min-h-[235px] relative overflow-hidden">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#CC1D24] text-white text-[10px] font-bold uppercase tracking-wider">
                              PHYSICAL DISCIPLINE
                            </span>
                            <span className="v15-olive-muted text-xs font-medium">
                              {selectedGoal?.activity_type ? "Logged ✓" : "Pending"}
                            </span>
                          </div>
                          <div className="my-4">
                            <div className="v15-olive-kicker text-[11px] uppercase tracking-[0.14em] font-semibold mb-1.5">
                              Daily Body &amp; Stamina Anchor
                            </div>
                            <h1 className="font-editorial text-2xl font-semibold leading-snug text-white">
                              {selectedGoal?.activity_type
                                ? `${selectedGoal.activity_type} · Completed`
                                : "Log Today's Run, Gym or Walk"}
                            </h1>
                          </div>
                          <div className="flex items-center justify-between text-xs v15-olive-muted">
                            <span className="flex items-center gap-1.5">
                              <Dumbbell className="w-3.5 h-3.5" /> Mission 100 Stamina
                            </span>
                            <span className="font-semibold text-white">
                              {selectedGoal?.duration_minutes
                                ? `${selectedGoal.duration_minutes} mins`
                                : "Backblaze B2 Proof"}
                            </span>
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/20">
                            <div
                              className="h-full bg-[#CC1D24] transition-all duration-300"
                              style={{ width: selectedGoal?.activity_type ? "100%" : "15%" }}
                            />
                          </div>
                        </div>

                        <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4 bg-white">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#4A5D23] bg-[#EEF1E6] px-2.5 py-1 rounded-md">
                                Physical Discipline Check-In
                              </span>
                              <span className="text-xs font-semibold text-[#5A5D54]">
                                {isLocked ? "Locked (Read-Only)" : "Today Active"}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              {(["Run", "Gym", "Walking"] as const).map((type) => (
                                <button
                                  key={type}
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => setDraftGoalType(type)}
                                  className={`py-2 px-3 rounded-xl border text-xs font-semibold transition ${
                                    draftGoalType === type
                                      ? "border-[#4A5D23] bg-[#EEF1E6] text-[#2C3618]"
                                      : "border-[#E6E4DC] bg-[#FAF9F6] text-[#3F4238] hover:border-[#4A5D23]"
                                  }`}
                                >
                                  {type}
                                </button>
                              ))}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                disabled={isLocked}
                                placeholder="Duration (mins)"
                                value={draftDuration}
                                onChange={(e) => setDraftDuration(e.target.value)}
                                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
                              />
                              <input
                                type="text"
                                disabled={isLocked}
                                placeholder="Distance / Sets"
                                value={draftDistance}
                                onChange={(e) => setDraftDistance(e.target.value)}
                                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-3 pt-3 border-t border-[#F0EFEA]">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={uploadingB2}
                                onClick={handleSaveGoal}
                                className="px-4 py-2 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                              >
                                <Check className="w-4 h-4" />
                                <span>{uploadingB2 ? "Uploading..." : "Save Workout"}</span>
                              </button>
                              <label className="cursor-pointer px-3.5 py-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B] text-xs font-medium flex items-center gap-1.5 transition">
                                <Upload className="w-3.5 h-3.5" />
                                <span>{selectedFile ? "Photo Ready ✓" : remotePhotoUrl ? "Replace Photo ✓" : "Attach Photo"}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={isLocked}
                                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                                  className="hidden"
                                />
                              </label>
                            </div>

                            <div className="flex items-center justify-between text-xs text-[#5A5D54]">
                              <span className="font-semibold text-[#2C3618]">
                                Card {safeDeckIdx + 1} of {filteredDeckSlides.length}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => stepDeck(-1)}
                                  aria-label="Previous Card"
                                  className="w-7 h-7 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#18181B]"
                                >
                                  <ChevronLeft className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => stepDeck(1)}
                                  aria-label="Next Card"
                                  className="w-7 h-7 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#18181B]"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* BOTTOM 2-COLUMN SPLIT (Exact User Layout v2!) */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-5xl items-start">
                {/* Bottom-Left (5 Cols): Daily Discipline Proofs */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="rounded-2xl bg-white/95 backdrop-blur-[2px] border border-[#E6E4DC] p-4 shadow-sm">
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
                  </div>
                </div>

                {/* Bottom-Right (7 Cols): Large Prominent Monthly Calendar Card */}
                <div className="lg:col-span-7">
                  <div className="rounded-2xl bg-white/95 backdrop-blur-[2px] border border-[#E6E4DC] p-5 sm:p-6 shadow-sm">
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (calMonth === 0) {
                              setCalYear((y) => y - 1);
                              setCalMonth(11);
                            } else {
                              setCalMonth((m) => m - 1);
                            }
                          }}
                          aria-label="Previous month"
                          className="w-8 h-8 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#3F4238] transition"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <h3 className="font-editorial text-xl font-semibold text-[#18181B]">
                          {MONTH_NAMES[calMonth]} {calYear}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            if (calMonth === 11) {
                              setCalYear((y) => y + 1);
                              setCalMonth(0);
                            } else {
                              setCalMonth((m) => m + 1);
                            }
                          }}
                          aria-label="Next month"
                          className="w-8 h-8 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] flex items-center justify-center text-[#3F4238] transition"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#EEF1E6] text-[#4A5D23]">
                        IST Today-Only Lock
                      </span>
                    </div>

                    <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-[#7B7E74] mb-2">
                      <div>M</div>
                      <div>T</div>
                      <div>W</div>
                      <div>T</div>
                      <div>F</div>
                      <div>S</div>
                      <div>S</div>
                    </div>

                    <div className="grid grid-cols-7 gap-2 text-center text-sm">
                      {Array.from({ length: startDow }).map((_, idx) => (
                        <div key={`pad-${idx}`} />
                      ))}
                      {Array.from({ length: daysInMonth }).map((_, idx) => {
                        const dayNum = idx + 1;
                        const iso = `${calYear}-${String(calMonth + 1).padStart(
                          2,
                          "0"
                        )}-${String(dayNum).padStart(2, "0")}`;
                        const isToday = iso === initialTodayIST;
                        const isSelected = iso === selectedDate;
                        const dayCls = getDayClasses(iso);
                        const hasSchedule = dayCls.length > 0;
                        const allDone =
                          hasSchedule && dayCls.every((c) => c.isCompleted);

                        let cellCls =
                          "relative h-10 rounded-xl flex items-center justify-center transition text-sm ";
                        if (isSelected && isToday) {
                          cellCls += "bg-[#4A5D23] text-white font-bold shadow-sm";
                        } else if (isSelected) {
                          cellCls += "bg-[#CC1D24] text-white font-bold shadow-sm";
                        } else if (isToday) {
                          cellCls +=
                            "bg-[#EEF1E6] text-[#2C3618] font-bold border border-[#4A5D23]";
                        } else if (hasSchedule) {
                          cellCls +=
                            "bg-[#FAF9F6] text-[#18181B] border border-[#E6E4DC] hover:bg-[#EEF1E6] cursor-pointer font-semibold";
                        } else {
                          cellCls +=
                            "text-[#A0A39A] hover:bg-[#F2F1EC] cursor-pointer";
                        }

                        return (
                          <button
                            key={iso}
                            type="button"
                            onClick={() => {
                              triggerYouTubeLoader();
                              goToDate(iso);
                              if (iso !== initialTodayIST) {
                                notify("Strict Today-Only IST Lock: Viewing read-only date");
                              }
                            }}
                            className={cellCls}
                          >
                            <span>{dayNum}</span>
                            {allDone && !isSelected && (
                              <span className="absolute bottom-1 w-1.5 h-1.5 rounded-full bg-[#4A5D23]" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F0EFEA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5D54]">
                      <div className="flex items-center gap-4">
                        <span className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#4A5D23]" />
                          Today (Active)
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#E6E4DC]" />
                          Locked (Past/Future)
                        </span>
                      </div>
                      {selectedDate !== initialTodayIST && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerYouTubeLoader();
                            goToDate(initialTodayIST);
                          }}
                          className="text-xs font-semibold text-[#4A5D23] hover:underline"
                        >
                          Return to Today →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            /* =============================================================== */
            /* SECONDARY SCREENS (Backlog, 2 PM Test, Revision, Tasks, Diary,  */
            /* RAPTOR-3 & DPP AI — All inside Unified Editorial Card Pattern!) */
            /* =============================================================== */
            <div className="yt-fade-up max-w-5xl">
              <div className="rounded-2xl bg-white/95 backdrop-blur-[2px] border border-[#E6E4DC] p-5 sm:p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E6E4DC]">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#4A5D23]">
                      {secondaryHeaderMeta.kicker}
                    </div>
                    <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#18181B] mt-0.5">
                      {secondaryHeaderMeta.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNavView("schedule")}
                    className="px-3.5 py-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-xs font-semibold text-[#18181B] flex items-center gap-1.5 transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Today&apos;s Deck</span>
                  </button>
                </div>

                {activeNav === "qbank" ? (
                  <QuestionBankStudio
                    chapters={allChapterOptions}
                    banksById={questionBanksById}
                    selectedDate={selectedDate}
                    isLocked={isLocked}
                    externalSubjectFilter={subjectFilter}
                    externalSearchQuery={searchQuery}
                    onSaveBank={handleSaveQuestionBank}
                    onNotify={notify}
                  />
                ) : activeNav === "player" ? (
                  <StudyPlayerStudio
                    todayLectures={todayPlayerLectures}
                    allLectures={allPlayerLectures}
                    banksById={questionBanksById}
                    timelinesById={timelinesById}
                    selectedDate={selectedDate}
                    isLocked={isLocked}
                    onSaveTimeline={handleSaveLectureTimeline}
                    onSaveBank={handleSaveQuestionBank}
                    onNotify={notify}
                  />
                ) : activeNav === "tasks" ? (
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
                ) : activeNav === "diary" ? (
                  <PrivateDiaryPanel
                    selectedDate={selectedDate}
                    dateStatus={dateStatus}
                    entry={diaryByDate[selectedDate]}
                    onShiftDate={(delta) => goToDate(shiftDateISO(selectedDate, delta))}
                    onSaveDiary={saveDiary}
                    onNotify={notify}
                  />
                ) : (
                  <SmartFocusHub
                    inlineView={
                      activeNav === "backlog"
                        ? "backlog"
                        : activeNav === "test2pm"
                        ? "test"
                        : activeNav === "revision"
                        ? "revision"
                        : "raptor"
                    }
                    externalSubjectFilter={subjectFilter}
                    externalSearchQuery={searchQuery}
                    onCloseInline={() => openNavView("schedule")}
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
                )}
              </div>
            </div>
          )}
        </main>
      </div>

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
      {qrModal?.open && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white border border-[#E6E4DC] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#2C3618] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider font-bold text-[#C5DF8C]">
                  Target Completed · Phone Proof QR
                </p>
                <h3 className="text-sm font-bold truncate mt-0.5">{qrModal.lectureTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 transition"
                aria-label="Close QR Modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 text-center space-y-4">
              {qrModal.received ? (
                <div className="py-4 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-[#EEF1E6] text-[#4A5D23] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <p className="text-base font-bold text-[#2C3618]">
                    Live Proof Uploaded ✓
                  </p>
                  <p className="text-xs text-[#5A5D54]">
                    Photo automatically saved to Today&apos;s Daily Proofs.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQrModal(null);
                      if (daySlides.length > 1) stepSlide(1);
                    }}
                    className="w-full py-2.5 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-bold transition"
                  >
                    Done · Next Slide →
                  </button>
                </div>
              ) : qrModal.loading ? (
                <div className="py-10 text-xs text-[#5A5D54]">Generating secure QR code...</div>
              ) : qrModal.error ? (
                <div className="rounded-2xl bg-[#FDF2F2] border border-[#F5C6C8] p-3 text-xs text-[#CC1D24]">
                  {qrModal.error}
                </div>
              ) : (
                <>
                  <div className="mx-auto w-56 h-56 rounded-2xl border-2 border-[#E6E4DC] bg-white p-2 flex items-center justify-center shadow-inner">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrModal.qrImageUrl}
                      alt="Scan with phone to capture live study proof"
                      className="w-full h-full object-contain rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#18181B]">
                      Scan with your phone camera to snap live proof
                    </p>
                    <p className="text-[11px] text-[#5A5D54]">
                      Photo auto-uploads to Daily Proofs · Listening live...
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void refreshNow()}
                      className="px-3.5 py-2 rounded-full bg-[#EEF1E6] hover:bg-[#DFE6CE] text-[#2C3618] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Check Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQrModal(null);
                        if (daySlides.length > 1) stepSlide(1);
                      }}
                      className="px-3.5 py-2 rounded-full bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#5A5D54] text-xs font-semibold transition"
                    >
                      Skip / Next Slide
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ProofGalleryModal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        goalsByDate={goalsByDate}
        mediaProofsByDate={mediaProofsByDate}
        preSignedUrls={signedUrlsByKey}
        initialDate={selectedDate}
        todayIST={initialTodayIST}
      />

      {tvPopupOpen && (
        <div className="fixed inset-0 z-[100] bg-[#0E110C] overflow-y-auto">
          <FireTvStudio onClose={() => setTvPopupOpen(false)} />
        </div>
      )}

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
          questionBankCount={totalQuestionBankCount}
          onShiftDate={(delta) => goToDate(shiftDateISO(selectedDate, delta))}
          onGoToday={() => goToDate(initialTodayIST)}
          onOpenQuestionBank={() => openNavView("qbank")}
          onOpenStudyPlayer={() => openNavView("player")}
          onOpenRevision={() => openNavView("revision")}
          onOpenDiary={() => openNavView("diary")}
          onOpenCalendar={() => setCalendarOpen(true)}
          onOpenFireTv={() => setTvPopupOpen(true)}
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
          className="fixed bottom-3 left-3 right-3 z-40 bg-white/95 backdrop-blur-md rounded-2xl border border-[#E6E4DC] shadow-lg p-1 grid grid-cols-5 gap-1"
        >
          {(
            [
              { key: "schedule", label: "Deck", icon: PlaySquare },
              { key: "backlog", label: "Backlog", icon: Layers },
              { key: "test2pm", label: "2 PM", icon: Target },
              { key: "tasks", label: "Tasks", icon: ClipboardList },
              { key: "raptor", label: "RAPTOR", icon: Cpu },
            ] as const
          ).map(({ key, label, icon: Icon }) => {
            const active = activeNav === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => openNavView(key)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-semibold transition active:scale-95 ${
                  active
                    ? "bg-[#EEF1E6] text-[#2C3618]"
                    : "text-[#5A5D54] hover:bg-[#F2F1EC]"
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? "text-[#4A5D23]" : ""}`} />
                <span>{label}</span>
              </button>
            );
          })}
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
