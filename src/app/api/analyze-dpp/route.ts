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

interface AnalyzeDppBody {
  lectureTitle?: string;
  chapter?: string;
  subject?: string;
  subtopicFocus?: string;
  trickyMultiConcept?: boolean;
  batchNumber?: number;
  totalBatches?: number;
  avoidPrompts?: string[];
  videoId?: string;
  fileBase64?: string;
  mimeType?: string;
  hasDpp?: boolean;
  questionCount?: number;
}

interface GeneratedQuestion {
  q: string;
  subtopic?: string;
  difficulty?: "Easy" | "Medium" | "Hard";
  tag?: "curiosity" | "nta_mcq" | "dpp" | "pyq" | "ncert_trap";
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  source: "DPP" | "AI-NTA";
}

interface GeneratedTopic {
  title: string;
  endSec: number;
  questions: GeneratedQuestion[];
}

interface GeneratedPack {
  lectureTitle: string;
  chapter: string;
  hasDpp: boolean;
  generatedAt: string;
  topics: GeneratedTopic[];
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,24}$/;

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

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function buildFallbackPrompt(
  chapter: string,
  subject: string,
  count: number,
  hasDpp: boolean,
  opts?: {
    subtopicFocus?: string;
    trickyMultiConcept?: boolean;
    batchNumber?: number;
    totalBatches?: number;
    avoidPrompts?: string[];
  }
): string {
  const focusLine = opts?.subtopicFocus
    ? `Target Sub-Topic Focus: "${opts.subtopicFocus}".`
    : `Cover distinct NCERT sub-topics across "${chapter}".`;
  const trickyLine = opts?.trickyMultiConcept
    ? `STRICT NTA NEET 2027 TRICKY MULTI-CONCEPT MODE: Generate EXACTLY ${count} fresh, high-yield, tricky multi-concept NEET questions inspired by ${
        hasDpp ? "the attached merged chapter PDF + NCERT" : "NCERT & NTA 2019-2026 trends"
      }. Mix: (1) Statement-I & Statement-II, (2) Assertion-Reason, (3) Match the Column, (4) Identify the INCORRECT / EXCEPT statement traps, (5) Multi-concept application / numerical twist combining 2+ concepts from this topic, (6) Hidden NCERT line exceptions. Tag every question with 2-level "subtopic": "Main Sub-Topic > Detailed Micro-Topic", "difficulty": "Easy"|"Medium"|"Hard", and "tag": "ncert_trap"|"nta_mcq"|"curiosity"|"dpp".`
    : `Generate EXACTLY ${count} NEET 2027 questions mixing attached DPP concepts and NTA-pattern MCQs with 2-level "subtopic": "Main Sub-Topic > Detailed Micro-Topic".`;
  const batchLine =
    opts?.batchNumber && opts?.totalBatches && opts.totalBatches > 1
      ? `This is Batch ${opts.batchNumber} of ${opts.totalBatches}. Make every question 100% distinct from previous batches.`
      : "";
  const avoidLine =
    opts?.avoidPrompts && opts.avoidPrompts.length > 0
      ? `DO NOT repeat or paraphrase any of these already-generated questions: ${JSON.stringify(
          opts.avoidPrompts.slice(-30)
        )}`
      : "";

  return [
    `You are an elite NTA NEET 2027 Question Designer for ${subject} — Chapter: "${chapter}".`,
    focusLine,
    trickyLine,
    batchLine,
    avoidLine,
    `Return ONLY strict valid JSON (no markdown fences) matching:`,
    `{"lectureTitle":"${chapter}","chapter":"${chapter}","hasDpp":${hasDpp},"topics":[{"title":"Main Sub-Topic > Detailed Micro-Topic","endSec":1200,"questions":[{"q":"Full tricky NEET question text","subtopic":"Main Sub-Topic > Detailed Micro-Topic","difficulty":"Hard","tag":"ncert_trap","options":["A","B","C","D"],"answerIndex":0,"explanation":"Crisp NCERT/multi-concept reason","source":"${hasDpp ? "DPP" : "AI-NTA"}"}]}]}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function extractJsonBlock(rawText: string): GeneratedPack | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Partial<GeneratedPack>;
    if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) return null;
    return {
      lectureTitle: String(parsed.lectureTitle || "NEET Lecture"),
      chapter: String(parsed.chapter || "NEET Chapter"),
      hasDpp: Boolean(parsed.hasDpp),
      generatedAt: new Date().toISOString(),
      topics: parsed.topics.map((t, idx) => ({
        title: String(t.title || `Checkpoint ${idx + 1}`),
        endSec: Math.max(60, Number(t.endSec) || (idx + 1) * 1200),
        questions: Array.isArray(t.questions)
          ? t.questions.slice(0, 25).map((q) => ({
              q: String(q.q || ""),
              subtopic: typeof q.subtopic === "string" && q.subtopic.trim() ? q.subtopic.trim() : String(t.title || `Checkpoint ${idx + 1}`),
              difficulty: q.difficulty === "Easy" || q.difficulty === "Hard" ? q.difficulty : "Medium",
              tag:
                q.tag === "curiosity" || q.tag === "dpp" || q.tag === "pyq" || q.tag === "ncert_trap"
                  ? q.tag
                  : "nta_mcq",
              options: [
                String(q.options?.[0] ?? "Option A"),
                String(q.options?.[1] ?? "Option B"),
                String(q.options?.[2] ?? "Option C"),
                String(q.options?.[3] ?? "Option D"),
              ],
              answerIndex:
                typeof q.answerIndex === "number" && q.answerIndex >= 0 && q.answerIndex <= 3
                  ? q.answerIndex
                  : 0,
              explanation: String(q.explanation || "Check NCERT/class notes."),
              source: q.source === "DPP" ? "DPP" : "AI-NTA",
            }))
          : [],
      })),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as AnalyzeDppBody;
    const chapter = String(body.chapter || body.lectureTitle || "NEET Chapter").trim().slice(0, 140);
    const subject = String(body.subject || "NEET").trim().slice(0, 60);
    const hasDpp = Boolean(body.fileBase64) || Boolean(body.hasDpp);
    const questionCount = Math.min(20, Math.max(5, Number(body.questionCount) || 10));
    const subtopicFocus = String(body.subtopicFocus || "").trim().slice(0, 120);
    const trickyMultiConcept = body.trickyMultiConcept !== false;
    const batchNumber = Math.max(1, Number(body.batchNumber) || 1);
    const totalBatches = Math.max(1, Number(body.totalBatches) || 1);
    const avoidPrompts = Array.isArray(body.avoidPrompts)
      ? body.avoidPrompts.map((s) => String(s).slice(0, 110)).filter(Boolean)
      : [];
    const videoId = String(body.videoId || "").trim();

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        ok: true,
        mode: "prompt_fallback",
        message: "GEMINI_API_KEY Render-এ সেট করা নেই—তাই ফ্রি Gemini Pro প্রম্পট তৈরি করা হয়েছে। কপি করে চালিয়ে JSON পেস্ট করো।",
        prompt: buildFallbackPrompt(chapter, subject, questionCount, hasDpp, { subtopicFocus, trickyMultiConcept, batchNumber, totalBatches, avoidPrompts }),
      });
    }

    const parts: Array<Record<string, unknown>> = [
      { text: buildFallbackPrompt(chapter, subject, questionCount, hasDpp, { subtopicFocus, trickyMultiConcept, batchNumber, totalBatches, avoidPrompts }) },
    ];

    if (body.fileBase64 && body.mimeType) {
      parts.push({
        inline_data: {
          mime_type: body.mimeType,
          data: body.fileBase64,
        },
      });
    }

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature: 0.3 },
        }),
      }
    );

    if (!geminiRes.ok) {
      const errTxt = await geminiRes.text().catch(() => "Gemini API error");
      return NextResponse.json({ error: `Gemini error: ${errTxt.slice(0, 200)}` }, { status: 502 });
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const pack = extractJsonBlock(rawText);

    if (!pack) {
      return NextResponse.json(
        {
          ok: true,
          mode: "prompt_fallback",
          message: "AI আউটপুট পার্স করা যায়নি—ফ্রি প্রম্পট ব্যবহার করো।",
          prompt: buildFallbackPrompt(chapter, subject, questionCount, hasDpp, { subtopicFocus, trickyMultiConcept, batchNumber, totalBatches, avoidPrompts }),
        },
        { status: 200 }
      );
    }

    let cloudSynced = false;
    const todayIST = getTodayIST();
    if (VIDEO_ID_RE.test(videoId) && getDateLockReasonIST(todayIST) === null) {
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
          custom_chapter: JSON.stringify(pack),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,lecture_id" }
      );
      if (!error) cloudSynced = true;
    }

    return NextResponse.json({
      ok: true,
      mode: "ai_generated",
      cloudSynced,
      videoId: VIDEO_ID_RE.test(videoId) ? videoId : null,
      pack,
    });
  } catch (err) {
    console.error("analyze-dpp error:", err);
    return NextResponse.json({ error: "Server error analyzing DPP" }, { status: 500 });
  }
}
