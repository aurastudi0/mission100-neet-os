"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BookMarked,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  FolderArchive,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { compressWorkoutImage } from "@/lib/compressImage";
import {
  buildMasterAiOrganizerPrompt,
  buildMasterAiZipBuilderPrompt,
  createQuestionId,
  deduplicateQuestions,
  DIFFICULTY_META,
  formatSecToMMSS,
  formatSolveTime,
  getNeetPaceMeta,
  makeChapterBankId,
  parseImportedQuestions,
  QUESTION_TAG_META,
  resolveQuestionImageSrc,
  splitSubtopicHierarchy,
  type BankQuestion,
  type ChapterOption,
  type ChapterQuestionBankPayload,
  type QuestionDifficulty,
  type QuestionTag,
} from "@/lib/questionBank";

interface QuestionBankStudioProps {
  chapters: ChapterOption[];
  banksById: Record<string, ChapterQuestionBankPayload>;
  selectedDate: string;
  isLocked: boolean;
  externalSubjectFilter?: string;
  externalSearchQuery?: string;
  onSaveBank: (payload: ChapterQuestionBankPayload, toastMsg?: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

type BankTab = "browse" | "add" | "wrong" | "important";

interface DppAnalyzeApiResult {
  ok?: boolean;
  mode?: "gemini" | "fallback";
  pack?: {
    topics?: Array<{
      title?: string;
      questions?: Array<{
        q?: string;
        options?: string[];
        answerIndex?: number;
        explanation?: string;
        source?: string;
      }>;
    }>;
  };
  fallbackPrompt?: string;
  error?: string;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const PAGE_SIZE = 25;

export function QuestionBankStudio({
  chapters,
  banksById,
  selectedDate,
  isLocked,
  externalSubjectFilter = "ALL",
  externalSearchQuery = "",
  onSaveBank,
  onNotify,
}: QuestionBankStudioProps) {
  const [activeTab, setActiveTab] = useState<BankTab>("browse");

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const c of chapters) set.add(c.subject);
    return Array.from(set);
  }, [chapters]);

  const initialSubject =
    externalSubjectFilter !== "ALL" && subjects.includes(externalSubjectFilter)
      ? externalSubjectFilter
      : subjects[0] || "Organic Chemistry";

  const [selectedSubject, setSelectedSubject] = useState<string>(initialSubject);

  const effectiveSubject =
    externalSubjectFilter !== "ALL" && subjects.includes(externalSubjectFilter)
      ? externalSubjectFilter
      : selectedSubject;

  const subjectChapters = useMemo(
    () => chapters.filter((c) => c.subject === effectiveSubject),
    [chapters, effectiveSubject]
  );

  const [selectedChapterName, setSelectedChapterName] = useState<string>(
    subjectChapters[0]?.chapter || ""
  );

  const activeChapter = useMemo(() => {
    const found = subjectChapters.find((c) => c.chapter === selectedChapterName);
    return found ?? subjectChapters[0] ?? null;
  }, [subjectChapters, selectedChapterName]);

  const activeBankId = activeChapter
    ? activeChapter.bankId
    : makeChapterBankId(effectiveSubject, "General");

  const activeBank = banksById[activeBankId] ?? null;
  const chapterQuestions = useMemo(() => activeBank?.questions ?? [], [activeBank]);

