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
    dot: string;
    badge: string;
    ring: string;
    shortLabel: string;
  }
> = {
  Physics: {
    accent: "#38bdf8",
    glow: "from-sky-500/25 via-cyan-500/10 to-transparent",
    dot: "bg-sky-400",
    badge: "bg-sky-500/15 text-sky-300 border-sky-400/30",
    ring: "border-sky-400/30",
    shortLabel: "PHY",
  },
  "Physical Chemistry": {
    accent: "#fbbf24",
    glow: "from-amber-500/25 via-orange-500/10 to-transparent",
    dot: "bg-amber-400",
    badge: "bg-amber-500/15 text-amber-300 border-amber-400/30",
    ring: "border-amber-400/30",
    shortLabel: "P-CHEM",
  },
  "Organic Chemistry": {
    accent: "#a78bfa",
    glow: "from-violet-500/25 via-fuchsia-500/10 to-transparent",
    dot: "bg-violet-400",
    badge: "bg-violet-500/15 text-violet-300 border-violet-400/30",
    ring: "border-violet-400/30",
    shortLabel: "O-CHEM",
  },
  "Inorganic Chemistry": {
    accent: "#2dd4bf",
    glow: "from-teal-500/25 via-emerald-500/10 to-transparent",
    dot: "bg-teal-400",
    badge: "bg-teal-500/15 text-teal-300 border-teal-400/30",
    ring: "border-teal-400/30",
    shortLabel: "I-CHEM",
  },
  Botany: {
    accent: "#34d399",
    glow: "from-emerald-500/25 via-lime-500/10 to-transparent",
    dot: "bg-emerald-400",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    ring: "border-emerald-400/30",
    shortLabel: "BOT",
  },
  Zoology: {
    accent: "#fb7185",
    glow: "from-rose-500/25 via-pink-500/10 to-transparent",
    dot: "bg-rose-400",
    badge: "bg-rose-500/15 text-rose-300 border-rose-400/30",
    ring: "border-rose-400/30",
    shortLabel: "ZOO",
  },
  "Self Revision": {
    accent: "#d4d4d8",
    glow: "from-zinc-400/20 via-zinc-500/10 to-transparent",
    dot: "bg-zinc-300",
    badge: "bg-zinc-500/15 text-zinc-200 border-zinc-400/30",
    ring: "border-zinc-400/30",
    shortLabel: "REV",
  },
  Workout: {
    accent: "#10b981",
    glow: "from-emerald-500/25 via-[#D71921]/15 to-transparent",
    dot: "bg-emerald-400",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    ring: "border-emerald-400/30",
    shortLabel: "GOAL",
  },
};

export function getSubjectTheme(subject: string) {
  return SUBJECT_THEMES[subject] || SUBJECT_THEMES["Self Revision"];
}

/**
 * Crisp minimalist Nothing OS x iOS custom SVG artwork per NEET subject.
 * Zero network fetches, instant 60fps rendering, zero memory overhead.
 */
