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
import {
  isNonStudyOrSongSession,
  matchActiveSessionToLecture,
  type IncomingActiveSession,
} from "@/lib/autoLectureMatch";
import { uploadMediaAssetDirect } from "@/lib/b2";
import {
  parseRaptorDayState,
  type RaptorLectureProgress,
  type RaptorActivityLogItem,
  type RaptorDayState,
  type RaptorGateRecord,
} from "@/lib/raptorEngine";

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
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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

  // Allow owner's existing Mission 100 login password as zero-config Sync Key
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

export async function GET(req: NextRequest) {
  const headers = buildCorsHeaders(req.headers.get("origin"));
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const todayIST = getTodayIST();
    const lectureId = `RAPTOR3-${todayIST}`;
    const supabase = getAdminSupabase();

    const { data, error } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter, updated_at")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", lectureId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    const state = parseRaptorDayState(
      data && typeof data.custom_chapter === "string" ? data.custom_chapter : null
    );

    return NextResponse.json({ ok: true, date: todayIST, state }, { headers });
  } catch (err) {
    console.error("Raptor telemetry GET error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500, headers });
  }
}

interface TelemetryPostBody {
  activeChapter?: string | null;
  activeVideoTitle?: string | null;
  studyMinutes?: number;
  onlineStudyMinutes?: number;
  offlineStudyMinutes?: number;
  driftMinutes?: number;
  shortsBlocked?: number;
  source?: "extension" | "windows_agent" | "webapp";
  recentActivities?: RaptorActivityLogItem[];
  activeSession?: IncomingActiveSession | null;
  gateResult?: {
    id?: string;
    chapter: string;
    topic?: string;
    correct: number;
    total: number;
    marks: number;
    maxMarks: number;
    accuracy: number;
    xpEarned: number;
    passed: boolean;
  };
}

function mergeActivities(
  prevList: RaptorActivityLogItem[],
  incoming: RaptorActivityLogItem[] | undefined
): RaptorActivityLogItem[] {
  if (!Array.isArray(incoming) || incoming.length === 0) return prevList;
  const map = new Map<string, RaptorActivityLogItem>();
  for (const item of prevList) {
    if (isNonStudyOrSongSession(item.title)) continue;
    map.set(`${item.mode}:${item.app}:${item.title}`.toLowerCase(), item);
  }
  for (const raw of incoming) {
    if (!raw || typeof raw !== "object") continue;
    const app = String(raw.app || "Study App").trim().slice(0, 60);
    const title = String(raw.title || app).trim().slice(0, 120);
    if (isNonStudyOrSongSession(title)) continue;
    const mode: RaptorActivityLogItem["mode"] =
      raw.mode === "offline" || raw.mode === "drift" ? raw.mode : "online";
    const mins = Math.max(0, Math.round(Number(raw.minutes) || 0));
    const key = `${mode}:${app}:${title}`.toLowerCase();
    const prev = map.get(key);
    map.set(key, {
      app,
      title,
      mode,
      minutes: prev ? Math.max(prev.minutes, mins) : mins,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
    });
  }
  return Array.from(map.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 10);
}


async function fetchYouTubeOfficialTitle(ytId: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${ytId}`
      )}&format=json`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string };
    const t = typeof data?.title === "string" ? data.title.trim() : "";
    return t.length >= 3 ? t : null;
  } catch {
    return null;
  }
}

function extractYouTubeIdFromUrlOrRaw(videoId?: string, videoUrl?: string): string | null {
  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId.trim())) {
    return videoId.trim();
  }
  if (!videoUrl) return null;
  const m = videoUrl.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m && m[1] ? m[1] : null;
}

