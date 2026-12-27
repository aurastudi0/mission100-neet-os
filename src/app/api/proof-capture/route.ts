import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyProofQrToken } from "@/lib/proofQrToken";
import { createWorkoutPhotoReadUrl, uploadMediaAssetDirect } from "@/lib/b2";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 6 * 1024 * 1024;

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("t") || "";
  const verified = verifyProofQrToken(token);
  if (!verified) {
    return NextResponse.json(
      { ok: false, error: "QR link expired or invalid. Generate a fresh QR from your laptop." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  const lockReason = getDateLockReasonIST(verified.dateISO);
  if (lockReason !== null) {
    return NextResponse.json(
      { ok: false, error: "Strict Today-Only IST Lock: This date is closed." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      dateISO: verified.dateISO,
      caption: verified.caption,
      category: verified.category,
      expiresAt: verified.exp,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const token = String(formData.get("token") || "").trim();
    const file = formData.get("file");

    const verified = verifyProofQrToken(token);
    if (!verified) {
      return NextResponse.json(
        { error: "QR session expired or invalid. Please scan a fresh QR from your laptop." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const lockReason = getDateLockReasonIST(verified.dateISO);
    if (lockReason !== null) {
      return NextResponse.json(
        { error: "Strict Today-Only IST Lock: Only today's proof photos can be uploaded." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing captured photo file" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const mime = file.type && ALLOWED_MIMES.has(file.type) ? file.type : "image/jpeg";
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Image exceeds 6MB limit." }, { status: 413, headers: NO_STORE_HEADERS });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const userId = "mission100-owner";
    const { objectKey } = await uploadMediaAssetDirect({
      userId,
      dateISO: verified.dateISO,
      folder: verified.category === "Study" ? "study" : "workouts",
      tag: "qr-proof",
      contentType: mime,
      body: buffer,
    });

    const supabase = getAdminSupabase();
    if (verified.category !== "Study") {
      await supabase
        .from("daily_media_proofs")
        .delete()
        .eq("user_id", userId)
        .eq("schedule_date", verified.dateISO)
        .eq("category", verified.category);
    }

    const { data, error } = await supabase
      .from("daily_media_proofs")
      .insert({
        user_id: userId,
        schedule_date: verified.dateISO,
        category: verified.category,
        caption: verified.caption || "QR Live Study Proof",
        b2_key: objectKey,
        mime_type: mime,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const signedUrl = await createWorkoutPhotoReadUrl(objectKey).catch(() => null);
    return NextResponse.json({ ok: true, data, signedUrl }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("QR proof upload error:", err);
    const message = err instanceof Error ? err.message : "Failed to upload live proof";
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
