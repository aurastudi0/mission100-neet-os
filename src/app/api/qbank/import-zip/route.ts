import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { uploadMediaAssetDirect } from "@/lib/b2";
import { getTodayIST } from "@/lib/dateLock";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { extractZipEntries, type ExtractedZipEntry } from "@/lib/zipExtract";
import {
  createQuestionId,
  deduplicateQuestions,
  makeChapterBankId,
  parseChapterBank,
  type BankQuestion,
  type ChapterQuestionBankPayload,
  type QuestionDifficulty,
  type QuestionSource,
  type QuestionTag,
} from "@/lib/questionBank";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RawZipQuestion {
  q?: string;
  prompt?: string;
  question?: string;
  subtopic?: string;
  microtopic?: string;
  sub_subtopic?: string;
  topic?: string;
  difficulty?: string;
  options?: unknown;
  correctIndex?: unknown;
  answerIndex?: unknown;
  answer?: unknown;
  explanation?: string;
  tag?: string;
  source?: string;
  imageFile?: string;
  image?: string;
  imagePath?: string;
  imageKey?: string;
  optionImageFiles?: unknown;
  optionImages?: unknown;
}

interface RawZipRoot {
  subject?: string;
  chapter?: string;
  questions?: RawZipQuestion[];
  topics?: Array<{
    title?: string;
    subtopic?: string;
    questions?: RawZipQuestion[];
  }>;
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function guessImageMime(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

function toDifficulty(val: unknown): QuestionDifficulty {
  const s = String(val || "").toLowerCase();
  if (s.includes("easy")) return "Easy";
  if (s.includes("hard") || s.includes("tough")) return "Hard";
  return "Medium";
}

function toTag(val: unknown): QuestionTag {
  const s = String(val || "").toLowerCase();
  if (s === "pyq") return "pyq";
  if (s === "ncert_trap" || s.includes("ncert") || s.includes("trap")) return "ncert_trap";
  if (s === "curiosity" || s.includes("curious")) return "curiosity";
  if (s === "dpp") return "dpp";
  return "nta_mcq";
}

function toSource(val: unknown): QuestionSource {
  const s = String(val || "").toLowerCase();
  if (s === "dpp_pdf" || s === "dpp") return "dpp_pdf";
  if (s === "ai_nta" || s === "ai_generated" || s === "ai") return "ai_nta";
  return "manual";
}

function toCorrectIdx(raw: RawZipQuestion): 0 | 1 | 2 | 3 {
  const cand =
    raw.correctIndex !== undefined
      ? raw.correctIndex
      : raw.answerIndex !== undefined
      ? raw.answerIndex
      : raw.answer;

  if (typeof cand === "string") {
    const up = cand.trim().toUpperCase();
    if (up === "A" || up === "0") return 0;
    if (up === "B" || up === "1") return 1;
    if (up === "C" || up === "2") return 2;
    if (up === "D" || up === "3") return 3;
  }
  const n = Number(cand);
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  return 0;
}

function toOptionsTuple(raw: unknown): [string, string, string, string] {
  if (!Array.isArray(raw)) return ["Option A", "Option B", "Option C", "Option D"];
  return [
    String(raw[0] ?? "Option A").trim() || "Option A",
    String(raw[1] ?? "Option B").trim() || "Option B",
    String(raw[2] ?? "Option C").trim() || "Option C",
    String(raw[3] ?? "Option D").trim() || "Option D",
  ];
}

export async function POST(req: NextRequest) {
  try {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const isAuthed = await verifySessionToken(cookieToken);
    if (!isAuthed) {
      return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
    }

    const formData = await req.formData();
    const zipFile = formData.get("file");
    const separateJsonFile = formData.get("jsonFile");
    const subjectInput = String(formData.get("subject") || "").trim();
    const chapterInput = String(formData.get("chapter") || "").trim();
    const bankIdInput = String(formData.get("bankId") || "").trim();
    const chaptersCatalogRaw = String(formData.get("chaptersCatalog") || "").trim();
    let chaptersCatalog: Array<{ subject: string; chapter: string; bankId: string }> = [];
    if (chaptersCatalogRaw) {
      try {
        const parsedCat = JSON.parse(chaptersCatalogRaw) as Array<{
          subject?: string;
          chapter?: string;
          bankId?: string;
        }>;
        if (Array.isArray(parsedCat)) {
          chaptersCatalog = parsedCat
            .filter((c) => c && typeof c.subject === "string" && typeof c.chapter === "string")
            .map((c) => ({
              subject: String(c.subject),
              chapter: String(c.chapter),
              bankId: String(c.bankId || makeChapterBankId(String(c.subject), String(c.chapter))),
            }));
        }
      } catch {
        chaptersCatalog = [];
      }
    }

    if (!(zipFile instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a .zip file containing questions.json and images." },
        { status: 400 }
      );
    }

    if (zipFile.size > 25 * 1024 * 1024) {
      return NextResponse.json(
        { error: "ZIP file must be under 25 MB." },
        { status: 400 }
      );
    }

    const zipBuffer = Buffer.from(await zipFile.arrayBuffer());
    const entries = extractZipEntries(zipBuffer);

    // Build image lookup map (by full relative path AND by basename, lowercase)
    const imageMap = new Map<string, ExtractedZipEntry>();
    let jsonEntry: ExtractedZipEntry | null = null;

    for (const entry of entries) {
      const lowerName = entry.name.toLowerCase();
      const lowerBase = entry.basename.toLowerCase();
      if (lowerBase.endsWith(".json")) {
        if (!jsonEntry || lowerBase === "questions.json") {
          jsonEntry = entry;
        }
        continue;
      }
      if (guessImageMime(entry.basename)) {
        imageMap.set(lowerName, entry);
        imageMap.set(lowerBase, entry);
      }
    }

    let rawJsonText = "";
    if (separateJsonFile instanceof File) {
      rawJsonText = await separateJsonFile.text();
    } else if (jsonEntry) {
      rawJsonText = jsonEntry.data.toString("utf8");
    } else {
      return NextResponse.json(
        { error: "No questions.json file found inside the ZIP archive." },
        { status: 400 }
      );
    }

    const cleanedJson = rawJsonText
      .replace(/^\uFEFF/, "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();

    const parsedUnknown: unknown = JSON.parse(cleanedJson);
    const rawItems: Array<{ q: RawZipQuestion; subtopicHint: string }> = [];
    let jsonDeclaredSubject = "";
    let jsonDeclaredChapter = "";

    if (Array.isArray(parsedUnknown)) {
      for (const item of parsedUnknown) {
        if (item && typeof item === "object") {
          rawItems.push({ q: item as RawZipQuestion, subtopicHint: "General Concept" });
        }
      }
    } else if (parsedUnknown && typeof parsedUnknown === "object") {
      const root = parsedUnknown as RawZipRoot;
      if (typeof root.subject === "string" && root.subject.trim()) {
        jsonDeclaredSubject = root.subject.trim();
      }
      if (typeof root.chapter === "string" && root.chapter.trim()) {
        jsonDeclaredChapter = root.chapter.trim();
      }
      if (Array.isArray(root.topics)) {
        for (const t of root.topics) {
          const hint = String(t.title || t.subtopic || "General Concept").trim();
          if (Array.isArray(t.questions)) {
            for (const q of t.questions) {
              rawItems.push({ q, subtopicHint: hint });
            }
          }
        }
      }
      if (Array.isArray(root.questions)) {
        for (const q of root.questions) {
          rawItems.push({ q, subtopicHint: "General Concept" });
        }
      }
    }

    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "questions.json did not contain any valid question items." },
        { status: 400 }
      );
    }

    // Auto-detect exact Yakeen 3.0 Subject & Chapter so accidental wrong-folder uploads never happen!
    const sampleCorpus = [
      jsonDeclaredSubject,
      jsonDeclaredChapter,
      zipFile.name.replace(/[_-]+/g, " "),
      ...rawItems.slice(0, 35).map((x) => `${x.q.subtopic || ""} ${x.q.topic || ""} ${x.subtopicHint || ""}`),
    ]
      .join(" ")
      .toLowerCase();

    const STOP_WORDS = new Set([
      "and", "the", "for", "with", "from", "into", "basic", "some", "principles",
      "chapter", "neet", "qbank", "zip", "dpp", "class", "part", "unit", "general",
    ]);

    let autoMatched: { subject: string; chapter: string; bankId: string; score: number } | null = null;
    for (const cat of chaptersCatalog) {
      const chapLower = cat.chapter.toLowerCase();
      let score = 0;

      // Strongest signal: JSON explicitly names this chapter (or close match)
      if (jsonDeclaredChapter) {
        const jChap = jsonDeclaredChapter.toLowerCase();
        if (jChap === chapLower || jChap.includes(chapLower) || chapLower.includes(jChap)) {
          score += 50;
        }
      }

      // Strong signal: ZIP filename or JSON subtopics match distinctive words of chapter name
      const words = chapLower
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
      let matchedWords = 0;
      for (const w of words) {
        if (sampleCorpus.includes(w)) {
          matchedWords += 1;
          score += 6;
        }
      }
      if (words.length > 0 && matchedWords === words.length) {
        score += 15;
      }
      if (
        jsonDeclaredSubject &&
        cat.subject.toLowerCase() === jsonDeclaredSubject.toLowerCase()
      ) {
        score += 10;
      }

      if (score >= 12 && (!autoMatched || score > autoMatched.score)) {
        autoMatched = { ...cat, score };
      }
    }

    const subject = autoMatched?.subject || jsonDeclaredSubject || subjectInput || "General";
    const chapter = autoMatched?.chapter || jsonDeclaredChapter || chapterInput || "General";
    const bankId =
      autoMatched?.bankId ||
      (jsonDeclaredChapter ? makeChapterBankId(subject, chapter) : bankIdInput || makeChapterBankId(subject, chapter));
    const autoRouted = Boolean(
      autoMatched &&
        (autoMatched.chapter.toLowerCase() !== chapterInput.toLowerCase() ||
          autoMatched.subject.toLowerCase() !== subjectInput.toLowerCase())
    );
    const dateISO = getTodayIST();

    // Upload referenced images to Backblaze B2 (deduplicated by zip entry name)
    const uploadedKeyCache = new Map<string, string>();
    let uploadedImagesCount = 0;

    const resolveAndUploadImage = async (ref?: string | null): Promise<string | undefined> => {
      if (!ref || typeof ref !== "string") return undefined;
      const trimmed = ref.trim();
      if (!trimmed) return undefined;
      if (trimmed.startsWith("study/") || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        return trimmed;
      }

      const norm = trimmed.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
      const base = norm.split("/").pop() || norm;
      const entry = imageMap.get(norm) ?? imageMap.get(base);
      if (!entry) return undefined;

      const cached = uploadedKeyCache.get(entry.name);
      if (cached) return cached;

      const mime = guessImageMime(entry.basename) || "image/png";
      const { objectKey } = await uploadMediaAssetDirect({
        userId: "mission100-owner",
        dateISO,
        folder: "study",
        tag: `qb-zip-${bankId.slice(0, 28)}`,
        contentType: mime,
        body: entry.data,
      });

      uploadedKeyCache.set(entry.name, objectKey);
      uploadedImagesCount += 1;
      return objectKey;
    };

    const now = new Date().toISOString();
    const importedQuestions: BankQuestion[] = [];

    for (const { q, subtopicHint } of rawItems) {
      const prompt = String(q.prompt || q.q || q.question || "").trim();
      if (!prompt) continue;

      const baseSub =
        String(q.subtopic || q.topic || subtopicHint || "General Concept").trim() ||
        "General Concept";
      const microSub = String(q.microtopic || q.sub_subtopic || "").trim();
      const subtopic =
        microSub && !baseSub.includes(">") ? `${baseSub} > ${microSub}` : baseSub;

      const imageRef = q.imageKey || q.imageFile || q.imagePath || q.image;
      const imageKey = await resolveAndUploadImage(imageRef);

      let optionImageKeys:
        | [string | null, string | null, string | null, string | null]
        | undefined;
      const rawOptImgs = Array.isArray(q.optionImageFiles)
        ? q.optionImageFiles
        : Array.isArray(q.optionImages)
        ? q.optionImages
        : null;

      if (rawOptImgs && rawOptImgs.length > 0) {
        const resolved = await Promise.all([
          resolveAndUploadImage(typeof rawOptImgs[0] === "string" ? rawOptImgs[0] : null),
          resolveAndUploadImage(typeof rawOptImgs[1] === "string" ? rawOptImgs[1] : null),
          resolveAndUploadImage(typeof rawOptImgs[2] === "string" ? rawOptImgs[2] : null),
          resolveAndUploadImage(typeof rawOptImgs[3] === "string" ? rawOptImgs[3] : null),
        ]);
        const tuple: [string | null, string | null, string | null, string | null] = [
          resolved[0] ?? null,
          resolved[1] ?? null,
          resolved[2] ?? null,
          resolved[3] ?? null,
        ];
        if (tuple.some((x) => x !== null)) {
          optionImageKeys = tuple;
        }
      }

      importedQuestions.push({
        id: createQuestionId(),
        subject,
        chapter,
        subtopic,
        difficulty: toDifficulty(q.difficulty),
        prompt,
        imageKey,
        options: toOptionsTuple(q.options),
        optionImageKeys,
        correctIndex: toCorrectIdx(q),
        explanation: String(q.explanation || "").trim(),
        tag: toTag(q.tag),
        source: toSource(q.source),
        isImportant: false,
        wrongCount: 0,
        solvedCount: 0,
        createdAt: now,
      });
    }

    // Load existing Chapter Question Bank from Supabase & merge cleanly (permanent storage)
    const supabase = getAdminSupabase();
    const { data: existingRow } = await supabase
      .from("user_class_overrides")
      .select("custom_chapter")
      .eq("user_id", "mission100-owner")
      .eq("lecture_id", bankId)
      .maybeSingle();

    const existingBank = parseChapterBank(existingRow?.custom_chapter);
    const existingQuestions = existingBank?.questions ?? [];
    const { unique: dedupedQuestions, removedCount } = deduplicateQuestions(
      importedQuestions,
      existingQuestions
    );
    const addedCount = Math.max(0, dedupedQuestions.length - existingQuestions.length);

    const mergedBank: ChapterQuestionBankPayload = {
      version: 1,
      bankId,
      subject,
      chapter,
      questions: dedupedQuestions,
      updatedAt: now,
    };

    const { error: upsertErr } = await supabase.from("user_class_overrides").upsert(
      {
        user_id: "mission100-owner",
        lecture_id: bankId,
        schedule_date: dateISO,
        custom_start_24: "08:00",
        is_completed: mergedBank.questions.length > 0,
        is_custom_block: false,
        custom_sub_subject: subject,
        custom_chapter: JSON.stringify(mergedBank),
        updated_at: now,
      },
      { onConflict: "user_id,lecture_id" }
    );

    if (upsertErr) {
      return NextResponse.json(
        { error: `Database save failed: ${upsertErr.message}` },
        { status: 500 }
      );
    }

    const subtopics = Array.from(new Set(mergedBank.questions.map((q) => q.subtopic)));

    return NextResponse.json({
      ok: true,
      bank: mergedBank,
      addedCount,
      duplicateSkipped: removedCount,
      uploadedImagesCount,
      subtopics,
      autoRouted,
      targetSubject: subject,
      targetChapter: chapter,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "ZIP import failed" },
      { status: 500 }
    );
  }
}
