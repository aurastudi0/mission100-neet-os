export type QuestionTag = "curiosity" | "nta_mcq" | "dpp" | "pyq" | "ncert_trap";

export type QuestionDifficulty = "Easy" | "Medium" | "Hard";

export type QuestionSource = "dpp_pdf" | "ai_nta" | "manual";

export interface BankQuestion {
  id: string;
  subject: string;
  chapter: string;
  subtopic: string;
  difficulty: QuestionDifficulty;
  prompt: string;
  imageKey?: string;
  options: [string, string, string, string];
  optionImageKeys?: [string | null, string | null, string | null, string | null];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  tag: QuestionTag;
  source: QuestionSource;
  isImportant: boolean;
  wrongCount: number;
  solvedCount: number;
  lastSolveTimeSec?: number;
  bestSolveTimeSec?: number;
  totalSolveTimeSec?: number;
  lastAttemptedDate?: string;
  createdAt: string;
}

export interface ChapterQuestionBankPayload {
  version: 1;
  bankId: string;
  subject: string;
  chapter: string;
  questions: BankQuestion[];
  updatedAt: string;
}

export interface ChapterOption {
  subject: string;
  chapter: string;
  bankId: string;
  lectureCount: number;
}

export type TimelineSourceType = "youtube" | "vedstudy" | "offline";

export interface TimelineMarker {
  id: string;
  timeSec: number;
  subtopic: string;
  source: "youtube_chapters" | "ai_audio" | "auto_split" | "manual";
  summary?: string;
  createdAt: string;
}

export interface LectureTimelinePayload {
  version: 1;
  timelineId: string;
  lectureId: string;
  subject: string;
  chapter: string;
  sourceType?: TimelineSourceType;
  sourceUrl?: string;
  videoTitle?: string;
  linkedBankId?: string;
  durationSec: number;
  markers: TimelineMarker[];
  updatedAt: string;
}

export const QUESTION_TAG_META: Record<
  QuestionTag,
  { label: string; short: string; pillClass: string }
> = {
  curiosity: {
    label: "Curiosity Hook",
    short: "CURIOSITY",
    pillClass: "bg-[#EEF1E6] text-[#2C3618] border-[#C9D3B2]",
  },
  nta_mcq: {
    label: "NTA Pattern MCQ",
    short: "NTA MCQ",
    pillClass: "bg-[#FAF9F6] text-[#18181B] border-[#DFDDD4]",
  },
  dpp: {
    label: "DPP Question",
    short: "DPP",
    pillClass: "bg-amber-50 text-amber-900 border-amber-300",
  },
  pyq: {
    label: "NEET PYQ",
    short: "PYQ",
    pillClass: "bg-[#FDF2F2] text-[#CC1D24] border-[#F5C6C8]",
  },
  ncert_trap: {
    label: "NCERT Trap",
    short: "NCERT TRAP",
    pillClass: "bg-rose-50 text-rose-800 border-rose-300",
  },
};

export const DIFFICULTY_META: Record<
  QuestionDifficulty,
  { label: string; pillClass: string }
> = {
  Easy: { label: "Easy", pillClass: "bg-[#EEF1E6] text-[#2C3618] border-[#C9D3B2]" },
  Medium: { label: "Medium", pillClass: "bg-amber-50 text-amber-900 border-amber-300" },
  Hard: { label: "Hard", pillClass: "bg-[#FDF2F2] text-[#CC1D24] border-[#F5C6C8]" },
};

