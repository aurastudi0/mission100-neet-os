import type { BankQuestion } from "@/lib/questionBank";

export interface SubtopicParts {
  main: string;
  micro: string;
  full: string;
}

export interface TopicMatchHint {
  matchedSubtopics?: string[];
  targetKeywords?: string[];
  excludeKeywords?: string[];
  refinedLabel?: string;
}

export interface QuestionMatchResult {
  questions: BankQuestion[];
  matchedSubtopicLabel: string;
  confidence: number; // 0..1
  topScore: number;
  usedFallback: boolean;
}

export function splitSubtopicParts(raw: string): SubtopicParts {
  const full = String(raw || "General Concept").trim() || "General Concept";
  const idx = full.indexOf(">");
  if (idx === -1) {
    return { main: full, micro: "", full };
  }
  const main = full.slice(0, idx).trim() || full;
  const micro = full.slice(idx + 1).trim();
  return { main, micro, full };
}

const MATCH_STOPWORDS = new Set([
  "and", "the", "for", "with", "from", "into", "that", "this", "what", "when",
  "where", "which", "body", "particle", "object", "moving", "along", "given",
  "find", "value", "total", "case", "type", "types", "concept", "concepts",
  "analysis", "study", "lecture", "class", "part", "topic", "subtopic",
  "problem", "problems", "question", "questions", "numerical", "numericals",
  "based", "related", "general", "introduction", "intro", "overview", "basic",
  "basics", "motion", "straight", "line", "chapter", "neet", "ncert",
]);

/**
 * Normalizes common NEET Physics / Chemistry / Biology shorthand and synonyms
 * so AI-generated timestamps (e.g. "Velocity-Time Graph Analysis") align cleanly
 * with Q-Bank micro-subtopics (e.g. "Velocity-Time (v-t) Graphs, Area & Acceleration").
 */
const SYNONYM_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bvelocity[\s\-]+time\b/gi, " velocity time vtgraph v-t graph "],
  [/\bv[\s\-]*t\s+graph/gi, " velocity time vtgraph v-t graph "],
  [/\b\(v[\s\-]*t\)/gi, " velocity time vtgraph v-t "],
  [/\bposition[\s\-]+time\b/gi, " position time xtgraph x-t graph "],
  [/\bdisplacement[\s\-]+time\b/gi, " displacement position time xtgraph s-t graph "],
  [/\bdistance[\s\-]+time\b/gi, " distance position time xtgraph s-t graph "],
  [/\b[xs][\s\-]*t\s+graph/gi, " position time xtgraph x-t graph "],
  [/\b\([xs][\s\-]*t\)/gi, " position time xtgraph x-t "],
  [/\bacceleration[\s\-]+time\b/gi, " acceleration time atgraph a-t graph "],
  [/\ba[\s\-]*t\s+graph/gi, " acceleration time atgraph a-t graph "],
  [/\b\(a[\s\-]*t\)/gi, " acceleration time atgraph a-t "],
  [/\bgraphs?\b|\bgraphical\b/gi, " graph graphical "],
  [/\bn\s*th\s+(?:half\s+)?second\b|\bs_?nth\b/gi, " nthsecond nth second equation "],
  [/\bfree[\s\-]+fall\b/gi, " freefall gravity vertical "],
  [/\bunder\s+gravity\b/gi, " freefall gravity vertical "],
  [/\bretardation\b|\bdeceleration\b/gi, " retardation deceleration stopping equation "],
  [/\binclined\s+plane\b/gi, " inclinedplane incline plane "],
  [/\bcalculus\b|\bdifferentiation\b|\bintegration\b|\bdv\/dt\b|\bdx\/dt\b/gi, " calculus differentiation integration "],
  [/\brelative\s+(?:velocity|motion)\b/gi, " relativevelocity relative "],
  [/\baverage\s+speed\b/gi, " averagespeed speed average "],
  [/\baverage\s+velocity\b/gi, " averagevelocity velocity average "],
  [/\binstantaneous\b/gi, " instantaneous calculus "],
  [/\bprojectile\b/gi, " projectile trajectory range "],
  [/\bequations?\s+of\s+motion\b|\bkinematic\s+equations?\b/gi, " equationsofmotion uniform acceleration "],
];