async function downloadAndUploadStudyThumbnail(params: {
  videoId: string | null;
  thumbnailUrl?: string;
  thumbnailBase64?: string;
  todayIST: string;
}): Promise<{ thumbnailKey?: string; thumbnailUrl?: string }> {
  // 1. Direct base64 JPEG snapshot (e.g., Vedstudy stream.testuk.org player frame)
  if (params.thumbnailBase64 && typeof params.thumbnailBase64 === "string") {
    try {
      const cleaned = params.thumbnailBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim();
      const buf = Buffer.from(cleaned, "base64");
      if (buf.byteLength >= 1024 && buf.byteLength <= 600 * 1024) {
        const { objectKey } = await uploadMediaAssetDirect({
          userId: "mission100-owner",
          dateISO: params.todayIST,
          folder: "study",
          tag: `ved-thumb-${params.videoId || "lecture"}`,
          contentType: "image/jpeg",
          body: buf,
        });
        return { thumbnailKey: objectKey, thumbnailUrl: params.thumbnailUrl };
      }
    } catch {
      // Fall through to URL candidates
    }
  }
  const candidates: string[] = [];
  if (params.videoId) {
    candidates.push(`https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`);
    candidates.push(`https://i.ytimg.com/vi/${params.videoId}/mqdefault.jpg`);
  }
  if (params.thumbnailUrl && /^https:\/\//i.test(params.thumbnailUrl)) {
    candidates.push(params.thumbnailUrl);
  }
  if (candidates.length === 0) return {};

  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 1024 || arr.byteLength > 2 * 1024 * 1024) continue;
      const contentType = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
      const safeMime =
        contentType === "image/png" || contentType === "image/webp" ? contentType : "image/jpeg";
      const { objectKey } = await uploadMediaAssetDirect({
        userId: "mission100-owner",
        dateISO: params.todayIST,
        folder: "study",
        tag: `yt-thumb-${params.videoId || "lecture"}`,
        contentType: safeMime,
        body: Buffer.from(arr),
      });
      return { thumbnailKey: objectKey, thumbnailUrl: url };
    } catch {
      // Try next fallback URL
    }
  }
  return { thumbnailUrl: candidates[0] };
}

