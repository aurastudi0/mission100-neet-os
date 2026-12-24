"use client";

import React from "react";

interface SubjectArtworkProps {
  subject: string;
  className?: string;
}

export const SUBJECT_THEMES: Record<
  string,
  {
    accent: string;
    glow: string;
    phoneBg: string;
    pillSolid: string;
    dot: string;
    badge: string;
    ring: string;
    shortLabel: string;
  }
> = {
  Physics: {
    accent: "#38bdf8",
    glow: "from-sky-500/30 via-cyan-500/12 to-transparent",
    phoneBg: "from-[#072642] via-[#0b1b2e] to-[#0a0c12]",
    pillSolid: "bg-sky-400 text-zinc-950",
    dot: "bg-sky-400",
    badge: "bg-sky-500/20 text-sky-200 border-sky-400/40",
    ring: "border-sky-400/40",
    shortLabel: "PHY",
  },
  "Physical Chemistry": {
    accent: "#fbbf24",
    glow: "from-amber-500/30 via-orange-500/12 to-transparent",
    phoneBg: "from-[#3b2206] via-[#221508] to-[#0c0a09]",
    pillSolid: "bg-amber-400 text-zinc-950",
    dot: "bg-amber-400",
    badge: "bg-amber-500/20 text-amber-200 border-amber-400/40",
    ring: "border-amber-400/40",
    shortLabel: "P-CHEM",
  },
  "Organic Chemistry": {
    accent: "#a78bfa",
    glow: "from-violet-500/30 via-fuchsia-500/12 to-transparent",
    phoneBg: "from-[#28144a] via-[#18102b] to-[#0b0a10]",
    pillSolid: "bg-violet-400 text-zinc-950",
    dot: "bg-violet-400",
    badge: "bg-violet-500/20 text-violet-200 border-violet-400/40",
    ring: "border-violet-400/40",
    shortLabel: "O-CHEM",
  },
  "Inorganic Chemistry": {
    accent: "#2dd4bf",
    glow: "from-teal-500/30 via-emerald-500/12 to-transparent",
    phoneBg: "from-[#083330] via-[#0a1f1e] to-[#090d0d]",
    pillSolid: "bg-teal-400 text-zinc-950",
    dot: "bg-teal-400",
    badge: "bg-teal-500/20 text-teal-200 border-teal-400/40",
    ring: "border-teal-400/40",
    shortLabel: "I-CHEM",
  },
  Botany: {
    accent: "#34d399",
    glow: "from-emerald-500/30 via-lime-500/12 to-transparent",
    phoneBg: "from-[#063624] via-[#092117] to-[#090d0b]",
    pillSolid: "bg-emerald-400 text-zinc-950",
    dot: "bg-emerald-400",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
    ring: "border-emerald-400/40",
    shortLabel: "BOT",
  },
  Zoology: {
    accent: "#fb7185",
    glow: "from-rose-500/30 via-pink-500/12 to-transparent",
    phoneBg: "from-[#410b1c] via-[#240b14] to-[#0d090b]",
    pillSolid: "bg-rose-400 text-zinc-950",
    dot: "bg-rose-400",
    badge: "bg-rose-500/20 text-rose-200 border-rose-400/40",
    ring: "border-rose-400/40",
    shortLabel: "ZOO",
  },
  "Self Revision": {
    accent: "#e4e4e7",
    glow: "from-zinc-400/22 via-zinc-500/10 to-transparent",
    phoneBg: "from-[#25252b] via-[#16161a] to-[#0b0b0d]",
    pillSolid: "bg-zinc-200 text-zinc-950",
    dot: "bg-zinc-300",
    badge: "bg-zinc-500/20 text-zinc-200 border-zinc-400/35",
    ring: "border-zinc-400/35",
    shortLabel: "REV",
  },
  Workout: {
    accent: "#10b981",
    glow: "from-emerald-500/30 via-[#D71921]/15 to-transparent",
    phoneBg: "from-[#063826] via-[#1c0f14] to-[#0a0a0d]",
    pillSolid: "bg-emerald-400 text-zinc-950",
    dot: "bg-emerald-400",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
    ring: "border-emerald-400/45",
    shortLabel: "GOAL",
  },
};

export function getSubjectTheme(subject: string) {
  return SUBJECT_THEMES[subject] || SUBJECT_THEMES["Self Revision"];
}

