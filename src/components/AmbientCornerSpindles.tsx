"use client";

import React from "react";
import type { ThermalStage } from "@/lib/thermalHeat";

interface AmbientCornerSpindlesProps {
  stage: ThermalStage;
}

const SPINDLE_PALETTE: Record<
  ThermalStage,
  { primary: string; secondary: string; dot: string }
> = {
  cold: { primary: "#38bdf8", secondary: "#818cf8", dot: "#bae6fd" },
  cool: { primary: "#22d3ee", secondary: "#818cf8", dot: "#a5f3fc" },
  warm: { primary: "#fbbf24", secondary: "#818cf8", dot: "#fde68a" },
  hot: { primary: "#fb923c", secondary: "#f43f5e", dot: "#fed7aa" },
  deep_hot: { primary: "#fb7185", secondary: "#fde68a", dot: "#ffffff" },
};

/**
 * Calm 2D Geometric Corner Spindles (YouTube Ambient / Apple VisionOS inspired).
 * Pure GPU-composited SVG rotation, pointer-events-none, thermal-reactive colors.
 */
export function AmbientCornerSpindles({ stage }: AmbientCornerSpindlesProps) {
  const colors = SPINDLE_PALETTE[stage];

  return (
    <>
      {/* TOP-LEFT 2D ORBITAL SPINDLE */}
      <svg
        viewBox="0 0 400 400"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none select-none fixed -top-28 -left-28 w-[310px] h-[310px] sm:w-[390px] sm:h-[390px] lg:w-[470px] lg:h-[470px] opacity-[0.26] sm:opacity-[0.34] transition-opacity duration-700"
      >
        <defs>
          <linearGradient id="spindle-tl-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={colors.primary} stopOpacity="0.95" />
            <stop offset="55%" stopColor={colors.secondary} stopOpacity="0.55" />
            <stop offset="100%" stopColor={colors.primary} stopOpacity="0.08" />
          </linearGradient>
          <radialGradient id="spindle-tl-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={colors.primary} stopOpacity="0.28" />
            <stop offset="100%" stopColor={colors.primary} stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="200" cy="200" r="140" fill="url(#spindle-tl-core)" />

        {/* Outer Precision Track (slow CW) */}
        <g className="spindle-spin-cw-slow">
          <circle
            cx="200"
            cy="200"
            r="176"
            stroke="url(#spindle-tl-grad)"
            strokeWidth="1"
            strokeDasharray="110 32 45 28"
            strokeLinecap="round"
          />
          <circle cx="376" cy="200" r="3" fill={colors.dot} opacity="0.85" />
          <circle cx="24" cy="200" r="2" fill={colors.primary} opacity="0.65" />
        </g>

        {/* Middle Dashed Orbital Ring (CCW) */}
        <g className="spindle-spin-ccw-med">
          <circle
            cx="200"
            cy="200"
            r="134"
            stroke={colors.secondary}
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeDasharray="4 12"
            strokeLinecap="round"
          />
          <circle
            cx="200"
            cy="200"
            r="116"
            stroke="url(#spindle-tl-grad)"
            strokeWidth="1.25"
            strokeDasharray="68 90 36 80"
            strokeLinecap="round"
          />
          <circle cx="200" cy="84" r="2.5" fill={colors.primary} opacity="0.9" />
        </g>

        {/* Inner 2D Geometric Spindle Ellipses (CW) */}
        <g className="spindle-spin-cw-fast">
          <ellipse
            cx="200"
            cy="200"
            rx="78"
            ry="32"
            stroke={colors.primary}
            strokeOpacity="0.55"
            strokeWidth="1"
          />
          <ellipse
            cx="200"
            cy="200"
            rx="78"
            ry="32"
            transform="rotate(60 200 200)"
            stroke={colors.secondary}
            strokeOpacity="0.5"
            strokeWidth="1"
          />
          <ellipse
            cx="200"
            cy="200"
            rx="78"
            ry="32"
            transform="rotate(120 200 200)"
            stroke={colors.primary}
            strokeOpacity="0.4"
            strokeWidth="1"
          />
        </g>

        <circle cx="200" cy="200" r="6" fill={colors.dot} opacity="0.7" />
        <circle cx="200" cy="200" r="16" stroke={colors.primary} strokeOpacity="0.35" strokeWidth="1" />
      </svg>

      {/* BOTTOM-RIGHT 2D ORBITAL SPINDLE */}
      <svg
        viewBox="0 0 400 400"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none select-none fixed -bottom-32 -right-32 w-[330px] h-[330px] sm:w-[420px] sm:h-[420px] lg:w-[510px] lg:h-[510px] opacity-[0.24] sm:opacity-[0.34] transition-opacity duration-700"
      >
        <defs>
          <linearGradient id="spindle-br-grad" x1="100%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor={colors.secondary} stopOpacity="0.95" />
            <stop offset="55%" stopColor={colors.primary} stopOpacity="0.6" />
            <stop offset="100%" stopColor={colors.secondary} stopOpacity="0.08" />
          </linearGradient>
          <radialGradient id="spindle-br-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={colors.secondary} stopOpacity="0.26" />
            <stop offset="100%" stopColor={colors.secondary} stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="200" cy="200" r="145" fill="url(#spindle-br-core)" />

        {/* Outer Ring (CCW) */}
        <g className="spindle-spin-ccw-slow">
          <circle
            cx="200"
            cy="200"
            r="178"
            stroke="url(#spindle-br-grad)"
            strokeWidth="1.1"
            strokeDasharray="125 36 52 24"
            strokeLinecap="round"
          />
          <circle cx="200" cy="22" r="3" fill={colors.dot} opacity="0.85" />
          <circle cx="200" cy="378" r="2" fill={colors.secondary} opacity="0.65" />
        </g>

        {/* Middle Precision Arcs (CW) */}
        <g className="spindle-spin-cw-med">
          <circle
            cx="200"
            cy="200"
            r="138"
            stroke={colors.primary}
            strokeOpacity="0.45"
            strokeWidth="1.15"
            strokeDasharray="3 11"
            strokeLinecap="round"
          />
          <circle
            cx="200"
            cy="200"
            r="112"
            stroke="url(#spindle-br-grad)"
            strokeWidth="1.2"
            strokeDasharray="82 72 40 60"
            strokeLinecap="round"
          />
          <circle cx="312" cy="200" r="2.5" fill={colors.primary} opacity="0.9" />
        </g>

        {/* Inner Harmonic Spindle (CCW) */}
        <g className="spindle-spin-ccw-fast">
          <ellipse
            cx="200"
            cy="200"
            rx="80"
            ry="30"
            stroke={colors.secondary}
            strokeOpacity="0.55"
            strokeWidth="1"
          />
          <ellipse
            cx="200"
            cy="200"
            rx="80"
            ry="30"
            transform="rotate(60 200 200)"
            stroke={colors.primary}
            strokeOpacity="0.5"
            strokeWidth="1"
          />
          <ellipse
            cx="200"
            cy="200"
            rx="80"
            ry="30"
            transform="rotate(120 200 200)"
            stroke={colors.secondary}
            strokeOpacity="0.4"
            strokeWidth="1"
          />
        </g>

        <circle cx="200" cy="200" r="6" fill={colors.dot} opacity="0.7" />
        <circle cx="200" cy="200" r="18" stroke={colors.secondary} strokeOpacity="0.35" strokeWidth="1" />
      </svg>
    </>
  );
}
