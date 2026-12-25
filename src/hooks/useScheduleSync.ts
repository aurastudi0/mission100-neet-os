"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export const OWNER_USER_ID = "mission100-owner";
const CACHE_KEY = "mission100_next_state_v13";

export interface ClassOverrideRecord {
  lecture_id: string;
  schedule_date: string;
  custom_start_24: string | null;
  is_completed: boolean;
  is_custom_block: boolean;
  custom_sub_subject: string | null;
  custom_chapter: string | null;
  updated_at?: string;
}

export interface DailyGoalRecord {
  schedule_date: string;
  activity_type: "Run" | "Gym" | "Walking" | null;
  duration_minutes: number | null;
  distance_or_sets: string | null;
  note: string | null;
  photo_b2_key: string | null;
  updated_at?: string;
}

export interface DailyConfessionRecord {
  schedule_date: string;
  mistake_tag: string;
  confession_text: string;
  next_day_rule: string | null;
  updated_at?: string;
}

export type ProofCategory = "Gym" | "Run" | "Walking" | "Study";

export interface MediaProofRecord {
  id: string;
  schedule_date: string;
  category: ProofCategory;
  caption: string | null;
  b2_key: string;
  mime_type: string;
  created_at?: string;
}

export type TaskItemType = "pdf" | "image" | "text";

export interface DailyDiaryRecord {
  schedule_date: string;
  mood_tag: string;
  title: string | null;
  body_text: string;
  updated_at?: string;
}

export interface DailyTaskRecord {
  id: string;
  schedule_date: string;
  item_type: TaskItemType;
  title: string;
  content_text: string | null;
  subject_tag: string;
  b2_key: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_done: boolean;
  created_at?: string;
  updated_at?: string;
}

export type SyncStatus = "syncing" | "synced" | "saving" | "offline" | "error";

interface SaveOverrideInput {
  lectureId: string;
  scheduleDate: string;
  customStart24?: string | null;
  isCompleted: boolean;
  isCustomBlock?: boolean;
  customSubSubject?: string | null;
  customChapter?: string | null;
}

interface SaveGoalInput {
  scheduleDate: string;
  activityType: "Run" | "Gym" | "Walking";
  durationMinutes: number | null;
  distanceOrSets: string;
  note: string;
  photoB2Key: string | null;
}

interface SaveConfessionInput {
  scheduleDate: string;
  mistakeTag: string;
  confessionText: string;
  nextDayRule: string;
}

interface UploadProofInput {
  dateISO: string;
  category: ProofCategory;
  file: File;
  caption?: string;
}

interface SaveDiaryInput {
  scheduleDate: string;
  moodTag: string;
  title: string;
  bodyText: string;
}

interface CreateTaskInput {
  dateISO: string;
  itemType: TaskItemType;
  title: string;
  contentText?: string;
  subjectTag?: string;
  file?: File | null;
}

function groupByDate<T extends { schedule_date: string }>(rows: T[]): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  for (const row of rows) {
    if (!map[row.schedule_date]) map[row.schedule_date] = [];
    map[row.schedule_date].push(row);
  }
  return map;
}

