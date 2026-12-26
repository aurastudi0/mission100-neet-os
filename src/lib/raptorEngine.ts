export type RaptorDifficulty = "core" | "high_yield" | "boss";

export interface RaptorQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  topicTag: string;
  difficulty: RaptorDifficulty;
}

export interface RaptorQuizPack {
  chapter: string;
  topic: string;
  subject: string;
  source: "gemini_pro" | "json_upload" | "clipboard" | "starter";
  createdAt: string;
  questions: RaptorQuestion[];
}

export interface RaptorGateRecord {
  id: string;
  chapter: string;
  topic: string;
  lectureId?: string;
  correct: number;
  total: number;
  marks: number;
  maxMarks: number;
  accuracy: number;
  xpEarned: number;
  passed: boolean;
  completedAt: string;
}

export interface RaptorTelemetrySnapshot {
  activeChapter: string | null;
  activeVideoTitle: string | null;
  studyMinutes: number;
  driftMinutes: number;
  shortsBlocked: number;
  lastSyncedAt: string | null;
  source: "extension" | "webapp";
}

export interface RaptorDayState {
  xp: number;
  combo: number;
  bestCombo: number;
  clearedGateIds: string[];
  gates: RaptorGateRecord[];
  telemetry: RaptorTelemetrySnapshot;
  updatedAt: string;
}

export interface RaptorLectureStep {
  id: string;
  chapter: string;
  topic: string;
  sub_subject: string;
  lecture_no: string;
  isCompleted: boolean;
  is_backlog?: boolean;
  start_min?: number;
}

export interface RaptorFlightTelemetry {
  totalSteps: number;
  completedSteps: number;
  remainingSteps: number;
  progressPct: number;
  driftMinutes: number;
  bufferTo2PMMinutes: number;
  status: "ahead" | "on_track" | "tight" | "delayed";
  statusLabel: string;
  recoveryNote: string;
  nextStep: RaptorLectureStep | null;
}

export const EMPTY_RAPTOR_DAY_STATE: RaptorDayState = {
  xp: 0,
  combo: 0,
  bestCombo: 0,
  clearedGateIds: [],
  gates: [],
  telemetry: {
    activeChapter: null,
    activeVideoTitle: null,
    studyMinutes: 0,
    driftMinutes: 0,
    shortsBlocked: 0,
    lastSyncedAt: null,
    source: "webapp",
  },
  updatedAt: "",
};

