import { NextRequest, NextResponse } from "next/server";
import { callGeminiGenerateContent } from "@/lib/geminiClient";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";
import { rankSubtopicsLocally } from "@/lib/topicMatcher";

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

interface QuizMatchRequest {
  timestampLabel?: string;
  subject?: string;
  chapter?: string;
  availableSubtopics?: string[];
}

interface GeminiMatchResponse {
  matchedSubtopics?: unknown;
  targetKeywords?: unknown;
  excludeKeywords?: unknown;
  refinedLabel?: unknown;
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const body = (await req.json()) as QuizMatchRequest;
    const timestampLabel = String(body.timestampLabel || "").trim();
    const subject = String(body.subject || "NEET").trim();
    const chapter = String(body.chapter || "NEET Chapter").trim();
    const availableSubtopics = Array.isArray(body.availableSubtopics)
      ? Array.from(
          new Set(body.availableSubtopics.map((s) => String(s || "").trim()).filter(Boolean))
        ).slice(0, 120)
      : [];

    if (!timestampLabel || availableSubtopics.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          mode: "local",
          matchedSubtopics: [],
          targetKeywords: [],
          excludeKeywords: [],
          refinedLabel: timestampLabel || chapter,
        },
        { headers: cors }
      );
    }

    const ranked = rankSubtopicsLocally(timestampLabel, availableSubtopics);
    const best = ranked[0];
    const second = ranked[1];

    // High-confidence deterministic hit -> return instantly without Gemini round-trip
    if (best && best.score >= 72 && (!second || best.score - second.score >= 16)) {
      return NextResponse.json(
        {
          ok: true,
          mode: "local",
          matchedSubtopics: [best.subtopic],
          targetKeywords: [],
          excludeKeywords: [],
          refinedLabel: best.subtopic,
        },
        { headers: cors }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      const localTop = ranked.filter((r) => r.score >= 15).slice(0, 2).map((r) => r.subtopic);
      return NextResponse.json(
        {
          ok: true,
          mode: "local",
          matchedSubtopics: localTop,
          targetKeywords: [],
          excludeKeywords: [],
          refinedLabel: localTop[0] || timestampLabel,
        },
        { headers: cors }
      );
    }

    const promptText = [
      `You are a strict NEET 2027 Intermediate Topic-to-Question-Bank Semantic Router.`,
      `Subject: ${subject} | Chapter: ${chapter}`,
      `Live Lecture Timestamp Topic: "${timestampLabel}"`,
      `Available Question Bank Sub-Topics (exact strings):`,
      JSON.stringify(availableSubtopics),
      ``,
      `TASK:`,
      `1. Pick ONLY the 1 or 2 exact strings from "Available Question Bank Sub-Topics" that genuinely match the exact concept "${timestampLabel}".`,
      `   CRITICAL RULE: Do NOT be fooled by a single shared word! For example, "Velocity-Time Graph Analysis" MUST match a "Kinematical Graphs / Velocity-Time (v-t) Graphs" subtopic — NEVER generic "Speed, Velocity & Average Motion". Similarly, "Distance in nth Second" MUST match "Equations of Motion / nth Second" — NEVER generic "Distance & Displacement".`,
      `2. Provide 3-6 crisp "targetKeywords" (short phrases/symbols like "v-t", "velocity-time", "area", "slope", "nth second") to rank the most accurate questions inside the matched subtopic.`,
      `3. Provide 0-3 "excludeKeywords" for distractor sub-concepts that should be deprioritized.`,
      `4. Return "refinedLabel" as the single best matching subtopic string (or a crisp "Main > Micro" label if none match closely).`,
      `Return ONLY strict valid JSON: {"matchedSubtopics":[...],"targetKeywords":[...],"excludeKeywords":[...],"refinedLabel":"..."}`,
    ].join("\n");

    const geminiRes = await callGeminiGenerateContent(apiKey, {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: "application/json" },
    });

    if (!geminiRes.ok) {
      const localTop = ranked.filter((r) => r.score >= 15).slice(0, 2).map((r) => r.subtopic);
      return NextResponse.json(
        {
          ok: true,
          mode: "local",
          matchedSubtopics: localTop,
          targetKeywords: [],
          excludeKeywords: [],
          refinedLabel: localTop[0] || timestampLabel,
        },
        { headers: cors }
      );
    }

    const geminiJson = geminiRes.json as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();

    try {
      const parsed = JSON.parse(cleaned) as GeminiMatchResponse;
      const validLookup = new Map(availableSubtopics.map((s) => [s.toLowerCase(), s]));

      const matchedSubtopics = Array.isArray(parsed.matchedSubtopics)
        ? parsed.matchedSubtopics
            .map((s) => validLookup.get(String(s || "").trim().toLowerCase()) || "")
            .filter(Boolean)
            .slice(0, 2)
        : [];

      const targetKeywords = Array.isArray(parsed.targetKeywords)
        ? parsed.targetKeywords
            .map((k) => String(k || "").trim())
            .filter((k) => k.length >= 2 && k.length <= 40)
            .slice(0, 6)
        : [];

      const excludeKeywords = Array.isArray(parsed.excludeKeywords)
        ? parsed.excludeKeywords
            .map((k) => String(k || "").trim())
            .filter((k) => k.length >= 2 && k.length <= 40)
            .slice(0, 4)
        : [];

      const refinedLabel =
        typeof parsed.refinedLabel === "string" && parsed.refinedLabel.trim()
          ? parsed.refinedLabel.trim().slice(0, 120)
          : matchedSubtopics[0] || timestampLabel;

      return NextResponse.json(
        {
          ok: true,
          mode: "gemini",
          matchedSubtopics:
            matchedSubtopics.length > 0
              ? matchedSubtopics
              : ranked.filter((r) => r.score >= 15).slice(0, 2).map((r) => r.subtopic),
          targetKeywords,
          excludeKeywords,
          refinedLabel,
        },
        { headers: cors }
      );
    } catch {
      const localTop = ranked.filter((r) => r.score >= 15).slice(0, 2).map((r) => r.subtopic);
      return NextResponse.json(
        {
          ok: true,
          mode: "local",
          matchedSubtopics: localTop,
          targetKeywords: [],
          excludeKeywords: [],
          refinedLabel: localTop[0] || timestampLabel,
        },
        { headers: cors }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Topic match failed" },
      { status: 500, headers: cors }
    );
  }
}
