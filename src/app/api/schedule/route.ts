import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isDateClosedIST } from "@/lib/dateLock";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "Missing userId" }, { status: 400 });

  const supabase = getAdminSupabase();
  const [overridesRes, goalsRes] = await Promise.all([
    supabase.from("user_class_overrides").select("*").eq("user_id", userId),
    supabase.from("daily_physical_goals").select("*").eq("user_id", userId),
  ]);

  if (overridesRes.error) return NextResponse.json({ error: overridesRes.error.message }, { status: 400 });
  if (goalsRes.error) return NextResponse.json({ error: goalsRes.error.message }, { status: 400 });

  return NextResponse.json({
    overrides: overridesRes.data ?? [],
    goals: goalsRes.data ?? [],
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      userId,
      lectureId,
      scheduleDate,
      customStart24,
      isCompleted,
      isCustomBlock,
      customSubSubject,
      customChapter,
    } = body ?? {};

    if (!userId || !lectureId || !scheduleDate) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (isDateClosedIST(scheduleDate)) {
      return NextResponse.json(
        { error: "DATE_CLOSED_IMMUTABLE: Cannot modify classes for a closed date." },
        { status: 403 }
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

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data });
  } catch (err) {
    console.error("Schedule override error:", err);
    return NextResponse.json({ error: "Server error updating schedule" }, { status: 500 });
  }
}
