import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTodayIST } from "@/lib/dateLock";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { createTvPairToken, verifyTvPairToken } from "@/lib/tvToken";
import { createWorkoutPhotoReadUrl } from "@/lib/b2";
import {
  extractYouTubeVideoId,
  parseChapterBank,
  parseLectureTimeline,
  type BankQuestion,
  type ChapterQuestionBankPayload,
  type LectureTimelinePayload,
} from "@/lib/questionBank";
import { matchQuestionsForTopic } from "@/lib/topicMatcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type TvRemoteCommandType =
  | "play"
  | "pause"
  | "seek"
  | "seek_delta"
  | "rate"
  | "load_video"
  | "start_quiz"
  | "finish_quiz";

export interface TvQuizGateState {
  active: boolean;
  subtopic: string;
  markerKey: string;
  triggeredAt: string;
}

export interface TvRemoteCommand {
  seq: number;
  type: TvRemoteCommandType;
  value?: number;
  videoUrl?: string;
  videoTitle?: string;
  bankId?: string;
  subtopic?: string;
  markerKey?: string;
  issuedAt: string;
}

export interface TvSessionState {
  version: 1;
  videoType: "youtube" | "url";
  videoId: string;
  videoUrl: string;
  title: string;
  timelineId: string;
  bankId: string;
  currentSec: number;
  durationSec: number;
  playbackRate: number;
  isPlaying: boolean;
  quizGate: TvQuizGateState | null;
  commandSeq: number;
  lastCommand: TvRemoteCommand | null;
  updatedAt: string;
}

const TV_SESSION_ROW_ID = "TV-SESSION-LIVE";

function defaultTvSession(): TvSessionState {
  return {
    version: 1,
    videoType: "youtube",
    videoId: "",
    videoUrl: "",
    title: "",
    timelineId: "",
    bankId: "",
    currentSec: 0,
    durationSec: 0,
    playbackRate: 1.5,
    isPlaying: false,
    quizGate: null,
    commandSeq: 0,
    lastCommand: null,
    updatedAt: new Date().toISOString(),
  };
}