/**
 * High-specificity domain anchors: if the lecture timestamp explicitly mentions one
 * of these concepts (e.g., "graph", "vtgraph", "xtgraph", "nthsecond", "freefall",
 * "calculus", "inclinedplane", "relativevelocity"), candidate questions that lack
 * this anchor receive a strict mismatch penalty so generic questions never hijack
 * a specialized timestamp.
 */
interface ConceptAnchor {
  id: string;
  queryTriggers: RegExp;
  candidateSignals: RegExp;
  bonus: number;
  penalty: number;
}

const CONCEPT_ANCHORS: ConceptAnchor[] = [
  {
    id: "vt_graph",
    queryTriggers: /\b(?:vtgraph|v[\s\-]*t\s+graph|velocity[\s\-]+time)\b/i,
    candidateSignals: /\b(?:vtgraph|v[\s\-]*t|velocity[\s\-]+time)\b/i,
    bonus: 36,
    penalty: -28,
  },
  {
    id: "xt_graph",
    queryTriggers: /\b(?:xtgraph|[xs][\s\-]*t\s+graph|position[\s\-]+time|displacement[\s\-]+time|distance[\s\-]+time)\b/i,
    candidateSignals: /\b(?:xtgraph|[xs][\s\-]*t|position[\s\-]+time|displacement[\s\-]+time|distance[\s\-]+time)\b/i,
    bonus: 36,
    penalty: -28,
  },
  {
    id: "at_graph",
    queryTriggers: /\b(?:atgraph|a[\s\-]*t\s+graph|acceleration[\s\-]+time)\b/i,
    candidateSignals: /\b(?:atgraph|a[\s\-]*t|acceleration[\s\-]+time)\b/i,
    bonus: 36,
    penalty: -28,
  },
  {
    id: "any_graph",
    queryTriggers: /\b(?:graph|graphical|slope|area under|curve)\b/i,
    candidateSignals: /\b(?:graph|graphical|slope|area under|v[\s\-]*t|x[\s\-]*t|s[\s\-]*t|a[\s\-]*t|curve|figure)\b/i,
    bonus: 22,
    penalty: -26,
  },
  {
    id: "nth_second",
    queryTriggers: /\b(?:nthsecond|nth\s+(?:half\s+)?second|s_?n\b)\b/i,
    candidateSignals: /\b(?:nthsecond|nth\s+(?:half\s+)?second|t\s*=\s*n|last\s+second|\d+(?:st|nd|rd|th)\s+second)\b/i,
    bonus: 32,
    penalty: -18,
  },
  {
    id: "free_fall",
    queryTriggers: /\b(?:freefall|free[\s\-]+fall|gravity|vertical\s+projection|dropped|thrown\s+up)\b/i,
    candidateSignals: /\b(?:freefall|free[\s\-]+fall|gravity|vertical|dropped|tower|balloon|thrown|g\s*=)\b/i,
    bonus: 24,
    penalty: -18,
  },
  {
    id: "calculus",
    queryTriggers: /\b(?:calculus|differentiation|integration|derivative|dv\/dt|dx\/dt)\b/i,
    candidateSignals: /\b(?:calculus|differentiation|integration|derivative|dv\/dt|dx\/dt|instantaneous|t\^2|t2|t3)\b/i,
    bonus: 26,
    penalty: -20,
  },
  {
    id: "relative",
    queryTriggers: /\b(?:relativevelocity|relative\s+motion|river|rain|overtaking|train)\b/i,
    candidateSignals: /\b(?:relativevelocity|relative|river|rain|boat|swimmer|overtak|train)\b/i,
    bonus: 26,
    penalty: -22,
  },
  {
    id: "inclined",
    queryTriggers: /\b(?:inclinedplane|inclined|incline)\b/i,
    candidateSignals: /\b(?:inclinedplane|inclined|incline|galileo|smooth\s+plane)\b/i,
    bonus: 28,
    penalty: -16,
  },
  {
    id: "retardation",
    queryTriggers: /\b(?:retardation|deceleration|stopping\s+distance|brakes)\b/i,
    candidateSignals: /\b(?:retardation|deceleration|stopping|brake|uniformly\s+accelerated|equations?\s+of\s+motion)\b/i,
    bonus: 22,
    penalty: -12,
  },
];

