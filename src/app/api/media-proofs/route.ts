import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createWorkoutPhotoReadUrl, uploadMediaAssetDirect } from "@/lib/b2";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const ALLOWED_CATEGORIES = new Set(["Gym", "Run", "Walking", "Study"]);
const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 6 * 1024 * 1024; // 6 MB

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const userId = String(formData.get("userId") || "mission100-owner");
    const dateISO = String(formData.get("dateISO") || "");
    const category = String(formData.get("category") || "Study");
    const caption = String(formData.get("caption") || "").trim().slice(0, 160);

    if (!(file instanceof File) || !dateISO) {
      return NextResponse.json({ error: "Missing file or dateISO" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return NextResponse.json({ error: "Invalid proof category" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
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

    const mime = file.type && ALLOWED_MIMES.has(file.type) ? file.type : "image/jpeg";
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Image exceeds 6MB limit." }, { status: 413, headers: NO_STORE_HEADERS });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { objectKey } = await uploadMediaAssetDirect({
      userId,
      dateISO,
      folder: category === "Study" ? "study" : "workouts",
      tag: category.toLowerCase(),
      contentType: mime,
      body: buffer,
    });

    const supabase = getAdminSupabase();

    // For the 3 fixed fitness slots (Gym, Run, Walking), replace existing slot image for today cleanly
    if (category !== "Study") {
      await supabase
        .from("daily_media_proofs")
        .delete()
        .eq("user_id", userId)
        .eq("schedule_date", dateISO)
        .eq("category", category);
    }

    const { data, error } = await supabase
      .from("daily_media_proofs")
      .insert({
        user_id: userId,
        schedule_date: dateISO,
        category,
        caption: caption || null,
        b2_key: objectKey,
        mime_type: mime,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const signedUrl = await createWorkoutPhotoReadUrl(objectKey).catch(() => null);
    return NextResponse.json({ data, signedUrl }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Media proof POST error:", err);
    const message = err instanceof Error ? err.message : "Failed to upload proof photo";
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const userId = searchParams.get("userId") || "mission100-owner";
    const dateISO = searchParams.get("dateISO") || "";

    if (!id || !dateISO) {
      return NextResponse.json({ error: "Missing id or dateISO" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason !== "today") {
      return NextResponse.json(
        { error: "DATE_LOCKED: Only today's proof photos can be modified." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = getAdminSupabase();
    const { error } = await supabase
      .from("daily_media_proofs")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("schedule_date", dateISO);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ deletedId: id }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Media proof DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete proof photo" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
