import { NextRequest, NextResponse } from "next/server";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";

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

interface AutoTimelineRequest {
  audioBase64?: string;
  frameBase64?: string;
  mimeType?: string;
  chapter?: string;
  subject?: string;
  subtopics?: string[];
  currentSec?: number;
  alreadyCoveredSubtopics?: string[];
}

interface AiTopicDetectionResult {
  detectedSubtopic: string | null;
  topicFinished: boolean;
  confidence: number;
  summary: string;
}

function parseAiDetection(rawText: string, allowedSubtopics: string[]): AiTopicDetectionResult {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<AiTopicDetectionResult>;
    const rawSub =
      typeof parsed.detectedSubtopic === "string" ? parsed.detectedSubtopic.trim() : null;
    const matchedSub =
      rawSub && allowedSubtopics.length > 0
        ? allowedSubtopics.find((s) => s.toLowerCase() === rawSub.toLowerCase()) ??
          allowedSubtopics.find(
            (s) =>
              s.toLowerCase().includes(rawSub.toLowerCase()) ||
              rawSub.toLowerCase().includes(s.toLowerCase())
          ) ??
          rawSub.slice(0, 72)
        : rawSub
        ? rawSub.slice(0, 72)
        : null;

    return {
      detectedSubtopic: matchedSub,
      topicFinished: Boolean(parsed.topicFinished),
      confidence:
        typeof parsed.confidence === "number"
          ? Math.min(1, Math.max(0, parsed.confidence))
          : 0.5,
      summary: String(parsed.summary || "").trim().slice(0, 180),
    };
  } catch {
    return {
      detectedSubtopic: null,
      topicFinished: false,
      confidence: 0,
      summary: "",
    };
  }
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const body = (await req.json()) as AutoTimelineRequest;
    const chapter = String(body.chapter || "NEET Chapter").trim();
    const subject = String(body.subject || "NEET").trim();
    const subtopics = Array.isArray(body.subtopics)
      ? body.subtopics.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const alreadyCovered = Array.isArray(body.alreadyCoveredSubtopics)
      ? body.alreadyCoveredSubtopics.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
    const frameBase64 =
      typeof body.frameBase64 === "string"
        ? body.frameBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim()
        : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/webm";

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: true,
          mode: "fallback",
          detectedSubtopic: null,
          topicFinished: false,
          confidence: 0,
          summary: "GEMINI_API_KEY not configured on Render.",
        },
        { headers: cors }
      );
    }

    if ((!audioBase64 || audioBase64.length < 400) && (!frameBase64 || frameBase64.length < 400)) {
      return NextResponse.json(
        {
          ok: true,
          mode: "fallback",
          detectedSubtopic: null,
          topicFinished: false,
          confidence: 0,
          summary: "Waiting for live classroom audio clip.",
        },
        { headers: cors }
      );
    }

    const subtopicInstruction =
      subtopics.length > 0
        ? `Preferred Question Bank Sub-Topics: ${JSON.stringify(
            subtopics
          )}. Prefer returning an exact string from this list when the teacher is teaching it; if the teacher is explaining a clear NEET concept outside this list, return a crisp 3–6 word NCERT subtopic name.`
        : `No preset sub-topic list is provided. Return a crisp, specific 3–6 word NEET NCERT subtopic name for the exact concept the teacher is currently explaining (never generic words like "Introduction" or "Slide").`;

    const promptText = [
      `You are an expert NEET 2027 Indian coaching lecture audio analyzer (understands Bengali, Hinglish, Hindi, and English fluently).`,
      `Subject: ${subject}. Chapter: ${chapter}.`,
      subtopicInstruction,
      `Already recorded timeline sub-topics: ${JSON.stringify(alreadyCovered)}`,
      `Listen carefully to this short classroom audio clip. Identify the exact NEET sub-topic the teacher is explaining right now, and whether the teacher has finished explaining that sub-topic (or is transitioning to a new concept / numerical / question). If it is only silence, greetings, or non-academic chatter, return detectedSubtopic as null.`,
      `Return ONLY strict valid JSON with keys: {"detectedSubtopic": "<subtopic name or null>", "topicFinished": true|false, "confidence": 0.0-1.0, "summary": "<short 1-line summary>"}.`,
    ].join("\n");

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: promptText + "\nRead any heading written on the classroom board in the attached video frame AND listen to the audio clip to identify the exact NEET sub-topic." },
              ...(audioBase64.length >= 400
                ? [{ inline_data: { mime_type: mimeType, data: audioBase64 } }]
                : []),
              ...(frameBase64.length >= 400
                ? [{ inline_data: { mime_type: "image/jpeg", data: frameBase64 } }]
                : []),
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!geminiRes.ok) {
      return NextResponse.json(
        {
          ok: true,
          mode: "fallback",
          detectedSubtopic: null,
          topicFinished: false,
          confidence: 0,
          summary: `Gemini HTTP ${geminiRes.status}`,
        },
        { headers: cors }
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const result = parseAiDetection(rawText, subtopics);

    return NextResponse.json(
      {
        ok: true,
        mode: "gemini",
        ...result,
      },
      { headers: cors }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: true,
        mode: "fallback",
        detectedSubtopic: null,
        topicFinished: false,
        confidence: 0,
        summary: (err as Error).message || "Fallback active",
      },
      { headers: cors }
    );
  }
}
