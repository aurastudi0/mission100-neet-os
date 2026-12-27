import scheduleData from "@/data/merged_schedule.json";

interface ScheduleLecture {
  id: string;
  sub_subject: string;
  chapter: string;
  topic?: string;
  lecture_no: string | number;
  date: string;
  is_backlog?: boolean;
}

export interface IncomingActiveSession {
  title: string;
  folderPath?: string;
  app?: string;
  mode: "online" | "offline";
  currentSec?: number;
  durationSec?: number;
  progressPct?: number;
  ended?: boolean;
  videoUrl?: string;
  videoId?: string;
  thumbnailUrl?: string;
  thumbnailBase64?: string;
}

const SONG_OR_NON_STUDY_PATTERNS: RegExp[] = [
  /coke\s*studio/i,
  /\bdewana\b/i,
  /official\s*(music\s*)?video/i,
  /\bfull\s*song\b/i,
  /\baudio\s*song\b/i,
  /\blyrical\b/i,
  /\bjukebox\b/i,
  /\blo[\s-]?fi\b/i,
  /\bchill\s*beats\b/i,
  /\bremix\b/i,
  /\bmashup\b/i,
  /\bstatus\s*video\b/i,
  /\bbollywood\s*song\b/i,
  /\bbengali\s*song\b/i,
  /\brabindra\s*sangeet\b/i,
  /\barijit\b/i,
  /\bshreya\s*ghoshal\b/i,
  /\bstandup\b/i,
  /\bcomedy\b/i,
  /\bprank\b/i,
  /\bvlog\b/i,
  /\bgaming\b/i,
  /\bbgmi\b/i,
  /\bvalorant\b/i,
  /\btrailer\b/i,
  /\bteaser\b/i,
  /\bpodcast\b/i,
  /\bmusic\s*video\b/i,
  /\bseason\s*\d+\b.*\|/i,
  /\bfuad\s*x\b/i,
];

const POSITIVE_STUDY_PATTERN =
  /neet|yakeen|physics\s*wallah|\bpw\b|ncert|one\s*shot|oneshot|lecture|\blec\b|class\s*1[12]|pyq|dpp|physics|chemistry|biology|botany|zoology|organic|inorganic|kinematics|thermodynamics|electrostat|capacit|magnetism|optics|genetics|physiology|body\s*fluid|circulation|breathing|excretory|neural|locomotion|biomolecule|hydrocarbon|isomerism|aldehyde|mr\s*sir|pankaj\s*sir|amit\s*mahajan|tarun\s*sir|samapti|alakh|vedstudy|stream\.testuk\.org/i;

export function isNonStudyOrSongSession(title: string, videoUrl?: string): boolean {
  const t = (title || "").trim();
  const u = (videoUrl || "").toLowerCase();
  if (!t) return true;
  if (u.includes("stream.testuk.org")) return false;
  for (const rx of SONG_OR_NON_STUDY_PATTERNS) {
    if (rx.test(t)) return true;
  }
  if (u.includes("youtube.com") || u.includes("youtu.be")) {
    if (!POSITIVE_STUDY_PATTERN.test(t)) return true;
  }
  return false;
}

export interface MatchedLectureResult {
  kind: "today_scheduled" | "backlog" | "new_slide";
  lectureId: string;
  slideLectureId: string;
  subject: string;
  chapter: string;
  lectureNo: string;
  isBacklog: boolean;
  progressPct: number;
  currentSec: number;
  durationSec: number;
  completed: boolean;
}

