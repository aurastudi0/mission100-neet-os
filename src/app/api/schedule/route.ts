import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDateLockReasonIST } from "@/lib/dateLock";
import { createWorkoutPhotoReadUrl } from "@/lib/b2";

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
    const [overridesRes, goalsRes, confessionsRes, mediaProofsRes, dailyTasksRes, diaryRes] = await Promise.all([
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
      supabase
        .from("daily_diary_entries")
        .select("*")
        .eq("user_id", userId)
        .order("schedule_date", { ascending: false }),
    ]);

    if (overridesRes.error) {
      return NextResponse.json({ error: overridesRes.error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (goalsRes.error) {
      return NextResponse.json({ error: goalsRes.error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const goals = goalsRes.data ?? [];
    const confessions = confessionsRes.error ? [] : (confessionsRes.data ?? []);
    const mediaProofs = mediaProofsRes.error ? [] : (mediaProofsRes.data ?? []);
    const dailyTasks = dailyTasksRes.error ? [] : (dailyTasksRes.data ?? []);
    const diaryEntries = diaryRes.error ? [] : (diaryRes.data ?? []);

    // SPEED ENGINE: Pre-sign all unique B2 keys locally on the server (pure HMAC-SHA256, 0 network hops)
    // Eliminates extra /api/workout-photo/view waterfall round-trips on the client!
    const uniqueKeys = new Set<string>();
    for (const g of goals) {
      if (typeof g.photo_b2_key === "string" && g.photo_b2_key) uniqueKeys.add(g.photo_b2_key);
    }
    for (const p of mediaProofs) {
      if (typeof p.b2_key === "string" && p.b2_key) uniqueKeys.add(p.b2_key);
    }
    for (const t of dailyTasks) {
      if (typeof t.b2_key === "string" && t.b2_key) uniqueKeys.add(t.b2_key);
    }

    const signedUrls: Record<string, string> = {};
    if (uniqueKeys.size > 0 && process.env.B2_BUCKET_NAME && process.env.B2_KEY_ID) {
      const entries = await Promise.all(
        Array.from(uniqueKeys).map(async (key) => {
          try {
            const url = await createWorkoutPhotoReadUrl(key);
            return [key, url] as const;
          } catch {
            return null;
          }
        })
      );
      for (const item of entries) {
        if (item) signedUrls[item[0]] = item[1];
      }
    }

    return NextResponse.json(
      {
        overrides: overridesRes.data ?? [],
        goals,
        confessions,
        mediaProofs,
        dailyTasks,
        diaryEntries,
        signedUrls,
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

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") || "mission100-owner";
    const lectureId = (searchParams.get("lectureId") || "").trim();
    const scheduleDate = (searchParams.get("scheduleDate") || "").trim();

    if (!lectureId || !scheduleDate) {
      return NextResponse.json(
        { error: "Missing lectureId or scheduleDate" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // Never allow deleting protected Question Bank, Timeline, or RAPTOR rows
    if (
      lectureId.startsWith("QBANK-") ||
      lectureId.startsWith("TIMELINE-") ||
      lectureId.startsWith("RAPTOR")
    ) {
      return NextResponse.json(
        { error: "Protected system row cannot be deleted here" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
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

    const isCustomParam = searchParams.get("isCustom");
    const supabase = getAdminSupabase();

    if (isCustomParam === "false") {
      // Soft-hide fixed daily scheduled slide for Today using existing user_class_overrides table (zero new SQL tables)
      const { error } = await supabase
        .from("user_class_overrides")
        .upsert(
          {
            user_id: userId,
            lecture_id: lectureId,
            schedule_date: scheduleDate,
            custom_start_24: null,
            is_completed: false,
            is_custom_block: false,
            custom_sub_subject: "__HIDDEN__",
            custom_chapter: "__HIDDEN_SLIDE__",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,lecture_id" }
        );
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
      }
      return NextResponse.json(
        { ok: true, deletedLectureId: lectureId, mode: "hidden_fixed" },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { error } = await supabase
      .from("user_class_overrides")
      .delete()
      .eq("user_id", userId)
      .eq("lecture_id", lectureId)
      .eq("is_custom_block", true);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { ok: true, deletedLectureId: lectureId, mode: "deleted_custom" },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Schedule DELETE error:", err);
    return NextResponse.json(
      { error: "Server error deleting slide" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