export function normalizeConceptText(raw: string): string {
  let s = String(raw || "").toLowerCase();
  for (const [rx, rep] of SYNONYM_REPLACEMENTS) {
    s = s.replace(rx, rep);
  }
  return s.replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ").trim();
}

export function tokenizeConcept(raw: string): string[] {
  const norm = normalizeConceptText(raw);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(" ")
        .filter((w) => w.length >= 3 && !MATCH_STOPWORDS.has(w) && !/^\d+$/.test(w))
    )
  );
}

export function scoreSubtopicString(queryLabel: string, candidateSubtopic: string): number {
  const qRaw = String(queryLabel || "").trim();
  const cRaw = String(candidateSubtopic || "").trim();
  if (!qRaw || !cRaw) return 0;

  const qLow = qRaw.toLowerCase();
  const cLow = cRaw.toLowerCase();
  if (qLow === cLow) return 100;

  const { main, micro } = splitSubtopicParts(cRaw);
  const microLow = micro.toLowerCase();
  if (microLow && (microLow === qLow || microLow.includes(qLow) || qLow.includes(microLow))) {
    return 88;
  }

  const qNorm = normalizeConceptText(qRaw);
  const cNorm = normalizeConceptText(cRaw);
  const microNorm = normalizeConceptText(micro);
  const mainNorm = normalizeConceptText(main);

  const qTokens = tokenizeConcept(qRaw);
  if (qTokens.length === 0) return 0;

  const microTokens = new Set(tokenizeConcept(micro));
  const mainTokens = new Set(tokenizeConcept(main));

  let score = 0;
  let microHits = 0;
  let mainHits = 0;

  for (const tok of qTokens) {
    if (microTokens.has(tok)) {
      score += 14;
      microHits += 1;
    } else if (
      tok.length >= 5 &&
      Array.from(microTokens).some((mt) => mt.length >= 5 && (mt.startsWith(tok) || tok.startsWith(mt)))
    ) {
      score += 10;
      microHits += 1;
    } else if (mainTokens.has(tok)) {
      score += 6;
      mainHits += 1;
    } else if (
      tok.length >= 5 &&
      Array.from(mainTokens).some((mt) => mt.length >= 5 && (mt.startsWith(tok) || tok.startsWith(mt)))
    ) {
      score += 4;
      mainHits += 1;
    }
  }

  // Coverage bonus when most of the query tokens appear in the candidate subtopic
  const coverage = (microHits + mainHits * 0.6) / Math.max(1, qTokens.length);
  score += Math.round(coverage * 18);

  // Apply strict domain concept anchors
  for (const anchor of CONCEPT_ANCHORS) {
    if (anchor.queryTriggers.test(qRaw) || anchor.queryTriggers.test(qNorm)) {
      if (
        anchor.candidateSignals.test(cRaw) ||
        anchor.candidateSignals.test(cNorm) ||
        anchor.candidateSignals.test(microNorm) ||
        anchor.candidateSignals.test(mainNorm)
      ) {
        score += anchor.bonus;
      } else {
        score += anchor.penalty;
      }
    }
  }

  return score;
}

export function rankSubtopicsLocally(
  queryLabel: string,
  availableSubtopics: string[]
): Array<{ subtopic: string; score: number }> {
  return availableSubtopics
    .map((subtopic) => ({
      subtopic,
      score: scoreSubtopicString(queryLabel, subtopic),
    }))
    .sort((a, b) => b.score - a.score);
}

