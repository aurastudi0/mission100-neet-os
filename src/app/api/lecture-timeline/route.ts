import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTodayIST } from "@/lib/dateLock";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";
import {
  createMarkerId,
  makeChapterBankId,
  parseChapterBank,
  parseLectureTimeline,
  type ChapterQuestionBankPayload,
  type LectureTimelinePayload,
  type TimelineMarker,
} from "@/lib/questionBank";

export const runtime = "nodejs";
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
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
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

function findMatchingBank(
  banks: ChapterQuestionBankPayload[],
  subject?: string,
  chapter?: string,
  videoTitle?: string
): ChapterQuestionBankPayload | null {
  if (subject && chapter) {
    const exactId = makeChapterBankId(subject, chapter);
    const exact = banks.find((b) => b.bankId === exactId);
    if (exact) return exact;
  }
  const haystack = `${subject || ""} ${chapter || ""} ${videoTitle || ""}`.toLowerCase();
  if (!haystack.trim()) return null;

  let best: ChapterQuestionBankPayload | null = null;
  let bestScore = 0;

  for (const bank of banks) {
    const words = bank.chapter
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    let score = 0;
    for (const w of words) {
      if (haystack.includes(w)) score += 2;
    }
    if (bank.subject && haystack.includes(bank.subject.toLowerCase())) {
      score += 1;
    }
    if (score > bestScore && bank.questions.length > 0) {
      bestScore = score;
      best = bank;
    }
  }

  return bestScore >= 2 ? best : null;
}

export async function GET(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const timelineId = req.nextUrl.searchParams.get("id")?.trim() || "";
    const subject = req.nextUrl.searchParams.get("subject")?.trim() || "";
    const chapter = req.nextUrl.searchParams.get("chapter")?.trim() || "";
    const videoTitle = req.nextUrl.searchParams.get("title")?.trim() || "";

    const supabase = getAdminSupabase();
    const { data: rows, error } = await supabase
      .from("user_class_overrides")
      .select("lecture_id, custom_chapter, updated_at")
      .eq("user_id", "mission100-owner");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500, headers: cors });
    }

    const banks: ChapterQuestionBankPayload[] = [];
    const timelines: LectureTimelinePayload[] = [];

    for (const row of rows ?? []) {
      const lid = String(row.lecture_id || "");
      if (lid.startsWith("QBANK-")) {
        const b = parseChapterBank(row.custom_chapter);
        if (b) banks.push(b);
      } else if (lid.startsWith("TIMELINE-")) {
        const t = parseLectureTimeline(row.custom_chapter);
        if (t) timelines.push(t);
      }
    }

    if (timelineId) {
      const timeline = timelines.find((t) => t.timelineId === timelineId) ?? null;
      const matchingBank = findMatchingBank(
        banks,
        timeline?.subject || subject,
        timeline?.chapter || chapter,
        timeline?.videoTitle || videoTitle
      );

      return NextResponse.json(
        {
          ok: true,
          timeline,
          matchingBank,
        },
        { headers: cors }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        timelinesCount: timelines.length,
        banksCount: banks.length,
        timelines,
        banks: banks.map((b) => ({
          bankId: b.bankId,
          subject: b.subject,
          chapter: b.chapter,
          questionCount: b.questions.length,
          subtopics: Array.from(new Set(b.questions.map((q) => q.subtopic))),
        })),
      },
      { headers: cors }
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to fetch permanent timeline" },
      { status: 500, headers: cors }
    );
  }
}

interface PostTimelineBody {
  timelineId?: string;
  lectureId?: string;
  sourceType?: "youtube" | "vedstudy" | "offline";
  sourceUrl?: string;
  videoTitle?: string;
  subject?: string;
  chapter?: string;
  durationSec?: number;
  markers?: Array<{
    id?: string;
    timeSec?: number;
    subtopic?: string;
    source?: TimelineMarker["source"];
    summary?: string;
  }>;
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const body = (await req.json()) as PostTimelineBody;
    const rawTimelineId = String(body.timelineId || "").trim();
    const lectureId = String(body.lectureId || "").trim();

    const timelineId = rawTimelineId.startsWith("TIMELINE-")
      ? rawTimelineId
      : lectureId
      ? `TIMELINE-${lectureId}`
      : "";

