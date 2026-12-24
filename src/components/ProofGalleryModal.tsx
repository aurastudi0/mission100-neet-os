"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  X,
} from "lucide-react";
import type { DailyGoalRecord } from "@/hooks/useScheduleSync";

interface ProofGalleryModalProps {
  open: boolean;
  onClose: () => void;
  goalsByDate: Record<string, DailyGoalRecord>;
  initialDate?: string;
  todayIST: string;
}

/**
 * Interactive iPhone-style Sliding Proof Gallery:
 * Lets you (or anyone auditing your discipline) smoothly swipe/slide through
 * every verified daily workout proof photo stored on Backblaze B2.
 */
export const ProofGalleryModal: React.FC<ProofGalleryModalProps> = ({
  open,
  onClose,
  goalsByDate,
  initialDate,
  todayIST,
}) => {
  const photoItems = useMemo(() => {
    return Object.values(goalsByDate)
      .filter((g) => Boolean(g.photo_b2_key))
      .sort((a, b) => b.schedule_date.localeCompare(a.schedule_date));
  }, [goalsByDate]);

  const [index, setIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");
  const [autoPlay, setAutoPlay] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const touchStartXRef = useRef<number | null>(null);

  // Jump to initialDate when opened
  useEffect(() => {
    if (!open) return;
    if (initialDate) {
      const found = photoItems.findIndex((p) => p.schedule_date === initialDate);
      setIndex(found >= 0 ? found : 0);
    } else {
      setIndex(0);
    }
    setAutoPlay(false);
  }, [open, initialDate, photoItems]);

  // Fetch signed B2 URL for current & adjacent items cleanly with AbortController
  useEffect(() => {
    if (!open || photoItems.length === 0) return;
    const targets = [
      photoItems[index],
      photoItems[(index + 1) % photoItems.length],
      photoItems[(index - 1 + photoItems.length) % photoItems.length],
    ].filter(Boolean);

    const controller = new AbortController();

    targets.forEach((item) => {
      const key = item.photo_b2_key;
      if (!key || signedUrls[key]) return;
      fetch(`/api/workout-photo/view?key=${encodeURIComponent(key)}`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (!controller.signal.aborted && json?.url) {
            setSignedUrls((prev) => ({ ...prev, [key]: json.url as string }));
          }
        })
        .catch(() => {});
    });

    return () => controller.abort();
  }, [open, index, photoItems, signedUrls]);

  // Auto-slide timer when Play is active
  useEffect(() => {
    if (!open || !autoPlay || photoItems.length <= 1) return;
    const t = setInterval(() => {
      setSlideDir("next");
      setIndex((p) => (p + 1) % photoItems.length);
    }, 4000);
    return () => clearInterval(t);
  }, [open, autoPlay, photoItems.length]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && photoItems.length > 1) {
        setSlideDir("next");
        setIndex((p) => (p + 1) % photoItems.length);
      } else if (e.key === "ArrowLeft" && photoItems.length > 1) {
        setSlideDir("prev");
        setIndex((p) => (p - 1 + photoItems.length) % photoItems.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, photoItems.length]);

  if (!open) return null;

  const current = photoItems[index];
  const currentUrl = current?.photo_b2_key ? signedUrls[current.photo_b2_key] : null;
  const isVerifiedLocked = current ? current.schedule_date < todayIST : false;

  const step = (delta: number) => {
    if (photoItems.length <= 1) return;
    setSlideDir(delta > 0 ? "next" : "prev");
    setIndex((p) => (p + delta + photoItems.length) % photoItems.length);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="ios-sheet-up w-full max-w-2xl rounded-[32px] border border-white/15 bg-[#111115]/95 backdrop-blur-2xl overflow-hidden shadow-[0_32px_100px_rgba(0,0,0,0.85)] flex flex-col max-h-[92dvh]"
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return;
          const dx = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(dx) >= 40) step(dx < 0 ? 1 : -1);
        }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="font-mono font-bold text-xs sm:text-sm text-white uppercase">
              PROOF GALLERY · {photoItems.length} VERIFIED
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {photoItems.length > 1 && (
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[10px] font-bold border transition ${
                  autoPlay
                    ? "bg-[#D71921] text-white border-[#D71921]"
                    : "bg-zinc-900 text-zinc-300 border-white/15"
                }`}
              >
                {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{autoPlay ? "SLIDING" : "SLIDE"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close gallery"
              className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Photo Stage */}
        {photoItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-mono text-sm text-zinc-300">No workout proof photos uploaded yet.</p>
            <p className="font-mono text-[11px] text-zinc-500">
              Upload today&apos;s workout photo on the GOAL card — it auto-compresses to HD WebP!
            </p>
          </div>
        ) : (
          <>
            <div className="relative flex-1 min-h-[340px] sm:min-h-[420px] bg-black flex items-center justify-center overflow-hidden">
              {currentUrl ? (
                <img
                  key={`${current.schedule_date}-${slideDir}`}
                  src={currentUrl}
                  alt={`Workout proof ${current.schedule_date}`}
                  className={`w-full h-full max-h-[58dvh] object-contain ${
                    slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"
                  }`}
                />
              ) : (
                <div className="font-mono text-xs text-zinc-500 animate-pulse">
                  Loading HD proof from Backblaze B2...
                </div>
              )}

              {/* Floating Overlay Badges */}
              <div className="absolute top-3 left-3 flex items-center gap-1.5">
                <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 font-mono text-[11px] font-bold text-white">
                  {current.schedule_date}
                </span>
                {current.activity_type && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/85 text-zinc-950 font-mono text-[11px] font-extrabold">
                    {current.activity_type.toUpperCase()}
                  </span>
                )}
                {isVerifiedLocked && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 border border-emerald-400/40 text-emerald-300 font-mono text-[10px]">
                    <Lock className="w-3 h-3" />
                    LOCKED
                  </span>
                )}
              </div>

              {/* Left / Right Floating Arrows */}
              {photoItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-zinc-950 transition active:scale-90"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-zinc-950 transition active:scale-90"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {/* Bottom Metadata & Filmstrip Dots */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-[#141419] flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs text-zinc-300 space-x-2">
                {current.duration_minutes && <span>{current.duration_minutes} min</span>}
                {current.distance_or_sets && <span>· {current.distance_or_sets}</span>}
                {current.note && <span className="text-zinc-400">· {current.note}</span>}
              </div>

              <div className="flex items-center gap-1.5">
                {photoItems.map((item, i) => (
                  <button
                    key={item.schedule_date}
                    type="button"
                    onClick={() => {
                      setSlideDir(i >= index ? "next" : "prev");
                      setIndex(i);
                    }}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      i === index ? "w-6 bg-emerald-400" : "w-2 bg-zinc-600 hover:bg-zinc-400"
                    }`}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
