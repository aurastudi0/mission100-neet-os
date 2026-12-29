import { NextRequest, NextResponse } from "next/server";
import { createWorkoutPhotoReadUrl, uploadMediaAssetDirect } from "@/lib/b2";
import { getTodayIST } from "@/lib/dateLock";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin =
    origin &&
    (origin.startsWith("chrome-extension://") ||
      origin.startsWith("moz-extension://") ||
      origin === "https://hi.helloaura.in" ||
      origin.startsWith("http://localhost:"))
      ? origin
      : "https://hi.helloaura.in";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Raptor-Key",
    "Cache-Control": "private, max-age=1800",
  };
}

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (await verifySessionToken(cookieToken)) return true;

  const providedKey = req.headers.get("x-raptor-key")?.trim();
  if (!providedKey) return false;

  const customSyncKey = process.env.RAPTOR_SYNC_KEY?.trim();
  if (customSyncKey && timingSafeEqualStr(providedKey, customSyncKey)) return true;

  const ownerPassword = getExpectedCredentials().password;
  if (ownerPassword && timingSafeEqualStr(providedKey, ownerPassword)) return true;

  return false;
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req.headers.get("origin")),
  });
}

export async function GET(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const key = req.nextUrl.searchParams.get("key")?.trim() || "";
    if (!key || key.includes("..") || !key.startsWith("study/")) {
      return NextResponse.json({ error: "Invalid image key" }, { status: 400, headers: cors });
    }

    const signedUrl = await createWorkoutPhotoReadUrl(key);

    // Chrome Extension requests JSON signed URL so <img> loads directly from Backblaze B2 without cross-site cookie issues
    if (req.nextUrl.searchParams.get("format") === "json") {
      return NextResponse.json({ ok: true, signedUrl }, { headers: cors });
    }

    return NextResponse.redirect(signedUrl, 307);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to sign image URL" },
      { status: 500, headers: cors }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
