import { NextRequest, NextResponse } from "next/server";
import { callGeminiGenerateContent } from "@/lib/geminiClient";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BreakQuestionInput {
  id?: string;
  prompt?: string;
  subtopic?: string;
}

interface BreakSubtopicsRequest {
  subject?: string;
  chapter?: string;
  mainTopic?: string;
  questions?: BreakQuestionInput[];
}

interface BreakSubtopicsAiResponse {
  mappings?: Record<string, string>;
}

export async function POST(req: NextRequest) {
  try {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!(await verifySessionToken(cookieToken))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as BreakSubtopicsRequest;
    const subject = String(body.subject || "NEET").trim();
    const chapter = String(body.chapter || "Chapter").trim();
    const mainTopic = String(body.mainTopic || "").trim();
    const rawQuestions = Array.isArray(body.questions) ? body.questions : [];

    const cleanQuestions = rawQuestions
      .map((q) => ({
        id: String(q.id || "").trim(),
        prompt: String(q.prompt || "").trim().slice(0, 220),
        subtopic: String(q.subtopic || "").trim(),
      }))
      .filter((q) => q.id && q.prompt)
      .slice(0, 80);

    if (cleanQuestions.length === 0) {
      return NextResponse.json({ error: "No questions to break into micro-topics" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server" },
        { status: 500 }
      );
    }

    const promptText = [
      `You are an NTA NEET 2027 Curriculum & Micro-Subtopic Architect.`,
      `Subject: ${subject} | Chapter: ${chapter}`,
      mainTopic ? `Selected Main Topic: ${mainTopic}` : `Break all questions into clean 2-level "Main Sub-Topic > Granular Micro-Topic" labels.`,
      ``,
      `TASK:`,
      `For each question below, assign an ultra-accurate 2-level subtopic string in the exact format:`,
      `"Main Sub-Topic > Specific Micro-Topic"`,
      `- Keep the Main Sub-Topic consistent (if Selected Main Topic is given, use it as the Main Sub-Topic unless a question clearly belongs to a different Main Sub-Topic, e.g., a Velocity-Time Graph question belongs under "Kinematical Graphs & Graphical Analysis > Velocity-Time (v-t) Graphs, Area & Acceleration", NOT under "Speed, Velocity & Average Motion").`,
      `- Group questions into 3 to 7 crisp, reusable Micro-Topics (e.g., "Velocity-Time (v-t) Graphs & Area", "Position-Time (x-t) Graphs & Slope", "Distance in nth Second", "Free Fall & Vertical Projection").`,
      `- Return ONLY strict valid JSON: {"mappings": {"<question_id>": "Main Sub-Topic > Specific Micro-Topic", ...}}`,
      ``,
      `Questions:`,
      JSON.stringify(cleanQuestions),
    ].join("\n");

    const geminiRes = await callGeminiGenerateContent(apiKey, {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: "application/json" },
    });

    if (!geminiRes.ok) {
      return NextResponse.json(
        { error: `Gemini HTTP ${geminiRes.status} (${geminiRes.model})` },
        { status: 502 }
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

    const parsed = JSON.parse(cleaned) as BreakSubtopicsAiResponse;
    const rawMap = parsed.mappings && typeof parsed.mappings === "object" ? parsed.mappings : {};

    const validIds = new Set(cleanQuestions.map((q) => q.id));
    const mappings: Record<string, string> = {};
    for (const [id, label] of Object.entries(rawMap)) {
      if (!validIds.has(id)) continue;
      const safeLabel = String(label || "").trim().slice(0, 140);
      if (safeLabel.includes(">")) {
        mappings[id] = safeLabel;
      } else if (safeLabel && mainTopic) {
        mappings[id] = `${mainTopic} > ${safeLabel}`;
      }
    }

    return NextResponse.json({
      ok: true,
      updatedCount: Object.keys(mappings).length,
      mappings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Micro-topic breakdown failed" },
      { status: 500 }
    );
  }
}