    if (!timelineId) {
      return NextResponse.json(
        { error: "Missing timelineId or lectureId" },
        { status: 400, headers: cors }
      );
    }

    const supabase = getAdminSupabase();
    const { data: existingRow } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", timelineId)
      .maybeSingle();

    const existing = parseLectureTimeline(existingRow?.custom_chapter);
    const now = new Date().toISOString();

    const incomingMarkers: TimelineMarker[] = Array.isArray(body.markers)
      ? body.markers
          .map((m): TimelineMarker | null => {
            const subtopic = String(m.subtopic || "").trim();
            const timeSec = Number(m.timeSec);
            if (!subtopic || !Number.isFinite(timeSec) || timeSec < 0) return null;
            const src: TimelineMarker["source"] =
              m.source === "youtube_chapters" ||
              m.source === "ai_audio" ||
              m.source === "auto_split" ||
              m.source === "manual"
                ? m.source
                : "auto_split";
            return {
              id: m.id || createMarkerId(),
              timeSec: Math.round(timeSec),
              subtopic,
              source: src,
              summary: typeof m.summary === "string" ? m.summary.slice(0, 180) : undefined,
              createdAt: now,
            };
          })
          .filter((x): x is TimelineMarker => x !== null)
      : [];

    // Merge permanently: never delete previously saved markers unless exact timestamp/subtopic matches
    const mergedMap = new Map<string, TimelineMarker>();
    for (const oldM of existing?.markers ?? []) {
      mergedMap.set(`${Math.round(oldM.timeSec / 15)}:${oldM.subtopic.toLowerCase()}`, oldM);
    }
    for (const newM of incomingMarkers) {
      mergedMap.set(`${Math.round(newM.timeSec / 15)}:${newM.subtopic.toLowerCase()}`, newM);
    }

    const mergedMarkers = Array.from(mergedMap.values()).sort((a, b) => a.timeSec - b.timeSec);

    const payload: LectureTimelinePayload = {
      version: 1,
      timelineId,
      lectureId: lectureId || existing?.lectureId || timelineId.replace(/^TIMELINE-/, ""),
      subject: String(body.subject || existing?.subject || "General").trim(),
      chapter: String(body.chapter || existing?.chapter || "General").trim(),
      sourceType: body.sourceType || existing?.sourceType || "offline",
      sourceUrl: body.sourceUrl || existing?.sourceUrl,
      videoTitle: body.videoTitle || existing?.videoTitle,
      durationSec:
        typeof body.durationSec === "number" && body.durationSec > 0
          ? Math.round(body.durationSec)
          : existing?.durationSec ?? 0,
      markers: mergedMarkers,
      updatedAt: now,
    };

    const { error: upsertErr } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: timelineId,
        schedule_date: getTodayIST(),
        custom_start_24: "08:00",
        is_completed: mergedMarkers.length > 0,
        is_custom_block: false,
        custom_sub_subject: payload.subject,
        custom_chapter: JSON.stringify(payload),
        updated_at: now,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500, headers: cors });
    }

    return NextResponse.json({ ok: true, timeline: payload }, { headers: cors });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to save permanent timeline" },
      { status: 500, headers: cors }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const purgeBloat = req.nextUrl.searchParams.get("purgeRaptorBloat") === "1";
    if (!purgeBloat) {
      return NextResponse.json(
        { error: "Permanent timelines and question banks are protected from deletion." },
        { status: 400, headers: cors }
      );
    }

    const supabase = getAdminSupabase();
    // Strictly delete ONLY old unnecessary RAPTOR-DAY-* telemetry logs.
    // NEVER touches QBANK-*, TIMELINE-*, or lecture completion rows.
    const { data: deletedRows, error } = await supabase
      .from("user_class_overrides")
      .delete()
      .eq("user_id", "mission100-owner")
      .like("lecture_id", "RAPTOR-DAY-%")
      .select("lecture_id");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500, headers: cors });
    }

    return NextResponse.json(
      {
        ok: true,
        deletedCount: deletedRows?.length ?? 0,
        message: "Old RAPTOR telemetry bloat cleared. Question Banks & Timelines are 100% safe.",
      },
      { headers: cors }
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Cleanup failed" },
      { status: 500, headers: cors }
    );
  }
}