export function makeChapterBankId(subject: string, chapter: string): string {
  const raw = `${subject}-${chapter}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `QBANK-${raw || "general"}`;
}

export function makeLectureTimelineId(lectureId: string): string {
  const safe = lectureId
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `TIMELINE-${safe || "lecture"}`;
}

export function resolveQuestionImageSrc(keyOrUrl?: string | null): string | null {
  if (!keyOrUrl || typeof keyOrUrl !== "string") return null;
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:image/")) {
    return trimmed;
  }
  return `/api/qbank/image?key=${encodeURIComponent(trimmed)}`;
}

export function formatSecToMMSS(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatSolveTime(sec: number): string {
  const safe = Math.max(1, Math.round(sec));
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function getNeetPaceMeta(sec: number): { label: string; pillClass: string } {
  if (sec <= 45) {
    return {
      label: "Fast ⚡",
      pillClass: "bg-[#EEF1E6] text-[#2C3618] border-[#C9D3B2]",
    };
  }
  if (sec <= 75) {
    return {
      label: "Target ✓",
      pillClass: "bg-amber-50 text-amber-900 border-amber-300",
    };
  }
  return {
    label: "Slow ⚠",
    pillClass: "bg-[#FDF2F2] text-[#CC1D24] border-[#F5C6C8]",
  };
}

export function buildMasterAiOrganizerPrompt(subject: string, chapter: string): string {
  return [
    `You are an NTA NEET 2027 Master Question Bank Architect.`,
    `Subject: ${subject} | Chapter: ${chapter}`,
    `TASK:`,
    `1. Take all the merged DPP / Batch Practice questions I attach or paste below.`,
    `2. Classify EVERY question under its exact concise "subtopic" name (so my lecture video timeline can auto-trigger each subtopic's questions during class).`,
    `3. Assign "difficulty" ("Easy" | "Medium" | "Hard") and "tag" ("dpp" | "pyq" | "curiosity" | "ncert_trap" | "nta_mcq").`,
    `4. For every subtopic, also generate 3-5 extra high-curiosity NCERT Line Trap & NTA-pattern Master MCQs so each subtopic is 100% mastered during class.`,
    `5. Return ONLY a strict valid JSON array (no markdown outside JSON) matching this schema:`,
    `[`,
    `  {`,
    `    "subtopic": "Exact Sub-Topic Name",`,
    `    "difficulty": "Easy",`,
    `    "tag": "dpp",`,
    `    "prompt": "Full question text here...",`,
    `    "imageUrl": null,`,
    `    "options": ["Option A", "Option B", "Option C", "Option D"],`,
    `    "correctIndex": 0,`,
    `    "explanation": "Crisp 1-2 line NCERT / formula explanation"`,
    `  }`,
    `]`,
  ].join("\n");
}

function toCorrectIndex(val: unknown): 0 | 1 | 2 | 3 {
  const n = typeof val === "number" ? val : Number(val);
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  return 0;
}

function toDifficulty(val: unknown): QuestionDifficulty {
  if (typeof val === "string") {
    const low = val.trim().toLowerCase();
    if (low === "easy") return "Easy";
    if (low === "hard") return "Hard";
  }
  return "Medium";
}

function toQuestionTag(val: unknown, fallback: QuestionTag = "nta_mcq"): QuestionTag {
  if (
    val === "curiosity" ||
    val === "nta_mcq" ||
    val === "dpp" ||
    val === "pyq" ||
    val === "ncert_trap"
  ) {
    return val;
  }
  return fallback;
}

function toQuestionSource(val: unknown, fallback: QuestionSource = "manual"): QuestionSource {
  if (val === "dpp_pdf" || val === "ai_nta" || val === "manual") return val;
  if (val === "DPP") return "dpp_pdf";
  if (val === "AI-NTA") return "ai_nta";
  return fallback;
}

function toOptionsTuple(raw: unknown): [string, string, string, string] {
  const arr = Array.isArray(raw) ? raw.map((x) => String(x ?? "").trim()) : [];
  return [
    arr[0] || "Option A",
    arr[1] || "Option B",
    arr[2] || "Option C",
    arr[3] || "Option D",
  ];
}

function toOptionImagesTuple(
  raw: unknown
): [string | null, string | null, string | null, string | null] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tuple: [string | null, string | null, string | null, string | null] = [
    typeof raw[0] === "string" && raw[0].trim() ? raw[0].trim() : null,
    typeof raw[1] === "string" && raw[1].trim() ? raw[1].trim() : null,
    typeof raw[2] === "string" && raw[2].trim() ? raw[2].trim() : null,
    typeof raw[3] === "string" && raw[3].trim() ? raw[3].trim() : null,
  ];
  return tuple.some((x) => x !== null) ? tuple : undefined;
}

export function createQuestionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `q_${Date.now().toString(36)}_${rand}`;
}

export function createMarkerId(): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `tm_${Date.now().toString(36)}_${rand}`;
}