export function parseRaptorDayState(raw: string | null | undefined): RaptorDayState {
  if (!raw) return { ...EMPTY_RAPTOR_DAY_STATE, telemetry: { ...EMPTY_RAPTOR_DAY_STATE.telemetry } };
  try {
    const parsed = JSON.parse(raw) as Partial<RaptorDayState>;
    const telemetryRaw = parsed.telemetry;
    return {
      xp: typeof parsed.xp === "number" && Number.isFinite(parsed.xp) ? parsed.xp : 0,
      combo: typeof parsed.combo === "number" && Number.isFinite(parsed.combo) ? parsed.combo : 0,
      bestCombo: typeof parsed.bestCombo === "number" && Number.isFinite(parsed.bestCombo) ? parsed.bestCombo : 0,
      clearedGateIds: Array.isArray(parsed.clearedGateIds)
        ? parsed.clearedGateIds.filter((x): x is string => typeof x === "string")
        : [],
      gates: Array.isArray(parsed.gates) ? parsed.gates.slice(-24) : [],
      telemetry: {
        activeChapter:
          telemetryRaw && typeof telemetryRaw.activeChapter === "string" ? telemetryRaw.activeChapter : null,
        activeVideoTitle:
          telemetryRaw && typeof telemetryRaw.activeVideoTitle === "string" ? telemetryRaw.activeVideoTitle : null,
        studyMinutes:
          telemetryRaw && typeof telemetryRaw.studyMinutes === "number" && Number.isFinite(telemetryRaw.studyMinutes)
            ? Math.max(0, Math.round(telemetryRaw.studyMinutes))
            : 0,
        driftMinutes:
          telemetryRaw && typeof telemetryRaw.driftMinutes === "number" && Number.isFinite(telemetryRaw.driftMinutes)
            ? Math.max(0, Math.round(telemetryRaw.driftMinutes))
            : 0,
        shortsBlocked:
          telemetryRaw && typeof telemetryRaw.shortsBlocked === "number" && Number.isFinite(telemetryRaw.shortsBlocked)
            ? Math.max(0, Math.round(telemetryRaw.shortsBlocked))
            : 0,
        lastSyncedAt:
          telemetryRaw && typeof telemetryRaw.lastSyncedAt === "string" ? telemetryRaw.lastSyncedAt : null,
        source: telemetryRaw?.source === "extension" ? "extension" : "webapp",
      },
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return { ...EMPTY_RAPTOR_DAY_STATE, telemetry: { ...EMPTY_RAPTOR_DAY_STATE.telemetry } };
  }
}

/**
 * Generates an NTA NEET 2019-2026 Skill-aligned prompt for Gemini Pro
 * that outputs a strict JSON Boss Gate pack ready for 1-click paste or .json upload.
 */
export function buildGeminiProNeetPrompt(params: {
  chapter: string;
  topic?: string;
  subject?: string;
  questionCount?: number;
}): string {
  const count = Math.min(10, Math.max(3, params.questionCount ?? 5));
  const subject = params.subject || "NEET";
  const topicLine = params.topic && params.topic.trim() ? `Specific Topic / Lecture: ${params.topic.trim()}\n` : "";

  return [
    `Act as an NTA NEET 2019–2026 Question Pattern Analyst (NCERT Line-by-Line + High-Yield Trap Specialist).`,
    `Create a ${count}-question Boss Gate quiz for my Mission 100 Discipline OS.`,
    `Subject: ${subject}`,
    `Chapter: ${params.chapter}`,
    topicLine.trim(),
    `Rules:`,
    `1. Strictly follow NTA NEET 2019–2026 trends: include Conceptual, Statement I/II, Assertion-Reason, and Numerical/NCERT-trap questions.`,
    `2. Output ONLY ONE valid JSON code block (no extra text before or after) so I can 1-click Copy or save as .json.`,
    `3. Every question MUST have exactly 4 concise options and a crisp 1-2 line NCERT/formula explanation.`,
    ``,
    `Return exact JSON schema:`,
    "```json",
    JSON.stringify(
      {
        chapter: params.chapter,
        topic: params.topic || params.chapter,
        subject,
        questions: [
          {
            id: "q1",
            question: "Exact NTA NEET-style question text here",
            options: ["Option A", "Option B", "Option C", "Option D"],
            answerIndex: 0,
            explanation: "Crisp 1-2 line NCERT concept or formula proof.",
            topicTag: "High-Yield Concept",
            difficulty: "high_yield",
          },
        ],
      },
      null,
      2
    ),
    "```",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function normalizeDifficulty(val: unknown): RaptorDifficulty {
  if (val === "core" || val === "high_yield" || val === "boss") return val;
  return "high_yield";
}

function coerceAnswerIndex(raw: unknown, options: string[]): 0 | 1 | 2 | 3 {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 3) {
    return raw as 0 | 1 | 2 | 3;
  }
  if (typeof raw === "string") {
    const clean = raw.trim().toUpperCase();
    if (clean === "A" || clean === "0" || clean === "1") return clean === "1" ? 0 : (clean === "A" ? 0 : 0);
    if (clean === "B") return 1;
    if (clean === "C") return 2;
    if (clean === "D") return 3;
    const idx = options.findIndex((o) => o.trim().toLowerCase() === raw.trim().toLowerCase());
    if (idx >= 0 && idx <= 3) return idx as 0 | 1 | 2 | 3;
  }
  return 0;
}

/**
 * Bulletproof parser for Gemini Pro copied text or uploaded .json files.
 * Strips markdown fences, leading/trailing prose, and trailing commas.
 */
export function parseRaptorQuizPayload(
  rawText: string,
  fallback: { chapter: string; topic?: string; subject?: string; source: RaptorQuizPack["source"] }
): { ok: true; pack: RaptorQuizPack } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: "Empty input — Gemini থেকে JSON কপি করে পেস্ট বা আপলোড করো।" };
  }

  // Extract JSON from ```json ... ``` fence if present, else outermost { ... } or [ ... ]
  let candidate = trimmed;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidate = fenceMatch[1].trim();
  } else {
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    const firstBracket = trimmed.indexOf("[");
    const lastBracket = trimmed.lastIndexOf("]");
    if (firstBrace !== -1 && lastBrace > firstBrace && (firstBracket === -1 || firstBrace < firstBracket)) {
      candidate = trimmed.slice(firstBrace, lastBrace + 1);
    } else if (firstBracket !== -1 && lastBracket > firstBracket) {
      candidate = trimmed.slice(firstBracket, lastBracket + 1);
    }
  }

  // Remove trailing commas before } or ]
  candidate = candidate.replace(/,\s*([}\]])/g, "$1");

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return {
      ok: false,
      error: "JSON ফরম্যাট সঠিক নয়। Gemini-র JSON কোড ব্লকটা পুরোটা কপি করে আবার চেষ্টা করো।",
    };
  }

  const rootObj = Array.isArray(parsed)
    ? { questions: parsed }
    : parsed && typeof parsed === "object"
    ? (parsed as Record<string, unknown>)
    : null;

  if (!rootObj) {
    return { ok: false, error: "JSON-এর ভেতর কোনো প্রশ্ন পাওয়া যায়নি।" };
  }

  const rawQuestions = Array.isArray(rootObj.questions) ? rootObj.questions : [];
  const validQuestions: RaptorQuestion[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const item = rawQuestions[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const qText =
      typeof rec.question === "string"
        ? rec.question.trim()
        : typeof rec.q === "string"
        ? rec.q.trim()
        : "";
    const optsRaw = Array.isArray(rec.options) ? rec.options : [];
    const opts = optsRaw
      .map((o) => (typeof o === "string" ? o.trim() : String(o ?? "").trim()))
      .filter((o) => o.length > 0);

    if (!qText || opts.length < 4) continue;

    const fourOpts: [string, string, string, string] = [opts[0], opts[1], opts[2], opts[3]];
    const ansIdx = coerceAnswerIndex(
      rec.answerIndex !== undefined ? rec.answerIndex : rec.answer ?? rec.correctIndex,
      fourOpts
    );

    validQuestions.push({
      id: typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : `q-${i + 1}`,
      question: qText,
      options: fourOpts,
      answerIndex: ansIdx,
      explanation:
        typeof rec.explanation === "string" && rec.explanation.trim()
          ? rec.explanation.trim()
          : "NCERT কনসেপ্ট ও ফর্মুলা মিলিয়ে সঠিক উত্তর যাচাই করো।",
      topicTag:
        typeof rec.topicTag === "string" && rec.topicTag.trim() ? rec.topicTag.trim() : "NTA NEET",
      difficulty: normalizeDifficulty(rec.difficulty),
    });
  }

  if (validQuestions.length === 0) {
    return {
      ok: false,
      error: "JSON-এ কমপক্ষে ১টি বৈধ ৪-অপশনের NEET প্রশ্ন থাকা দরকার।",
    };
  }

  return {
    ok: true,
    pack: {
      chapter:
        typeof rootObj.chapter === "string" && rootObj.chapter.trim()
          ? rootObj.chapter.trim()
          : fallback.chapter,
      topic:
        typeof rootObj.topic === "string" && rootObj.topic.trim()
          ? rootObj.topic.trim()
          : fallback.topic || fallback.chapter,
      subject:
        typeof rootObj.subject === "string" && rootObj.subject.trim()
          ? rootObj.subject.trim()
          : fallback.subject || "NEET",
      source: fallback.source,
      createdAt: new Date().toISOString(),
      questions: validQuestions.slice(0, 15),
    },
  };
}