const ALL_LECTURES: ScheduleLecture[] = Array.isArray(
  (scheduleData as { lectures?: ScheduleLecture[] }).lectures
)
  ? (scheduleData as { lectures: ScheduleLecture[] }).lectures
  : [];

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bbf\b/gi, "body fluids circulation"],
  [/\bgoc\b/gi, "general organic chemistry"],
  [/\bnlm\b/gi, "laws of motion"],
  [/\bwpe\b/gi, "work energy power"],
  [/\bshm\b/gi, "oscillations"],
  [/\bktg\b/gi, "kinetic theory"],
  [/\bemi\b/gi, "electromagnetic induction"],
  [/\bemw\b/gi, "electromagnetic waves"],
  [/\biupac\b/gi, "iupac organic"],
  [/\bchem\b/gi, "chemistry"],
  [/\bphy\b/gi, "physics"],
  [/\bzoo\b/gi, "zoology"],
  [/\bbot\b/gi, "botany"],
  [/\bthermo\b/gi, "thermodynamics"],
  [/\belectro\b/gi, "electrostatics"],
  [/\bbiotech\b/gi, "biotechnology"],
  [/\brepro\b/gi, "reproduction"],
];

const STOPWORDS = new Set([
  "the", "and", "of", "in", "to", "for", "with", "on", "at", "by", "from",
  "mp4", "mkv", "webm", "avi", "mov", "pdf", "lecture", "lec", "class",
  "part", "ch", "chapter", "yakeen", "neet", "pw", "live", "recorded",
  "past", "oxisome", "downloads", "videos", "users", "d", "c", "e", "g",
  "no", "dpp", "batch", "schedule", "details", "youtube", "stream", "testuk",
  "basic", "basics", "concept", "concepts", "advance", "advanced", "all",
  "one", "shot", "oneshot", "pyq", "pyqs", "complete", "full", "revision",
  "crash", "course", "marathon", "series", "most", "important", "questions",
  "ncert", "line", "best", "new", "latest", "2025", "2026", "2027",
  "introduction", "intro", "sir", "maam", "mam", "only",
]);