export const SubjectArtwork: React.FC<SubjectArtworkProps> = ({ subject, className = "" }) => {
  switch (subject) {
    case "Physics":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="phyGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#phyGlow)" />
          <ellipse cx="120" cy="80" rx="78" ry="28" stroke="#38bdf8" strokeWidth="1.8" strokeOpacity="0.9" />
          <ellipse cx="120" cy="80" rx="78" ry="28" stroke="#38bdf8" strokeWidth="1.6" strokeOpacity="0.7" transform="rotate(60 120 80)" />
          <ellipse cx="120" cy="80" rx="78" ry="28" stroke="#7dd3fc" strokeWidth="1.6" strokeOpacity="0.6" transform="rotate(-60 120 80)" />
          <circle cx="120" cy="80" r="10" fill="#38bdf8" />
          <circle cx="120" cy="80" r="18" stroke="#bae6fd" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.8" />
          <circle cx="198" cy="80" r="4" fill="#e0f2fe" />
          <circle cx="80" cy="14" r="3.5" fill="#38bdf8" />
          <path d="M18 134 Q 48 118, 78 134 T 138 134 T 198 134 T 228 134" stroke="#7dd3fc" strokeWidth="1.4" strokeOpacity="0.55" />
        </svg>
      );

    case "Physical Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="pchemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#pchemGlow)" />
          <path d="M34 124 L34 28 M34 124 L208 124" stroke="#fbbf24" strokeWidth="1.4" strokeOpacity="0.55" />
          <path
            d="M42 110 C 72 110, 86 36, 118 36 C 148 36, 160 88, 202 88"
            stroke="#fbbf24"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <line x1="118" y1="36" x2="118" y2="124" stroke="#fde68a" strokeWidth="1.2" strokeDasharray="4 4" strokeOpacity="0.8" />
          <circle cx="118" cy="36" r="6" fill="#fbbf24" />
          <circle cx="118" cy="36" r="12" stroke="#fde68a" strokeWidth="1.2" strokeOpacity="0.6" />
          <circle cx="184" cy="46" r="18" stroke="#f59e0b" strokeWidth="1.5" strokeOpacity="0.75" />
          <circle cx="184" cy="46" r="5.5" fill="#fef3c7" />
        </svg>
      );

    case "Organic Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="ochemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#ochemGlow)" />
          <polygon
            points="120,26 167,53 167,107 120,134 73,107 73,53"
            stroke="#c4b5fd"
            strokeWidth="2.4"
            fill="#a78bfa"
            fillOpacity="0.1"
          />
          <circle cx="120" cy="80" r="30" stroke="#ddd6fe" strokeWidth="1.6" strokeDasharray="5 4" />
          <line x1="167" y1="53" x2="202" y2="35" stroke="#a78bfa" strokeWidth="2" />
          <circle cx="206" cy="33" r="5.5" fill="#f3e8ff" />
          <line x1="73" y1="107" x2="38" y2="125" stroke="#a78bfa" strokeWidth="2" />
          <circle cx="34" cy="127" r="5.5" fill="#c4b5fd" />
        </svg>
      );

    case "Inorganic Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="ichemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#ichemGlow)" />
          <polygon points="120,20 180,80 120,140 60,80" stroke="#2dd4bf" strokeWidth="2.2" fill="#2dd4bf" fillOpacity="0.1" />
          <polygon points="120,20 148,80 120,140 92,80" stroke="#99f6e4" strokeWidth="1.4" strokeOpacity="0.8" />
          <line x1="60" y1="80" x2="180" y2="80" stroke="#5eead4" strokeWidth="1.3" strokeDasharray="3 3" />
          <circle cx="120" cy="80" r="9" fill="#2dd4bf" />
          <circle cx="120" cy="20" r="4.5" fill="#ccfbf1" />
          <circle cx="180" cy="80" r="4.5" fill="#ccfbf1" />
          <circle cx="120" cy="140" r="4.5" fill="#ccfbf1" />
          <circle cx="60" cy="80" r="4.5" fill="#ccfbf1" />
        </svg>
      );

    case "Botany":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="botGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#botGlow)" />
          <path
            d="M54 132 C 54 62, 108 24, 186 24 C 186 98, 140 134, 54 132 Z"
            stroke="#34d399"
            strokeWidth="2.4"
            fill="#34d399"
            fillOpacity="0.12"
          />
          <path d="M48 138 Q 116 86, 180 30" stroke="#a7f3d0" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M90 104 L 82 72 M118 82 L 106 52 M144 60 L 138 38" stroke="#6ee7b7" strokeWidth="1.4" strokeOpacity="0.8" />
          <path d="M98 100 L 130 106 M122 80 L 154 84" stroke="#6ee7b7" strokeWidth="1.4" strokeOpacity="0.8" />
        </svg>
      );

    case "Zoology":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="zooGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fb7185" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#zooGlow)" />
          <path d="M36 50 C 70 50, 88 110, 120 110 C 152 110, 170 50, 204 50" stroke="#fb7185" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M36 110 C 70 110, 88 50, 120 50 C 152 50, 170 110, 204 110" stroke="#fecdd3" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="60" y1="58" x2="60" y2="102" stroke="#fda4af" strokeWidth="1.6" strokeOpacity="0.8" />
          <line x1="120" y1="52" x2="120" y2="108" stroke="#fb7185" strokeWidth="1.6" strokeOpacity="0.85" />
          <line x1="180" y1="58" x2="180" y2="102" stroke="#fda4af" strokeWidth="1.6" strokeOpacity="0.8" />
          <path d="M24 136 L82 136 L94 118 L106 148 L118 126 L128 136 L216 136" stroke="#fb7185" strokeWidth="1.6" strokeOpacity="0.7" />
        </svg>
      );

    case "Workout":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="workGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="72" fill="url(#workGlow)" />
          <circle cx="120" cy="80" r="56" stroke="#34d399" strokeWidth="1.4" strokeDasharray="4 5" strokeOpacity="0.7" />
          <circle cx="120" cy="80" r="38" stroke="#6ee7b7" strokeWidth="2.2" strokeOpacity="0.9" />
          <path d="M32 82 L82 82 L98 44 L116 116 L134 60 L148 82 L208 82" stroke="#10b981" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="120" cy="80" r="5" fill="#D71921" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <circle cx="120" cy="80" r="54" stroke="#a1a1aa" strokeWidth="1.6" strokeDasharray="4 4" strokeOpacity="0.7" />
          <circle cx="120" cy="80" r="30" stroke="#f4f4f5" strokeWidth="2" strokeOpacity="0.85" />
          <line x1="120" y1="16" x2="120" y2="144" stroke="#71717a" strokeWidth="1.2" strokeOpacity="0.55" />
          <line x1="56" y1="80" x2="184" y2="80" stroke="#71717a" strokeWidth="1.2" strokeOpacity="0.55" />
          <circle cx="120" cy="80" r="5.5" fill="#D71921" />
        </svg>
      );
  }
};
