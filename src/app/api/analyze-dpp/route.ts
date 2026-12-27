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
  videoId?: string;
  fileBase64?: string;
  mimeType?: string;
  hasDpp?: boolean;
  questionCount?: number;
}

interface GeneratedQuestion {
  q: string;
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

function buildFallbackPrompt(chapter: string, subject: string, count: number, hasDpp: boolean): string {
  return [
    `@neet-2027-study-and-nta-analyzer`,
    `Analyze ${hasDpp ? "the attached DPP PDF + " : ""}NEET 2027 chapter "${chapter}" (${subject}).`,
    `Generate a strict JSON object for RAPTOR-3 Chrome Extension In-Class Boss Gate with ${count} questions (mix real DPP questions tagged "source":"DPP" and NTA-pattern MCQs tagged "source":"AI-NTA").`,
    `Return ONLY valid JSON matching:`,
    `{"lectureTitle":"${chapter}","chapter":"${chapter}","hasDpp":${hasDpp},"topics":[{"title":"Checkpoint 1","endSec":1200,"questions":[{"q":"Question text","options":["A","B","C","D"],"answerIndex":0,"explanation":"Short NCERT/concept reason","source":"${hasDpp ? "DPP" : "AI-NTA"}"}]}]}`,
  ].join("\n");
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
          ? t.questions.slice(0, 15).map((q) => ({
              q: String(q.q || ""),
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
    const questionCount = Math.min(15, Math.max(3, Number(body.questionCount) || 6));
    const videoId = String(body.videoId || "").trim();

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        ok: true,
        mode: "prompt_fallback",
        message: "GEMINI_API_KEY Render-এ সেট করা নেই—তাই ফ্রি Gemini Pro প্রম্পট তৈরি করা হয়েছে। কপি করে চালিয়ে JSON পেস্ট করো।",
        prompt: buildFallbackPrompt(chapter, subject, questionCount, hasDpp),
      });
    }

    const parts: Array<Record<string, unknown>> = [
      { text: buildFallbackPrompt(chapter, subject, questionCount, hasDpp) },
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
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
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
          prompt: buildFallbackPrompt(chapter, subject, questionCount, hasDpp),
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
