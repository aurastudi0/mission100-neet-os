import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTodayIST, getDateLockReasonIST } from "@/lib/dateLock";
import { SESSION_COOKIE_NAME, timingSafeEqualStr, verifySessionToken } from "@/lib/auth";
import {
  parseRaptorDayState,
  type RaptorDayState,
  type RaptorGateRecord,
} from "@/lib/raptorEngine";

export const dynamic = "force-dynamic";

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
  const expectedKey = process.env.RAPTOR_SYNC_KEY?.trim();
  if (providedKey && expectedKey && timingSafeEqualStr(providedKey, expectedKey)) {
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
    const todayIST = getTodayIST();
    const lectureId = `RAPTOR3-${todayIST}`;
    const supabase = getAdminSupabase();

    const { data, error } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter, updated_at")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", lectureId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    const state = parseRaptorDayState(
      data && typeof data.custom_chapter === "string" ? data.custom_chapter : null
    );

    return NextResponse.json({ ok: true, date: todayIST, state }, { headers });
  } catch (err) {
    console.error("Raptor telemetry GET error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500, headers });
  }
}

interface TelemetryPostBody {
  activeChapter?: string | null;
  activeVideoTitle?: string | null;
  studyMinutes?: number;
  driftMinutes?: number;
  shortsBlocked?: number;
  source?: "extension" | "webapp";
  gateResult?: {
    id?: string;
    chapter: string;
    topic?: string;
    correct: number;
    total: number;
    marks: number;
    maxMarks: number;
    accuracy: number;
    xpEarned: number;
    passed: boolean;
  };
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

    const body = (await req.json()) as TelemetryPostBody;
    const lectureId = `RAPTOR3-${todayIST}`;
    const supabase = getAdminSupabase();

    const { data: existingRow } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", lectureId)
      .maybeSingle();

    const prev = parseRaptorDayState(
      existingRow && typeof existingRow.custom_chapter === "string" ? existingRow.custom_chapter : null
    );

    const nowISO = new Date().toISOString();
    const nextState: RaptorDayState = {
      ...prev,
      clearedGateIds: [...prev.clearedGateIds],
      gates: [...prev.gates],
      telemetry: {
        activeChapter:
          typeof body.activeChapter === "string" && body.activeChapter.trim()
            ? body.activeChapter.trim().slice(0, 120)
            : prev.telemetry.activeChapter,
        activeVideoTitle:
          typeof body.activeVideoTitle === "string" && body.activeVideoTitle.trim()
            ? body.activeVideoTitle.trim().slice(0, 180)
            : prev.telemetry.activeVideoTitle,
        studyMinutes:
          typeof body.studyMinutes === "number" && Number.isFinite(body.studyMinutes)
            ? Math.max(prev.telemetry.studyMinutes, Math.round(body.studyMinutes))
            : prev.telemetry.studyMinutes,
        driftMinutes:
          typeof body.driftMinutes === "number" && Number.isFinite(body.driftMinutes)
            ? Math.max(prev.telemetry.driftMinutes, Math.round(body.driftMinutes))
            : prev.telemetry.driftMinutes,
        shortsBlocked:
          typeof body.shortsBlocked === "number" && Number.isFinite(body.shortsBlocked)
            ? Math.max(prev.telemetry.shortsBlocked, Math.round(body.shortsBlocked))
            : prev.telemetry.shortsBlocked,
        lastSyncedAt: nowISO,
        source: body.source === "extension" ? "extension" : prev.telemetry.source,
      },
      updatedAt: nowISO,
    };

    if (body.gateResult && typeof body.gateResult.chapter === "string") {
      const gr = body.gateResult;
      const gateId =
        typeof gr.id === "string" && gr.id.trim()
          ? gr.id.trim()
          : `ext-gate-${Date.now()}`;

      if (!nextState.gates.some((g) => g.id === gateId)) {
        const record: RaptorGateRecord = {
          id: gateId,
          chapter: gr.chapter.slice(0, 120),
          topic: (gr.topic || gr.chapter).slice(0, 140),
          correct: Math.max(0, Math.round(Number(gr.correct) || 0)),
          total: Math.max(1, Math.round(Number(gr.total) || 1)),
          marks: Math.round(Number(gr.marks) || 0),
          maxMarks: Math.max(4, Math.round(Number(gr.maxMarks) || 4)),
          accuracy: Math.min(100, Math.max(0, Math.round(Number(gr.accuracy) || 0))),
          xpEarned: Math.max(0, Math.round(Number(gr.xpEarned) || 0)),
          passed: Boolean(gr.passed),
          completedAt: nowISO,
        };
        nextState.gates = [...nextState.gates, record].slice(-24);
        nextState.xp += record.xpEarned;
        if (record.passed) {
          nextState.combo += 1;
          nextState.bestCombo = Math.max(nextState.bestCombo, nextState.combo);
          if (!nextState.clearedGateIds.includes(gateId)) {
            nextState.clearedGateIds.push(gateId);
          }
        } else {
          nextState.combo = 0;
        }
      }
    }

    const { error } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: lectureId,
        schedule_date: todayIST,
        custom_start_24: "08:00",
        is_completed: nextState.clearedGateIds.length > 0,
        is_custom_block: false,
        custom_sub_subject: "RAPTOR-3 Engine",
        custom_chapter: JSON.stringify(nextState),
        updated_at: nowISO,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    return NextResponse.json({ ok: true, date: todayIST, state: nextState }, { headers });
  } catch (err) {
    console.error("Raptor telemetry POST error:", err);
    return NextResponse.json({ error: "Server error saving telemetry" }, { status: 500, headers });
  }
}
