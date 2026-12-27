import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface AutoTimelineRequest {
  audioBase64?: string;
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
          null
        : rawSub;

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
  try {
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
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/webm";

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        ok: true,
        mode: "fallback",
        detectedSubtopic: null,
        topicFinished: false,
        confidence: 0,
        summary: "GEMINI_API_KEY not configured on Render — Smart Auto-Checkpoint active.",
      });
    }

    if (!audioBase64 || subtopics.length === 0) {
      return NextResponse.json({
        ok: true,
        mode: "fallback",
        detectedSubtopic: null,
        topicFinished: false,
        confidence: 0,
        summary: "Waiting for audio chunk and chapter subtopics.",
      });
    }

    const promptText = [
      `You are an expert NEET 2027 Indian coaching lecture audio analyzer (understands Bengali, Hinglish, Hindi, and English fluently).`,
      `Subject: ${subject}. Chapter: ${chapter}.`,
      `Allowed Question Bank Sub-Topics: ${JSON.stringify(subtopics)}`,
      `Already quizzed sub-topics: ${JSON.stringify(alreadyCovered)}`,
      `Listen carefully to this short classroom audio clip. Identify which EXACT sub-topic from the Allowed list the teacher was explaining, and whether the teacher has finished explaining that sub-topic (or is transitioning to the next concept / example / question).`,
      `Return ONLY strict valid JSON with keys: {"detectedSubtopic": "<exact string from Allowed list or null>", "topicFinished": true|false, "confidence": 0.0-1.0, "summary": "<short 1-line summary of what teacher explained>"}.`,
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
              { text: promptText },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: audioBase64,
                },
              },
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
      return NextResponse.json({
        ok: true,
        mode: "fallback",
        detectedSubtopic: null,
        topicFinished: false,
        confidence: 0,
        summary: `Gemini HTTP ${geminiRes.status} — using Smart Auto-Checkpoint fallback.`,
      });
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const result = parseAiDetection(rawText, subtopics);

    return NextResponse.json({
      ok: true,
      mode: "gemini",
      ...result,
    });
  } catch (err) {
    return NextResponse.json({
      ok: true,
      mode: "fallback",
      detectedSubtopic: null,
      topicFinished: false,
      confidence: 0,
      summary: (err as Error).message || "Fallback active",
    });
  }
}