function parseTvSession(raw?: string | null): TvSessionState {
  if (!raw || typeof raw !== "string") return defaultTvSession();
  try {
    const parsed = JSON.parse(raw) as Partial<TvSessionState>;
    const def = defaultTvSession();
    return {
      version: 1,
      videoType: parsed.videoType === "url" ? "url" : "youtube",
      videoId: typeof parsed.videoId === "string" ? parsed.videoId : "",
      videoUrl: typeof parsed.videoUrl === "string" ? parsed.videoUrl : "",
      title: typeof parsed.title === "string" ? parsed.title : "",
      timelineId: typeof parsed.timelineId === "string" ? parsed.timelineId : "",
      bankId: typeof parsed.bankId === "string" ? parsed.bankId : "",
      currentSec: typeof parsed.currentSec === "number" && Number.isFinite(parsed.currentSec) ? parsed.currentSec : 0,
      durationSec: typeof parsed.durationSec === "number" && Number.isFinite(parsed.durationSec) ? parsed.durationSec : 0,
      playbackRate:
        typeof parsed.playbackRate === "number" && parsed.playbackRate >= 0.5 && parsed.playbackRate <= 2.5
          ? parsed.playbackRate
          : 1.5,
      isPlaying: Boolean(parsed.isPlaying),
      quizGate:
        parsed.quizGate && typeof parsed.quizGate === "object" && parsed.quizGate.active
          ? {
              active: true,
              subtopic: String(parsed.quizGate.subtopic || "Topic Check"),
              markerKey: String(parsed.quizGate.markerKey || ""),
              triggeredAt: String(parsed.quizGate.triggeredAt || def.updatedAt),
            }
          : null,
      commandSeq: typeof parsed.commandSeq === "number" && Number.isFinite(parsed.commandSeq) ? parsed.commandSeq : 0,
      lastCommand:
        parsed.lastCommand && typeof parsed.lastCommand === "object"
          ? parsed.lastCommand
          : null,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : def.updatedAt,
    };
  } catch {
    return defaultTvSession();
  }
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

async function isAuthorized(req: NextRequest): Promise<{ ok: boolean; viaCookie: boolean }> {
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (await verifySessionToken(cookieToken)) {
    return { ok: true, viaCookie: true };
  }
  const pairToken = req.nextUrl.searchParams.get("t") || req.headers.get("x-tv-token");
  if (verifyTvPairToken(pairToken)) {
    return { ok: true, viaCookie: false };
  }
  return { ok: false, viaCookie: false };
}

async function saveTvSession(state: TvSessionState): Promise<void> {
  const supabase = getAdminSupabase();
  const nowISO = new Date().toISOString();
  const nextState: TvSessionState = { ...state, updatedAt: nowISO };
  await supabase.from("user_class_overrides").upsert(
    {
      user_id: "mission100-owner",
      lecture_id: TV_SESSION_ROW_ID,
      schedule_date: getTodayIST(),
      custom_start_24: "08:00",
      is_completed: false,
      is_custom_block: false,
      custom_sub_subject: "Fire TV Live Session",
      custom_chapter: JSON.stringify(nextState),
      updated_at: nowISO,
    },
    { onConflict: "user_id,lecture_id" }
  );
}

async function signQuestionDiagrams(questions: BankQuestion[]): Promise<
  Array<
    BankQuestion & {
      signedImageUrl?: string | null;
      signedOptionImageUrls?: [string | null, string | null, string | null, string | null];
    }
  >
> {
  const resolveUrl = async (key?: string | null): Promise<string | null> => {
    if (!key || typeof key !== "string") return null;
    const trimmed = key.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:image/")) return trimmed;
    if (trimmed.startsWith("study/")) {
      try {
        return await createWorkoutPhotoReadUrl(trimmed);
      } catch {
        return null;
      }
    }
    return null;
  };

  return Promise.all(
    questions.map(async (q) => {
      const signedImageUrl = await resolveUrl(q.imageKey);
      let signedOptionImageUrls:
        | [string | null, string | null, string | null, string | null]
        | undefined;
      if (q.optionImageKeys) {
        const opts = await Promise.all([
          resolveUrl(q.optionImageKeys[0]),
          resolveUrl(q.optionImageKeys[1]),
          resolveUrl(q.optionImageKeys[2]),
          resolveUrl(q.optionImageKeys[3]),
        ]);
        if (opts.some((u) => u !== null)) {
          signedOptionImageUrls = [opts[0], opts[1], opts[2], opts[3]];
        }
      }
      return {
        ...q,
        signedImageUrl,
        signedOptionImageUrls,
      };
    })
  );
}

export async function GET(req: NextRequest) {
  try {
    const auth = await isAuthorized(req);
    if (!auth.ok) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const lite = req.nextUrl.searchParams.get("lite") === "1";
    const supabase = getAdminSupabase();

    if (lite) {
      const { data: row } = await supabase
        .from("user_class_overrides")
        .select("custom_chapter")
        .eq("user_id", "mission100-owner")
        .eq("lecture_id", TV_SESSION_ROW_ID)
        .maybeSingle();
      return NextResponse.json({
        ok: true,
        session: parseTvSession(row?.custom_chapter),
      });
    }

    const { data: rows, error } = await supabase
      .from("user_class_overrides")
      .select("lecture_id, custom_chapter, updated_at")
      .eq("user_id", "mission100-owner");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let session = defaultTvSession();
    const timelines: LectureTimelinePayload[] = [];
    const banks: ChapterQuestionBankPayload[] = [];

    for (const row of rows ?? []) {
      const lid = String(row.lecture_id || "");
      if (lid === TV_SESSION_ROW_ID) {
        session = parseTvSession(row.custom_chapter);
      } else if (lid.startsWith("TIMELINE-")) {
        const tl = parseLectureTimeline(row.custom_chapter);
        if (tl) timelines.push(tl);
      } else if (lid.startsWith("QBANK-")) {
        const b = parseChapterBank(row.custom_chapter);
        if (b && b.questions.length > 0) banks.push(b);
      }
    }

    timelines.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    banks.sort((a, b) => a.chapter.localeCompare(b.chapter));

    const host = req.headers.get("host") || "hi.helloaura.in";
    const proto = host.includes("localhost") ? "http" : "https";
    const { token } = createTvPairToken();
    const qrRemoteUrl = `${proto}://${host}/tv-remote?t=${encodeURIComponent(token)}`;
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&ecc=M&data=${encodeURIComponent(
      qrRemoteUrl
    )}`;

    return NextResponse.json({
      ok: true,
      session,
      timelines: timelines.slice(0, 40),
      banks: banks.map((b) => ({
        bankId: b.bankId,
        subject: b.subject,
        chapter: b.chapter,
        questionCount: b.questions.length,
        subtopics: Array.from(new Set(b.questions.map((q) => q.subtopic))).slice(0, 60),
      })),
      qrRemoteUrl,
      qrImageUrl,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Failed to load TV session" },
      { status: 500 }
    );
  }
}

interface TvSessionPostBody {
  action?: "tv_heartbeat" | "remote_command" | "get_quiz_pool" | "quiz_attempt";
  // tv_heartbeat fields
  videoType?: "youtube" | "url";
  videoId?: string;
  videoUrl?: string;
  title?: string;
  timelineId?: string;
  bankId?: string;
  currentSec?: number;
  durationSec?: number;
  playbackRate?: number;
  isPlaying?: boolean;
  quizGate?: TvQuizGateState | null;
  // remote_command fields
  commandType?: TvRemoteCommandType;
  value?: number;
  subtopic?: string;
  markerKey?: string;
  // get_quiz_pool fields
  count?: number;
  askedIds?: string[];
  // quiz_attempt fields
  questionId?: string;
  isCorrect?: boolean;
  solveTimeSec?: number;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await isAuthorized(req);
    if (!auth.ok) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as TvSessionPostBody;
    const supabase = getAdminSupabase();

    if (body.action === "get_quiz_pool") {
      const bankId = String(body.bankId || "").trim();
      const subtopic = String(body.subtopic || "").trim();
      const count = Math.min(10, Math.max(1, Math.round(Number(body.count) || 5)));
      const askedSet = new Set(Array.isArray(body.askedIds) ? body.askedIds : []);

      if (!bankId) {
        return NextResponse.json({ ok: true, questions: [], matchedSubtopicLabel: subtopic });
      }
      const { data: row } = await supabase
        .from("user_class_overrides")
        .select("custom_chapter")
        .eq("user_id", "mission100-owner")
        .eq("lecture_id", bankId)
        .maybeSingle();

      const bank = parseChapterBank(row?.custom_chapter);
      if (!bank || bank.questions.length === 0) {
        return NextResponse.json({ ok: true, questions: [], matchedSubtopicLabel: subtopic });
      }

      const matched = matchQuestionsForTopic(bank.questions, subtopic || bank.chapter, {
        count,
        askedIds: askedSet,
      });
      const signedQuestions = await signQuestionDiagrams(matched.questions);
      return NextResponse.json({
        ok: true,
        matchedSubtopicLabel: matched.matchedSubtopicLabel,
        confidence: matched.confidence,
        questions: signedQuestions,
      });
    }

    if (body.action === "quiz_attempt") {
      const bankId = String(body.bankId || "").trim();
      const questionId = String(body.questionId || "").trim();
      const isCorrect = Boolean(body.isCorrect);
      const solveTimeSec = Math.max(1, Math.min(3600, Math.round(Number(body.solveTimeSec) || 1)));
      if (!bankId || !questionId) {
        return NextResponse.json({ error: "Missing bankId or questionId" }, { status: 400 });
      }
      const { data: row } = await supabase
        .from("user_class_overrides")
        .select("custom_chapter")
        .eq("user_id", "mission100-owner")
        .eq("lecture_id", bankId)
        .maybeSingle();

      const bank = parseChapterBank(row?.custom_chapter);
      if (!bank) {
        return NextResponse.json({ error: "Question Bank not found" }, { status: 404 });
      }

      const todayIST = getTodayIST();
      const nowISO = new Date().toISOString();
      const nextQuestions = bank.questions.map((q) => {
        if (q.id !== questionId) return q;
        const prevBest = q.bestSolveTimeSec;
        return {
          ...q,
          solvedCount: q.solvedCount + 1,
          wrongCount: isCorrect ? q.wrongCount : q.wrongCount + 1,
          lastSolveTimeSec: solveTimeSec,
          bestSolveTimeSec: prevBest ? Math.min(prevBest, solveTimeSec) : solveTimeSec,
          totalSolveTimeSec: (q.totalSolveTimeSec ?? 0) + solveTimeSec,
          lastAttemptedDate: todayIST,
        };
      });

      const updated: ChapterQuestionBankPayload = {
        ...bank,
        questions: nextQuestions,
        updatedAt: nowISO,
      };
      await supabase.from("user_class_overrides").upsert(
        {
          user_id: "mission100-owner",
          lecture_id: bankId,
          schedule_date: todayIST,
          custom_start_24: "08:00",
          is_completed: updated.questions.length > 0,
          is_custom_block: false,
          custom_sub_subject: updated.subject,
          custom_chapter: JSON.stringify(updated),
          updated_at: nowISO,
        },
        { onConflict: "user_id,lecture_id" }
      );
      return NextResponse.json({ ok: true, savedToWrongVault: !isCorrect });
    }

    // Load current TV session
    const { data: curRow } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", TV_SESSION_ROW_ID)
      .maybeSingle();

    const current = parseTvSession(curRow?.custom_chapter);
    const nowISO = new Date().toISOString();

    if (body.action === "tv_heartbeat") {
      const next: TvSessionState = {
        ...current,
        videoType: body.videoType === "url" ? "url" : current.videoType,
        videoId: typeof body.videoId === "string" ? body.videoId : current.videoId,
        videoUrl: typeof body.videoUrl === "string" ? body.videoUrl : current.videoUrl,
        title: typeof body.title === "string" ? body.title : current.title,
        timelineId: typeof body.timelineId === "string" ? body.timelineId : current.timelineId,
        bankId: typeof body.bankId === "string" ? body.bankId : current.bankId,
        currentSec:
          typeof body.currentSec === "number" && Number.isFinite(body.currentSec)
            ? Math.max(0, Math.round(body.currentSec))
            : current.currentSec,
        durationSec:
          typeof body.durationSec === "number" && Number.isFinite(body.durationSec)
            ? Math.max(0, Math.round(body.durationSec))
            : current.durationSec,
        playbackRate:
          typeof body.playbackRate === "number" && body.playbackRate >= 0.5 && body.playbackRate <= 2.5
            ? body.playbackRate
            : current.playbackRate,
        isPlaying: typeof body.isPlaying === "boolean" ? body.isPlaying : current.isPlaying,
        quizGate: body.quizGate !== undefined ? body.quizGate : current.quizGate,
        updatedAt: nowISO,
      };
      await saveTvSession(next);
      return NextResponse.json({ ok: true, session: next });
    }

    if (body.action === "remote_command" && body.commandType) {
      const nextSeq = current.commandSeq + 1;
      const cmd: TvRemoteCommand = {
        seq: nextSeq,
        type: body.commandType,
        value: typeof body.value === "number" ? body.value : undefined,
        videoUrl: typeof body.videoUrl === "string" ? body.videoUrl.trim() : undefined,
        videoTitle: typeof body.title === "string" ? body.title.trim() : undefined,
        bankId: typeof body.bankId === "string" ? body.bankId.trim() : undefined,
        subtopic: typeof body.subtopic === "string" ? body.subtopic.trim() : undefined,
        markerKey: typeof body.markerKey === "string" ? body.markerKey.trim() : undefined,
        issuedAt: nowISO,
      };

      const next: TvSessionState = {
        ...current,
        commandSeq: nextSeq,
        lastCommand: cmd,
        updatedAt: nowISO,
      };

      if (cmd.type === "load_video" && cmd.videoUrl) {
        const ytId = extractYouTubeVideoId(cmd.videoUrl);
        next.videoType = ytId ? "youtube" : "url";
        next.videoId = ytId || "";
        next.videoUrl = cmd.videoUrl;
        next.title = cmd.videoTitle || (ytId ? `YouTube Lecture (${ytId})` : "TV Study Lecture");
        next.timelineId = ytId ? `TIMELINE-YT-${ytId}` : "";
        next.currentSec = 0;
        next.quizGate = null;
        if (cmd.bankId) next.bankId = cmd.bankId;
      } else if (cmd.type === "start_quiz") {
        next.isPlaying = false;
        next.quizGate = {
          active: true,
          subtopic: cmd.subtopic || "Topic Check",
          markerKey: cmd.markerKey || `manual-${nextSeq}`,
          triggeredAt: nowISO,
        };
      } else if (cmd.type === "finish_quiz") {
        next.quizGate = null;
        next.isPlaying = true;
      } else if (cmd.type === "rate" && typeof cmd.value === "number") {
        next.playbackRate = cmd.value;
      } else if (cmd.bankId !== undefined) {
        next.bankId = cmd.bankId;
      }

      await saveTvSession(next);
      return NextResponse.json({ ok: true, session: next });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "TV session update failed" },
      { status: 500 }
    );
  }
}