  const [subtopicFilter, setSubtopicFilter] = useState<string>("ALL");
  const [breakingSubtopics, setBreakingSubtopics] = useState<boolean>(false);
  const [microtopicFilter, setMicrotopicFilter] = useState<string>("ALL");
  const [showMovePanel, setShowMovePanel] = useState<boolean>(false);
  const [moveTargetSubject, setMoveTargetSubject] = useState<string>("Zoology");
  const [moveTargetChapter, setMoveTargetChapter] = useState<string>("");
  const [difficultyFilter, setDifficultyFilter] = useState<"ALL" | QuestionDifficulty>("ALL");
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Practice interaction state + Individual Question Solve Timer
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [activeTimerQId, setActiveTimerQId] = useState<string | null>(null);
  const [elapsedByQId, setElapsedByQId] = useState<Record<string, number>>({});
  const [solveTimeByQId, setSolveTimeByQId] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!activeTimerQId) return;
    if (selectedAnswers[activeTimerQId] !== undefined) {
      setActiveTimerQId(null);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedByQId((prev) => ({
        ...prev,
        [activeTimerQId]: (prev[activeTimerQId] ?? 0) + 1,
      }));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimerQId, selectedAnswers]);
  const [savingBusy, setSavingBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipSummary, setZipSummary] = useState<string>("");
  const [uploadingImgId, setUploadingImgId] = useState<string | null>(null);

  // Manual add form state
  const [manualSubtopic, setManualSubtopic] = useState("");
  const [manualTag, setManualTag] = useState<QuestionTag>("curiosity");
  const [manualDifficulty, setManualDifficulty] = useState<QuestionDifficulty>("Medium");
  const [manualPrompt, setManualPrompt] = useState("");
  const [manualImageKey, setManualImageKey] = useState<string | null>(null);
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [manualCorrect, setManualCorrect] = useState<0 | 1 | 2 | 3>(0);
  const [manualExplanation, setManualExplanation] = useState("");

  // Bulk import & Master AI Prompt state
  const [bulkSubtopic, setBulkSubtopic] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [copiedMasterPrompt, setCopiedMasterPrompt] = useState(false);

  // DPP PDF upload state
  const [dppSubtopic, setDppSubtopic] = useState("");
  const [dppFileName, setDppFileName] = useState("");
  const [dppBase64, setDppBase64] = useState("");
  const [dppMimeType, setDppMimeType] = useState("application/pdf");
  const [dppCount, setDppCount] = useState(10);
  const [dppBusy, setDppBusy] = useState(false);
  const [dppProgress, setDppProgress] = useState<string>("");
  const [trickyMultiConcept, setTrickyMultiConcept] = useState<boolean>(true);
  const [dppFallbackPrompt, setDppFallbackPrompt] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const allBanksList = useMemo(() => Object.values(banksById), [banksById]);

  const allQuestions = useMemo(() => {
    const list: Array<{ bankId: string; q: BankQuestion }> = [];
    for (const bank of allBanksList) {
      for (const q of bank.questions) {
        list.push({ bankId: bank.bankId, q });
      }
    }
    return list;
  }, [allBanksList]);

  const wrongQuestions = useMemo(
    () => allQuestions.filter((item) => item.q.wrongCount > 0),
    [allQuestions]
  );

  const importantQuestions = useMemo(
    () => allQuestions.filter((item) => item.q.isImportant),
    [allQuestions]
  );

  const mainSubtopicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of chapterQuestions) {
      const { main } = splitSubtopicHierarchy(q.subtopic);
      map.set(main, (map.get(main) ?? 0) + 1);
    }
    return map;
  }, [chapterQuestions]);

  const chapterSubtopics = useMemo(
    () => ["ALL", ...Array.from(mainSubtopicCounts.keys())],
    [mainSubtopicCounts]
  );

  const microtopicCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (subtopicFilter === "ALL") return map;
    for (const q of chapterQuestions) {
      const { main, micro } = splitSubtopicHierarchy(q.subtopic);
      if (main === subtopicFilter && micro) {
        map.set(micro, (map.get(micro) ?? 0) + 1);
      }
    }
    return map;
  }, [chapterQuestions, subtopicFilter]);

  const activeMicrotopics = useMemo(
    () => (microtopicCounts.size > 0 ? ["ALL", ...Array.from(microtopicCounts.keys())] : []),
    [microtopicCounts]
  );

  const filteredChapterQuestions = useMemo(() => {
    const query = externalSearchQuery.trim().toLowerCase();
    return chapterQuestions.filter((q) => {
      const { main, micro } = splitSubtopicHierarchy(q.subtopic);
      if (subtopicFilter !== "ALL" && main !== subtopicFilter) return false;
      if (microtopicFilter !== "ALL" && micro !== microtopicFilter) return false;
      if (difficultyFilter !== "ALL" && q.difficulty !== difficultyFilter) return false;
      if (query) {
        const hit =
          q.prompt.toLowerCase().includes(query) ||
          q.subtopic.toLowerCase().includes(query) ||
          q.chapter.toLowerCase().includes(query) ||
          q.explanation.toLowerCase().includes(query);
        if (!hit) return false;
      }
      return true;
    });
  }, [chapterQuestions, subtopicFilter, microtopicFilter, difficultyFilter, externalSearchQuery]);

  async function uploadImageToB2(file: File, targetBankId: string): Promise<string | null> {
    if (isLocked) {
      onNotify("Strict Today-Only IST Lock: আজকের তারিখেই ছবি আপলোড করা যাবে");
      return null;
    }
    try {
      const compressed = await compressWorkoutImage(file, 1080, 0.8);
      const fd = new FormData();
      fd.append("file", compressed.file);
      fd.append("bankId", targetBankId);
      const res = await fetch("/api/qbank/image", { method: "POST", body: fd });
      const json = (await res.json()) as { ok?: boolean; objectKey?: string; error?: string };
      if (!res.ok || !json.objectKey) {
        onNotify(json.error || "Image upload failed");
        return null;
      }
      return json.objectKey;
    } catch (err) {
      onNotify(`Image upload error: ${(err as Error).message}`);
      return null;
    }
  }

  async function persistBank(
    bankId: string,
    subject: string,
    chapter: string,
    nextQuestions: BankQuestion[],
    toastMsg?: string
  ) {
    if (isLocked) {
      onNotify("Strict Today-Only IST Lock: আজকের তারিখেই Question Bank সেভ করা যাবে");
      return;
    }
    setSavingBusy(true);
    try {
      const payload: ChapterQuestionBankPayload = {
        version: 1,
        bankId,
        subject,
        chapter,
        questions: nextQuestions,
        updatedAt: new Date().toISOString(),
      };
      await onSaveBank(payload, toastMsg);
    } finally {
      setSavingBusy(false);
    }
  }

  async function handleBreakMicroTopics() {
    if (!activeChapter || !activeBank || breakingSubtopics) return;
    if (isLocked) {
      onNotify("Strict Today-Only IST Lock: আজকের তারিখেই Micro-Topics সেভ করা যাবে");
      return;
    }
    const targetPool =
      subtopicFilter === "ALL"
        ? chapterQuestions
        : chapterQuestions.filter((q) => splitSubtopicHierarchy(q.subtopic).main === subtopicFilter);

    if (targetPool.length === 0) {
      onNotify("এই টপিকে কোনো প্রশ্ন নেই");
      return;
    }

    setBreakingSubtopics(true);
    try {
      // Process in chunks of 60 so large topics never hit token limits
      const allMappings: Record<string, string> = {};
      for (let i = 0; i < targetPool.length; i += 60) {
        const chunk = targetPool.slice(i, i + 60);
        const res = await fetch("/api/qbank/break-subtopics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject: activeChapter.subject,
            chapter: activeChapter.chapter,
            mainTopic: subtopicFilter === "ALL" ? "" : subtopicFilter,
            questions: chunk.map((q) => ({
              id: q.id,
              prompt: q.prompt,
              subtopic: q.subtopic,
            })),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          mappings?: Record<string, string>;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          onNotify(data.error || "AI Micro-Topic Split ব্যর্থ হয়েছে");
          return;
        }
        if (data.mappings) {
          Object.assign(allMappings, data.mappings);
        }
      }

      const changedIds = Object.keys(allMappings);
      if (changedIds.length === 0) {
        onNotify("সব প্রশ্নের Micro-Topic ইতিমধ্যেই ঠিক আছে ✓");
        return;
      }

      const nextQuestions = chapterQuestions.map((q) =>
        allMappings[q.id] ? { ...q, subtopic: allMappings[q.id] } : q
      );

      await persistQuestions(
        activeBank.bankId,
        activeChapter.subject,
        activeChapter.chapter,
        nextQuestions,
        `✨ ${changedIds.length}টি প্রশ্ন নিখুঁত Micro-Topics-এ ভাগ করা হয়েছে ✓`
      );
      setMicrotopicFilter("ALL");
    } catch {
      onNotify("AI Micro-Topic Split-এ নেটওয়ার্ক সমস্যা হয়েছে");
    } finally {
      setBreakingSubtopics(false);
    }
  }

  async function handleAttachImageToExisting(bankId: string, questionId: string, file: File) {
    const bank = banksById[bankId];
    if (!bank) return;
    setUploadingImgId(questionId);
    try {
      const key = await uploadImageToB2(file, bankId);
      if (!key) return;
      const nextQuestions = bank.questions.map((q) =>
        q.id === questionId ? { ...q, imageKey: key } : q
      );
      await persistBank(bank.bankId, bank.subject, bank.chapter, nextQuestions, "Diagram attached (B2) ✓");
    } finally {
      setUploadingImgId(null);
    }
  }

  async function handleManualImageFile(file: File | null | undefined) {
    if (!file) return;
    setUploadingImgId("manual-new");
    try {
      const key = await uploadImageToB2(file, activeBankId);
      if (key) {
        setManualImageKey(key);
        onNotify("Question diagram uploaded to Backblaze B2 ✓");
      }
    } finally {
      setUploadingImgId(null);
    }
  }

  function handlePasteScreenshot(
    e: React.ClipboardEvent,
    onFile: (file: File) => void
  ) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          onFile(file);
          return;
        }
      }
    }
  }

  async function handleAnswerOption(bankId: string, question: BankQuestion, chosenIdx: number) {
    if (selectedAnswers[question.id] !== undefined) return;
    const solvedSec = Math.max(1, elapsedByQId[question.id] ?? 1);
    setSelectedAnswers((prev) => ({ ...prev, [question.id]: chosenIdx }));
    setSolveTimeByQId((prev) => ({ ...prev, [question.id]: solvedSec }));
    if (activeTimerQId === question.id) {
      setActiveTimerQId(null);
    }
    if (isLocked) return;

    const bank = banksById[bankId];
    if (!bank) return;

    const isRight = chosenIdx === question.correctIndex;
    const nextQuestions = bank.questions.map((item) => {
      if (item.id !== question.id) return item;
      const prevBest = item.bestSolveTimeSec;
      const nextBest = prevBest ? Math.min(prevBest, solvedSec) : solvedSec;
      const nextTotal = (item.totalSolveTimeSec ?? 0) + solvedSec;
      return {
        ...item,
        solvedCount: item.solvedCount + 1,
        wrongCount: isRight ? item.wrongCount : item.wrongCount + 1,
        lastSolveTimeSec: solvedSec,
        bestSolveTimeSec: nextBest,
        totalSolveTimeSec: nextTotal,
        lastAttemptedDate: selectedDate,
      };
    });

    await persistBank(
      bank.bankId,
      bank.subject,
      bank.chapter,
      nextQuestions,
      isRight
        ? `Correct ✓ (${formatSolveTime(solvedSec)})`
        : `Wrong (${formatSolveTime(solvedSec)}) · Added to Wrong Vault`
    );
  }

  function handleRetryQuestion(questionId: string) {
    setSelectedAnswers((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setSolveTimeByQId((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setElapsedByQId((prev) => ({ ...prev, [questionId]: 0 }));
    setActiveTimerQId(questionId);
  }

  async function handleToggleImportant(bankId: string, questionId: string) {
    const bank = banksById[bankId];
    if (!bank) return;
    const nextQuestions = bank.questions.map((q) =>
      q.id === questionId ? { ...q, isImportant: !q.isImportant } : q
    );
    const toggled = nextQuestions.find((q) => q.id === questionId);
    await persistBank(
      bank.bankId,
      bank.subject,
      bank.chapter,
      nextQuestions,
      toggled?.isImportant
        ? "Starred for Weekly Important Practice ★"
        : "Removed from Important Vault"
    );
  }

  async function handleResetWrong(bankId: string, questionId: string) {
    const bank = banksById[bankId];
    if (!bank) return;
    const nextQuestions = bank.questions.map((q) =>
      q.id === questionId ? { ...q, wrongCount: 0 } : q
    );
    await persistBank(
      bank.bankId,
      bank.subject,
      bank.chapter,
      nextQuestions,
      "Marked Mastered · Cleared from Wrong Vault ✓"
    );
  }

  async function handleDeleteQuestion(bankId: string, questionId: string) {
    const bank = banksById[bankId];
    if (!bank) return;
    const nextQuestions = bank.questions.filter((q) => q.id !== questionId);
    await persistBank(bank.bankId, bank.subject, bank.chapter, nextQuestions, "Question deleted");
  }

  async function handleAddManualQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChapter) return;
    if (!manualPrompt.trim() || !optA.trim() || !optB.trim()) {
      onNotify("প্রশ্ন এবং অন্তত Option A ও B লিখো");
      return;
    }

    const nextQ: BankQuestion = {
      id: createQuestionId(),
      subject: activeChapter.subject,
      chapter: activeChapter.chapter,
      subtopic: manualSubtopic.trim() || "General Concept",
      difficulty: manualDifficulty,
      prompt: manualPrompt.trim(),
      imageKey: manualImageKey || undefined,
      options: [
        optA.trim(),
        optB.trim(),
        optC.trim() || "None of these",
        optD.trim() || "All of these",
      ],
      correctIndex: manualCorrect,
      explanation: manualExplanation.trim(),
      tag: manualTag,
      source: "manual",
      isImportant: false,
      wrongCount: 0,
      solvedCount: 0,
      createdAt: new Date().toISOString(),
    };

    await persistBank(
      activeBankId,
      activeChapter.subject,
      activeChapter.chapter,
      [...chapterQuestions, nextQ],
      `Added to ${activeChapter.chapter} (${nextQ.subtopic}) ✓`
    );

    setManualPrompt("");
    setManualImageKey(null);
    setOptA("");
    setOptB("");
    setOptC("");
    setOptD("");
    setManualExplanation("");
  }

  async function handleBulkImport() {
    if (!activeChapter) return;
    const parsed = parseImportedQuestions(
      bulkText,
      activeChapter.subject,
      activeChapter.chapter,
      bulkSubtopic.trim() || "General Concept",
      "manual"
    );
    if (parsed.length === 0) {
      onNotify("কোনো বৈধ প্রশ্ন পাওয়া যায়নি — JSON বা Q/A/B/C/D/Ans ফরম্যাট চেক করো");
      return;
    }

    await persistBank(
      activeBankId,
      activeChapter.subject,
      activeChapter.chapter,
      [...chapterQuestions, ...parsed],
      `Imported ${parsed.length} questions into ${activeChapter.chapter} ✓`
    );
    setBulkText("");
    setActiveTab("browse");
  }

  function handleSelectDppFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onNotify("Merged PDF ফাইল 15MB-এর কম হতে হবে");
      return;
    }
    setDppFileName(file.name);
    setDppMimeType(file.type || "application/pdf");
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === "string" ? reader.result : "";
      const idx = str.indexOf(",");
      setDppBase64(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.readAsDataURL(file);
  }

  async function handleRunDppImport() {
    if (!activeChapter) return;
    if (isLocked) {
      onNotify("Strict Today-Only IST Lock: আজকের তারিখেই DPP Import করা যাবে");
      return;
    }
    const targetTotal = Math.min(60, Math.max(5, dppCount));
    const batchSize = 20;
    const totalBatches = Math.ceil(targetTotal / batchSize);

    setDppBusy(true);
    setDppFallbackPrompt(null);
    setDppProgress(`AI Tricky Multi-Concept Generator চলছে (0/${targetTotal} Qs)...`);

    const allGenerated: BankQuestion[] = [];
    const avoidPrompts: string[] = chapterQuestions.slice(0, 20).map((q) => q.prompt.slice(0, 100));

    try {
      for (let b = 1; b <= totalBatches; b += 1) {
        const remaining = targetTotal - allGenerated.length;
        if (remaining <= 0) break;
        const askCount = Math.min(batchSize, remaining);
        setDppProgress(
          `Batch ${b}/${totalBatches} · ${allGenerated.length}/${targetTotal} Tricky NEET Qs তৈরি হচ্ছে...`
        );

        const res = await fetch("/api/analyze-dpp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chapter: activeChapter.chapter,
            subject: activeChapter.subject,
            subtopicFocus: dppSubtopic.trim() || undefined,
            trickyMultiConcept,
            batchNumber: b,
            totalBatches,
            avoidPrompts,
            questionCount: askCount,
            fileBase64: dppBase64 || undefined,
            mimeType: dppBase64 ? dppMimeType : undefined,
          }),
        });
        const json = (await res.json()) as DppAnalyzeApiResult;
        if (!res.ok) {
          onNotify(json.error || `Batch ${b} failed`);
          break;
        }

        if (json.mode === "gemini" && json.pack?.topics) {
          const batchParsed = parseImportedQuestions(
            JSON.stringify(json.pack),
            activeChapter.subject,
            activeChapter.chapter,
            dppSubtopic.trim() || "Tricky Multi-Concept",
            dppBase64 ? "dpp_pdf" : "ai_nta"
          );
          for (const q of batchParsed) {
            allGenerated.push(q);
            avoidPrompts.push(q.prompt.slice(0, 100));
          }
        } else if (json.fallbackPrompt) {
          setDppFallbackPrompt(json.fallbackPrompt);
          onNotify("Gemini API key নেই — নিচের Prompt কপি করে JSON এনে Bulk Import-এ পেস্ট করো");
          break;
        }
      }

      if (allGenerated.length > 0) {
        const { unique: mergedUnique, removedCount } = deduplicateQuestions(
          allGenerated,
          chapterQuestions
        );
        const netAdded = Math.max(0, mergedUnique.length - chapterQuestions.length);
        await persistBank(
          activeBankId,
          activeChapter.subject,
          activeChapter.chapter,
          mergedUnique,
          `+${netAdded}টি Tricky Multi-Concept NEET প্রশ্ন যুক্ত হয়েছে${removedCount > 0 ? ` (${removedCount} ডুপ্লিকেট বাদ)` : ""} ✓`
        );
        setActiveTab("browse");
      }
    } catch {
      onNotify("Network error while generating NEET tricky questions");
    } finally {
      setDppBusy(false);
      setDppProgress("");
    }
  }

  async function handleImportZipFile(file: File | undefined) {
    if (!file) return;
    setZipBusy(true);
    setZipSummary("ZIP আনজিপ করে ছবিগুলো Backblaze B2-তে আপলোড হচ্ছে...");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("subject", effectiveSubject);
      fd.append("chapter", activeChapter?.chapter || "General");
      fd.append("bankId", activeBankId);
      fd.append(
        "chaptersCatalog",
        JSON.stringify(
          chapters.map((c) => ({ subject: c.subject, chapter: c.chapter, bankId: c.bankId }))
        )
      );

      const res = await fetch("/api/qbank/import-zip", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        bank?: ChapterQuestionBankPayload;
        addedCount?: number;
        duplicateSkipped?: number;
        uploadedImagesCount?: number;
        subtopics?: string[];
        autoRouted?: boolean;
        targetSubject?: string;
        targetChapter?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.bank) {
        setZipSummary("");
        onNotify(data.error || "ZIP import failed");
        return;
      }

      // Sync into client state immediately (backend already saved permanently to Supabase)
      await onSaveBank(data.bank);
      if (data.targetSubject && data.targetChapter) {
        setSelectedSubject(data.targetSubject);
        setSelectedChapterName(data.targetChapter);
        setSubtopicFilter("ALL");
        setMicrotopicFilter("ALL");
      }
      const routeNote = data.autoRouted
        ? ` → অটো-ডিটেক্ট হয়ে "${data.targetSubject} · ${data.targetChapter}"-এ সেভ হয়েছে`
        : "";
      const msg = `+${data.addedCount ?? 0}টি প্রশ্ন ও ${data.uploadedImagesCount ?? 0}টি ছবি যুক্ত হয়েছে (${data.subtopics?.length ?? 0} সাব-টপিক)${routeNote} ✓`;
      setZipSummary(msg);
      onNotify(msg);
      setActiveTab("browse");
    } catch {
      setZipSummary("");
      onNotify("Network error while importing ZIP");
    } finally {
      setZipBusy(false);
    }
  }

  async function handleMoveChapterBank() {
    if (!activeBank || activeBank.questions.length === 0) return;
    const targetChapObj =
      chapters.find((c) => c.subject === moveTargetSubject && c.chapter === moveTargetChapter) ??
      chapters.find((c) => c.subject === moveTargetSubject);
    if (!targetChapObj) {
      onNotify("সঠিক Target Chapter সিলেক্ট করো");
      return;
    }
    if (targetChapObj.bankId === activeBank.bankId) {
      onNotify("একই চ্যাপ্টার সিলেক্ট করা আছে — অন্য চ্যাপ্টার বেছে নাও");
      return;
    }

    setSavingBusy(true);
    try {
      const movedQs = activeBank.questions.map((q) => ({
        ...q,
        subject: targetChapObj.subject,
        chapter: targetChapObj.chapter,
      }));
      const targetExisting = banksById[targetChapObj.bankId]?.questions ?? [];
      const { unique: mergedTargetQs } = deduplicateQuestions(movedQs, targetExisting);
      const nowIso = new Date().toISOString();

      await onSaveBank({
        version: 1,
        bankId: targetChapObj.bankId,
        subject: targetChapObj.subject,
        chapter: targetChapObj.chapter,
        questions: mergedTargetQs,
        updatedAt: nowIso,
      });

      await onSaveBank({
        ...activeBank,
        questions: [],
        updatedAt: nowIso,
      });

      setShowMovePanel(false);
      setSelectedSubject(targetChapObj.subject);
      setSelectedChapterName(targetChapObj.chapter);
      setSubtopicFilter("ALL");
      setMicrotopicFilter("ALL");
      onNotify(
        `${movedQs.length}টি প্রশ্ন "${targetChapObj.subject} · ${targetChapObj.chapter}"-এ সফলভাবে মুভ হয়েছে ✓`
      );
    } finally {
      setSavingBusy(false);
    }
  }

  async function handleCleanDuplicates() {
    if (!activeBank || activeBank.questions.length < 2) {
      onNotify("এই চ্যাপ্টারে কোনো ডুপ্লিকেট প্রশ্ন নেই ✓");
      return;
    }
    const { unique, removedCount } = deduplicateQuestions(activeBank.questions, []);
    if (removedCount === 0) {
      onNotify("সব প্রশ্ন ইউনিক — কোনো ওভারল্যাপ/ডুপ্লিকেট পাওয়া যায়নি ✓");
      return;
    }
    await onSaveBank(
      { ...activeBank, questions: unique, updatedAt: new Date().toISOString() },
      `${removedCount}টি ডুপ্লিকেট/ওভারল্যাপ প্রশ্ন পরিষ্কার হয়েছে ✓`
    );
  }

  function handleExportBankJson() {
    const data = activeBank ?? {
      version: 1,
      bankId: activeBankId,
      subject: effectiveSubject,
      chapter: activeChapter?.chapter || "General",
      questions: [],
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeBankId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Question Bank JSON exported ✓");
  }

  function renderQuestionCard(bankId: string, q: BankQuestion, showChapterBadge = false) {
    const chosen = selectedAnswers[q.id];
    const hasAnswered = chosen !== undefined;
    const isRight = hasAnswered && chosen === q.correctIndex;
    const tagMeta = QUESTION_TAG_META[q.tag] ?? QUESTION_TAG_META.nta_mcq;
    const diffMeta = DIFFICULTY_META[q.difficulty] ?? DIFFICULTY_META.Medium;
    const imgSrc = resolveQuestionImageSrc(q.imageKey);

    const isTimerRunning = activeTimerQId === q.id && !hasAnswered;
    const liveElapsed = elapsedByQId[q.id] ?? 0;
    const lockedSolveSec = solveTimeByQId[q.id];
    const paceMeta = getNeetPaceMeta(lockedSolveSec ?? liveElapsed);
    const avgSolveSec =
      q.solvedCount > 0 && q.totalSolveTimeSec
        ? Math.round(q.totalSolveTimeSec / q.solvedCount)
        : undefined;

    return (
      <div
        key={q.id}
        onPointerDown={() => {
          if (!hasAnswered && activeTimerQId !== q.id) {
            setActiveTimerQId(q.id);
          }
        }}
        onPaste={(e) => {
          if (!isLocked) {
            handlePasteScreenshot(e, (file) => void handleAttachImageToExisting(bankId, q.id, file));
          }
        }}
        className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 transition ${
          isTimerRunning ? "border-[#4A5D23] ring-1 ring-[#4A5D23]/20" : "border-[#E6E4DC]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${tagMeta.pillClass}`}
            >
              {tagMeta.short}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${diffMeta.pillClass}`}
            >
              {diffMeta.label}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#F2F1EC] text-[#2C3618] text-[10px] font-semibold">
              {q.subtopic}
            </span>
            {showChapterBadge && (
              <span className="px-2 py-0.5 rounded-md bg-[#EEF1E6] text-[#4A5D23] text-[10px] font-semibold">
                {q.subject} · {q.chapter}
              </span>
            )}
            {q.wrongCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[#FDF2F2] text-[#CC1D24] text-[10px] font-bold">
                Wrong {q.wrongCount}x
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Individual Question Live Solve Timer */}
            {hasAnswered && lockedSolveSec ? (
              <div className="inline-flex items-center gap-1">
                <span
                  title="Time taken to solve this question"
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold tabular-nums inline-flex items-center gap-1 ${paceMeta.pillClass}`}
                >
                  <Timer className="w-3 h-3" />
                  {formatSolveTime(lockedSolveSec)} · {paceMeta.label}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRetryQuestion(q.id);
                  }}
                  title="Retry & Re-time this question"
                  className="px-2 py-1 rounded-lg bg-[#FAF9F6] hover:bg-[#EEF1E6] border border-[#E6E4DC] text-[10px] font-semibold text-[#2C3618] transition"
                >
                  Retry
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTimerQId(isTimerRunning ? null : q.id);
                }}
                title={isTimerRunning ? "Pause question timer" : "Start individual question timer"}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold tabular-nums inline-flex items-center gap-1 transition ${
                  isTimerRunning
                    ? liveElapsed > 75
                      ? "bg-[#FDF2F2] border-[#F5C6C8] text-[#CC1D24]"
                      : liveElapsed > 45
                      ? "bg-amber-50 border-amber-300 text-amber-900"
                      : "bg-[#EEF1E6] border-[#4A5D23] text-[#2C3618]"
                    : "bg-[#FAF9F6] hover:bg-[#EEF1E6] border-[#E6E4DC] text-[#5A5D54]"
                }`}
              >
                <Timer className={`w-3 h-3 ${isTimerRunning ? "animate-pulse" : ""}`} />
                <span>{liveElapsed > 0 || isTimerRunning ? formatSecToMMSS(liveElapsed) : "Timer"}</span>
                {isTimerRunning ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
              </button>
            )}
            {!hasAnswered && q.lastSolveTimeSec && (
              <span
                title={`Last solved in ${formatSolveTime(q.lastSolveTimeSec)}${q.bestSolveTimeSec ? ` · Best: ${formatSolveTime(q.bestSolveTimeSec)}` : ""}`}
                className="hidden sm:inline-flex px-2 py-1 rounded-lg bg-[#F2F1EC] text-[#5A5D54] text-[10px] font-semibold tabular-nums"
              >
                Last {formatSolveTime(q.lastSolveTimeSec)}
              </span>
            )}
            {!isLocked && (
              <label
                title="Attach or Ctrl+V Diagram / Graph Image (Backblaze B2)"
                className="cursor-pointer p-1.5 rounded-lg bg-[#FAF9F6] hover:bg-[#EEF1E6] border border-[#E6E4DC] text-[#4A5D23] transition"
              >
                {uploadingImgId === q.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleAttachImageToExisting(bankId, q.id, f);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            )}
            <button
              type="button"
              disabled={savingBusy}
              onClick={() => void handleToggleImportant(bankId, q.id)}
              title={q.isImportant ? "Remove Important Star" : "Mark Important for Weekly Practice"}
              className={`p-1.5 rounded-lg border transition ${
                q.isImportant
                  ? "bg-amber-50 border-amber-300 text-amber-700"
                  : "bg-[#FAF9F6] border-[#E6E4DC] text-[#5A5D54] hover:text-amber-700"
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${q.isImportant ? "fill-amber-500 text-amber-500" : ""}`}
              />
            </button>
            {q.wrongCount > 0 && (
              <button
                type="button"
                disabled={savingBusy}
                onClick={() => void handleResetWrong(bankId, q.id)}
                title="Mark Mastered (Clear from Wrong Vault)"
                className="px-2 py-1 rounded-lg bg-[#EEF1E6] hover:bg-[#DFE6CE] text-[#2C3618] text-[10px] font-semibold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Mastered
              </button>
            )}
            {!isLocked && (
              <button
                type="button"
                disabled={savingBusy}
                onClick={() => void handleDeleteQuestion(bankId, q.id)}
                title="Delete Question"
                className="p-1.5 rounded-lg bg-[#FAF9F6] hover:bg-[#FDF2F2] border border-[#E6E4DC] text-[#5A5D54] hover:text-[#CC1D24] transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <p className="text-sm font-medium text-[#18181B] leading-relaxed">{q.prompt}</p>

        {imgSrc && (
          <div className="rounded-xl border border-[#E6E4DC] bg-[#FAF9F6] p-2 inline-block max-w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgSrc}
              alt="Question diagram"
              loading="lazy"
              className="max-h-56 w-auto rounded-lg object-contain"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {q.options.map((opt, idx) => {
            const optImg = resolveQuestionImageSrc(q.optionImageKeys?.[idx]);
            let optCls =
              "text-left px-3 py-2.5 rounded-xl border text-xs font-medium transition flex flex-col gap-1.5 ";
            if (!hasAnswered) {
              optCls +=
                "bg-[#FAF9F6] border-[#E6E4DC] text-[#18181B] hover:border-[#4A5D23] hover:bg-[#EEF1E6]/50";
            } else if (idx === q.correctIndex) {
              optCls += "bg-[#EEF1E6] border-[#4A5D23] text-[#2C3618] font-semibold";
            } else if (idx === chosen) {
              optCls += "bg-[#FDF2F2] border-[#CC1D24] text-[#CC1D24] font-semibold";
            } else {
              optCls += "bg-[#FAF9F6] border-[#E6E4DC] text-[#7B7E74] opacity-75";
            }

            return (
              <button
                key={idx}
                type="button"
                onClick={() => void handleAnswerOption(bankId, q, idx)}
                className={optCls}
              >
                <span className="flex items-start gap-2 w-full">
                  <span className="font-bold shrink-0">{OPTION_LETTERS[idx]}.</span>
                  <span className="flex-1">{opt}</span>
                  {hasAnswered && idx === q.correctIndex && (
                    <CheckCircle2 className="w-4 h-4 text-[#4A5D23] shrink-0" />
                  )}
                  {hasAnswered && idx === chosen && idx !== q.correctIndex && (
                    <XCircle className="w-4 h-4 text-[#CC1D24] shrink-0" />
                  )}
                </span>
                {optImg && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={optImg}
                    alt={`Option ${OPTION_LETTERS[idx]}`}
                    loading="lazy"
                    className="max-h-28 w-auto rounded-md object-contain"
                  />
                )}
              </button>
            );
          })}
        </div>

        {hasAnswered && (
          <div
            className={`p-3 rounded-xl text-xs leading-relaxed border ${
              isRight
                ? "bg-[#EEF1E6]/70 border-[#C9D3B2] text-[#2C3618]"
                : "bg-[#FDF2F2] border-[#F5C6C8] text-[#18181B]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className={isRight ? "text-[#4A5D23]" : "text-[#CC1D24]"}>
                {isRight
                  ? "Correct ✓"
                  : `Wrong — Correct Answer is ${OPTION_LETTERS[q.correctIndex]}`}
              </strong>
              {lockedSolveSec && (
                <span className="text-[11px] font-semibold text-[#5A5D54] tabular-nums">
                  Solved in {formatSolveTime(lockedSolveSec)}
                  {q.bestSolveTimeSec ? ` · Best ${formatSolveTime(q.bestSolveTimeSec)}` : ""}
                  {avgSolveSec && q.solvedCount > 1 ? ` · Avg ${formatSolveTime(avgSolveSec)}` : ""}
                </span>
              )}
            </div>
            {q.explanation ? <p className="mt-1 text-[#3F4238]">{q.explanation}</p> : null}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A5D54]">
            Total Bank
          </div>
          <div className="text-xl font-bold text-[#18181B] mt-0.5 tabular-nums">
            {allQuestions.length} Qs
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#EEF1E6] border border-[#D4DCC2]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A5D23]">
            Chapters Ready
          </div>
          <div className="text-xl font-bold text-[#2C3618] mt-0.5 tabular-nums">
            {allBanksList.filter((b) => b.questions.length > 0).length}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F5C6C8]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#CC1D24]">
            Wrong Vault
          </div>
          <div className="text-xl font-bold text-[#CC1D24] mt-0.5 tabular-nums">
            {wrongQuestions.length} Qs
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Weekly Important
          </div>
          <div className="text-xl font-bold text-amber-900 mt-0.5 tabular-nums">
            {importantQuestions.length} ★
          </div>
        </div>
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E4DC]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "browse", label: "Chapter Bank", icon: BookMarked },
              { id: "add", label: "Add / DPP Import", icon: Plus },
              {
                id: "wrong",
                label: `Wrong Vault (${wrongQuestions.length})`,
                icon: AlertTriangle,
              },
              {
                id: "important",
                label: `Important (${importantQuestions.length})`,
                icon: Star,
              },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === id
                  ? "bg-[#2C3618] text-white shadow-sm"
                  : "bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#18181B]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={savingBusy || chapterQuestions.length === 0}
            onClick={() => {
              const defaultSub = effectiveSubject === "Botany" ? "Zoology" : effectiveSubject;
              setMoveTargetSubject(defaultSub);
              const firstChap = chapters.find((c) => c.subject === defaultSub);
              setMoveTargetChapter(firstChap?.chapter || "");
              setShowMovePanel((v) => !v);
            }}
            title="Move wrongly uploaded questions to the correct Subject & Chapter"
            className="px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-300 text-xs font-semibold text-amber-900 inline-flex items-center gap-1.5 disabled:opacity-40 transition"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Move Chapter</span>
          </button>
          <button
            type="button"
            disabled={savingBusy || chapterQuestions.length < 2}
            onClick={() => void handleCleanDuplicates()}
            title="Remove duplicate & overlapping questions in this chapter"
            className="px-3 py-1.5 rounded-full bg-[#EEF1E6] hover:bg-[#DFE6CE] border border-[#C9D3B2] text-xs font-semibold text-[#2C3618] disabled:opacity-40 transition"
          >
            Clean Duplicates
          </button>
          <button
            type="button"
            onClick={handleExportBankJson}
            className="px-3 py-1.5 rounded-full bg-[#FAF9F6] hover:bg-[#EEF1E6] border border-[#E6E4DC] text-xs font-semibold text-[#2C3618] inline-flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Chapter Picker Bar */}
      {(activeTab === "browse" || activeTab === "add") && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E6E4DC]">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5A5D54] mb-1">
              Subject
            </label>
            <select
              value={effectiveSubject}
              onChange={(e) => {
                const nextSub = e.target.value;
                setSelectedSubject(nextSub);
                const firstChap = chapters.find((c) => c.subject === nextSub);
                if (firstChap) setSelectedChapterName(firstChap.chapter);
                setSubtopicFilter("ALL");
                setVisibleCount(PAGE_SIZE);
              }}
              className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFDDD4] text-xs font-semibold text-[#18181B]"
            >
              {subjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5A5D54] mb-1">
              Chapter ({subjectChapters.length} in Yakeen 3.0)
            </label>
            <select
              value={activeChapter?.chapter || ""}
              onChange={(e) => {
                setSelectedChapterName(e.target.value);
                setSubtopicFilter("ALL");
                setVisibleCount(PAGE_SIZE);
              }}
              className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFDDD4] text-xs font-semibold text-[#18181B]"
            >
              {subjectChapters.map((c) => {
                const cnt = banksById[c.bankId]?.questions.length ?? 0;
                return (
                  <option key={c.bankId} value={c.chapter}>
                    {c.chapter} {cnt > 0 ? `(${cnt} Qs)` : ""}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      )}

      {/* 1-Click Fix: Move Wrongly Uploaded Chapter Questions */}
      {showMovePanel && chapterQuestions.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-300 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-amber-950">
              ভুল চ্যাপ্টারে আপলোড হয়ে গেছে? ({chapterQuestions.length}টি প্রশ্ন সঠিক চ্যাপ্টারে মুভ করো)
            </div>
            <button
              type="button"
              onClick={() => setShowMovePanel(false)}
              className="p-1 rounded-lg hover:bg-amber-100 text-amber-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4">
              <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">
                Correct Subject
              </label>
              <select
                value={moveTargetSubject}
                onChange={(e) => {
                  const ns = e.target.value;
                  setMoveTargetSubject(ns);
                  const fc = chapters.find((c) => c.subject === ns);
                  setMoveTargetChapter(fc?.chapter || "");
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-[#18181B]"
              >
                {subjects.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-5">
              <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">
                Correct Chapter
              </label>
              <select
                value={moveTargetChapter}
                onChange={(e) => setMoveTargetChapter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-[#18181B]"
              >
                {chapters
                  .filter((c) => c.subject === moveTargetSubject)
                  .map((c) => (
                    <option key={c.bankId} value={c.chapter}>
                      {c.chapter}
                    </option>
                  ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <button
                type="button"
                disabled={savingBusy}
                onClick={() => void handleMoveChapterBank()}
                className="w-full py-2 px-3 rounded-xl bg-[#2C3618] hover:bg-[#3B4B1B] text-white text-xs font-bold transition disabled:opacity-50"
              >
                {savingBusy ? "Moving..." : `Move ${chapterQuestions.length} Qs →`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: BROWSE & PRACTICE */}
      {activeTab === "browse" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {chapterSubtopics.length > 1 && (
              <div className="w-full space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {chapterSubtopics.map((st) => {
                    const cnt =
                      st === "ALL" ? chapterQuestions.length : (mainSubtopicCounts.get(st) ?? 0);
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setSubtopicFilter(st);
                          setMicrotopicFilter("ALL");
                          setVisibleCount(PAGE_SIZE);
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                          subtopicFilter === st
                            ? "bg-[#4A5D23] text-white shadow-sm"
                            : "bg-[#F2F1EC] hover:bg-[#E6E4DC] text-[#3F4238]"
                        }`}
                      >
                        {st === "ALL" ? `All Sub-Topics (${cnt})` : `${st} (${cnt})`}
                      </button>
                    );
                  })}
                </div>

                {/* Level-2 Micro-Topic Drill-Down (Subtitle under Subtitle!) */}
                {activeMicrotopics.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-3 border-l-2 border-[#4A5D23]/40">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#5A5D54] mr-1">
                      Micro-Topics:
                    </span>
                    {activeMicrotopics.map((mt) => {
                      const mCnt =
                        mt === "ALL"
                          ? mainSubtopicCounts.get(subtopicFilter) ?? 0
                          : microtopicCounts.get(mt) ?? 0;
                      return (
                        <button
                          key={mt}
                          type="button"
                          onClick={() => {
                            setMicrotopicFilter(mt);
                            setVisibleCount(PAGE_SIZE);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            microtopicFilter === mt
                              ? "bg-[#2C3618] text-white"
                              : "bg-[#EEF1E6] text-[#2C3618] hover:bg-[#DFE6CE]"
                          }`}
                        >
                          {mt === "ALL" ? `All (${mCnt})` : `${mt} (${mCnt})`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {chapterQuestions.length > 0 && !isLocked && (
                <button
                  type="button"
                  disabled={breakingSubtopics}
                  onClick={() => void handleBreakMicroTopics()}
                  title="Gemini AI দিয়ে এই টপিকের প্রশ্নগুলোকে নিখুঁত Micro Sub-Topics (Main > Micro)-এ ভাগ করুন"
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#EEF1E6] hover:bg-[#DFE6CE] text-[#2C3618] border border-[#C9D3B2] inline-flex items-center gap-1 transition disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-[#4A5D23]" />
                  {breakingSubtopics
                    ? "Splitting Micro-Topics..."
                    : subtopicFilter === "ALL"
                    ? "AI Split Micro-Topics"
                    : "AI Split This Topic"}
                </button>
              )}
              {(["ALL", "Easy", "Medium", "Hard"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setDifficultyFilter(lvl);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    difficultyFilter === lvl
                      ? "bg-[#2C3618] text-white"
                      : "bg-[#F2F1EC] text-[#5A5D54] hover:bg-[#E6E4DC]"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {filteredChapterQuestions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C7D0B3] bg-[#FAF9F6] p-8 text-center space-y-3">
              <Sparkles className="w-7 h-7 text-[#4A5D23] mx-auto" />
              <div className="font-editorial text-lg font-semibold text-[#2C3618]">
                {activeChapter?.chapter || "This Chapter"} Question Bank is empty
              </div>
              <p className="text-xs text-[#5A5D54] max-w-md mx-auto">
                Copy the Master AI Prompt to organize 200–500 DPP/Practice questions by sub-topic,
                or paste screenshots (`Ctrl + V`) for Physics graphs &amp; Organic structures.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("add")}
                className="px-4 py-2 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition"
              >
                <Plus className="w-4 h-4" /> Add / Import First Questions
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-[#5A5D54]">
                Tip: যেকোনো প্রশ্নে ক্লিক করে <kbd className="px-1 py-0.5 rounded bg-[#F2F1EC] font-mono">Ctrl+V</kbd> চাপলেই ডায়াগ্রাম/গ্রাফ স্ক্রিনশট Backblaze B2-তে যুক্ত হবে।
              </p>
              {filteredChapterQuestions
                .slice(0, visibleCount)
                .map((q) => renderQuestionCard(activeBankId, q, false))}
              {filteredChapterQuestions.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="w-full py-2.5 rounded-xl bg-[#F2F1EC] hover:bg-[#E6E4DC] text-xs font-semibold text-[#2C3618] transition"
                >
                  Load More ({filteredChapterQuestions.length - visibleCount} remaining)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ADD / DPP IMPORT */}
      {activeTab === "add" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Manual Single Question Form (with Ctrl+V Diagram Paste!) */}
          <form
            onSubmit={handleAddManualQuestion}
            onPaste={(e) => handlePasteScreenshot(e, (f) => void handleManualImageFile(f))}
            className="lg:col-span-7 rounded-2xl border border-[#E6E4DC] bg-white p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-[#18181B]">
                Add Topic-Tagged Question
              </h3>
              <span className="text-[11px] font-semibold text-[#4A5D23]">
                Supports Ctrl+V Diagram Paste
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                  Sub-Topic Tag
                </label>
                <input
                  type="text"
                  value={manualSubtopic}
                  onChange={(e) => setManualSubtopic(e.target.value)}
                  placeholder="e.g. v-x Graph"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                  Question Type
                </label>
                <select
                  value={manualTag}
                  onChange={(e) => setManualTag(e.target.value as QuestionTag)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs font-medium"
                >
                  <option value="curiosity">Curiosity Hook</option>
                  <option value="dpp">DPP Question</option>
                  <option value="nta_mcq">NTA Pattern MCQ</option>
                  <option value="pyq">NEET PYQ</option>
                  <option value="ncert_trap">NCERT Trap</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                  Difficulty
                </label>
                <select
                  value={manualDifficulty}
                  onChange={(e) => setManualDifficulty(e.target.value as QuestionDifficulty)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs font-medium"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                Question Prompt (Paste diagram screenshot anywhere in form with Ctrl+V)
              </label>
              <textarea
                rows={3}
                value={manualPrompt}
                onChange={(e) => setManualPrompt(e.target.value)}
                placeholder="Write the question here..."
                className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
            </div>

            {/* Question Diagram Uploader / Preview */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF9F6] hover:bg-[#EEF1E6] border border-dashed border-[#C7D0B3] text-xs font-semibold text-[#2C3618] transition">
                {uploadingImgId === "manual-new" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 text-[#4A5D23]" />
                )}
                <span>{manualImageKey ? "Change Diagram ✓" : "Attach Graph / Organic Image"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    void handleManualImageFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
              {manualImageKey && (
                <button
                  type="button"
                  onClick={() => setManualImageKey(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FDF2F2] text-[#CC1D24] text-[11px] font-semibold"
                >
                  <X className="w-3 h-3" /> Remove
                </button>
              )}
            </div>

            {manualImageKey && resolveQuestionImageSrc(manualImageKey) && (
              <div className="rounded-xl border border-[#E6E4DC] bg-[#FAF9F6] p-2 inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveQuestionImageSrc(manualImageKey) || ""}
                  alt="Attached diagram"
                  className="max-h-40 w-auto rounded-lg object-contain"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                placeholder="Option A"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
              <input
                type="text"
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                placeholder="Option B"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
              <input
                type="text"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                placeholder="Option C"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
              <input
                type="text"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                placeholder="Option D"
                className="px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                  Correct Answer
                </label>
                <select
                  value={manualCorrect}
                  onChange={(e) => setManualCorrect(Number(e.target.value) as 0 | 1 | 2 | 3)}
                  className="w-full px-3 py-2 rounded-xl bg-[#EEF1E6] border border-[#C9D3B2] text-xs font-bold text-[#2C3618]"
                >
                  <option value={0}>Option A</option>
                  <option value={1}>Option B</option>
                  <option value={2}>Option C</option>
                  <option value={3}>Option D</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-[#5A5D54] mb-1">
                  Short NCERT / Concept Explanation
                </label>
                <input
                  type="text"
                  value={manualExplanation}
                  onChange={(e) => setManualExplanation(e.target.value)}
                  placeholder="Why is this option correct?"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBusy || isLocked}
              className="w-full py-2.5 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{savingBusy ? "Saving..." : "Save Question to Chapter Bank"}</span>
            </button>
          </form>

          {/* Right: Master AI Organizer Prompt + DPP PDF Auto-Import + Bulk Paste */}
          <div className="lg:col-span-5 space-y-4">
            {/* 1-Click Master AI ZIP Builder + Direct JSON & Image ZIP Uploader */}
            <div className="rounded-2xl border border-[#C9D3B2] bg-[#EEF1E6]/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#2C3618] inline-flex items-center gap-1.5">
                  <FolderArchive className="w-4 h-4 text-[#4A5D23]" />
                  1-Click JSON + Image ZIP Import
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const promptStr = buildMasterAiZipBuilderPrompt(
                      effectiveSubject,
                      activeChapter?.chapter || "NEET Chapter"
                    );
                    void navigator.clipboard.writeText(promptStr);
                    setCopiedMasterPrompt(true);
                    onNotify("AI ZIP Builder Prompt copied! Upload DPP PDF + paste in Gemini/ChatGPT ✓");
                    setTimeout(() => setCopiedMasterPrompt(false), 2200);
                  }}
                  className="px-3 py-1 rounded-full bg-[#2C3618] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  {copiedMasterPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedMasterPrompt ? "Copied ✓" : "Copy AI ZIP Prompt"}
                </button>
              </div>
              <p className="text-[11px] text-[#3F4238] leading-relaxed">
                ১) <strong>Copy AI ZIP Prompt</strong> কপি করে চ্যাপ্টারের DPP PDF-সহ AI-তে দাও → AI অটো{" "}
                <code>questions.json</code> + <code>images/</code> ফোল্ডার মার্জ করে <strong>.zip</strong>{" "}
                বানাবে। ২) সেই <strong>.zip</strong> এখানে আপলোড করলেই সব প্রশ্ন ও ছবি অটোমেটিক সেভ হবে।
              </p>
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border-2 border-dashed border-[#4A5D23]/50 bg-white hover:bg-[#FAF9F6] cursor-pointer text-xs font-bold text-[#2C3618] transition">
                {zipBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4A5D23]" />
                ) : (
                  <FolderArchive className="w-4 h-4 text-[#4A5D23]" />
                )}
                <span>{zipBusy ? "Extracting ZIP & Uploading Diagrams..." : "Upload Question Bank .ZIP (JSON + Images)"}</span>
                <input
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  disabled={zipBusy}
                  onChange={(e) => {
                    void handleImportZipFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
              {zipSummary && (
                <p className="text-[11px] font-semibold text-[#2C3618] bg-white/80 rounded-lg px-2.5 py-1.5 border border-[#C9D3B2]">
                  {zipSummary}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  const pJson = buildMasterAiOrganizerPrompt(
                    effectiveSubject,
                    activeChapter?.chapter || "NEET Chapter"
                  );
                  void navigator.clipboard.writeText(pJson);
                  onNotify("Text-only JSON Prompt copied ✓");
                }}
                className="text-[10px] font-semibold text-[#5A5D54] hover:text-[#2C3618] underline"
              >
                শুধু Text JSON Prompt কপি করো (ছবি ছাড়া)
              </button>
            </div>

            {/* Bulk Paste Importer */}
            <div className="rounded-2xl border border-[#E6E4DC] bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[#18181B]">
                Bulk Paste (JSON or Plain-Text MCQs)
              </h4>
              <input
                type="text"
                value={bulkSubtopic}
                onChange={(e) => setBulkSubtopic(e.target.value)}
                placeholder="Default Sub-Topic (if missing in JSON)"
                className="w-full px-3 py-1.5 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs"
              />
              <textarea
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder='Paste AI JSON array [{"subtopic":"...","difficulty":"Hard","prompt":"...","options":[...],"correctIndex":0}] or plain text MCQs...'
                className="w-full px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#E6E4DC] text-xs font-mono"
              />
              <button
                type="button"
                disabled={savingBusy || isLocked || !bulkText.trim()}
                onClick={() => void handleBulkImport()}
                className="w-full py-2 rounded-full bg-[#2C3618] hover:bg-[#3B4B1B] text-white text-xs font-semibold disabled:opacity-50 transition"
              >
                Import All Questions into Bank
              </button>
            </div>

            {/* DPP PDF / AI-NTA Direct Extractor */}
            <div className="rounded-2xl border border-[#E6E4DC] bg-[#FAF9F6] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#2C3618] inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#CC1D24]" />
                  Merged PDF → AI Tricky NEET (5–60 Qs)
                </span>
                <select
                  value={dppCount}
                  onChange={(e) => setDppCount(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-white border border-[#E6E4DC] text-[11px] font-semibold"
                >
                  <option value={5}>5 Qs</option>
                  <option value={10}>10 Qs</option>
                  <option value={15}>15 Qs</option>
                  <option value={20}>20 Qs</option>
                  <option value={30}>30 Qs (2 Batches)</option>
                  <option value={45}>45 Qs (3 Batches)</option>
                  <option value={60}>60 Qs (3 Batches)</option>
                </select>
              </div>

              <input
                type="text"
                value={dppSubtopic}
                onChange={(e) => setDppSubtopic(e.target.value)}
                placeholder="Sub-topic tag (e.g. Alkane / GOC)"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E6E4DC] text-xs"
              />

              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#C7D0B3] bg-white hover:bg-[#EEF1E6]/40 cursor-pointer text-xs font-medium text-[#2C3618] transition">
                <FileUp className="w-4 h-4 text-[#4A5D23]" />
                <span className="truncate">
                  {dppFileName || "Upload Merged Chapter PDF (up to 15MB)"}
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={handleSelectDppFile}
                  className="hidden"
                />
              </label>

              <label className="flex items-center gap-2 text-[11px] font-semibold text-[#2C3618] cursor-pointer">
                <input
                  type="checkbox"
                  checked={trickyMultiConcept}
                  onChange={(e) => setTrickyMultiConcept(e.target.checked)}
                  className="rounded border-[#4A5D23] text-[#4A5D23]"
                />
                <span>Tricky Multi-Concept NEET Mode (Assertion-Reason, Statement I/II, Traps)</span>
              </label>

              {dppProgress && (
                <p className="text-[11px] font-semibold text-[#CC1D24] bg-[#FDF2F2] border border-[#F5C6C8] rounded-lg px-2.5 py-1.5">
                  {dppProgress}
                </p>
              )}

              <button
                type="button"
                disabled={dppBusy || isLocked}
                onClick={() => void handleRunDppImport()}
                className="w-full py-2.5 rounded-full bg-[#CC1D24] hover:bg-[#A8141B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 transition"
              >
                {dppBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Extracting Questions...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> Auto-Extract into Bank
                  </>
                )}
              </button>

              {dppFallbackPrompt && (
                <div className="p-2.5 rounded-xl bg-white border border-[#E6E4DC] flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#4A5D23]">Fallback Prompt Ready</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(dppFallbackPrompt);
                      setCopiedPrompt(true);
                      setTimeout(() => setCopiedPrompt(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EEF1E6] text-[#2C3618] font-semibold"
                  >
                    {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedPrompt ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WRONG VAULT */}
      {activeTab === "wrong" && (
        <div className="space-y-3">
          {wrongQuestions.length === 0 ? (
            <div className="rounded-2xl border border-[#E6E4DC] bg-[#FAF9F6] p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#4A5D23] mx-auto mb-2" />
              <div className="font-editorial text-base font-semibold text-[#2C3618]">
                Zero Pending Wrong Questions!
              </div>
              <p className="text-xs text-[#5A5D54] mt-1">
                যখনই কোনো প্রশ্ন ভুল হবে, সেটা অটোমেটিক এখানে জমা হবে যাতে সপ্তাহ শেষে রিভাইজ করতে
                পারো।
              </p>
            </div>
          ) : (
            wrongQuestions.map((item) => renderQuestionCard(item.bankId, item.q, true))
          )}
        </div>
      )}

      {/* TAB 4: IMPORTANT (WEEKLY PRACTICE) */}
      {activeTab === "important" && (
        <div className="space-y-3">
          {importantQuestions.length === 0 ? (
            <div className="rounded-2xl border border-[#E6E4DC] bg-[#FAF9F6] p-8 text-center">
              <Star className="w-7 h-7 text-amber-500 mx-auto mb-2" />
              <div className="font-editorial text-base font-semibold text-[#2C3618]">
                No Important Questions Starred Yet
              </div>
              <p className="text-xs text-[#5A5D54] mt-1">
                যেকোনো কঠিন বা হাই-ইল্ড প্রশ্নে ★ স্টার দিলেই সেটা সাপ্তাহিক প্র্যাকটিসের জন্য
                এখানে সেভ হয়ে থাকবে।
              </p>
            </div>
          ) : (
            importantQuestions.map((item) => renderQuestionCard(item.bankId, item.q, true))
          )}
        </div>
      )}
    </div>
  );
}