export function matchQuestionsForTopic(
  questions: BankQuestion[],
  timestampLabel: string,
  options?: {
    count?: number;
    askedIds?: Set<string>;
    aiHint?: TopicMatchHint | null;
  }
): QuestionMatchResult {
  const count = options?.count ?? 5;
  const askedIds = options?.askedIds ?? new Set<string>();
  const aiHint = options?.aiHint ?? null;

  if (!Array.isArray(questions) || questions.length === 0) {
    return {
      questions: [],
      matchedSubtopicLabel: timestampLabel,
      confidence: 0,
      topScore: 0,
      usedFallback: true,
    };
  }

  const fresh = questions.filter((q) => !askedIds.has(q.id));
  const pool = fresh.length >= Math.min(2, count) ? fresh : questions;

  const qRaw = String(timestampLabel || "").trim();
  const qNorm = normalizeConceptText(qRaw);
  const qTokens = tokenizeConcept(qRaw);

  const hintSubs = new Set(
    (aiHint?.matchedSubtopics ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean)
  );
  const hintTargetKws = (aiHint?.targetKeywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);
  const hintExcludeKws = (aiHint?.excludeKeywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);

  const scored = pool.map((q) => {
    let score = scoreSubtopicString(qRaw, q.subtopic);
    const subLow = (q.subtopic || "").trim().toLowerCase();
    const promptLow = (q.prompt || "").toLowerCase();
    const expLow = (q.explanation || "").toLowerCase();
    const promptNorm = normalizeConceptText(`${q.prompt || ""} ${q.explanation || ""}`);
    const fullHaystack = `${q.subtopic || ""} ${q.prompt || ""} ${q.explanation || ""}`;
    const fullNorm = `${normalizeConceptText(q.subtopic || "")} ${promptNorm}`;

    // AI Intermediate Router boost
    if (hintSubs.size > 0) {
      if (hintSubs.has(subLow)) {
        score += 55;
      } else {
        // Check if micro-topic matches any hinted subtopic
        const { micro } = splitSubtopicParts(q.subtopic);
        const mLow = micro.toLowerCase();
        if (mLow && Array.from(hintSubs).some((hs) => hs.includes(mLow) || mLow.includes(hs))) {
          score += 42;
        }
      }
    }

    for (const kw of hintTargetKws) {
      if (subLow.includes(kw)) score += 16;
      if (promptLow.includes(kw) || expLow.includes(kw)) score += 12;
    }

    for (const ex of hintExcludeKws) {
      if (subLow.includes(ex) && !promptLow.includes(qRaw.toLowerCase())) {
        score -= 22;
      }
    }

    // Prompt-level token & anchor check (crucial when Q-Bank has broad subtopics!)
    const promptTokens = new Set(tokenizeConcept(q.prompt || ""));
    let promptHits = 0;
    for (const tok of qTokens) {
      if (promptTokens.has(tok)) {
        score += 7;
        promptHits += 1;
      }
    }
    if (qTokens.length > 0 && promptHits >= Math.min(2, qTokens.length)) {
      score += 10;
    }

    // Re-check anchors against full question prompt (a question in "Equations of Motion"
    // that specifically asks about "nth second" or "v-t graph" gets rescued here!)
    for (const anchor of CONCEPT_ANCHORS) {
      if (anchor.queryTriggers.test(qRaw) || anchor.queryTriggers.test(qNorm)) {
        const subHas = anchor.candidateSignals.test(q.subtopic || "");
        const promptHas =
          anchor.candidateSignals.test(fullHaystack) || anchor.candidateSignals.test(fullNorm);
        if (!subHas && promptHas) {
          // Rescue bonus: undo subtopic penalty + add direct prompt relevance
          score += Math.abs(anchor.penalty) + Math.round(anchor.bonus * 0.75);
        } else if (subHas && promptHas) {
          // Double confirmation: both subtopic AND question stem match
          score += 8;
        }
      }
    }

    // Slight preference for unsolved questions & diagram questions on graphical topics
    if (q.solvedCount === 0) score += 2;
    if (q.imageKey && /\b(?:graph|diagram|figure|circuit|structure)\b/i.test(qRaw)) {
      score += 6;
    }

    return { q, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const topScore = scored[0]?.score ?? 0;
  // Filter to relevant cluster near the top score so irrelevant questions don't sneak in
  const minThreshold = topScore >= 40 ? Math.max(12, topScore * 0.42) : topScore >= 15 ? 8 : -999;
  const qualified = scored.filter((item) => item.score >= minThreshold);
  const picked = (qualified.length > 0 ? qualified : scored).slice(0, count).map((item) => item.q);

  const confidence =
    topScore >= 65 ? 0.95 : topScore >= 40 ? 0.8 : topScore >= 20 ? 0.6 : topScore >= 10 ? 0.4 : 0.2;

  const matchedSubtopicLabel =
    aiHint?.refinedLabel ||
    (picked[0] && topScore >= 25 ? picked[0].subtopic : timestampLabel);

  return {
    questions: picked,
    matchedSubtopicLabel,
    confidence,
    topScore,
    usedFallback: topScore < 15,
  };
}
