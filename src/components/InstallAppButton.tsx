"use client";

import React, { useEffect, useState } from "react";
import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface InstallAppButtonProps {
  isStandaloneApp: boolean;
}

/**
 * Native PWA Install Controller:
 * - Registers /sw.js cleanly once on mount
 * - Triggers native 1-tap OS install dialog on Android / Chrome / Edge / Desktop
 * - Opens an Apple-native guided bottom sheet on iPhone / iPad Safari
 * - Auto-hides once installed & launched as a standalone app
 */
export const InstallAppButton: React.FC<InstallAppButtonProps> = ({ isStandaloneApp }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Register Service Worker safely
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  // Hide button automatically if already running as installed App
  if (isStandaloneApp || installed) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setInstalled(true);
        }
        setDeferredPrompt(null);
        return;
      } catch {
        // Fallback to manual guide sheet
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D71921] hover:bg-[#b9151c] text-white font-mono text-xs font-bold transition shadow-lg shadow-[#D71921]/25"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          onClick={(e) => e.target === e.currentTarget && setShowGuide(false)}
        >
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#141419]/95 backdrop-blur-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D71921] flex items-center justify-center text-white">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-mono font-bold text-sm text-white">
                    {isIOS ? "INSTALL ON iPHONE / iPAD" : "INSTALL MISSION 100 APP"}
                  </h3>
                  <p className="font-mono text-[10px] text-zinc-400">
                    hi.helloaura.in · Full-Screen Native Mode
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-zinc-200">
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <Share className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>
                    1. Safari-এর নিচের <strong>Share (↑)</strong> বাটনে ট্যাপ করো।
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    2. একটু নিচে স্ক্রল করে <strong>&quot;Add to Home Screen&quot;</strong> সিলেক্ট করো।
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  <Download className="w-4 h-4 text-[#ff868c] shrink-0 mt-0.5" />
                  <span>
                    3. উপরের ডানদিকে <strong>&quot;Add&quot;</strong> ট্যাপ করলেই iPhone হোম স্ক্রিনে অ্যাপ ইনস্টল হয়ে যাবে!
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-zinc-200">
                <li className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  1. Chrome / Edge ব্রাউজারের উপরের ডানদিকে <strong>⋮ (Menu)</strong> বা অ্যাড্রেস বারের <strong>Install</strong> আইকনে ট্যাপ করো।
                </li>
                <li className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                  2. <strong>&quot;Install App&quot;</strong> বা <strong>&quot;Add to Home screen&quot;</strong> সিলেক্ট করলেই ফোন বা ডেস্কটপে অ্যাপ ডাউনলোড হয়ে যাবে।
                </li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
};
