"use client";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export interface DailyGoalRecord {
  schedule_date: string;
  activity_type: "Run" | "Gym" | "Walking" | null;
  duration_minutes: number | null;
  distance_or_sets: string | null;
  note: string | null;
  photo_b2_key: string | null;
}

/**
 * Memory-leak-safe Supabase sync hook:
 * 1. Uses AbortController to cancel in-flight fetch on unmount/user change.
 * 2. Explicitly removes Supabase realtime channel in cleanup function.
 */
export function useScheduleSync(userId: string | null) {
  const [goalsByDate, setGoalsByDate] = useState<Record<string, DailyGoalRecord>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const supabase = getSupabaseBrowserClient();
    let mounted = true;

    async function fetchGoals() {
      setLoading(true);
      const { data, error } = await supabase
        .from("daily_physical_goals")
        .select("*")
        .eq("user_id", userId)
        .abortSignal(controller.signal);

      if (!mounted || controller.signal.aborted) return;
      if (!error && data) {
        const map: Record<string, DailyGoalRecord> = {};
        for (const row of data) map[row.schedule_date] = row;
        setGoalsByDate(map);
      }
      setLoading(false);
    }

    fetchGoals();

    const channel = supabase
      .channel(`goals-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_physical_goals", filter: `user_id=eq.${userId}` },
        (payload: { new: DailyGoalRecord }) => {
          if (!mounted || !payload.new?.schedule_date) return;
          setGoalsByDate((prev) => ({
            ...prev,
            [payload.new.schedule_date]: payload.new,
          }));
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      controller.abort();
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return { goalsByDate, setGoalsByDate, loading };
}
