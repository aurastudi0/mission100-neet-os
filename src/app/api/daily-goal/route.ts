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

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      userId = "mission100-owner",
      scheduleDate,
      activityType,
      durationMinutes,
      distanceOrSets,
      note,
      photoB2Key,
    } = body ?? {};

    if (!scheduleDate) {
      return NextResponse.json({ error: "Missing scheduleDate" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(scheduleDate);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Past discipline data is permanently locked." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Cannot log workouts for future dates." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const parsedDuration =
      durationMinutes !== null && durationMinutes !== undefined && durationMinutes !== ""
        ? Number(durationMinutes)
        : null;

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("daily_physical_goals")
      .upsert(
        {
          user_id: userId,
          schedule_date: scheduleDate,
          activity_type: activityType ?? null,
          duration_minutes: Number.isFinite(parsedDuration) && parsedDuration! >= 1 ? parsedDuration : null,
          distance_or_sets: distanceOrSets || null,
          note: note || null,
          photo_b2_key: photoB2Key ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,schedule_date" }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json({ data }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Daily goal error:", err);
    return NextResponse.json({ error: "Server error saving daily goal" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
