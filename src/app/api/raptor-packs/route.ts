import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTodayIST, getDateLockReasonIST } from "@/lib/dateLock";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,24}$/;
const MAX_PACK_BYTES = 600_000;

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
    "Cache-Control": "no-store, no-cache, must-revalidate",
  };
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (await verifySessionToken(cookieToken)) return true;

  const providedKey = req.headers.get("x-raptor-key")?.trim();
  if (!providedKey) return false;

  const customSyncKey = process.env.RAPTOR_SYNC_KEY?.trim();
  if (customSyncKey && timingSafeEqualStr(providedKey, customSyncKey)) {
    return true;
  }

  const ownerPassword = getExpectedCredentials().password;
  if (ownerPassword && timingSafeEqualStr(providedKey, ownerPassword)) {
    return true;
  }

  return false;
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req.headers.get("origin")),
  });
}

export async function GET(req: NextRequest) {
  const headers = buildCorsHeaders(req.headers.get("origin"));
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const videoId = (req.nextUrl.searchParams.get("videoId") || "").trim();
    if (!VIDEO_ID_RE.test(videoId)) {
      return NextResponse.json({ error: "Invalid videoId" }, { status: 400, headers });
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter, updated_at")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", `RAPTORPACK-${videoId}`)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    if (!data || typeof data.custom_chapter !== "string") {
      return NextResponse.json({ ok: true, found: false, pack: null }, { headers });
    }

    const pack = JSON.parse(data.custom_chapter) as Record<string, unknown>;
    return NextResponse.json(
      { ok: true, found: true, pack, updatedAt: data.updated_at },
      { headers }
    );
  } catch (err) {
    console.error("Raptor packs GET error:", err);
    return NextResponse.json({ error: "Server error loading pack" }, { status: 500, headers });
  }
}

interface PackPostBody {
  videoId?: string;
  pack?: Record<string, unknown>;
}

export async function POST(req: NextRequest) {
  const headers = buildCorsHeaders(req.headers.get("origin"));
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const todayIST = getTodayIST();
    if (getDateLockReasonIST(todayIST) !== null) {
      return NextResponse.json({ error: "DATE_LOCKED" }, { status: 403, headers });
    }

    const body = (await req.json()) as PackPostBody;
    const videoId = String(body.videoId || "").trim();
    if (!VIDEO_ID_RE.test(videoId)) {
      return NextResponse.json({ error: "Invalid videoId" }, { status: 400, headers });
    }

    if (!body.pack || typeof body.pack !== "object" || !Array.isArray(body.pack.topics)) {
      return NextResponse.json({ error: "Invalid pack payload" }, { status: 400, headers });
    }

    const serialized = JSON.stringify(body.pack);
    if (serialized.length > MAX_PACK_BYTES) {
      return NextResponse.json({ error: "Pack exceeds 600KB limit" }, { status: 413, headers });
    }

    const nowISO = new Date().toISOString();
    const supabase = getAdminSupabase();
    const { error } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: `RAPTORPACK-${videoId}`,
        schedule_date: todayIST,
        custom_start_24: "08:00",
        is_completed: false,
        is_custom_block: false,
        custom_sub_subject: "RAPTOR-PACK",
        custom_chapter: serialized,
        updated_at: nowISO,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    return NextResponse.json({ ok: true, videoId, savedAt: nowISO }, { headers });
  } catch (err) {
    console.error("Raptor packs POST error:", err);
    return NextResponse.json({ error: "Server error saving pack" }, { status: 500, headers });
  }
}
