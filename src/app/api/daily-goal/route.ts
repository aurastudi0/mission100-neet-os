import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isDateClosedIST } from "@/lib/dateLock";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, scheduleDate, activityType, durationMinutes, distanceOrSets, note, photoB2Key } = body ?? {};

    if (!userId || !scheduleDate) {
      return NextResponse.json({ error: "Missing userId or scheduleDate" }, { status: 400 });
    }
    if (isDateClosedIST(scheduleDate)) {
      return NextResponse.json(
        { error: "DATE_CLOSED_IMMUTABLE: Past discipline data is permanently locked." },
        { status: 403 }
      );
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("daily_physical_goals")
      .upsert(
        {
          user_id: userId,
          schedule_date: scheduleDate,
          activity_type: activityType ?? null,
          duration_minutes: durationMinutes ?? null,
          distance_or_sets: distanceOrSets ?? null,
          note: note ?? null,
          photo_b2_key: photoB2Key ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,schedule_date" }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch (err) {
    console.error("Daily goal error:", err);
    return NextResponse.json({ error: "Server error saving daily goal" }, { status: 500 });
  }
}