/**
 * Flight Computer: Real-time Delay & Drift Analyzer against the 08:00 AM–12:40 PM block
 * and the 2:00 PM (840 min IST) Exam Clock Window.
 */
export function computeRaptorFlightTelemetry(
  lectures: RaptorLectureStep[],
  nowMinutesIST: number,
  raptorState: RaptorDayState
): RaptorFlightTelemetry {
  const totalSteps = lectures.length;
  const completedSteps = lectures.filter((l) => l.isCompleted).length;
  const remainingSteps = Math.max(0, totalSteps - completedSteps);
  const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 100;
  const nextStep = lectures.find((l) => !l.isCompleted) ?? null;

  const WINDOW_START = 480; // 08:00 AM IST
  const WINDOW_END = 760; // 12:40 PM IST
  const TEST_START = 840; // 02:00 PM IST
  const AVG_LECTURE_MIN = 55; // 1.5x recorded average

  const estRemainingWorkMin = remainingSteps * AVG_LECTURE_MIN;
  const effectiveNow = Math.max(WINDOW_START, nowMinutesIST);
  const projectedFinishMin = effectiveNow + estRemainingWorkMin;
  const bufferTo2PMMinutes = TEST_START - projectedFinishMin;

  // Calculate schedule drift: how many minutes behind expected pace + tracked distraction drift
  let expectedDoneByNow = 0;
  if (totalSteps > 0 && nowMinutesIST > WINDOW_START) {
    const windowProgress = Math.min(1, (nowMinutesIST - WINDOW_START) / (WINDOW_END - WINDOW_START));
    expectedDoneByNow = Math.floor(windowProgress * totalSteps);
  }
  const behindSteps = Math.max(0, expectedDoneByNow - completedSteps);
  const paceDrift = behindSteps * 25 + raptorState.telemetry.driftMinutes;

  let status: RaptorFlightTelemetry["status"] = "on_track";
  let statusLabel = "Nominal Trajectory";
  let recoveryNote = "বর্তমান পেস ধরে রাখলে 2:00 PM টেস্টের আগে নিরাপদ বাফার থাকবে।";

  if (remainingSteps === 0) {
    status = "ahead";
    statusLabel = "Orbit Achieved · All Clear";
    recoveryNote = "আজকের সব লেকচার/টপিক ক্লিয়ার! 2:00 PM Exam Clock-এর জন্য ১০০% রেডি।";
  } else if (bufferTo2PMMinutes < 0) {
    status = "delayed";
    statusLabel = `Delay Alert (${Math.abs(bufferTo2PMMinutes)}m Over)`;
    recoveryNote = "1.75x রিকভারি স্প্রিন্ট চালু করো এবং নন-স্টাডি ড্রিফট ০ রাখো, যাতে 2:00 PM টেস্ট মিস না হয়।";
  } else if (bufferTo2PMMinutes < 45 || paceDrift >= 25) {
    status = "tight";
    statusLabel = `Tight Buffer (+${bufferTo2PMMinutes}m)`;
    recoveryNote = `মাত্র ${bufferTo2PMMinutes} মিনিট বাফার আছে—পরের টপিকটা বিরতি ছাড়াই Boss Gate দিয়ে লক করো।`;
  } else if (nowMinutesIST < WINDOW_START || completedSteps > expectedDoneByNow) {
    status = "ahead";
    statusLabel = `Ahead of Schedule (+${bufferTo2PMMinutes}m)`;
    recoveryNote = "চমৎকার গতি! প্রতিটি টপিক শেষে ৩–৫টি NEET Gate সলভ করেই পরের ধাপে যাও।";
  }

  return {
    totalSteps,
    completedSteps,
    remainingSteps,
    progressPct,
    driftMinutes: paceDrift,
    bufferTo2PMMinutes,
    status,
    statusLabel,
    recoveryNote,
    nextStep,
  };
}

