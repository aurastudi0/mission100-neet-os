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

export const InstallAppButton: React.FC<InstallAppButtonProps> = ({ isStandaloneApp }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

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

  if (isStandaloneApp || installed) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") setInstalled(true);
        setDeferredPrompt(null);
        return;
      } catch {}
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        title="Install App"
        aria-label="Install App"
        className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.09] text-white/55 hover:text-white flex items-center justify-center transition active:scale-90 shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          onClick={(e) => e.target === e.currentTarget && setShowGuide(false)}
        >
          <div className="ios-sheet-up aurora-glass w-full max-w-md rounded-[28px] border border-white/[0.14] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-white">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-white">
                    {isIOS ? "Install on iPhone / iPad" : "Install Mission 100"}
                  </h3>
                  <p className="text-[11px] text-white/50">
                    hi.helloaura.in · Full-Screen App
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-white/85">
                <li className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.09]">
                  <Share className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>1. Safari-এর নিচের <strong>Share (↑)</strong> বাটনে ট্যাপ করো।</span>
                </li>
                <li className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.09]">
                  <PlusSquare className="w-4 h-4 text-[#30D158] shrink-0 mt-0.5" />
                  <span>2. নিচে স্ক্রল করে <strong>&quot;Add to Home Screen&quot;</strong> সিলেক্ট করো।</span>
                </li>
                <li className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.09]">
                  <Download className="w-4 h-4 text-white/80 shrink-0 mt-0.5" />
                  <span>3. উপরের ডানদিকে <strong>&quot;Add&quot;</strong> ট্যাপ করলেই ইনস্টল হয়ে যাবে।</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-white/85">
                <li className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.09]">
                  1. Chrome / Edge-এর উপরের ডানদিকে <strong>⋮ (Menu)</strong> বা অ্যাড্রেস বারের <strong>Install</strong> আইকনে ট্যাপ করো।
                </li>
                <li className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.09]">
                  2. <strong>&quot;Install App&quot;</strong> সিলেক্ট করলেই হোম স্ক্রিনে ইনস্টল হয়ে যাবে।
                </li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
};
