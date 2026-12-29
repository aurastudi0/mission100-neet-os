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

const BANK_ABBREVS: Array<[RegExp, string]> = [
  [/\bnlm\b/gi, "laws of motion newton"],
  [/\bwpe\b/gi, "work energy power"],
  [/\bgoc\b/gi, "general organic chemistry"],
  [/\bshm\b/gi, "oscillations simple harmonic"],
  [/\bktg\b/gi, "kinetic theory gases"],
  [/\bemi\b/gi, "electromagnetic induction"],
  [/\bemw\b/gi, "electromagnetic waves"],
  [/\bbf\b/gi, "body fluids circulation"],
  [/\biupac\b/gi, "iupac nomenclature organic"],
  [/\bthermo\b/gi, "thermodynamics thermal"],
];

const BANK_STOPWORDS = new Set([
  "and", "the", "for", "with", "from", "into", "class", "neet", "yakeen",
  "oneshot", "shot", "lecture", "chapter", "part", "basic", "concept",
  "concepts", "advance", "pyq", "pyqs", "dpp", "live", "free", "physics",
  "chemistry", "biology", "botany", "zoology", "organic", "inorganic", "physical",
]);

function normalizeBankText(raw: string): string {
  let s = raw.toLowerCase();
  for (const [rx, rep] of BANK_ABBREVS) s = s.replace(rx, ` ${rep} `);
  return s.replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ").trim();
}

function tokenizeBankText(raw: string): string[] {
  return Array.from(
    new Set(
      normalizeBankText(raw)
        .split(" ")
        .filter((w) => w.length >= 3 && !BANK_STOPWORDS.has(w) && !/^\d+$/.test(w))
    )
  );
}

function findMatchingBank(
  banks: ChapterQuestionBankPayload[],
  subject?: string,
  chapter?: string,
  videoTitle?: string
): ChapterQuestionBankPayload | null {
  if (subject && chapter) {
    const exactId = makeChapterBankId(subject, chapter);
    const exact = banks.find((b) => b.bankId === exactId && b.questions.length > 0);
    if (exact) return exact;
  }
  const rawHaystack = `${subject || ""} ${chapter || ""} ${videoTitle || ""}`;
  const hayTokens = tokenizeBankText(rawHaystack);
  const hayLow = normalizeBankText(rawHaystack);
  if (hayTokens.length === 0) return null;

  let best: ChapterQuestionBankPayload | null = null;
  let bestScore = 0;

  for (const bank of banks) {
    if (!bank.questions || bank.questions.length === 0) continue;
    const bankTokens = tokenizeBankText(bank.chapter);
    if (bankTokens.length === 0) continue;

    let matched = 0;
    let score = 0;
    for (const bt of bankTokens) {
      if (hayTokens.includes(bt)) {
        matched += 1;
        score += 3;
      } else if (bt.length >= 5 && hayTokens.some((ht) => ht.length >= 5 && (ht.startsWith(bt) || bt.startsWith(ht)))) {
        matched += 1;
        score += 2.2;
      }
    }

    if (matched === 0) continue;
    // Prevent single-word false overlap on 3+ word chapter names (e.g., "energy" matching "work energy power")
    if (bankTokens.length >= 3 && matched < 2) continue;

    if (bank.subject && hayLow.includes(bank.subject.split(" ")[0].toLowerCase())) {
      score += 1.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = bank;
    }
  }

  return bestScore >= 2.2 ? best : null;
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
    const requestedBankId = req.nextUrl.searchParams.get("bankId")?.trim() || "";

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
      const normTitleLookup = normalizeBankText(videoTitle);
      const timeline =
        timelines.find((t) => t.timelineId === timelineId) ??
        (timelineId.startsWith("TIMELINE-VED-") && normTitleLookup.length >= 8
          ? timelines.find(
              (t) =>
                t.sourceType === "vedstudy" &&
                t.videoTitle &&
                normalizeBankText(t.videoTitle) === normTitleLookup
            ) ?? null
          : null);
      const effectiveBankId = requestedBankId || timeline?.linkedBankId || "";
      const forcedBank = effectiveBankId
        ? banks.find((b) => b.bankId === effectiveBankId) ?? null
        : null;
      const matchingBank =
        forcedBank ??
        findMatchingBank(
          banks,
          timeline?.subject || subject,
          timeline?.chapter || chapter,
          timeline?.videoTitle || videoTitle
        );

      const availableBanks = banks
        .filter((b) => b.questions.length > 0)
        .map((b) => ({
          bankId: b.bankId,
          subject: b.subject,
          chapter: b.chapter,
          questionCount: b.questions.length,
        }))
        .sort((a, b) => a.chapter.localeCompare(b.chapter));

      return NextResponse.json(
        {
          ok: true,
          timeline,
          matchingBank,
          availableBanks,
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
  linkedBankId?: string;
  subject?: string;
  chapter?: string;
  durationSec?: number;
  replaceMarkers?: boolean;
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

    // Merge permanently unless explicit replaceMarkers=true (e.g. user deleted a stray timestamp)
    const mergedMap = new Map<string, TimelineMarker>();
    if (!body.replaceMarkers) {
      for (const oldM of existing?.markers ?? []) {
        mergedMap.set(`${Math.round(oldM.timeSec / 15)}:${oldM.subtopic.toLowerCase()}`, oldM);
      }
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
      linkedBankId:
        typeof body.linkedBankId === "string"
          ? body.linkedBankId.trim() || undefined
          : existing?.linkedBankId,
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
