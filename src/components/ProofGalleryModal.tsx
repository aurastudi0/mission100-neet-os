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
import { AuroraImage } from "@/components/AuroraImage";
import type {
  DailyGoalRecord,
  MediaProofRecord,
  ProofCategory,
} from "@/hooks/useScheduleSync";

interface ProofGalleryModalProps {
  open: boolean;
  onClose: () => void;
  goalsByDate: Record<string, DailyGoalRecord>;
  mediaProofsByDate: Record<string, MediaProofRecord[]>;
  preSignedUrls: Record<string, string>;
  initialDate?: string;
  todayIST: string;
}

interface UnifiedProofItem {
  uid: string;
  schedule_date: string;
  category: ProofCategory;
  b2_key: string;
  metaText: string | null;
}

const FILTER_TABS: Array<"ALL" | ProofCategory> = ["ALL", "Gym", "Run", "Walking", "Study"];

export const ProofGalleryModal: React.FC<ProofGalleryModalProps> = ({
  open,
  onClose,
  goalsByDate,
  mediaProofsByDate,
  preSignedUrls,
  initialDate,
  todayIST,
}) => {
  const [filter, setFilter] = useState<"ALL" | ProofCategory>("ALL");

  const allItems = useMemo<UnifiedProofItem[]>(() => {
    const items: UnifiedProofItem[] = [];
    const seenKeys = new Set<string>();

    // 1. Add all v9 multi-photo proofs
    for (const arr of Object.values(mediaProofsByDate)) {
      for (const p of arr) {
        if (!p.b2_key || seenKeys.has(p.b2_key)) continue;
        seenKeys.add(p.b2_key);
        items.push({
          uid: p.id,
          schedule_date: p.schedule_date,
          category: p.category,
          b2_key: p.b2_key,
          metaText: p.caption || null,
        });
      }
    }

    // 2. Merge legacy v8 workout proofs without duplicates
    for (const g of Object.values(goalsByDate)) {
      if (!g.photo_b2_key || seenKeys.has(g.photo_b2_key)) continue;
      seenKeys.add(g.photo_b2_key);
      const parts = [
        g.duration_minutes ? `${g.duration_minutes} min` : null,
        g.distance_or_sets || null,
        g.note || null,
      ].filter(Boolean);
      items.push({
        uid: `legacy-${g.schedule_date}`,
        schedule_date: g.schedule_date,
        category: g.activity_type || "Gym",
        b2_key: g.photo_b2_key,
        metaText: parts.join(" · ") || null,
      });
    }

    return items.sort((a, b) => b.schedule_date.localeCompare(a.schedule_date));
  }, [goalsByDate, mediaProofsByDate]);

  const photoItems = useMemo(() => {
    if (filter === "ALL") return allItems;
    return allItems.filter((item) => item.category === filter);
  }, [allItems, filter]);

  const [index, setIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");
  const [autoPlay, setAutoPlay] = useState(false);
  const [fallbackSignedUrls, setFallbackSignedUrls] = useState<Record<string, string>>({});
  const signedUrls = useMemo(() => ({ ...fallbackSignedUrls, ...preSignedUrls }), [fallbackSignedUrls, preSignedUrls]);
  const touchStartXRef = useRef<number | null>(null);
  const requestedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    if (initialDate) {
      const found = photoItems.findIndex((p) => p.schedule_date === initialDate);
      setIndex(found >= 0 ? found : 0);
    } else {
      setIndex(0);
    }
    setAutoPlay(false);
  }, [open, initialDate, filter, photoItems.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (index >= photoItems.length) setIndex(0);
  }, [photoItems.length, index]);

  useEffect(() => {
    if (!open || photoItems.length === 0) return;
    const targets = [
      photoItems[index],
      photoItems[(index + 1) % photoItems.length],
      photoItems[(index - 1 + photoItems.length) % photoItems.length],
    ].filter(Boolean);

    const controller = new AbortController();

    targets.forEach((item) => {
      const key = item.b2_key;
      if (!key || preSignedUrls[key] || requestedKeysRef.current.has(key)) return;
      requestedKeysRef.current.add(key);
      fetch(`/api/workout-photo/view?key=${encodeURIComponent(key)}`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { url?: string } | null) => {
          if (!controller.signal.aborted && json?.url) {
            setFallbackSignedUrls((prev) => ({ ...prev, [key]: json.url! }));
          } else if (!json?.url) {
            requestedKeysRef.current.delete(key);
          }
        })
        .catch(() => {
          requestedKeysRef.current.delete(key);
        });
    });

    return () => controller.abort();
  }, [open, index, photoItems, preSignedUrls]);

  useEffect(() => {
    if (!open || !autoPlay || photoItems.length <= 1) return;
    const t = setInterval(() => {
      setSlideDir("next");
      setIndex((p) => (p + 1) % photoItems.length);
    }, 4000);
    return () => clearInterval(t);
  }, [open, autoPlay, photoItems.length]);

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
  const currentUrl = current?.b2_key ? signedUrls[current.b2_key] : null;
  const isVerifiedLocked = current ? current.schedule_date < todayIST : false;

  const step = (delta: number) => {
    if (photoItems.length <= 1) return;
    setSlideDir(delta > 0 ? "next" : "prev");
    setIndex((p) => (p + delta + photoItems.length) % photoItems.length);
  };

  const categoryColor = (cat: ProofCategory) => {
    if (cat === "Gym") return "bg-orange-500 text-slate-950";
    if (cat === "Run") return "bg-cyan-400 text-slate-950";
    if (cat === "Walking") return "bg-emerald-400 text-slate-950";
    return "bg-violet-500 text-white";
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="ios-sheet-up aurora-glass w-full max-w-2xl rounded-[32px] border border-white/15 overflow-hidden shadow-[0_32px_100px_rgba(0,0,0,0.85)] flex flex-col max-h-[92dvh]"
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
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-300" />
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
                    ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white border-violet-300/40"
                    : "bg-white/[0.06] text-indigo-100 border-white/15"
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
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500 text-white flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="px-5 py-2.5 border-b border-white/[0.08] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 rounded-full font-mono text-[10px] font-bold border transition shrink-0 ${
                filter === tab
                  ? "bg-white text-slate-950 border-white"
                  : "bg-white/[0.05] text-indigo-200/75 border-white/10 hover:bg-white/10"
              }`}
            >
              {tab.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Main Photo Stage */}
        {photoItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-mono text-sm text-indigo-100">No proof photos in this category yet.</p>
            <p className="font-mono text-[11px] text-indigo-300/55">
              Upload today&apos;s Gym, Run, Walking, or Study photos — all auto-compressed to HD WebP!
            </p>
          </div>
        ) : (
          <>
            <div className="relative flex-1 min-h-[320px] sm:min-h-[400px] bg-black flex items-center justify-center overflow-hidden">
              <AuroraImage
                key={`${current.uid}-${slideDir}`}
                src={currentUrl}
                alt={`${current.category} proof ${current.schedule_date}`}
                priority
                className={`w-full h-full max-h-[55dvh] object-contain ${
                  slideDir === "next" ? "ios-slide-next" : "ios-slide-prev"
                }`}
                containerClassName="relative w-full h-full min-h-[320px] sm:min-h-[400px] flex items-center justify-center"
              />

              <div className="absolute top-3 left-3 flex items-center gap-1.5">
                <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 font-mono text-[11px] font-bold text-white">
                  {current.schedule_date}
                </span>
                <span className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-extrabold ${categoryColor(current.category)}`}>
                  {current.category.toUpperCase()}
                </span>
                {isVerifiedLocked && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 border border-emerald-400/40 text-emerald-300 font-mono text-[10px]">
                    <Lock className="w-3 h-3" />
                    LOCKED
                  </span>
                )}
              </div>

              {photoItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-slate-950 transition active:scale-90"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-slate-950 transition active:scale-90"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/10 bg-[#0b1024] flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs text-indigo-100/80 truncate">
                {current.metaText || `${current.category} verified discipline proof`}
              </div>

              <div className="flex items-center gap-1.5">
                {photoItems.slice(0, 14).map((item, i) => (
                  <button
                    key={item.uid}
                    type="button"
                    onClick={() => {
                      setSlideDir(i >= index ? "next" : "prev");
                      setIndex(i);
                    }}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      i === index ? "w-6 bg-cyan-400" : "w-2 bg-indigo-400/35 hover:bg-indigo-300/60"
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