export const SubjectArtwork: React.FC<SubjectArtworkProps> = ({ subject, className = "" }) => {
  switch (subject) {
    case "Physics":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="phyGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#phyGlow)" />
          <ellipse cx="120" cy="80" rx="76" ry="26" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.85" />
          <ellipse cx="120" cy="80" rx="76" ry="26" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.65" transform="rotate(60 120 80)" />
          <ellipse cx="120" cy="80" rx="76" ry="26" stroke="#7dd3fc" strokeWidth="1.5" strokeOpacity="0.55" transform="rotate(-60 120 80)" />
          <circle cx="120" cy="80" r="9" fill="#38bdf8" />
          <circle cx="120" cy="80" r="16" stroke="#38bdf8" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.7" />
          <circle cx="196" cy="80" r="3.5" fill="#e0f2fe" />
          <circle cx="82" cy="14" r="3" fill="#38bdf8" />
          <path d="M18 134 Q 48 118, 78 134 T 138 134 T 198 134 T 228 134" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.45" />
        </svg>
      );

    case "Physical Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="pchemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#pchemGlow)" />
          <path d="M36 122 L36 32 M36 122 L206 122" stroke="#fbbf24" strokeWidth="1.2" strokeOpacity="0.45" />
          <path
            d="M44 108 C 72 108, 86 38, 118 38 C 148 38, 160 88, 200 88"
            stroke="#fbbf24"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <line x1="118" y1="38" x2="118" y2="122" stroke="#fde68a" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.7" />
          <circle cx="118" cy="38" r="5.5" fill="#fbbf24" />
          <circle cx="118" cy="38" r="11" stroke="#fbbf24" strokeWidth="1" strokeOpacity="0.5" />
          <circle cx="184" cy="46" r="16" stroke="#f59e0b" strokeWidth="1.3" strokeOpacity="0.65" />
          <circle cx="184" cy="46" r="5" fill="#fde68a" />
          <line x1="168" y1="46" x2="146" y2="56" stroke="#fbbf24" strokeWidth="1.2" strokeOpacity="0.5" />
        </svg>
      );

    case "Organic Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="ochemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#ochemGlow)" />
          {/* Aromatic Benzene Ring */}
          <polygon
            points="120,30 163,55 163,105 120,130 77,105 77,55"
            stroke="#a78bfa"
            strokeWidth="2"
            fill="#a78bfa"
            fillOpacity="0.06"
          />
          <circle cx="120" cy="80" r="28" stroke="#c4b5fd" strokeWidth="1.4" strokeDasharray="5 4" />
          {/* Side Chains */}
          <line x1="163" y1="55" x2="198" y2="38" stroke="#a78bfa" strokeWidth="1.6" />
          <circle cx="202" cy="36" r="5" fill="#e9d5ff" />
          <line x1="77" y1="105" x2="42" y2="122" stroke="#a78bfa" strokeWidth="1.6" />
          <circle cx="38" cy="124" r="5" fill="#a78bfa" />
          <line x1="120" y1="30" x2="120" y2="12" stroke="#c4b5fd" strokeWidth="1.4" />
          <circle cx="120" cy="10" r="3.5" fill="#c4b5fd" />
        </svg>
      );

    case "Inorganic Chemistry":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="ichemGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#ichemGlow)" />
          {/* Coordination Octahedron */}
          <polygon points="120,22 178,80 120,138 62,80" stroke="#2dd4bf" strokeWidth="1.8" fill="#2dd4bf" fillOpacity="0.06" />
          <polygon points="120,22 146,80 120,138 94,80" stroke="#5eead4" strokeWidth="1.2" strokeOpacity="0.7" />
          <line x1="62" y1="80" x2="178" y2="80" stroke="#2dd4bf" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="120" cy="80" r="8" fill="#2dd4bf" />
          <circle cx="120" cy="22" r="4" fill="#ccfbf1" />
          <circle cx="178" cy="80" r="4" fill="#ccfbf1" />
          <circle cx="120" cy="138" r="4" fill="#ccfbf1" />
          <circle cx="62" cy="80" r="4" fill="#ccfbf1" />
        </svg>
      );

    case "Botany":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="botGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#botGlow)" />
          {/* Botanical Leaf + Venation */}
          <path
            d="M58 130 C 58 64, 108 26, 184 26 C 184 96, 140 132, 58 130 Z"
            stroke="#34d399"
            strokeWidth="2"
            fill="#34d399"
            fillOpacity="0.08"
          />
          <path d="M52 136 Q 116 86, 178 32" stroke="#6ee7b7" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M92 104 L 84 74 M118 82 L 106 54 M142 62 L 136 40" stroke="#34d399" strokeWidth="1.2" strokeOpacity="0.7" />
          <path d="M98 100 L 128 106 M122 80 L 152 84" stroke="#34d399" strokeWidth="1.2" strokeOpacity="0.7" />
          <circle cx="184" cy="26" r="4" fill="#a7f3d0" />
        </svg>
      );

    case "Zoology":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="zooGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fb7185" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#zooGlow)" />
          {/* DNA Double Helix */}
          <path d="M40 52 C 72 52, 88 108, 120 108 C 152 108, 168 52, 200 52" stroke="#fb7185" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M40 108 C 72 108, 88 52, 120 52 C 152 52, 168 108, 200 108" stroke="#fda4af" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="60" y1="60" x2="60" y2="100" stroke="#fb7185" strokeWidth="1.4" strokeOpacity="0.65" />
          <line x1="80" y1="74" x2="80" y2="86" stroke="#fda4af" strokeWidth="1.4" strokeOpacity="0.65" />
          <line x1="120" y1="54" x2="120" y2="106" stroke="#fb7185" strokeWidth="1.4" strokeOpacity="0.75" />
          <line x1="160" y1="74" x2="160" y2="86" stroke="#fda4af" strokeWidth="1.4" strokeOpacity="0.65" />
          <line x1="180" y1="60" x2="180" y2="100" stroke="#fb7185" strokeWidth="1.4" strokeOpacity="0.65" />
          {/* Subtle ECG pulse */}
          <path d="M26 134 L82 134 L94 118 L106 146 L118 126 L128 134 L214 134" stroke="#fb7185" strokeWidth="1.3" strokeOpacity="0.55" />
        </svg>
      );

    case "Workout":
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="workGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="120" cy="80" r="68" fill="url(#workGlow)" />
          <circle cx="120" cy="80" r="54" stroke="#10b981" strokeWidth="1.2" strokeDasharray="4 5" strokeOpacity="0.6" />
          <circle cx="120" cy="80" r="36" stroke="#34d399" strokeWidth="1.8" strokeOpacity="0.85" />
          <path d="M36 82 L84 82 L98 48 L116 112 L134 62 L148 82 L204 82" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="120" cy="80" r="4.5" fill="#D71921" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 240 160" fill="none" className={className} aria-hidden="true">
          <circle cx="120" cy="80" r="52" stroke="#a1a1aa" strokeWidth="1.4" strokeDasharray="4 4" strokeOpacity="0.6" />
          <circle cx="120" cy="80" r="28" stroke="#e4e4e7" strokeWidth="1.6" strokeOpacity="0.8" />
          <line x1="120" y1="16" x2="120" y2="144" stroke="#71717a" strokeWidth="1" strokeOpacity="0.5" />
          <line x1="56" y1="80" x2="184" y2="80" stroke="#71717a" strokeWidth="1" strokeOpacity="0.5" />
          <circle cx="120" cy="80" r="5" fill="#D71921" />
        </svg>
      );
  }
};
