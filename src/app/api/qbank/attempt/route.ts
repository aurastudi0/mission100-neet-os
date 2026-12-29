import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTodayIST } from "@/lib/dateLock";
import {
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  timingSafeEqualStr,
  verifySessionToken,
} from "@/lib/auth";
import { parseChapterBank, type ChapterQuestionBankPayload } from "@/lib/questionBank";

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

interface AttemptBody {
  bankId?: string;
  questionId?: string;
  isCorrect?: boolean;
  solveTimeSec?: number;
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: cors });
    }

    const body = (await req.json()) as AttemptBody;
    const bankId = String(body.bankId || "").trim();
    const questionId = String(body.questionId || "").trim();
    const isCorrect = Boolean(body.isCorrect);
    const solveTimeSec = Math.max(1, Math.min(3600, Math.round(Number(body.solveTimeSec) || 1)));

    if (!bankId || !bankId.startsWith("QBANK-") || !questionId) {
      return NextResponse.json(
        { error: "Missing valid bankId or questionId" },
        { status: 400, headers: cors }
      );
    }

    const supabase = getAdminSupabase();
    const { data: row, error: fetchErr } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", bankId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500, headers: cors });
    }

    const bank = parseChapterBank(row?.custom_chapter);
    if (!bank) {
      return NextResponse.json({ error: "Question Bank not found" }, { status: 404, headers: cors });
    }

    const todayIST = getTodayIST();
    const nowISO = new Date().toISOString();
    let matched = false;
    let updatedWrongCount = 0;

    const nextQuestions = bank.questions.map((q) => {
      if (q.id !== questionId) return q;
      matched = true;
      const nextWrong = isCorrect ? q.wrongCount : q.wrongCount + 1;
      updatedWrongCount = nextWrong;
      const prevBest = q.bestSolveTimeSec;
      const nextBest = prevBest ? Math.min(prevBest, solveTimeSec) : solveTimeSec;
      return {
        ...q,
        solvedCount: q.solvedCount + 1,
        wrongCount: nextWrong,
        lastSolveTimeSec: solveTimeSec,
        bestSolveTimeSec: nextBest,
        totalSolveTimeSec: (q.totalSolveTimeSec ?? 0) + solveTimeSec,
        lastAttemptedDate: todayIST,
      };
    });

    if (!matched) {
      return NextResponse.json({ error: "Question not found in bank" }, { status: 404, headers: cors });
    }

    const updatedPayload: ChapterQuestionBankPayload = {
      ...bank,
      questions: nextQuestions,
      updatedAt: nowISO,
    };

    const { error: upsertErr } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: bankId,
        schedule_date: todayIST,
        custom_start_24: "08:00",
        is_completed: updatedPayload.questions.length > 0,
        is_custom_block: false,
        custom_sub_subject: updatedPayload.subject,
        custom_chapter: JSON.stringify(updatedPayload),
        updated_at: nowISO,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500, headers: cors });
    }

    return NextResponse.json(
      {
        ok: true,
        bankId,
        questionId,
        isCorrect,
        wrongCount: updatedWrongCount,
        savedToWrongVault: !isCorrect,
      },
      { headers: cors }
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to record quiz attempt" },
      { status: 500, headers: cors }
    );
  }
}
