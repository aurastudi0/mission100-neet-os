"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Camera,
  Check,
  Dumbbell,
  Flame,
  Footprints,
  Images,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  DailyGoalRecord,
  MediaProofRecord,
  ProofCategory,
} from "@/hooks/useScheduleSync";
import { compressWorkoutImage, formatKB } from "@/lib/compressImage";
import { AuroraImage } from "@/components/AuroraImage";

interface FitnessAndStudyProofsProps {
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  isPhone: boolean;
  selectedGoal?: DailyGoalRecord;
  dayProofs: MediaProofRecord[];
  preSignedUrls: Record<string, string>;
  onUploadProof: (input: {
    dateISO: string;
    category: ProofCategory;
    file: File;
    caption?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteProof: (id: string, dateISO: string) => Promise<{ ok: boolean; error?: string }>;
  onNotify: (msg: string) => void;
  onOpenGallery: () => void;
}

interface SlotConfig {
  category: "Gym" | "Run" | "Walking";
  label: string;
  subtitle: string;
  gradient: string;
  border: string;
  badgeCls: string;
  accentHex: string;
  icon: React.ReactNode;
}

const FITNESS_SLOTS: SlotConfig[] = [
  {
    category: "Gym",
    label: "Gym",
    subtitle: "Strength · Hypertrophy",
    gradient: "from-orange-500/25 via-rose-500/10 to-transparent",
    border: "border-orange-400/30 hover:border-orange-400/60",
    badgeCls: "bg-orange-500/20 text-orange-200 border-orange-400/35",
    accentHex: "#FB923C",
    icon: <Dumbbell className="w-3.5 h-3.5" />,
  },
  {
    category: "Run",
    label: "Run",
    subtitle: "Cardio · Pace",
    gradient: "from-cyan-500/25 via-sky-500/10 to-transparent",
    border: "border-cyan-400/30 hover:border-cyan-400/60",
    badgeCls: "bg-cyan-500/20 text-cyan-200 border-cyan-400/35",
    accentHex: "#38BDF8",
    icon: <Flame className="w-3.5 h-3.5" />,
  },
  {
    category: "Walking",
    label: "Walking",
    subtitle: "Steps · Recovery",
    gradient: "from-emerald-500/25 via-teal-500/10 to-transparent",
    border: "border-emerald-400/30 hover:border-emerald-400/60",
    badgeCls: "bg-emerald-500/20 text-emerald-200 border-emerald-400/35",
    accentHex: "#34D399",
    icon: <Footprints className="w-3.5 h-3.5" />,
  },
];

function Slot2DArtwork({ category }: { category: "Gym" | "Run" | "Walking" }) {
  if (category === "Gym") {
    return (
      <svg viewBox="0 0 120 90" className="w-24 h-[72px] opacity-85" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="gymGrad" x1="0" y1="0" x2="120" y2="90">
            <stop offset="0%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#F43F5E" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="45" r="34" fill="url(#gymGrad)" fillOpacity="0.14" />
        <rect x="20" y="31" width="10" height="28" rx="4" fill="url(#gymGrad)" />
        <rect x="33" y="25" width="9" height="40" rx="4" fill="url(#gymGrad)" fillOpacity="0.85" />
        <rect x="42" y="41" width="36" height="8" rx="4" fill="#FDE68A" fillOpacity="0.9" />
        <rect x="78" y="25" width="9" height="40" rx="4" fill="url(#gymGrad)" fillOpacity="0.85" />
        <rect x="90" y="31" width="10" height="28" rx="4" fill="url(#gymGrad)" />
      </svg>
    );
  }
  if (category === "Run") {
    return (
      <svg viewBox="0 0 120 90" className="w-24 h-[72px] opacity-85" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="runGrad" x1="0" y1="0" x2="120" y2="90">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="45" r="34" fill="url(#runGrad)" fillOpacity="0.14" />
        <path d="M22 60 Q48 26 74 44 T102 26" stroke="url(#runGrad)" strokeWidth="5" strokeLinecap="round" />
        <path d="M18 70 Q50 42 78 56 T104 42" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
        <circle cx="98" cy="28" r="6" fill="#67E8F9" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 90" className="w-24 h-[72px] opacity-85" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="walkGrad" x1="0" y1="0" x2="120" y2="90">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#14B8A6" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="45" r="34" fill="url(#walkGrad)" fillOpacity="0.14" />
      <rect x="34" y="26" width="18" height="28" rx="9" transform="rotate(-12 34 26)" fill="url(#walkGrad)" fillOpacity="0.88" />
      <rect x="66" y="38" width="18" height="28" rx="9" transform="rotate(10 66 38)" fill="url(#walkGrad)" fillOpacity="0.65" />
      <circle cx="43" cy="20" r="3" fill="#A7F3D0" />
      <circle cx="77" cy="32" r="3" fill="#A7F3D0" />
    </svg>
  );
}

export const FitnessAndStudyProofs: React.FC<FitnessAndStudyProofsProps> = ({
  selectedDate,
  dateStatus,
  isPhone,
  selectedGoal,
  dayProofs,
  preSignedUrls,
  onUploadProof,
  onDeleteProof,
  onNotify,
  onOpenGallery,
}) => {
  const isLocked = dateStatus !== "today";
  const [fallbackSignedUrls, setFallbackSignedUrls] = useState<Record<string, string>>({});
  const [localPreviewBySlot, setLocalPreviewBySlot] = useState<Record<string, string>>({});
  const localPreviewsRef = useRef<Record<string, string>>({});
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  const signedUrls = useMemo(
    () => ({ ...fallbackSignedUrls, ...preSignedUrls }),
    [fallbackSignedUrls, preSignedUrls]
  );

  // Memory-safe cleanup for optimistic local preview URLs
  useEffect(() => {
    return () => {
      Object.values(localPreviewsRef.current).forEach((u) => URL.revokeObjectURL(u));
      localPreviewsRef.current = {};
    };
  }, []);
  const [studyUploadProgress, setStudyUploadProgress] = useState<string | null>(null);
  const [studyCaption, setStudyCaption] = useState("");
  const [lightbox, setLightbox] = useState<{ url: string; label: string; caption?: string | null } | null>(null);

  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const studyInputRef = useRef<HTMLInputElement | null>(null);
  const requestedKeysRef = useRef<Set<string>>(new Set());

  // Reset caption when switching dates so text never bleeds across days
  useEffect(() => {
    setStudyCaption("");
    setLightbox(null);
  }, [selectedDate]);

  // Escape key closes lightbox cleanly
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  // Resolve 3 fitness slots (merging v9 daily_media_proofs + backward-compatible v8 photo_b2_key)
  const fitnessSlotMap = useMemo(() => {
    const map: Record<"Gym" | "Run" | "Walking", { key: string; id?: string; caption?: string | null } | null> = {
      Gym: null,
      Run: null,
      Walking: null,
    };

    for (const p of dayProofs) {
      if (p.category === "Gym" || p.category === "Run" || p.category === "Walking") {
        map[p.category] = { key: p.b2_key, id: p.id, caption: p.caption };
      }
    }

    // Legacy v8 fallback if the v9 slot is empty
    if (selectedGoal?.photo_b2_key && selectedGoal.activity_type) {
      if (!map[selectedGoal.activity_type]) {
        map[selectedGoal.activity_type] = {
          key: selectedGoal.photo_b2_key,
          caption: selectedGoal.note,
        };
      }
    }
    return map;
  }, [dayProofs, selectedGoal?.photo_b2_key, selectedGoal?.activity_type, selectedGoal?.note]);

  const studyProofs = useMemo(
    () => dayProofs.filter((p) => p.category === "Study"),
    [dayProofs]
  );

  // Collect all B2 keys visible on this day and sign them with AbortController
  const allKeys = useMemo(() => {
    const keys = new Set<string>();
    (["Gym", "Run", "Walking"] as const).forEach((cat) => {
      const item = fitnessSlotMap[cat];
      if (item?.key) keys.add(item.key);
    });
    studyProofs.forEach((p) => {
      if (p.b2_key) keys.add(p.b2_key);
    });
    return Array.from(keys);
  }, [fitnessSlotMap, studyProofs]);

  useEffect(() => {
    const missing = allKeys.filter((k) => !preSignedUrls[k] && !requestedKeysRef.current.has(k));
    if (missing.length === 0) return;
    const controller = new AbortController();

    missing.forEach((key) => {
      requestedKeysRef.current.add(key);
      fetch(`/api/workout-photo/view?key=${encodeURIComponent(key)}`, {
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
  }, [allKeys, preSignedUrls]);

  const handleFitnessSlotFile = async (category: "Gym" | "Run" | "Walking", file: File | null) => {
    if (!file || isLocked) return;
    // Instant 0ms optimistic local preview while compressing & uploading
    const optimisticUrl = URL.createObjectURL(file);
    if (localPreviewsRef.current[category]) {
      URL.revokeObjectURL(localPreviewsRef.current[category]);
    }
    localPreviewsRef.current[category] = optimisticUrl;
    setLocalPreviewBySlot((prev) => ({ ...prev, [category]: optimisticUrl }));
    setUploadingSlot(category);
    try {
      const compressed = await compressWorkoutImage(file, 1280, 0.78);
      const res = await onUploadProof({
        dateISO: selectedDate,
        category,
        file: compressed.file,
      });
      if (res.ok) {
        onNotify(`✓ ${category} Photo Saved (${formatKB(compressed.compressedBytes)})`);
      } else {
        onNotify(res.error || `Failed to upload ${category} photo`);
      }
    } catch (err) {
      onNotify((err as Error).message || "Image compression failed");
    } finally {
      setUploadingSlot(null);
      if (localPreviewsRef.current[category] === optimisticUrl) {
        setTimeout(() => {
          if (localPreviewsRef.current[category] === optimisticUrl) {
            URL.revokeObjectURL(optimisticUrl);
            delete localPreviewsRef.current[category];
            setLocalPreviewBySlot((prev) => {
              const next = { ...prev };
              delete next[category];
              return next;
            });
          }
        }, 600);
      }
    }
  };

  const handleStudyMultiUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isLocked) return;
    const files = Array.from(fileList).slice(0, 6); // safe batch cap of 6 per click
    let uploaded = 0;

    for (let i = 0; i < files.length; i++) {
      setStudyUploadProgress(`${i + 1}/${files.length}`);
      try {
        const compressed = await compressWorkoutImage(files[i], 1280, 0.78);
        const res = await onUploadProof({
          dateISO: selectedDate,
          category: "Study",
          file: compressed.file,
          caption: studyCaption.trim() || undefined,
        });
        if (res.ok) uploaded += 1;
        else onNotify(res.error || "Study photo upload failed");
      } catch (err) {
        onNotify((err as Error).message || "Compression error");
      }
    }

    setStudyUploadProgress(null);
    if (uploaded > 0) {
      setStudyCaption("");
      onNotify(`✓ ${uploaded} Study Proof${uploaded > 1 ? "s" : ""} Synced`);
    }
  };

  const filledFitnessCount = (["Gym", "Run", "Walking"] as const).filter(
    (c) => Boolean(fitnessSlotMap[c])
  ).length;

  return (
    <div className="space-y-4">
      {/* 1. THREE FIXED 2D FITNESS PROOF CARDS (Gym · Run · Walking) */}
      <section className="aurora-glass rounded-[28px] border border-white/[0.1] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500/30 via-cyan-500/20 to-emerald-500/30 border border-white/15 text-white">
              <Camera className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white tracking-tight">
                Daily 3-Slot Fitness Proofs
              </h3>
              <p className="font-mono text-[10px] text-indigo-200/60">
                Gym · Run · Walking — {filledFitnessCount}/3 Uploaded
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isLocked && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 font-mono text-[10px] text-indigo-200/70">
                <Lock className="w-3 h-3" />
                {dateStatus === "past" ? "READ ONLY" : "LOCKED"}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenGallery}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-mono text-[10px] font-semibold text-indigo-100 transition"
            >
              <Images className="w-3.5 h-3.5 text-cyan-300" />
              <span>Full Gallery</span>
            </button>
          </div>
        </div>

        <div className={`grid gap-3 ${isPhone ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-3"}`}>
          {FITNESS_SLOTS.map((slot) => {
            const proof = fitnessSlotMap[slot.category];
            const url = localPreviewBySlot[slot.category] || (proof?.key ? signedUrls[proof.key] : null);
            const isUploading = uploadingSlot === slot.category;

            return (
              <div
                key={slot.category}
                className={`aurora-card-2d relative overflow-hidden rounded-[22px] border bg-gradient-to-br ${slot.gradient} ${slot.border} flex flex-col`}
              >
                {/* Hidden File Input */}
                {!isLocked && (
                  <input
                    ref={(el) => {
                      slotInputRefs.current[slot.category] = el;
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      handleFitnessSlotFile(slot.category, f);
                    }}
                  />
                )}

                {/* Visual 2D Card Top Stage */}
                <div
                  className={`relative w-full ${
                    isPhone ? "h-48" : "h-44 sm:h-52"
                  } bg-[#090d1e]/75 flex items-center justify-center overflow-hidden`}
                >
                  {url || proof?.key ? (
                    <>
                      <AuroraImage
                        src={url}
                        alt={`${slot.label} proof`}
                        priority
                        className="w-full h-full object-cover object-top"
                        containerClassName="relative w-full h-full"
                      />
                      {url && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url,
                              label: `${slot.label} · ${selectedDate}`,
                              caption: proof?.caption,
                            })
                          }
                          aria-label={`Zoom ${slot.label} photo`}
                          className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-slate-950 transition"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1.5 p-3 text-center">
                      <Slot2DArtwork category={slot.category} />
                      <span className="font-mono text-[10px] text-indigo-200/55">
                        {isLocked ? "No photo logged" : `Tap to upload ${slot.label}`}
                      </span>
                    </div>
                  )}

                  {/* Top-Left Category 2D Pill */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border backdrop-blur-md font-mono text-[10px] font-bold ${slot.badgeCls}`}
                    >
                      {slot.icon}
                      <span>{slot.label.toUpperCase()}</span>
                    </span>
                    {proof && (
                      <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Action Footer */}
                <div className="px-3 py-2.5 bg-[#0b1024]/85 border-t border-white/[0.07] flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-indigo-200/65 truncate">
                    {slot.subtitle}
                  </span>

                  {!isLocked ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => slotInputRefs.current[slot.category]?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white text-white hover:text-slate-950 font-mono text-[10px] font-bold transition disabled:opacity-50"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{isUploading ? "..." : proof ? "Replace" : "Upload"}</span>
                      </button>
                      {proof?.id && (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await onDeleteProof(proof.id!, selectedDate);
                            if (r.ok) onNotify(`${slot.label} photo removed`);
                            else onNotify(r.error || "Delete failed");
                          }}
                          aria-label={`Remove ${slot.label} photo`}
                          className="p-1 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="font-mono text-[9px] text-indigo-300/45">
                      {proof ? "VERIFIED" : "EMPTY"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. SEPARATE STUDY MULTI-PHOTO PROOF SECTION */}
      <section className="aurora-glass rounded-[28px] border border-violet-400/25 bg-gradient-to-br from-violet-500/[0.12] via-[#10152d]/85 to-fuchsia-500/[0.08] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-500/25">
              <BookOpen className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white tracking-tight flex items-center gap-1.5">
                <span>Study Completion Proof Wall</span>
                <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
              </h3>
              <p className="font-mono text-[10px] text-violet-200/65">
                {studyProofs.length} {studyProofs.length === 1 ? "photo" : "photos"} saved · Multiple desk, NCERT &amp; PYQ shots
              </p>
            </div>
          </div>

          {!isLocked && (
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                value={studyCaption}
                onChange={(e) => setStudyCaption(e.target.value)}
                placeholder="Caption (e.g. Electrostatics PYQs)"
                className="w-44 sm:w-52 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/15 text-xs text-white placeholder:text-indigo-200/40 focus:outline-none focus:border-violet-400"
              />
              <input
                ref={studyInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files;
                  handleStudyMultiUpload(files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={Boolean(studyUploadProgress)}
                onClick={() => studyInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:from-violet-400 hover:to-fuchsia-400 text-white font-mono text-[11px] font-bold shadow-md shadow-violet-500/25 transition active:scale-95 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {studyUploadProgress ? `Uploading ${studyUploadProgress}` : "Add Study Photos"}
                </span>
              </button>
            </div>
          )}
        </div>

        {studyProofs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-violet-400/25 bg-[#090d1f]/55 py-7 px-4 text-center space-y-1.5">
            <p className="text-xs font-medium text-violet-100/80">
              {isLocked
                ? "No study proof photos were uploaded on this day."
                : "পড়াশোনা শেষ হলে একসাথে একাধিক ছবি (নোটস, সলভ করা পেজ, ডেস্ক) এখানে আপলোড করো!"}
            </p>
            {!isLocked && (
              <p className="font-mono text-[10px] text-violet-300/55">
                Auto HD WebP compression · Multi-select supported
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {studyProofs.map((item, idx) => {
              const url = signedUrls[item.b2_key];
              return (
                <div
                  key={item.id}
                  className="aurora-card-2d group relative rounded-2xl overflow-hidden border border-violet-400/25 bg-[#0a0f24]"
                >
                  <div className="aspect-[4/3] w-full bg-[#070a18] overflow-hidden">
                    <AuroraImage
                      src={url}
                      alt={item.caption || `Study proof ${idx + 1}`}
                      onClick={
                        url
                          ? () =>
                              setLightbox({
                                url,
                                label: `Study Proof #${idx + 1} · ${selectedDate}`,
                                caption: item.caption,
                              })
                          : undefined
                      }
                      className="w-full h-full object-cover cursor-pointer group-hover:scale-105"
                      containerClassName="relative w-full h-full"
                    />
                  </div>
                  <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 bg-[#0d122b]/90">
                    <span className="text-[11px] text-violet-100/85 truncate">
                      {item.caption || `Study Shot #${idx + 1}`}
                    </span>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await onDeleteProof(item.id, selectedDate);
                          if (r.ok) onNotify("Study photo removed");
                          else onNotify(r.error || "Delete failed");
                        }}
                        aria-label="Delete study photo"
                        className="p-1 rounded-md text-rose-300/80 hover:bg-rose-500 hover:text-white transition shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* HD Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setLightbox(null)}
        >
          <div className="ios-sheet-up max-w-3xl w-full rounded-[28px] overflow-hidden border border-white/15 bg-[#0b1024] shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-white">{lightbox.label}</span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500 text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75dvh]">
              <img
                src={lightbox.url}
                alt={lightbox.label}
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
            {lightbox.caption && (
              <div className="px-4 py-2.5 text-xs text-indigo-100/80 border-t border-white/10">
                {lightbox.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
