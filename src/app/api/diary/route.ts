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
    const body = (await req.json()) as {
      userId?: string;
      scheduleDate?: string;
      moodTag?: string;
      title?: string;
      bodyText?: string;
    };

    const userId = body.userId || "mission100-owner";
    const scheduleDate = body.scheduleDate || "";
    const moodTag = (body.moodTag || "Focused").trim().slice(0, 32);
    const title = (body.title || "").trim().slice(0, 140);
    const bodyText = (body.bodyText || "").trim().slice(0, 12000);

    if (!scheduleDate) {
      return NextResponse.json({ error: "Missing scheduleDate" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(scheduleDate);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Past diary entries are permanently read-only." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Future diary entries unlock on that day." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("daily_diary_entries")
      .upsert(
        {
          user_id: userId,
          schedule_date: scheduleDate,
          mood_tag: moodTag || "Focused",
          title: title || null,
          body_text: bodyText,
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
    console.error("Diary POST error:", err);
    return NextResponse.json({ error: "Server error saving diary entry" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