/**
 * Built-in instant NEET Recall Gate so the user can launch a quick check even without Gemini Pro.
 */
export function createStarterQuizPack(chapter: string, subject: string): RaptorQuizPack {
  return {
    chapter,
    topic: `${chapter} · Active Recall Gate`,
    subject,
    source: "starter",
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: "starter-1",
        question: `[${chapter}] NTA NEET 2019–2026 অনুযায়ী এই চ্যাপ্টারের সবচেয়ে হাই-ইয়েল্ড NCERT অংশ কোনটি আগে রিভিশন করা উচিত?`,
        options: [
          "NCERT Summary, Bold Keywords, Exceptions ও Solved Examples",
          "শুধুমাত্র বাইরের কঠিন রেফারেন্স বইয়ের অতিরিক্ত থিওরি",
          "ডায়াগ্রাম ও গ্রাফ বাদ দিয়ে শুধু সংজ্ঞা মুখস্থ করা",
          "PYQ না দেখে শুধু একবার পড়া",
        ],
        answerIndex: 0,
        explanation:
          "NTA NEET-এর ৮৫%+ প্রশ্ন সরাসরি NCERT Summary, Bold lines, Tables, Graphs এবং Solved Examples থেকে আসে।",
        topicTag: "NCERT Strategy",
        difficulty: "core",
      },
      {
        id: "starter-2",
        question: `তুমি এইমাত্র "${chapter}"-এর যে টপিকটি পড়লে, সেটির প্রধান ফর্মুলা/কনসেপ্ট কি বই না দেখে ৩টি পয়েন্টে মনে করতে পারছ?`,
        options: [
          "হ্যাঁ — মূল কনসেপ্ট, এক্সেপশন ও ফর্মুলা স্পষ্ট মনে আছে",
          "আংশিক মনে আছে, তবে ২ মিনিট রিভিশন করলে পরিষ্কার হবে",
          "এখনো ঝাপসা — ভিডিওটা ফাস্ট রিওয়াইন্ড করা দরকার",
          "এখনো টপিকটা শুরু করিনি",
        ],
        answerIndex: 0,
        explanation:
          "Active Recall ছাড়া শুধু ভিডিও দেখলে ২৪ ঘণ্টায় ৭০% ভুলে যাওয়ার ঝুঁকি থাকে। আসল NEET প্রশ্নের জন্য ওপরের 'Launch Gemini Pro' বাটনে ক্লিক করে চ্যাপ্টার-স্পেসিফিক JSON লোড করো।",
        topicTag: "Active Recall",
        difficulty: "high_yield",
      },
      {
        id: "starter-3",
        question: `NEET 660+ টার্গেটের জন্য "${chapter}" শেষ করার পর সঠিক পরবর্তী পদক্ষেপ কোনটি?`,
        options: [
          "সাথে সাথে এই চ্যাপ্টারের ৫টি NTA-প্যাটার্ন প্রশ্ন সলভ করে ১-পেজ ব্রেইন শিট আপডেট করা",
          "ভিডিও শেষ করেই YouTube Shorts বা অন্য ট্যাবে ব্রেক নেওয়া",
          "কোনো প্রশ্ন সলভ না করে পরের চ্যাপ্টারে চলে যাওয়া",
          "রিভিশন ছাড়া পরীক্ষার আগের দিন পর্যন্ত রেখে দেওয়া",
        ],
        answerIndex: 0,
        explanation:
          "লেকচারের ঠিক পরেই MCQ Boss Gate ক্লিয়ার করলে কনসেপ্ট লং-টার্ম মেমোরিতে লক হয়ে যায়।",
        topicTag: "Mission 100 Protocol",
        difficulty: "boss",
      },
    ],
  };
}
