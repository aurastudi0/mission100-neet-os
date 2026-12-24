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
      mistakeTag,
      confessionText,
      nextDayRule,
    } = body ?? {};

    if (!scheduleDate || !mistakeTag || !String(confessionText || "").trim()) {
      return NextResponse.json(
        { error: "Missing scheduleDate, mistakeTag, or confessionText" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const lockReason = getDateLockReasonIST(scheduleDate);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Past confessions are permanently locked." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Cannot log confessions for future dates." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("daily_confessions")
      .upsert(
        {
          user_id: userId,
          schedule_date: scheduleDate,
          mistake_tag: String(mistakeTag).slice(0, 60),
          confession_text: String(confessionText).trim().slice(0, 1000),
          next_day_rule: nextDayRule ? String(nextDayRule).trim().slice(0, 300) : null,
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
    console.error("Confession POST error:", err);
    return NextResponse.json(
      { error: "Server error saving confession" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