export async function POST(req: NextRequest) {
  const headers = buildCorsHeaders(req.headers.get("origin"));
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const todayIST = getTodayIST();
    if (getDateLockReasonIST(todayIST) !== null) {
      return NextResponse.json({ error: "DATE_LOCKED" }, { status: 403, headers });
    }

    const body = (await req.json()) as TelemetryPostBody;
    const lectureId = `RAPTOR3-${todayIST}`;
    const supabase = getAdminSupabase();

    const { data: existingRow } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", lectureId)
      .maybeSingle();

    const prev = parseRaptorDayState(
      existingRow && typeof existingRow.custom_chapter === "string" ? existingRow.custom_chapter : null
    );

    const nowISO = new Date().toISOString();
    const nextOnline =
      typeof body.onlineStudyMinutes === "number" && Number.isFinite(body.onlineStudyMinutes)
        ? Math.max(prev.telemetry.onlineStudyMinutes, Math.round(body.onlineStudyMinutes))
        : body.source === "extension" && typeof body.studyMinutes === "number" && Number.isFinite(body.studyMinutes)
        ? Math.max(prev.telemetry.onlineStudyMinutes, Math.round(body.studyMinutes))
        : prev.telemetry.onlineStudyMinutes;

    const nextOffline =
      typeof body.offlineStudyMinutes === "number" && Number.isFinite(body.offlineStudyMinutes)
        ? Math.max(prev.telemetry.offlineStudyMinutes, Math.round(body.offlineStudyMinutes))
        : prev.telemetry.offlineStudyMinutes;

    const nextTotalStudy = Math.max(
      prev.telemetry.studyMinutes,
      typeof body.studyMinutes === "number" && Number.isFinite(body.studyMinutes)
        ? Math.round(body.studyMinutes)
        : 0,
      nextOnline + nextOffline
    );

    const nextState: RaptorDayState = {
      ...prev,
      clearedGateIds: [...prev.clearedGateIds],
      gates: [...prev.gates],
      telemetry: {
        activeChapter:
          typeof body.activeChapter === "string" && body.activeChapter.trim()
            ? body.activeChapter.trim().slice(0, 120)
            : prev.telemetry.activeChapter,
        activeVideoTitle:
          typeof body.activeVideoTitle === "string" && body.activeVideoTitle.trim()
            ? body.activeVideoTitle.trim().slice(0, 180)
            : prev.telemetry.activeVideoTitle,
        studyMinutes: nextTotalStudy,
        onlineStudyMinutes: nextOnline,
        offlineStudyMinutes: nextOffline,
        driftMinutes:
          typeof body.driftMinutes === "number" && Number.isFinite(body.driftMinutes)
            ? Math.max(prev.telemetry.driftMinutes, Math.round(body.driftMinutes))
            : prev.telemetry.driftMinutes,
        shortsBlocked:
          typeof body.shortsBlocked === "number" && Number.isFinite(body.shortsBlocked)
            ? Math.max(prev.telemetry.shortsBlocked, Math.round(body.shortsBlocked))
            : prev.telemetry.shortsBlocked,
        recentActivities: mergeActivities(prev.telemetry.recentActivities, body.recentActivities),
        lectureProgress: { ...(prev.telemetry.lectureProgress || {}) },
        lastSyncedAt: nowISO,
        source:
          body.source === "windows_agent"
            ? "windows_agent"
            : body.source === "extension"
            ? "extension"
            : prev.telemetry.source,
      },
      updatedAt: nowISO,
    };

    if (body.gateResult && typeof body.gateResult.chapter === "string") {
      const gr = body.gateResult;
      const gateId =
        typeof gr.id === "string" && gr.id.trim()
          ? gr.id.trim()
          : `ext-gate-${Date.now()}`;

      if (!nextState.gates.some((g) => g.id === gateId)) {
        const record: RaptorGateRecord = {
          id: gateId,
          chapter: gr.chapter.slice(0, 120),
          topic: (gr.topic || gr.chapter).slice(0, 140),
          correct: Math.max(0, Math.round(Number(gr.correct) || 0)),
          total: Math.max(1, Math.round(Number(gr.total) || 1)),
          marks: Math.round(Number(gr.marks) || 0),
          maxMarks: Math.max(4, Math.round(Number(gr.maxMarks) || 4)),
          accuracy: Math.min(100, Math.max(0, Math.round(Number(gr.accuracy) || 0))),
          xpEarned: Math.max(0, Math.round(Number(gr.xpEarned) || 0)),
          passed: Boolean(gr.passed),
          completedAt: nowISO,
        };
        nextState.gates = [...nextState.gates, record].slice(-24);
        nextState.xp += record.xpEarned;
        if (record.passed) {
          nextState.combo += 1;
          nextState.bestCombo = Math.max(nextState.bestCombo, nextState.combo);
          if (!nextState.clearedGateIds.includes(gateId)) {
            nextState.clearedGateIds.push(gateId);
          }
        } else {
          nextState.combo = 0;
        }
      }
    }

    // Clean any accidental song entries from today's lectureProgress map
    if (nextState.telemetry.lectureProgress) {
      for (const [k, v] of Object.entries(nextState.telemetry.lectureProgress)) {
        if (v && isNonStudyOrSongSession(v.title, v.videoUrl)) {
          delete nextState.telemetry.lectureProgress[k];
        }
      }
    }

    let autoMatched: ReturnType<typeof matchActiveSessionToLecture> | null = null;
    let skippedNonStudy = false;
    if (body.activeSession && typeof body.activeSession.title === "string" && body.activeSession.title.trim()) {
      const ytId = extractYouTubeIdFromUrlOrRaw(
        body.activeSession.videoId,
        body.activeSession.videoUrl
      );

      // Ground-truth YouTube title via oEmbed so YouTube SPA stale document.title can NEVER cause title/thumbnail mismatch
      let resolvedTitle = body.activeSession.title.trim();
      if (ytId) {
        const cachedForYt = Object.values(nextState.telemetry.lectureProgress || {}).find(
          (p) => p && p.videoId === ytId && p.title
        );
        if (cachedForYt?.title) {
          resolvedTitle = cachedForYt.title;
        } else {
          const officialTitle = await fetchYouTubeOfficialTitle(ytId);
          if (officialTitle) {
            resolvedTitle = officialTitle;
          }
        }
      }

      const resolvedSession = {
        ...body.activeSession,
        title: resolvedTitle,
      };

      const isGenericVedPlaceholder = /^(my downloads|downloads|vedstudy|vedstudy lecture|schedule|home|dashboard)$/i.test(
        resolvedSession.title.trim()
      );
      if (isGenericVedPlaceholder || isNonStudyOrSongSession(resolvedSession.title, resolvedSession.videoUrl)) {
        skippedNonStudy = true;
      } else {
      autoMatched = matchActiveSessionToLecture(resolvedSession, todayIST);
      const normTitleForDedup = (s?: string) =>
        String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
      const incomingNormTitle = normTitleForDedup(autoMatched.chapter);

      // Also match existing Today slide by normalized title (unifies Vedstudy direct stream + /downloads into ONE slide!)
      const existingByTitle = incomingNormTitle.length >= 6
        ? Object.values(nextState.telemetry.lectureProgress || {}).find(
            (p) => p && normTitleForDedup(p.title) === incomingNormTitle
          )
        : undefined;

      if (existingByTitle && autoMatched.kind === "new_slide") {
        autoMatched = {
          ...autoMatched,
          lectureId: existingByTitle.lectureId,
          slideLectureId: existingByTitle.slideLectureId || existingByTitle.lectureId,
        };
      }

      const prevProg =
        nextState.telemetry.lectureProgress?.[autoMatched.lectureId] ??
        nextState.telemetry.lectureProgress?.[autoMatched.slideLectureId] ??
        existingByTitle;

      const isSameNormalizedLecture = Boolean(
        prevProg &&
        incomingNormTitle.length >= 6 &&
        normTitleForDedup(prevProg.title) === incomingNormTitle
      );

      const isDifferentVideo = Boolean(
        (ytId && prevProg?.videoId && ytId !== prevProg.videoId) ||
        (!ytId &&
          !isSameNormalizedLecture &&
          body.activeSession.videoUrl &&
          prevProg?.videoUrl &&
          body.activeSession.videoUrl !== prevProg.videoUrl)
      );
      const mergedPct = isDifferentVideo
        ? autoMatched.progressPct
        : Math.max(prevProg?.progressPct || 0, autoMatched.progressPct);
      const isNowDone = isDifferentVideo
        ? autoMatched.completed || mergedPct >= 90
        : Boolean(prevProg?.completed) || autoMatched.completed || mergedPct >= 90;
      let thumbnailKey = isDifferentVideo ? undefined : prevProg?.thumbnailKey;
      let thumbnailUrl = isDifferentVideo
        ? body.activeSession.thumbnailUrl
        : prevProg?.thumbnailUrl || body.activeSession.thumbnailUrl;

      const thumbB64 = body.activeSession.thumbnailBase64;
      if (!thumbnailKey && (ytId || thumbnailUrl || thumbB64)) {
        const uploaded = await downloadAndUploadStudyThumbnail({
          videoId: ytId,
          thumbnailUrl,
          thumbnailBase64: thumbB64,
          todayIST,
        });
        if (uploaded.thumbnailKey) thumbnailKey = uploaded.thumbnailKey;
        if (uploaded.thumbnailUrl) thumbnailUrl = uploaded.thumbnailUrl;
      }

      const progEntry: RaptorLectureProgress = {
        lectureId: autoMatched.lectureId,
        slideLectureId: autoMatched.slideLectureId,
        title: autoMatched.chapter,
        subject: autoMatched.subject,
        mode: body.activeSession.mode === "offline" ? "offline" : "online",
        progressPct: isNowDone ? 100 : mergedPct,
        currentSec: isDifferentVideo
          ? autoMatched.currentSec
          : Math.max(prevProg?.currentSec || 0, autoMatched.currentSec),
        durationSec: isDifferentVideo
          ? autoMatched.durationSec
          : Math.max(prevProg?.durationSec || 0, autoMatched.durationSec),
        isBacklog: autoMatched.isBacklog,
        completed: isNowDone,
        thumbnailKey,
        thumbnailUrl,
        videoUrl:
          body.activeSession.videoUrl &&
          body.activeSession.videoUrl.toLowerCase().includes("/downloads") &&
          prevProg?.videoUrl &&
          !prevProg.videoUrl.toLowerCase().includes("/downloads")
            ? prevProg.videoUrl
            : body.activeSession.videoUrl || prevProg?.videoUrl,
        videoId: ytId || prevProg?.videoId,
        updatedAt: nowISO,
      };

      nextState.telemetry.activeVideoTitle = autoMatched.chapter;
      nextState.telemetry.activeChapter = autoMatched.chapter;
      if (!nextState.telemetry.lectureProgress) nextState.telemetry.lectureProgress = {};
      nextState.telemetry.lectureProgress[autoMatched.lectureId] = progEntry;
      if (autoMatched.slideLectureId !== autoMatched.lectureId) {
        nextState.telemetry.lectureProgress[autoMatched.slideLectureId] = progEntry;
      }

      // Auto-sync slide & completion to user_class_overrides (Today-Only IST Lock already verified above)
      const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      const nowHHMM = istNow.toISOString().slice(11, 16);

      if (autoMatched.kind === "today_scheduled") {
        if (isNowDone) {
          await supabase.from("user_class_overrides").upsert(
            {
              user_id: "mission100-owner",
              lecture_id: autoMatched.lectureId,
              schedule_date: todayIST,
              is_completed: true,
              is_custom_block: false,
              updated_at: nowISO,
            },
            { onConflict: "user_id,lecture_id" }
          );
        }
      } else if (autoMatched.kind === "backlog") {
        // 1. Auto-create/update live Backlog Progress Slide on Today's Deck
        await supabase.from("user_class_overrides").upsert(
          {
            user_id: "mission100-owner",
            lecture_id: autoMatched.slideLectureId,
            schedule_date: todayIST,
            custom_start_24: nowHHMM,
            is_completed: isNowDone,
            is_custom_block: true,
            custom_sub_subject: autoMatched.subject,
            custom_chapter: autoMatched.chapter,
            updated_at: nowISO,
          },
          { onConflict: "user_id,lecture_id" }
        );
        // 2. When backlog lecture finishes (>=90% or ended), auto-mark actual backlog chapter lecture DONE!
        if (isNowDone) {
          await supabase.from("user_class_overrides").upsert(
            {
              user_id: "mission100-owner",
              lecture_id: autoMatched.lectureId,
              schedule_date: todayIST,
              is_completed: true,
              is_custom_block: false,
              updated_at: nowISO,
            },
            { onConflict: "user_id,lecture_id" }
          );
        }
      } else if (autoMatched.kind === "new_slide") {
        // Brand-new lecture -> auto-create Today Slide & mark done when finished
        await supabase.from("user_class_overrides").upsert(
          {
            user_id: "mission100-owner",
            lecture_id: autoMatched.slideLectureId,
            schedule_date: todayIST,
            custom_start_24: nowHHMM,
            is_completed: isNowDone,
            is_custom_block: true,
            custom_sub_subject: autoMatched.subject,
            custom_chapter: autoMatched.chapter,
            updated_at: nowISO,
          },
          { onConflict: "user_id,lecture_id" }
        );
      }
      }
    }

    const { error } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: lectureId,
        schedule_date: todayIST,
        custom_start_24: "08:00",
        is_completed: nextState.clearedGateIds.length > 0 || nextState.telemetry.studyMinutes >= 20,
        is_custom_block: false,
        custom_sub_subject: "RAPTOR-3 Engine",
        custom_chapter: JSON.stringify(nextState),
        updated_at: nowISO,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400, headers });
    }

    return NextResponse.json({ ok: true, date: todayIST, state: nextState, autoMatched, skippedNonStudy }, { headers });
  } catch (err) {
    console.error("Raptor telemetry POST error:", err);
    return NextResponse.json({ error: "Server error saving telemetry" }, { status: 500, headers });
  }
}
