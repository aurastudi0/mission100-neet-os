"use client";

import { useEffect, useState } from "react";

export type AutoDeviceMode = "phone" | "tablet" | "desktop";

export interface ViewportState {
  mode: AutoDeviceMode;
  isStandaloneApp: boolean;
}

/**
 * Automatically detects Phone / Tablet / Desktop + PWA Standalone App mode
 * using O(1) matchMedia listeners with guaranteed cleanup (zero resize thrashing).
 */
export function useAutoViewport(): ViewportState {
  const [state, setState] = useState<ViewportState>({
    mode: "desktop",
    isStandaloneApp: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mqPhone = window.matchMedia("(max-width: 639px)");
    const mqTablet = window.matchMedia("(min-width: 640px) and (max-width: 1023px)");
    const mqStandalone = window.matchMedia("(display-mode: standalone)");

    const compute = () => {
      const mode: AutoDeviceMode = mqPhone.matches
        ? "phone"
        : mqTablet.matches
        ? "tablet"
        : "desktop";
      const navStandalone = Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone
      );
      setState((prev) => {
        const nextStandalone = mqStandalone.matches || navStandalone;
        if (prev.mode === mode && prev.isStandaloneApp === nextStandalone) return prev;
        return { mode, isStandaloneApp: nextStandalone };
      });
    };

    compute();

    mqPhone.addEventListener("change", compute);
    mqTablet.addEventListener("change", compute);
    mqStandalone.addEventListener("change", compute);

    return () => {
      mqPhone.removeEventListener("change", compute);
      mqTablet.removeEventListener("change", compute);
      mqStandalone.removeEventListener("change", compute);
    };
  }, []);

  return state;
}
