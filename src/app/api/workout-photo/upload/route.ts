import { NextResponse } from "next/server";
import { uploadWorkoutPhotoDirect } from "@/lib/b2";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 6 * 1024 * 1024; // 6 MB

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const userId = String(formData.get("userId") || "mission100-owner");
    const dateISO = String(formData.get("dateISO") || "");

    if (!(file instanceof File) || !dateISO) {
      return NextResponse.json({ error: "Missing file or dateISO" }, { status: 400 });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Cannot upload photo for a past date." },
        { status: 403 }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Cannot upload photo for a future date." },
        { status: 403 }
      );
    }

    const mime = file.type && ALLOWED_MIMES.has(file.type) ? file.type : "image/jpeg";
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Image exceeds 6MB limit." }, { status: 413 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { objectKey } = await uploadWorkoutPhotoDirect({
      userId,
      dateISO,
      contentType: mime,
      body: buffer,
    });

    return NextResponse.json(
      { objectKey },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Direct B2 upload error:", err);
    const message = err instanceof Error ? err.message : "Failed to upload photo to Backblaze B2";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
