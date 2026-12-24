import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") || "mission100-owner";

    const supabase = getAdminSupabase();
    const [overridesRes, goalsRes, confessionsRes, mediaProofsRes, dailyTasksRes] = await Promise.all([
      supabase
        .from("user_class_overrides")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: true }),
      supabase
        .from("daily_physical_goals")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: true }),
      supabase
        .from("daily_confessions")
        .select("*")
        .eq("user_id", userId)
        .order("schedule_date", { ascending: false }),
      supabase
        .from("daily_media_proofs")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      supabase
        .from("daily_tasks")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    if (overridesRes.error) {
      return NextResponse.json({ error: overridesRes.error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (goalsRes.error) {
      return NextResponse.json({ error: goalsRes.error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Graceful fallbacks if user hasn't run optional v6/v9 SQL migrations yet
    const confessions = confessionsRes.error ? [] : (confessionsRes.data ?? []);
    const mediaProofs = mediaProofsRes.error ? [] : (mediaProofsRes.data ?? []);
    const dailyTasks = dailyTasksRes.error ? [] : (dailyTasksRes.data ?? []);

    return NextResponse.json(
      {
        overrides: overridesRes.data ?? [],
        goals: goalsRes.data ?? [],
        confessions,
        mediaProofs,
        dailyTasks,
        serverTime: new Date().toISOString(),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Schedule GET error:", err);
    return NextResponse.json({ error: "Server error loading schedule" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      userId = "mission100-owner",
      lectureId,
      scheduleDate,
      customStart24,
      isCompleted,
      isCustomBlock,
      customSubSubject,
      customChapter,
    } = body ?? {};

    if (!lectureId || !scheduleDate) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(scheduleDate);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Past dates are permanently locked." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Future dates cannot be edited before they arrive." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("user_class_overrides")
      .upsert(
        {
          user_id: userId,
          lecture_id: lectureId,
          schedule_date: scheduleDate,
          custom_start_24: customStart24 ?? null,
          is_completed: Boolean(isCompleted),
          is_custom_block: Boolean(isCustomBlock),
          custom_sub_subject: customSubSubject ?? null,
          custom_chapter: customChapter ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,lecture_id" }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json({ data }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Schedule override error:", err);
    return NextResponse.json({ error: "Server error updating schedule" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