function normalizeText(raw: string): string {
  let text = raw.replace(/[\\/_.\-:()[\]|]+/g, " ");
  for (const [rx, rep] of ABBREVIATIONS) {
    text = text.replace(rx, ` ${rep} `);
  }
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function tokenize(raw: string): string[] {
  return normalizeText(raw)
    .split(" ")
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

function stripYouTubeNotifPrefix(raw: string): string {
  return (raw || "").replace(/^\(\d+\)\s*/, "").trim();
}

function extractLectureNumber(title: string, folderPath?: string): number | null {
  const cleanTitle = stripYouTubeNotifPrefix(title);
  if (/one\s*shot|oneshot/i.test(cleanTitle)) return null;
  const combined = `${folderPath || ""} ${cleanTitle}`
    .replace(/\bclass\s*1[12](?:th)?\b/gi, " ")
    .replace(/\bneet\s*202\d\b/gi, " ");
  const patterns = [
    /(?:lecture|lec|part|ep|l)[\s\-_#:.]*0*(\d{1,2})\b/i,
    /[a-z]{1,4}[\-_]0*(\d{1,2})(?:\.[a-z0-9]+)?\b/i,
    /\b0*(\d{1,2})\s*(?:\||-|:)\s*/i,
  ];
  for (const rx of patterns) {
    const m = combined.match(rx);
    if (m && m[1]) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= 40) return n;
    }
  }
  return null;
}

function detectSubject(combined: string): string {
  const low = combined.toLowerCase();
  if (/zoology|body fluid|breathing|excretory|neural|locomotion|chemical coord|human repro|animal kingdom|biomolecule/.test(low)) {
    return "Zoology";
  }
  if (/botany|plant|photosynthesis|respiration in plants|cell cycle|cell the unit|morphology|anatomy of flowering|genetics|molecular basis/.test(low)) {
    return "Botany";
  }
  if (/organic|iupac|isomer|hydrocarbon|goc|haloalkane|alcohol|aldehyde|amine/.test(low)) {
    return "Organic Chemistry";
  }
  if (/inorganic|periodic|chemical bonding|p-block|d-block|coordination/.test(low)) {
    return "Inorganic Chemistry";
  }
  if (/physical chem|mole|atomic structure|thermodynamics|equilibrium|redox|solutions|kinetics|electrochem/.test(low)) {
    return "Physical Chemistry";
  }
  if (/physics|motion|kinematics|newton|gravitation|rotational|optics|wave|current|magnet|semiconductor|electrostat|capacit|thermal\s*propert|work.*energy.*power/.test(low)) {
    return "Physics";
  }
  return "Self Study";
}

function cleanDisplayChapter(title: string, folderPath?: string): string {
  if (folderPath) {
    const parts = folderPath.split(/[\\/]+/).filter(Boolean);
    const meaningful = parts.filter(
      (p) =>
        !/^(c:|d:|e:|g:|users|desktop|downloads|documents|past|oxisome|videos|pw|yakeen|neet)$/i.test(p) &&
        !/\.(mp4|mkv|avi|webm|mov)$/i.test(p)
    );
    if (meaningful.length >= 2) {
      return meaningful.slice(-2).join(" · ").slice(0, 110);
    }
    if (meaningful.length === 1) {
      return `${meaningful[0]} · ${title.replace(/\.(mp4|mkv|avi|webm|mov)$/i, "")}`.slice(0, 110);
    }
  }
  return (
    stripYouTubeNotifPrefix(title)
      .replace(/\.(mp4|mkv|avi|webm|mov)$/i, "")
      .replace(/\s*-\s*YouTube$/i, "")
      .replace(/\s*\|\|\s*NO\s*DPP\s*$/i, "")
      .trim()
      .slice(0, 110) || "Live Study Session"
  );
}

function stableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x1a2b3c4d;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c;
    h2 = Math.imul(h2, 0x27d4eb2d) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`.replace(/[^a-z0-9]/gi, "").slice(0, 12).toUpperCase();
}

function scoreLecture(
  lec: ScheduleLecture,
  uniqueVideoTokens: string[],
  lecNum: number | null,
  detectedSubj: string
): number {
  // 1. Strict subject isolation when subject is known
  if (detectedSubj !== "Self Study") {
    const detFirst = detectedSubj.split(" ")[0].toLowerCase();
    const lecSub = lec.sub_subject.toLowerCase();
    if (!lecSub.includes(detFirst)) {
      return 0;
    }
  }

  // 2. Match strictly against lec.chapter tokens (NEVER lec.sub_subject alone)
  const chapterTokens = Array.from(new Set(tokenize(lec.chapter)));
  if (chapterTokens.length === 0 || uniqueVideoTokens.length === 0) return 0;

  const videoSet = new Set(uniqueVideoTokens);
  let matchedChapterCount = 0;
  let chapterPoints = 0;

  for (const ct of chapterTokens) {
    if (videoSet.has(ct)) {
      matchedChapterCount += 1;
      chapterPoints += 3;
    } else if (ct.length >= 5) {
      let prefixMatched = false;
      for (const vt of uniqueVideoTokens) {
        if (vt.length >= 5 && (ct.startsWith(vt) || vt.startsWith(ct))) {
          prefixMatched = true;
          break;
        }
      }
      if (prefixMatched) {
        matchedChapterCount += 1;
        chapterPoints += 2.2;
      }
    }
  }

  // 3. Hard coverage gate: prevents single-word false matches (e.g., "Energy" matching "Work, energy and power")
  if (chapterTokens.length === 1) {
    if (matchedChapterCount < 1) return 0;
  } else {
    const coverage = matchedChapterCount / chapterTokens.length;
    if (matchedChapterCount < 2 || coverage < 0.5) {
      return 0;
    }
  }

  let score = chapterPoints;

  // 4. Optional small topic tie-breaker (only after chapter hard gate passes)
  if (lec.topic) {
    const topicTokens = Array.from(new Set(tokenize(lec.topic)));
    let topicHits = 0;
    for (const tt of topicTokens) {
      if (videoSet.has(tt)) topicHits += 1;
    }
    score += Math.min(1.5, topicHits * 0.5);
  }

  if (
    detectedSubj !== "Self Study" &&
    lec.sub_subject.toLowerCase().includes(detectedSubj.split(" ")[0].toLowerCase())
  ) {
    score += 2.5;
  }

  const parsedLecNo = parseInt(String(lec.lecture_no), 10);
  if (lecNum !== null && Number.isFinite(parsedLecNo)) {
    if (parsedLecNo === lecNum) score += 5;
    else score -= 1.5;
  }
  return score;
}

export function matchActiveSessionToLecture(
  session: IncomingActiveSession,
  todayIST: string
): MatchedLectureResult {
  const currentSec = Math.max(0, Math.round(Number(session.currentSec) || 0));
  const durationSec = Math.max(0, Math.round(Number(session.durationSec) || 0));
  let progressPct =
    typeof session.progressPct === "number" && Number.isFinite(session.progressPct)
      ? Math.min(100, Math.max(0, Math.round(session.progressPct)))
      : durationSec > 0
      ? Math.min(100, Math.round((currentSec / durationSec) * 100))
      : 0;
  if (session.ended) progressPct = 100;
  const completed = Boolean(session.ended) || progressPct >= 90;

  const rawTitle = stripYouTubeNotifPrefix(session.title || "");
  const isOneShot = /one\s*shot|oneshot/i.test(rawTitle);
  const combined = `${session.folderPath || ""} ${rawTitle}`.trim();
  const uniqueTokens = Array.from(new Set(tokenize(combined)));
  const lecNum = extractLectureNumber(rawTitle, session.folderPath);
  const detectedSubj = detectSubject(combined);

  // 1. Check today's scheduled lectures first (skip for One-Shot videos so they keep exact One-Shot title)
  if (!isOneShot) {
    let bestToday: { lec: ScheduleLecture; score: number } | null = null;
    for (const lec of ALL_LECTURES) {
      if (lec.date !== todayIST) continue;
      const s = scoreLecture(lec, uniqueTokens, lecNum, detectedSubj);
      if (s >= 5 && (!bestToday || s > bestToday.score)) {
        bestToday = { lec, score: s };
      }
    }
    if (bestToday) {
      return {
        kind: "today_scheduled",
        lectureId: bestToday.lec.id,
        slideLectureId: bestToday.lec.id,
        subject: bestToday.lec.sub_subject,
        chapter: bestToday.lec.chapter,
        lectureNo: String(bestToday.lec.lecture_no),
        isBacklog: Boolean(bestToday.lec.is_backlog),
        progressPct,
        currentSec,
        durationSec,
        completed,
      };
    }

    // 2. Check all backlog lectures across schedule (strict chapter coverage gate prevents false matches)
    let bestBacklog: { lec: ScheduleLecture; score: number } | null = null;
    for (const lec of ALL_LECTURES) {
      if (!lec.is_backlog) continue;
      const s = scoreLecture(lec, uniqueTokens, lecNum, detectedSubj);
      if (s >= 6 && (!bestBacklog || s > bestBacklog.score)) {
        bestBacklog = { lec, score: s };
      }
    }
    if (bestBacklog) {
      return {
        kind: "backlog",
        lectureId: bestBacklog.lec.id,
        slideLectureId: `AUTOBK-${bestBacklog.lec.id}`,
        subject: bestBacklog.lec.sub_subject,
        chapter: `${bestBacklog.lec.chapter} (Backlog L${bestBacklog.lec.lecture_no})`,
        lectureNo: String(bestBacklog.lec.lecture_no),
        isBacklog: true,
        progressPct,
        currentSec,
        durationSec,
        completed,
      };
    }
  }

  // 3. Brand-new, One-Shot, or upcoming non-backlog lecture -> auto-create Today Slide with exact real title
  const cleanTitle = cleanDisplayChapter(rawTitle || "Live Lecture", session.folderPath);
  const autoId = `AUTO-${stableHash(`${todayIST}:${cleanTitle.toLowerCase()}`)}`;
  return {
    kind: "new_slide",
    lectureId: autoId,
    slideLectureId: autoId,
    subject: detectedSubj,
    chapter: cleanTitle,
    lectureNo: lecNum ? `L${lecNum}` : "LIVE",
    isBacklog: false,
    progressPct,
    currentSec,
    durationSec,
    completed,
  };
}
