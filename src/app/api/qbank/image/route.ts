import { NextRequest, NextResponse } from "next/server";
import { createWorkoutPhotoReadUrl, uploadMediaAssetDirect } from "@/lib/b2";
import { getTodayIST } from "@/lib/dateLock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export async function GET(req: NextRequest) {
  try {
    const key = req.nextUrl.searchParams.get("key")?.trim() || "";
    if (!key || key.includes("..") || !key.startsWith("study/")) {
      return NextResponse.json({ error: "Invalid image key" }, { status: 400 });
    }
    const signedUrl = await createWorkoutPhotoReadUrl(key);
    return NextResponse.redirect(signedUrl, 307);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to sign image URL" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const bankIdRaw = String(formData.get("bankId") || "qbank").trim();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing image file" }, { status: 400 });
    }

    const mime = file.type || "image/jpeg";
    if (!ALLOWED_MIMES.has(mime)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, or WebP images are supported" },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Image must be under 5MB" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const dateISO = getTodayIST();
    const { objectKey } = await uploadMediaAssetDirect({
      userId: "mission100-owner",
      dateISO,
      folder: "study",
      tag: `qb-${bankIdRaw}`,
      contentType: mime === "image/jpg" ? "image/jpeg" : mime,
      body: buffer,
    });

    const signedUrl = await createWorkoutPhotoReadUrl(objectKey);
    return NextResponse.json({ ok: true, objectKey, signedUrl });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Question image upload failed" },
      { status: 500 }
    );
  }
}
