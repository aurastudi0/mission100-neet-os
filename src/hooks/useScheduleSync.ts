"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export const OWNER_USER_ID = "mission100-owner";
const CACHE_KEY = "mission100_next_state_v6";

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

export function useScheduleSync(userId: string = OWNER_USER_ID) {
  const [overridesById, setOverridesById] = useState<Record<string, ClassOverrideRecord>>({});
  const [goalsByDate, setGoalsByDate] = useState<Record<string, DailyGoalRecord>>({});
  const [confessionsByDate, setConfessionsByDate] = useState<Record<string, DailyConfessionRecord>>({});
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("syncing");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const overridesRef = useRef<Record<string, ClassOverrideRecord>>(overridesById);
  const goalsRef = useRef<Record<string, DailyGoalRecord>>(goalsByDate);
  const confessionsRef = useRef<Record<string, DailyConfessionRecord>>(confessionsByDate);
  overridesRef.current = overridesById;
  goalsRef.current = goalsByDate;
  confessionsRef.current = confessionsByDate;

  const clientIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `dev-${Math.random().toString(36).slice(2)}`
  );
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseBrowserClient>["channel"]> | null>(null);
  const activeFetchRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.overridesById) setOverridesById(parsed.overridesById);
      if (parsed.goalsByDate) setGoalsByDate(parsed.goalsByDate);
      if (parsed.confessionsByDate) setConfessionsByDate(parsed.confessionsByDate);
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ overridesById, goalsByDate, confessionsByDate })
        );
      } catch {
        // Ignore quota errors
      }
    }, 200);
    return () => clearTimeout(t);
  }, [overridesById, goalsByDate, confessionsByDate]);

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
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      if (controller.signal.aborted) return;

      const nextOverrides: Record<string, ClassOverrideRecord> = {};
      for (const row of (json.overrides ?? []) as ClassOverrideRecord[]) {
        nextOverrides[row.lecture_id] = row;
      }

      const nextGoals: Record<string, DailyGoalRecord> = {};
      for (const row of (json.goals ?? []) as DailyGoalRecord[]) {
        nextGoals[row.schedule_date] = row;
      }

      const nextConfessions: Record<string, DailyConfessionRecord> = {};
      for (const row of (json.confessions ?? []) as DailyConfessionRecord[]) {
        nextConfessions[row.schedule_date] = row;
      }

      setOverridesById(nextOverrides);
      setGoalsByDate(nextGoals);
      setConfessionsByDate(nextConfessions);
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
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setOverridesById((prev) => ({ ...prev, [input.lectureId]: json.data as ClassOverrideRecord }));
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
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setGoalsByDate((prev) => ({ ...prev, [input.scheduleDate]: json.data as DailyGoalRecord }));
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
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (json.data) {
          setConfessionsByDate((prev) => ({
            ...prev,
            [input.scheduleDate]: json.data as DailyConfessionRecord,
          }));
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

  return {
    overridesById,
    goalsByDate,
    confessionsByDate,
    syncStatus,
    syncError,
    lastSyncedAt,
    saveClassOverride,
    saveDailyGoal,
    saveConfession,
    refreshNow: () => fetchFromServer(false),
  };
}