export function parseChapterBank(raw?: string | null): ChapterQuestionBankPayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ChapterQuestionBankPayload>;
    if (!parsed || !Array.isArray(parsed.questions)) return null;
    const subject = String(parsed.subject || "General");
    const chapter = String(parsed.chapter || "General");
    const bankId = String(parsed.bankId || makeChapterBankId(subject, chapter));
    const questions: BankQuestion[] = parsed.questions
      .map((item): BankQuestion | null => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Partial<BankQuestion>;
        const prompt = String(rec.prompt || "").trim();
        if (!prompt) return null;
        return {
          id: String(rec.id || createQuestionId()),
          subject: String(rec.subject || subject),
          chapter: String(rec.chapter || chapter),
          subtopic: String(rec.subtopic || "General Concept").trim() || "General Concept",
          difficulty: toDifficulty(rec.difficulty),
          prompt,
          imageKey:
            typeof rec.imageKey === "string" && rec.imageKey.trim()
              ? rec.imageKey.trim()
              : undefined,
          options: toOptionsTuple(rec.options),
          optionImageKeys: toOptionImagesTuple(rec.optionImageKeys),
          correctIndex: toCorrectIndex(rec.correctIndex),
          explanation: String(rec.explanation || "").trim(),
          tag: toQuestionTag(rec.tag, "nta_mcq"),
          source: toQuestionSource(rec.source, "manual"),
          isImportant: Boolean(rec.isImportant),
          wrongCount: typeof rec.wrongCount === "number" && rec.wrongCount > 0 ? rec.wrongCount : 0,
          solvedCount:
            typeof rec.solvedCount === "number" && rec.solvedCount > 0 ? rec.solvedCount : 0,
          lastSolveTimeSec:
            typeof rec.lastSolveTimeSec === "number" && rec.lastSolveTimeSec > 0
              ? Math.round(rec.lastSolveTimeSec)
              : undefined,
          bestSolveTimeSec:
            typeof rec.bestSolveTimeSec === "number" && rec.bestSolveTimeSec > 0
              ? Math.round(rec.bestSolveTimeSec)
              : undefined,
          totalSolveTimeSec:
            typeof rec.totalSolveTimeSec === "number" && rec.totalSolveTimeSec > 0
              ? Math.round(rec.totalSolveTimeSec)
              : undefined,
          lastAttemptedDate:
            typeof rec.lastAttemptedDate === "string" ? rec.lastAttemptedDate : undefined,
          createdAt:
            typeof rec.createdAt === "string" ? rec.createdAt : new Date().toISOString(),
        };
      })
      .filter((x): x is BankQuestion => x !== null);

    return {
      version: 1,
      bankId,
      subject,
      chapter,
      questions,
      updatedAt:
        typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function parseLectureTimeline(raw?: string | null): LectureTimelinePayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LectureTimelinePayload>;
    if (!parsed || !Array.isArray(parsed.markers)) return null;
    const lectureId = String(parsed.lectureId || "");
    if (!lectureId) return null;
    const markers: TimelineMarker[] = parsed.markers
      .map((m): TimelineMarker | null => {
        if (!m || typeof m !== "object") return null;
        const rec = m as Partial<TimelineMarker>;
        const subtopic = String(rec.subtopic || "").trim();
        const timeSec = typeof rec.timeSec === "number" ? rec.timeSec : Number(rec.timeSec);
        if (!subtopic || !Number.isFinite(timeSec) || timeSec < 0) return null;
        const source: TimelineMarker["source"] =
          rec.source === "youtube_chapters" ||
          rec.source === "ai_audio" ||
          rec.source === "auto_split" ||
          rec.source === "manual"
            ? rec.source
            : "auto_split";
        return {
          id: String(rec.id || createMarkerId()),
          timeSec: Math.round(timeSec),
          subtopic,
          source,
          summary: typeof rec.summary === "string" ? rec.summary : undefined,
          createdAt:
            typeof rec.createdAt === "string" ? rec.createdAt : new Date().toISOString(),
        };
      })
      .filter((x): x is TimelineMarker => x !== null)
      .sort((a, b) => a.timeSec - b.timeSec);

    const sourceType: TimelineSourceType | undefined =
      parsed.sourceType === "youtube" ||
      parsed.sourceType === "vedstudy" ||
      parsed.sourceType === "offline"
        ? parsed.sourceType
        : undefined;

    return {
      version: 1,
      timelineId: String(parsed.timelineId || makeLectureTimelineId(lectureId)),
      lectureId,
      subject: String(parsed.subject || "General"),
      chapter: String(parsed.chapter || "General"),
      sourceType,
      sourceUrl: typeof parsed.sourceUrl === "string" ? parsed.sourceUrl : undefined,
      videoTitle: typeof parsed.videoTitle === "string" ? parsed.videoTitle : undefined,
      linkedBankId: typeof parsed.linkedBankId === "string" && parsed.linkedBankId.trim() ? parsed.linkedBankId.trim() : undefined,
      durationSec: typeof parsed.durationSec === "number" ? parsed.durationSec : 0,
      markers,
      updatedAt:
        typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

interface RawPackQuestion {
  q?: string;
  prompt?: string;
  options?: unknown;
  optionImages?: unknown;
  optionImageKeys?: unknown;
  imageUrl?: unknown;
  imageKey?: unknown;
  difficulty?: unknown;
  answerIndex?: unknown;
  correctIndex?: unknown;
  explanation?: string;
  subtopic?: string;
  tag?: unknown;
  source?: unknown;
}

interface RawPackTopic {
  title?: string;
  questions?: RawPackQuestion[];
}

interface RawPackObject {
  topics?: RawPackTopic[];
  questions?: RawPackQuestion[];
}

export function parseImportedQuestions(
  rawInput: string,
  subject: string,
  chapter: string,
  defaultSubtopic: string,
  defaultSource: QuestionSource = "manual"
): BankQuestion[] {
  const trimmed = rawInput
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  if (!trimmed) return [];

  const now = new Date().toISOString();
  const fallbackTopic = defaultSubtopic.trim() || "General Concept";

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const out: BankQuestion[] = [];

      const pushRaw = (rq: RawPackQuestion, subtopicHint: string) => {
        const prompt = String(rq.prompt || rq.q || "").trim();
        if (!prompt) return;
        const src = toQuestionSource(rq.source, defaultSource);
        const defaultTag: QuestionTag = src === "dpp_pdf" ? "dpp" : "nta_mcq";
        const imgRaw = rq.imageKey ?? rq.imageUrl;
        const imageKey =
          typeof imgRaw === "string" && imgRaw.trim() ? imgRaw.trim() : undefined;
        out.push({
          id: createQuestionId(),
          subject,
          chapter,
          subtopic: String(rq.subtopic || subtopicHint || fallbackTopic).trim() || fallbackTopic,
          difficulty: toDifficulty(rq.difficulty),
          prompt,
          imageKey,
          options: toOptionsTuple(rq.options),
          optionImageKeys: toOptionImagesTuple(rq.optionImageKeys ?? rq.optionImages),
          correctIndex: toCorrectIndex(
            rq.correctIndex !== undefined ? rq.correctIndex : rq.answerIndex
          ),
          explanation: String(rq.explanation || "").trim(),
          tag: toQuestionTag(rq.tag, defaultTag),
          source: src,
          isImportant: false,
          wrongCount: 0,
          solvedCount: 0,
          createdAt: now,
        });
      };

      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") {
            pushRaw(item as RawPackQuestion, fallbackTopic);
          }
        }
      } else if (parsed && typeof parsed === "object") {
        const obj = parsed as RawPackObject;
        if (Array.isArray(obj.topics)) {
          for (const topic of obj.topics) {
            const tName = String(topic.title || fallbackTopic).trim() || fallbackTopic;
            if (Array.isArray(topic.questions)) {
              for (const q of topic.questions) {
                pushRaw(q, tName);
              }
            }
          }
        }
        if (Array.isArray(obj.questions)) {
          for (const q of obj.questions) {
            pushRaw(q, fallbackTopic);
          }
        }
      }

      if (out.length > 0) return out;
    } catch {
      // Fall through to plain-text parser
    }
  }

  const blocks = trimmed
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  const results: BankQuestion[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 3) continue;

    let prompt = "";
    const opts: string[] = [];
    let correctIndex: 0 | 1 | 2 | 3 = 0;
    let explanation = "";
    let subtopic = fallbackTopic;
    let difficulty: QuestionDifficulty = "Medium";

    for (const line of lines) {
      const subMatch = line.match(/^(?:subtopic|topic)\s*[:\-]\s*(.+)$/i);
      if (subMatch) {
        subtopic = subMatch[1].trim() || fallbackTopic;
        continue;
      }
      const diffMatch = line.match(/^(?:difficulty|level)\s*[:\-]\s*(easy|medium|hard)/i);
      if (diffMatch) {
        difficulty = toDifficulty(diffMatch[1]);
        continue;
      }
      const expMatch = line.match(/^(?:exp|explanation|reason)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
        continue;
      }
      const ansMatch = line.match(/^(?:ans|answer|correct)\s*[:\-]\s*([A-D1-4])/i);
      if (ansMatch) {
        const tok = ansMatch[1].toUpperCase();
        if (tok === "B" || tok === "2") correctIndex = 1;
        else if (tok === "C" || tok === "3") correctIndex = 2;
        else if (tok === "D" || tok === "4") correctIndex = 3;
        else correctIndex = 0;
        continue;
      }
      const optMatch = line.match(/^(?:[A-Da-d])[\)\.\:\-]\s*(.+)$/);
      if (optMatch && opts.length < 4) {
        opts.push(optMatch[1].trim());
        continue;
      }
      if (!prompt) {
        prompt = line.replace(/^(?:Q\d*[\.\)\:\-]?\s*)/i, "").trim();
      } else if (opts.length === 0) {
        prompt = `${prompt} ${line}`;
      }
    }

    if (prompt && opts.length >= 2) {
      results.push({
        id: createQuestionId(),
        subject,
        chapter,
        subtopic,
        difficulty,
        prompt,
        options: toOptionsTuple(opts),
        correctIndex,
        explanation,
        tag: defaultSource === "dpp_pdf" ? "dpp" : "nta_mcq",
        source: defaultSource,
        isImportant: false,
        wrongCount: 0,
        solvedCount: 0,
        createdAt: now,
      });
    }
  }

  return results;
}