export function useScheduleSync(userId: string = OWNER_USER_ID) {
  const [overridesById, setOverridesById] = useState<Record<string, ClassOverrideRecord>>({});
  const [goalsByDate, setGoalsByDate] = useState<Record<string, DailyGoalRecord>>({});
  const [confessionsByDate, setConfessionsByDate] = useState<Record<string, DailyConfessionRecord>>({});
  const [mediaProofsByDate, setMediaProofsByDate] = useState<Record<string, MediaProofRecord[]>>({});
  const [tasksByDate, setTasksByDate] = useState<Record<string, DailyTaskRecord[]>>({});
  const [diaryByDate, setDiaryByDate] = useState<Record<string, DailyDiaryRecord>>({});
  const [signedUrlsByKey, setSignedUrlsByKey] = useState<Record<string, string>>({});
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("syncing");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const overridesRef = useRef<Record<string, ClassOverrideRecord>>(overridesById);
  const goalsRef = useRef<Record<string, DailyGoalRecord>>(goalsByDate);
  const confessionsRef = useRef<Record<string, DailyConfessionRecord>>(confessionsByDate);
  const diaryRef = useRef<Record<string, DailyDiaryRecord>>(diaryByDate);
  overridesRef.current = overridesById;
  goalsRef.current = goalsByDate;
  confessionsRef.current = confessionsByDate;
  diaryRef.current = diaryByDate;

  const clientIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `dev-${Math.random().toString(36).slice(2)}`
  );
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseBrowserClient>["channel"]> | null>(null);
  const activeFetchRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const raw =
        localStorage.getItem(CACHE_KEY) ||
        localStorage.getItem("mission100_next_state_v10") ||
        localStorage.getItem("mission100_next_state_v9") ||
        localStorage.getItem("mission100_next_state_v6");
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        overridesById?: Record<string, ClassOverrideRecord>;
        goalsByDate?: Record<string, DailyGoalRecord>;
        confessionsByDate?: Record<string, DailyConfessionRecord>;
        mediaProofsByDate?: Record<string, MediaProofRecord[]>;
        tasksByDate?: Record<string, DailyTaskRecord[]>;
        diaryByDate?: Record<string, DailyDiaryRecord>;
      };
      if (parsed.overridesById) setOverridesById(parsed.overridesById);
      if (parsed.goalsByDate) setGoalsByDate(parsed.goalsByDate);
      if (parsed.confessionsByDate) setConfessionsByDate(parsed.confessionsByDate);
      if (parsed.mediaProofsByDate) setMediaProofsByDate(parsed.mediaProofsByDate);
      if (parsed.tasksByDate) setTasksByDate(parsed.tasksByDate);
      if (parsed.diaryByDate) setDiaryByDate(parsed.diaryByDate);
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            overridesById,
            goalsByDate,
            confessionsByDate,
            mediaProofsByDate,
            tasksByDate,
            diaryByDate,
          })
        );
      } catch {
        // Ignore quota errors
      }
    }, 220);
    return () => clearTimeout(t);
  }, [overridesById, goalsByDate, confessionsByDate, mediaProofsByDate, tasksByDate, diaryByDate]);

  const fetchFromServer = useCallback(async (silent = false) => {
    if (activeFetchRef.current) activeFetchRef.current.abort();
    const controller = new AbortController();
    activeFetchRef.current = controller;

    if (!silent) setSyncStatus("syncing");
    try {
      const res = await fetch(
        `/api/schedule?userId=${encodeURIComponent(userId)}&t=${Date.now()}`,
        { method: "GET", cache: "no-store", signal: controller.signal }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        overrides?: ClassOverrideRecord[];
        goals?: DailyGoalRecord[];
        confessions?: DailyConfessionRecord[];
        mediaProofs?: MediaProofRecord[];
        dailyTasks?: DailyTaskRecord[];
        diaryEntries?: DailyDiaryRecord[];
        signedUrls?: Record<string, string>;
      };
      if (controller.signal.aborted) return;

      const nextOverrides: Record<string, ClassOverrideRecord> = {};
      for (const row of json.overrides ?? []) {
        nextOverrides[row.lecture_id] = row;
      }

      const nextGoals: Record<string, DailyGoalRecord> = {};
      for (const row of json.goals ?? []) {
        nextGoals[row.schedule_date] = row;
      }

      const nextConfessions: Record<string, DailyConfessionRecord> = {};
      for (const row of json.confessions ?? []) {
        nextConfessions[row.schedule_date] = row;
      }

      setOverridesById(nextOverrides);
      setGoalsByDate(nextGoals);
      setConfessionsByDate(nextConfessions);
      const nextDiary: Record<string, DailyDiaryRecord> = {};
      for (const row of json.diaryEntries ?? []) {
        nextDiary[row.schedule_date] = row;
      }

      setMediaProofsByDate(groupByDate(json.mediaProofs ?? []));
      setTasksByDate(groupByDate(json.dailyTasks ?? []));
      setDiaryByDate(nextDiary);
      if (json.signedUrls) {
        setSignedUrlsByKey((prev) => ({ ...prev, ...json.signedUrls }));
      }
      setSyncStatus("synced");
      setSyncError(null);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
      setSyncError((err as Error)?.message || "Sync failed");
    }
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    fetchFromServer(false);

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`mission100-sync-${userId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "state-changed" }, (msg) => {
        if (!mounted) return;
        const sender = (msg.payload as { sender?: string } | undefined)?.sender;
        if (sender && sender === clientIdRef.current) return;
        fetchFromServer(true);
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_class_overrides" },
        (payload) => {
          if (!mounted) return;
          const row = payload.new as Partial<ClassOverrideRecord> | undefined;
          if (!row?.lecture_id) {
            fetchFromServer(true);
            return;
          }
          setOverridesById((prev) => ({ ...prev, [row.lecture_id!]: row as ClassOverrideRecord }));
          setLastSyncedAt(new Date().toISOString());
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_physical_goals" },
        (payload) => {
          if (!mounted) return;
          const row = payload.new as Partial<DailyGoalRecord> | undefined;
          if (!row?.schedule_date) {
            fetchFromServer(true);
            return;
          }
          setGoalsByDate((prev) => ({ ...prev, [row.schedule_date!]: row as DailyGoalRecord }));
          setLastSyncedAt(new Date().toISOString());
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_confessions" },
        (payload) => {
          if (!mounted) return;
          const row = payload.new as Partial<DailyConfessionRecord> | undefined;
          if (!row?.schedule_date) {
            fetchFromServer(true);
            return;
          }
          setConfessionsByDate((prev) => ({
            ...prev,
            [row.schedule_date!]: row as DailyConfessionRecord,
          }));
          setLastSyncedAt(new Date().toISOString());
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_media_proofs" },
        () => {
          if (!mounted) return;
          fetchFromServer(true);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_tasks" },
        () => {
          if (!mounted) return;
          fetchFromServer(true);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_diary_entries" },
        (payload) => {
          if (!mounted) return;
          const row = payload.new as Partial<DailyDiaryRecord> | undefined;
          if (!row?.schedule_date) {
            fetchFromServer(true);
            return;
          }
          setDiaryByDate((prev) => ({
            ...prev,
            [row.schedule_date!]: row as DailyDiaryRecord,
          }));
          setLastSyncedAt(new Date().toISOString());
        }
      )
      .subscribe();

    channelRef.current = channel;

    const onVisibility = () => {
      if (document.visibilityState === "visible") fetchFromServer(true);
    };
    const onFocus = () => fetchFromServer(true);
    const onOnline = () => fetchFromServer(false);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      mounted = false;
      if (activeFetchRef.current) activeFetchRef.current.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [userId, fetchFromServer]);

  const broadcastChange = useCallback(() => {
    const ch = channelRef.current;
    if (!ch) return;
    ch.send({
      type: "broadcast",
      event: "state-changed",
      payload: { sender: clientIdRef.current, at: Date.now() },
    }).catch(() => {});
  }, []);

  const saveClassOverride = useCallback(
    async (input: SaveOverrideInput): Promise<{ ok: boolean; error?: string }> => {
      const rollbackPrev = overridesRef.current[input.lectureId];
      const optimistic: ClassOverrideRecord = {
        lecture_id: input.lectureId,
        schedule_date: input.scheduleDate,
        custom_start_24: input.customStart24 ?? null,
        is_completed: input.isCompleted,
        is_custom_block: Boolean(input.isCustomBlock),
        custom_sub_subject: input.customSubSubject ?? null,
        custom_chapter: input.customChapter ?? null,
        updated_at: new Date().toISOString(),
      };

      setOverridesById((prev) => ({ ...prev, [input.lectureId]: optimistic }));
      setSyncStatus("saving");

      try {
        const res = await fetch("/api/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ userId, ...input }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: ClassOverrideRecord; error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setOverridesById((prev) => ({ ...prev, [input.lectureId]: json.data! }));
        }
        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true };
      } catch (err) {
        setOverridesById((prev) => {
          const next = { ...prev };
          if (rollbackPrev) next[input.lectureId] = rollbackPrev;
          else delete next[input.lectureId];
          return next;
        });
        const message = (err as Error)?.message || "Failed to save change";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const saveDailyGoal = useCallback(
    async (input: SaveGoalInput): Promise<{ ok: boolean; error?: string }> => {
      const rollbackPrev = goalsRef.current[input.scheduleDate];
      const optimistic: DailyGoalRecord = {
        schedule_date: input.scheduleDate,
        activity_type: input.activityType,
        duration_minutes: input.durationMinutes,
        distance_or_sets: input.distanceOrSets || null,
        note: input.note || null,
        photo_b2_key: input.photoB2Key,
        updated_at: new Date().toISOString(),
      };

      setGoalsByDate((prev) => ({ ...prev, [input.scheduleDate]: optimistic }));
      setSyncStatus("saving");

      try {
        const res = await fetch("/api/daily-goal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ userId, ...input }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: DailyGoalRecord; error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setGoalsByDate((prev) => ({ ...prev, [input.scheduleDate]: json.data! }));
        }
        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true };
      } catch (err) {
        setGoalsByDate((prev) => {
          const next = { ...prev };
          if (rollbackPrev) next[input.scheduleDate] = rollbackPrev;
          else delete next[input.scheduleDate];
          return next;
        });
        const message = (err as Error)?.message || "Failed to save goal";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const saveConfession = useCallback(
    async (input: SaveConfessionInput): Promise<{ ok: boolean; error?: string }> => {
      const rollbackPrev = confessionsRef.current[input.scheduleDate];
      const optimistic: DailyConfessionRecord = {
        schedule_date: input.scheduleDate,
        mistake_tag: input.mistakeTag,
        confession_text: input.confessionText,
        next_day_rule: input.nextDayRule || null,
        updated_at: new Date().toISOString(),
      };

      setConfessionsByDate((prev) => ({ ...prev, [input.scheduleDate]: optimistic }));
      setSyncStatus("saving");

      try {
        const res = await fetch("/api/confession", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ userId, ...input }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: DailyConfessionRecord; error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setConfessionsByDate((prev) => ({ ...prev, [input.scheduleDate]: json.data! }));
        }
        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true };
      } catch (err) {
        setConfessionsByDate((prev) => {
          const next = { ...prev };
          if (rollbackPrev) next[input.scheduleDate] = rollbackPrev;
          else delete next[input.scheduleDate];
          return next;
        });
        const message = (err as Error)?.message || "Failed to save confession";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const uploadMediaProof = useCallback(
    async (input: UploadProofInput): Promise<{ ok: boolean; data?: MediaProofRecord; error?: string }> => {
      setSyncStatus("saving");
      try {
        const formData = new FormData();
        formData.append("file", input.file);
        formData.append("userId", userId);
        formData.append("dateISO", input.dateISO);
        formData.append("category", input.category);
        if (input.caption) formData.append("caption", input.caption);

        const res = await fetch("/api/media-proofs", {
          method: "POST",
          body: formData,
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: MediaProofRecord;
          signedUrl?: string | null;
          error?: string;
        };
        if (!res.ok || !json.data) throw new Error(json.error || `HTTP ${res.status}`);

        const created = json.data;
        if (json.signedUrl && created.b2_key) {
          setSignedUrlsByKey((prev) => ({ ...prev, [created.b2_key]: json.signedUrl! }));
        }
        setMediaProofsByDate((prev) => {
          const existing = prev[input.dateISO] ?? [];
          const filtered =
            input.category === "Study"
              ? existing
              : existing.filter((p) => p.category !== input.category);
          return { ...prev, [input.dateISO]: [...filtered, created] };
        });

        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true, data: created };
      } catch (err) {
        const message = (err as Error)?.message || "Failed to upload proof";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const deleteMediaProof = useCallback(
    async (id: string, dateISO: string): Promise<{ ok: boolean; error?: string }> => {
      setSyncStatus("saving");
      try {
        const res = await fetch(
          `/api/media-proofs?id=${encodeURIComponent(id)}&userId=${encodeURIComponent(userId)}&dateISO=${encodeURIComponent(dateISO)}`,
          { method: "DELETE" }
        );
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

        setMediaProofsByDate((prev) => ({
          ...prev,
          [dateISO]: (prev[dateISO] ?? []).filter((p) => p.id !== id),
        }));
        setSyncStatus("synced");
        setSyncError(null);
        broadcastChange();
        return { ok: true };
      } catch (err) {
        const message = (err as Error)?.message || "Failed to delete proof";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const createDailyTask = useCallback(
    async (input: CreateTaskInput): Promise<{ ok: boolean; data?: DailyTaskRecord; error?: string }> => {
      setSyncStatus("saving");
      try {
        let res: Response;
        if (input.itemType === "text") {
          res = await fetch("/api/daily-tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              dateISO: input.dateISO,
              title: input.title,
              contentText: input.contentText || "",
              subjectTag: input.subjectTag || "General",
            }),
          });
        } else {
          if (!input.file) throw new Error("Please select a file");
          const formData = new FormData();
          formData.append("userId", userId);
          formData.append("dateISO", input.dateISO);
          formData.append("itemType", input.itemType);
          formData.append("title", input.title);
          formData.append("contentText", input.contentText || "");
          formData.append("subjectTag", input.subjectTag || "General");
          formData.append("file", input.file);

          res = await fetch("/api/daily-tasks", {
            method: "POST",
            body: formData,
          });
        }

        const json = (await res.json().catch(() => ({}))) as {
          data?: DailyTaskRecord;
          signedUrl?: string | null;
          error?: string;
        };
        if (!res.ok || !json.data) throw new Error(json.error || `HTTP ${res.status}`);

        const created = json.data;
        if (json.signedUrl && created.b2_key) {
          setSignedUrlsByKey((prev) => ({ ...prev, [created.b2_key!]: json.signedUrl! }));
        }
        setTasksByDate((prev) => ({
          ...prev,
          [input.dateISO]: [created, ...(prev[input.dateISO] ?? [])],
        }));
        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true, data: created };
      } catch (err) {
        const message = (err as Error)?.message || "Failed to save task";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const toggleDailyTaskDone = useCallback(
    async (id: string, dateISO: string, isDone: boolean): Promise<{ ok: boolean; error?: string }> => {
      setTasksByDate((prev) => ({
        ...prev,
        [dateISO]: (prev[dateISO] ?? []).map((t) => (t.id === id ? { ...t, is_done: isDone } : t)),
      }));
      setSyncStatus("saving");
      try {
        const res = await fetch("/api/daily-tasks", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, userId, dateISO, isDone }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: DailyTaskRecord; error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        setSyncStatus("synced");
        setSyncError(null);
        broadcastChange();
        return { ok: true };
      } catch (err) {
        setTasksByDate((prev) => ({
          ...prev,
          [dateISO]: (prev[dateISO] ?? []).map((t) => (t.id === id ? { ...t, is_done: !isDone } : t)),
        }));
        const message = (err as Error)?.message || "Failed to update task";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const deleteDailyTask = useCallback(
    async (id: string, dateISO: string): Promise<{ ok: boolean; error?: string }> => {
      setSyncStatus("saving");
      try {
        const res = await fetch(
          `/api/daily-tasks?id=${encodeURIComponent(id)}&userId=${encodeURIComponent(userId)}&dateISO=${encodeURIComponent(dateISO)}`,
          { method: "DELETE" }
        );
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

        setTasksByDate((prev) => ({
          ...prev,
          [dateISO]: (prev[dateISO] ?? []).filter((t) => t.id !== id),
        }));
        setSyncStatus("synced");
        setSyncError(null);
        broadcastChange();
        return { ok: true };
      } catch (err) {
        const message = (err as Error)?.message || "Failed to delete task";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  const saveDiary = useCallback(
    async (input: SaveDiaryInput): Promise<{ ok: boolean; error?: string }> => {
      const rollbackPrev = diaryRef.current[input.scheduleDate];
      const optimistic: DailyDiaryRecord = {
        schedule_date: input.scheduleDate,
        mood_tag: input.moodTag,
        title: input.title || null,
        body_text: input.bodyText,
        updated_at: new Date().toISOString(),
      };
      setDiaryByDate((prev) => ({ ...prev, [input.scheduleDate]: optimistic }));
      setSyncStatus("saving");

      try {
        const res = await fetch("/api/diary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ userId, ...input }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: DailyDiaryRecord; error?: string };
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setDiaryByDate((prev) => ({ ...prev, [input.scheduleDate]: json.data! }));
        }
        setSyncStatus("synced");
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        broadcastChange();
        return { ok: true };
      } catch (err) {
        setDiaryByDate((prev) => {
          const next = { ...prev };
          if (rollbackPrev) next[input.scheduleDate] = rollbackPrev;
          else delete next[input.scheduleDate];
          return next;
        });
        const message = (err as Error)?.message || "Failed to save diary";
        setSyncStatus("error");
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [userId, broadcastChange]
  );

  return {
    overridesById,
    goalsByDate,
    confessionsByDate,
    mediaProofsByDate,
    tasksByDate,
    diaryByDate,
    signedUrlsByKey,
    syncStatus,
    syncError,
    lastSyncedAt,
    saveClassOverride,
    saveDailyGoal,
    saveConfession,
    uploadMediaProof,
    deleteMediaProof,
    createDailyTask,
    toggleDailyTaskDone,
    deleteDailyTask,
    saveDiary,
    refreshNow: () => fetchFromServer(false),
  };
}
