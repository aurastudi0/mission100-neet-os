import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";
import { getTodayIST } from "@/lib/dateLock";
import {
  createMarkerId,
  parseLectureTimeline,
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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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

interface IncomingMarker {
  id?: string;
  timeSec: number;
  subtopic: string;
  source?: TimelineMarker["source"];
}

interface RenameBody {
  timelineId?: string;
  lectureId?: string;
  sourceType?: "youtube" | "vedstudy" | "offline";
  sourceUrl?: string;
  videoTitle?: string;
  subject?: string;
  chapter?: string;
  durationSec?: number;
  markers?: IncomingMarker[];
  subtopics?: string[];
}

function extractJsonArray(rawText: string): string[] | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map((x) => {
        if (typeof x === "string") return x.trim();
        if (x && typeof x === "object" && "subtopic" in x) {
          const v = (x as { subtopic?: unknown }).subtopic;
          return typeof v === "string" ? v.trim() : "";
        }
        return "";
      })
      .filter(Boolean);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const body = (await req.json()) as RenameBody;
    const markers = Array.isArray(body.markers) ? body.markers : [];
    if (markers.length === 0) {
      return NextResponse.json({ error: "No checkpoints to rename" }, { status: 400, headers: cors });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const videoTitle = String(body.videoTitle || body.chapter || "NEET Lecture").trim();
    const subject = String(body.subject || "Physics").trim();
    const chapter = String(body.chapter || videoTitle).trim();
    const bankSubtopics = Array.isArray(body.subtopics)
      ? body.subtopics.map((s) => String(s).trim()).filter(Boolean).slice(0, 40)
      : [];

    let newNames: string[] | null = null;

    if (apiKey) {
      const prompt = [
        `You are a NEET UG (Physics/Chemistry/Biology) lecture timeline organizer.`,
        `Lecture Title: "${videoTitle}"`,
        `Subject: ${subject} | Chapter: ${chapter}`,
        `There are exactly ${markers.length} chronological timestamps:`,
        markers
          .map((m, idx) => `${idx + 1}. ${Math.floor(m.timeSec / 60)}m${m.timeSec % 60}s — "${m.subtopic}"`)
          .join("\n"),
        bankSubtopics.length > 0
          ? `Preferred Question Bank subtopics to map onto (use these exact names where relevant in teaching order): ${JSON.stringify(
              bankSubtopics
            )}`
          : `Generate crisp, chronological 3–6 word NEET NCERT subtopic names for this lecture.`,
        `Return ONLY a valid JSON array of exactly ${markers.length} strings (one renamed subtopic per timestamp, in the same order). No markdown, no explanation.`,
      ].join("\n");

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.25, maxOutputTokens: 1024 },
          }),
        }
      );

      if (geminiRes.ok) {
        const gJson = (await geminiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText =
          gJson.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
        newNames = extractJsonArray(rawText);
      }
    }

    // Smart deterministic fallback if Gemini key is absent or output count is short
    const now = new Date().toISOString();
    const renamedMarkers: TimelineMarker[] = markers.map((m, idx) => {
      const aiLabel =
        newNames && newNames[idx] && newNames[idx].length >= 2
          ? newNames[idx].slice(0, 72)
          : bankSubtopics.length > 0
          ? bankSubtopics[idx % bankSubtopics.length]
          : `${chapter.split(/[:|]/)[0].trim().slice(0, 32)} · Part ${idx + 1}`;
      return {
        id: m.id || createMarkerId(),
        timeSec: Math.max(0, Math.round(Number(m.timeSec) || 0)),
        subtopic: aiLabel,
        source: "ai_audio",
        createdAt: now,
      };
    });

    const timelineId = String(body.timelineId || "").trim();
    if (timelineId.startsWith("TIMELINE-")) {
      const supabase = getAdminSupabase();
      const { data: existingRow } = await supabase
        .from("user_class_overrides")
        .select("custom_chapter")
        .eq("user_id", "mission100-owner")
        .eq("lecture_id", timelineId)
        .maybeSingle();

      const existing = parseLectureTimeline(existingRow?.custom_chapter);
      const payload: LectureTimelinePayload = {
        version: 1,
        timelineId,
        lectureId: body.lectureId || existing?.lectureId || timelineId.replace(/^TIMELINE-/, ""),
        subject,
        chapter,
        sourceType: body.sourceType || existing?.sourceType || "vedstudy",
        sourceUrl: body.sourceUrl || existing?.sourceUrl,
        videoTitle,
        durationSec:
          typeof body.durationSec === "number" && body.durationSec > 0
            ? Math.round(body.durationSec)
            : existing?.durationSec ?? 0,
        markers: renamedMarkers,
        updatedAt: now,
      };

      await supabase.from("user_class_overrides").upsert(
        {
          user_id: "mission100-owner",
          lecture_id: timelineId,
          schedule_date: getTodayIST(),
          custom_start_24: "08:00",
          is_completed: renamedMarkers.length > 0,
          is_custom_block: false,
          custom_sub_subject: subject,
          custom_chapter: JSON.stringify(payload),
          updated_at: now,
        },
        { onConflict: "user_id,lecture_id" }
      );
    }

    return NextResponse.json(
      { ok: true, usedAi: Boolean(newNames && newNames.length > 0), markers: renamedMarkers },
      { headers: cors }
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "AI rename failed" },
      { status: 500, headers: cors }
    );
  }
}
