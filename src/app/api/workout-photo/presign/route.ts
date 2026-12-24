import { NextResponse } from "next/server";
import { createWorkoutPhotoUploadUrl } from "@/lib/b2";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, dateISO, contentType, fileSize } = body ?? {};

    if (!userId || !dateISO || !contentType) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason === "past") {
      return NextResponse.json(
        { error: "DATE_CLOSED_PAST: Cannot upload workout photo for a past date." },
        { status: 403 }
      );
    }
    if (lockReason === "future") {
      return NextResponse.json(
        { error: "DATE_LOCKED_FUTURE: Cannot upload workout photo for a future date." },
        { status: 403 }
      );
    }
    if (!ALLOWED_MIMES.has(contentType)) {
      return NextResponse.json({ error: "Only JPEG, PNG, and WebP images are allowed." }, { status: 415 });
    }
    if (typeof fileSize === "number" && fileSize > MAX_BYTES) {
      return NextResponse.json({ error: "Image exceeds 5MB limit." }, { status: 413 });
    }

    const { uploadUrl, objectKey } = await createWorkoutPhotoUploadUrl({
      userId,
      dateISO,
      contentType,
    });

    return NextResponse.json({ uploadUrl, objectKey }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("B2 presign error:", err);
    return NextResponse.json({ error: "Failed to generate Backblaze B2 upload URL" }, { status: 500 });
  }
}
