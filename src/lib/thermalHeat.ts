export type ThermalStage = "cold" | "cool" | "warm" | "hot" | "deep_hot";

export interface ThermalTheme {
  stage: ThermalStage;
  label: string;
  shortLabel: string;
  badgeClass: string;
  iconClass: string;
  barClass: string;
  textClass: string;
  dotClass: string;
  ambientOrbA: string;
  ambientOrbB: string;
  isAllDone: boolean;
}

export interface ThermalInput {
  completedTotal: number;
  totalTasks: number;
  hasClassOrBacklogDone: boolean;
  hasTestDone: boolean;
  hasRevisionDone: boolean;
  hasWorkoutDone: boolean;
}

/**
 * Apple Midnight Thermal Color Spectrum (Cold -> Cool -> Warm -> Hot -> Deep Hot Stark All-Done)
 * Dynamically shifts color temperature based on completed work across all daily pillars.
 */
export function computeThermalTheme(input: ThermalInput): ThermalTheme {
  const {
    completedTotal,
    totalTasks,
    hasClassOrBacklogDone,
    hasTestDone,
    hasRevisionDone,
    hasWorkoutDone,
  } = input;

  const pct = totalTasks > 0 ? Math.round((completedTotal / totalTasks) * 100) : 0;
  const activePillars =
    (hasClassOrBacklogDone ? 1 : 0) +
    (hasTestDone ? 1 : 0) +
    (hasRevisionDone ? 1 : 0) +
    (hasWorkoutDone ? 1 : 0);

  const isAllDone = totalTasks > 0 && completedTotal >= totalTasks;

  if (isAllDone) {
    return {
      stage: "deep_hot",
      label: "Deep Hot · All Done",
      shortLabel: "DEEP HOT",
      badgeClass:
        "bg-gradient-to-r from-rose-500/40 via-orange-500/40 to-amber-400/35 border-rose-300/75 text-white shadow-[0_0_22px_rgba(244,63,94,0.5),inset_0_1px_0_rgba(255,255,255,0.38)]",
      iconClass: "text-amber-200 fill-amber-200",
      barClass:
        "bg-gradient-to-r from-orange-400 via-rose-500 to-amber-200 shadow-[0_0_14px_rgba(244,63,94,0.65)]",
      textClass: "text-rose-200",
      dotClass: "bg-rose-400 shadow-[0_0_10px_#fb7185]",
      ambientOrbA:
        "radial-gradient(circle, rgba(244,63,94,0.24) 0%, rgba(249,115,22,0.11) 42%, transparent 72%)",
      ambientOrbB:
        "radial-gradient(circle, rgba(251,191,36,0.18) 0%, rgba(168,85,247,0.10) 45%, transparent 72%)",
      isAllDone: true,
    };
  }

  if (pct >= 70 || activePillars >= 3) {
    return {
      stage: "hot",
      label: "Hot · High Momentum",
      shortLabel: "HOT",
      badgeClass:
        "bg-orange-500/20 border-orange-400/50 text-orange-200 shadow-[0_0_16px_rgba(249,115,22,0.32)]",
      iconClass: "text-orange-400 fill-orange-400",
      barClass: "bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500",
      textClass: "text-orange-300",
      dotClass: "bg-orange-400 shadow-[0_0_8px_#fb923c]",
      ambientOrbA:
        "radial-gradient(circle, rgba(249,115,22,0.20) 0%, rgba(245,158,11,0.09) 42%, transparent 72%)",
      ambientOrbB:
        "radial-gradient(circle, rgba(139,92,246,0.18) 0%, rgba(56,189,248,0.08) 46%, transparent 72%)",
      isAllDone: false,
    };
  }

  if (pct >= 35 || activePillars === 2) {
    return {
      stage: "warm",
      label: "Warm · Building",
      shortLabel: "WARM",
      badgeClass:
        "bg-amber-500/15 border-amber-400/35 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.18)]",
      iconClass: "text-amber-400 fill-amber-400",
      barClass: "bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400",
      textClass: "text-amber-300",
      dotClass: "bg-amber-400",
      ambientOrbA:
        "radial-gradient(circle, rgba(245,158,11,0.17) 0%, rgba(99,102,241,0.10) 45%, transparent 72%)",
      ambientOrbB:
        "radial-gradient(circle, rgba(99,102,241,0.19) 0%, rgba(56,189,248,0.09) 45%, transparent 72%)",
      isAllDone: false,
    };
  }

  if (completedTotal > 0 || activePillars === 1) {
    return {
      stage: "cool",
      label: "Cool · Started",
      shortLabel: "COOL",
      badgeClass: "bg-cyan-500/14 border-cyan-400/35 text-cyan-200",
      iconClass: "text-cyan-300 fill-cyan-300/60",
      barClass: "bg-gradient-to-r from-sky-400 via-cyan-300 to-teal-300",
      textClass: "text-cyan-300",
      dotClass: "bg-cyan-400",
      ambientOrbA:
        "radial-gradient(circle, rgba(34,211,238,0.18) 0%, rgba(99,102,241,0.11) 45%, transparent 72%)",
      ambientOrbB:
        "radial-gradient(circle, rgba(129,140,248,0.18) 0%, rgba(56,189,248,0.09) 46%, transparent 72%)",
      isAllDone: false,
    };
  }

  return {
    stage: "cold",
    label: "Cold · Not Started",
    shortLabel: "COLD",
    badgeClass: "bg-sky-500/10 border-sky-400/25 text-sky-300",
    iconClass: "text-sky-300 fill-sky-300/30",
    barClass: "bg-gradient-to-r from-sky-400/80 to-cyan-300/80",
    textClass: "text-sky-300",
    dotClass: "bg-sky-400",
    ambientOrbA:
      "radial-gradient(circle, rgba(99,102,241,0.20) 0%, rgba(56,189,248,0.10) 45%, transparent 72%)",
    ambientOrbB:
      "radial-gradient(circle, rgba(56,189,248,0.16) 0%, rgba(139,92,246,0.11) 46%, transparent 72%)",
    isAllDone: false,
  };
}