export function stableShortHash(input: string): string {
  let h = 0x811c9dc5;
  const s = input.trim().toLowerCase();
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const s = rawUrl.trim();
  if (!s) return null;
  const m =
    s.match(/[?&]v=([A-Za-z0-9_-]{11})/) ??
    s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) ??
    s.match(/youtube\.com\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function makePermanentVideoTimelineId(input: {
  url?: string;
  fileName?: string;
  fileSize?: number;
  fallbackLectureId?: string;
}): { timelineId: string; lectureId: string; sourceType: TimelineSourceType } {
  const url = (input.url || "").trim();
  if (url) {
    const ytId = extractYouTubeVideoId(url);
    if (ytId) {
      return {
        timelineId: `TIMELINE-YT-${ytId}`,
        lectureId: `YT-${ytId}`,
        sourceType: "youtube",
      };
    }
    if (url.toLowerCase().includes("stream.testuk.org") || url.toLowerCase().includes("vedstudy")) {
      const cleanRoute = url.split("#")[0].trim();
      const h = stableShortHash(cleanRoute);
      return {
        timelineId: `TIMELINE-VED-${h}`,
        lectureId: `VED-${h}`,
        sourceType: "vedstudy",
      };
    }
    const h = stableShortHash(url);
    return {
      timelineId: `TIMELINE-OFF-${h}`,
      lectureId: `OFF-${h}`,
      sourceType: "offline",
    };
  }

  if (input.fileName) {
    const sig = `${input.fileName.trim().toLowerCase()}::${input.fileSize || 0}`;
    const h = stableShortHash(sig);
    return {
      timelineId: `TIMELINE-OFF-${h}`,
      lectureId: `OFF-${h}`,
      sourceType: "offline",
    };
  }

  const fb = (input.fallbackLectureId || "GENERAL").trim();
  return {
    timelineId: makeLectureTimelineId(fb),
    lectureId: fb,
    sourceType: "offline",
  };
}

export function buildMasterAiZipBuilderPrompt(subject: string, chapter: string): string {
  return [
    `You are an expert NTA NEET 2027 Question Bank & Python ZIP Packager.`,
    `Subject: ${subject} | Chapter: ${chapter}`,
    ``,
    `I have uploaded the merged DPP / Practice Sheet / Module PDF(s) for this chapter.`,
    `Please execute Python (using PyMuPDF / fitz + zipfile) to do ALL 4 steps automatically and give me ONE downloadable ZIP file named "${chapter.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_qbank.zip":`,
    ``,
    `1. CLASSIFY INTO 2-LEVEL SUB-TOPIC > MICRO-TOPIC: Read every question in the PDF(s), fix OCR typos, and tag every question using the exact 2-level hierarchy "Main NCERT Sub-Topic > Detailed Micro-Topic" (e.g. "Blood: Plasma & Formed Elements > WBCs (Granulocytes & Agranulocytes)" or "Cardiac Cycle > Joint Diastole & Heart Sounds"). Use 4-8 Main Sub-Topics and 2-5 Detailed Micro-Topics under each Main Sub-Topic so nothing is overcrowded.`,
    `2. AUDIT MISSING HIGH-PROBABILITY NEET CONCEPTS & GENERATE TRICKY MULTI-CONCEPT QUESTIONS (MIN 5 TO MAX 60 PER TOPIC): After extracting all PDF questions, audit every NCERT sub-topic/micro-topic of "${chapter}" to find missing or under-tested high-chance NEET 2027 concepts. For EACH sub-topic, generate a minimum of 5 fresh AI questions and expand high-weightage topics up to a maximum of 60 total questions per topic (combining PDF + AI questions, strictly zero duplicates). Focus heavily on tricky multi-concept NTA NEET formats: (a) Statement-I & Statement-II, (b) Assertion-Reason, (c) Match the Column, (d) Find the INCORRECT / EXCEPT statement traps, (e) Multi-concept application/numerical twists linking 2+ concepts, and (f) Hidden NCERT line, table & exception traps. Tag AI-generated questions with "tag": "ncert_trap" | "curiosity" | "nta_mcq" and accurate "difficulty": "Easy" | "Medium" | "Hard".`,
    `3. EXTRACT ALL DIAGRAMS / GRAPHS / ORGANIC STRUCTURES: Whenever a question contains a figure, graph, circuit, biological diagram, or chemical structure, crop/extract that image cleanly and save it inside an "images/" folder as "images/q<number>.png" (e.g. "images/q12.png"). Reference it in JSON using "imageFile": "images/q12.png" (leave "imageFile": null if text-only).`,
    `4. BUILD ONE ZIP ARCHIVE: Save "questions.json" + the "images/" folder together inside ONE .zip file with this exact JSON schema:`,
    `{`,
    `  "subject": "${subject}",`,
    `  "chapter": "${chapter}",`,
    `  "questions": [`,
    `    {`,
    `      "subtopic": "Main NCERT Sub-Topic > Detailed Micro-Topic",`,
    `      "difficulty": "Easy" | "Medium" | "Hard",`,
    `      "tag": "dpp" | "pyq" | "nta_mcq" | "curiosity" | "ncert_trap",`,
    `      "prompt": "Full clean question text",`,
    `      "imageFile": "images/q1.png or null",`,
    `      "options": ["Option A", "Option B", "Option C", "Option D"],`,
    `      "correctIndex": 0,`,
    `      "explanation": "Short crisp NCERT/formula explanation"`,
    `    }`,
    `  ]`,
    `}`,
    ``,
    `Verify the ZIP contains both questions.json and every referenced file in images/, then provide the direct download link for the ZIP file.`,
  ].join("\n");
}

export function canonicalQuestionKey(prompt: string): string {
  return prompt
    .toLowerCase()
    .replace(/^(?:q\.?\s*\d+|\(\d+\)|\d+[\)\.\:\-])\s*/i, "")
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeSignificant(norm: string): Set<string> {
  return new Set(norm.split(" ").filter((w) => w.length >= 3));
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * 2-Stage Anti-Overlap Question Deduplicator:
 * - Stage A: Exact canonical fingerprint (ignores Q.12 numbering, punctuation, extra spaces)
 * - Stage B: High Jaccard similarity (>= 0.82) + matching correctIndex (catches OCR/DPP near-duplicates)
 * Keeps the richer version (prefers questions that have a diagram imageKey or longer explanation).
 */
export function deduplicateQuestions(
  incoming: BankQuestion[],
  existing: BankQuestion[] = []
): { unique: BankQuestion[]; removedCount: number } {
  const kept: BankQuestion[] = [];
  const keptKeys: string[] = [];
  const keptTokens: Set<string>[] = [];

  const tryInsert = (q: BankQuestion): boolean => {
    const key = canonicalQuestionKey(q.prompt);
    if (!key) return false;
    const tokens = tokenizeSignificant(key);

    for (let i = 0; i < kept.length; i += 1) {
      const exactMatch = keptKeys[i] === key;
      const nearMatch =
        !exactMatch &&
        kept[i].correctIndex === q.correctIndex &&
        tokens.size >= 5 &&
        keptTokens[i].size >= 5 &&
        jaccardSimilarity(tokens, keptTokens[i]) >= 0.82;

      if (exactMatch || nearMatch) {
        // Prefer keeping whichever copy has an attached diagram image or richer explanation
        const existingScore =
          (kept[i].imageKey ? 4 : 0) +
          (kept[i].explanation.length > 15 ? 2 : 0) +
          (kept[i].isImportant ? 2 : 0) +
          kept[i].solvedCount +
          kept[i].wrongCount;
        const incomingScore =
          (q.imageKey ? 4 : 0) +
          (q.explanation.length > 15 ? 2 : 0) +
          (q.isImportant ? 2 : 0) +
          q.solvedCount +
          q.wrongCount;

        if (incomingScore > existingScore) {
          const prevItem = kept[i];
          const prevBest = prevItem.bestSolveTimeSec;
          const nextBest = q.bestSolveTimeSec;
          const mergedBest =
            typeof prevBest === "number" && typeof nextBest === "number"
              ? Math.min(prevBest, nextBest)
              : nextBest ?? prevBest;
          kept[i] = {
            ...q,
            isImportant: prevItem.isImportant || q.isImportant,
            wrongCount: Math.max(prevItem.wrongCount, q.wrongCount),
            solvedCount: Math.max(prevItem.solvedCount, q.solvedCount),
            lastSolveTimeSec: q.lastSolveTimeSec ?? prevItem.lastSolveTimeSec,
            bestSolveTimeSec: mergedBest,
            totalSolveTimeSec:
              (prevItem.totalSolveTimeSec ?? 0) + (q.totalSolveTimeSec ?? 0) || undefined,
          };
          keptKeys[i] = key;
          keptTokens[i] = tokens;
        }
        return false;
      }
    }

    kept.push(q);
    keptKeys.push(key);
    keptTokens.push(tokens);
    return true;
  };

  let removedCount = 0;
  for (const q of existing) {
    if (!tryInsert(q)) removedCount += 1;
  }
  for (const q of incoming) {
    if (!tryInsert(q)) removedCount += 1;
  }

  return { unique: kept, removedCount };
}

/**
 * Prevents timeline checkpoints from overlapping or firing back-to-back
 * by enforcing a minimum gap (default 45s) between consecutive markers.
 */
export function enforceNonOverlappingMarkers(
  markers: TimelineMarker[],
  minGapSec = 45
): TimelineMarker[] {
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
  const out: TimelineMarker[] = [];
  for (const m of sorted) {
    const prev = out[out.length - 1];
    if (!prev) {
      out.push(m);
      continue;
    }
    if (m.subtopic.trim().toLowerCase() === prev.subtopic.trim().toLowerCase()) {
      continue;
    }
    if (m.timeSec - prev.timeSec < minGapSec) {
      out.push({ ...m, timeSec: prev.timeSec + minGapSec });
    } else {
      out.push(m);
    }
  }
  return out;
}

export function splitSubtopicHierarchy(rawSubtopic: string): {
  main: string;
  micro: string | null;
} {
  const clean = (rawSubtopic || "General Concept").trim();
  const sepMatch = clean.match(/\s*(?:>|::|→|»)\s*/);
  if (sepMatch && sepMatch.index !== undefined) {
    const main = clean.slice(0, sepMatch.index).trim() || "General Concept";
    const micro = clean.slice(sepMatch.index + sepMatch[0].length).trim() || null;
    return { main, micro };
  }
  return { main: clean || "General Concept", micro: null };
}
