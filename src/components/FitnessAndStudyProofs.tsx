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
  tint: string;
  badgeCls: string;
  icon: React.ReactNode;
}

const FITNESS_SLOTS: SlotConfig[] = [
  {
    category: "Gym",
    label: "Gym",
    subtitle: "Strength",
    tint: "from-orange-500/[0.11] via-transparent to-transparent",
    badgeCls: "bg-black/55 text-[#FFB340] border-white/15",
    icon: <Dumbbell className="w-3.5 h-3.5" />,
  },
  {
    category: "Run",
    label: "Run",
    subtitle: "Cardio",
    tint: "from-sky-500/[0.11] via-transparent to-transparent",
    badgeCls: "bg-black/55 text-[#64D2FF] border-white/15",
    icon: <Flame className="w-3.5 h-3.5" />,
  },
  {
    category: "Walking",
    label: "Walking",
    subtitle: "Steps",
    tint: "from-emerald-500/[0.11] via-transparent to-transparent",
    badgeCls: "bg-black/55 text-[#30D158] border-white/15",
    icon: <Footprints className="w-3.5 h-3.5" />,
  },
];

function Slot2DArtwork({ category }: { category: "Gym" | "Run" | "Walking" }) {
  if (category === "Gym") {
    return (
      <svg viewBox="0 0 120 90" className="w-20 h-[60px] opacity-80" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="gymGrad" x1="0" y1="0" x2="120" y2="90">
            <stop offset="0%" stopColor="#FFB340" />
            <stop offset="100%" stopColor="#FF6961" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="45" r="32" fill="url(#gymGrad)" fillOpacity="0.12" />
        <rect x="20" y="31" width="10" height="28" rx="4" fill="url(#gymGrad)" />
        <rect x="33" y="25" width="9" height="40" rx="4" fill="url(#gymGrad)" fillOpacity="0.85" />
        <rect x="42" y="41" width="36" height="8" rx="4" fill="#F5F5F7" fillOpacity="0.85" />
        <rect x="78" y="25" width="9" height="40" rx="4" fill="url(#gymGrad)" fillOpacity="0.85" />
        <rect x="90" y="31" width="10" height="28" rx="4" fill="url(#gymGrad)" />
      </svg>
    );
  }
  if (category === "Run") {
    return (
      <svg viewBox="0 0 120 90" className="w-20 h-[60px] opacity-80" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="runGrad" x1="0" y1="0" x2="120" y2="90">
            <stop offset="0%" stopColor="#64D2FF" />
            <stop offset="100%" stopColor="#0A84FF" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="45" r="32" fill="url(#runGrad)" fillOpacity="0.12" />
        <path d="M22 60 Q48 26 74 44 T102 26" stroke="url(#runGrad)" strokeWidth="5" strokeLinecap="round" />
        <path d="M18 70 Q50 42 78 56 T104 42" stroke="#64D2FF" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
        <circle cx="98" cy="28" r="5.5" fill="#A5F3FC" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 90" className="w-20 h-[60px] opacity-80" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="walkGrad" x1="0" y1="0" x2="120" y2="90">
          <stop offset="0%" stopColor="#30D158" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="45" r="32" fill="url(#walkGrad)" fillOpacity="0.12" />
      <rect x="34" y="26" width="18" height="28" rx="9" transform="rotate(-12 34 26)" fill="url(#walkGrad)" fillOpacity="0.88" />
      <rect x="66" y="38" width="18" height="28" rx="9" transform="rotate(10 66 38)" fill="url(#walkGrad)" fillOpacity="0.6" />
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

  useEffect(() => {
    setStudyCaption("");
    setLightbox(null);
  }, [selectedDate]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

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
    const files = Array.from(fileList).slice(0, 6);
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
    <div className="aurora-glass rounded-[30px] border border-white/[0.11] overflow-hidden divide-y divide-white/[0.08]">
      {/* 1. UNIFIED 3-SLOT FITNESS PROOFS */}
      <section className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/[0.07] border border-white/[0.11] text-white/90">
              <Camera className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white tracking-[-0.015em]">
                Daily Proofs
              </h3>
              <p className="text-[11px] text-white/50 tabular-nums">
                Fitness {filledFitnessCount}/3 · Study {studyProofs.length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isLocked && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[11px] font-medium text-white/60">
                <Lock className="w-3 h-3" />
                {dateStatus === "past" ? "Read-only" : "Locked"}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenGallery}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-xs font-medium text-white/90 transition active:scale-95"
            >
              <Images className="w-3.5 h-3.5 text-white/70" />
              <span>Gallery</span>
            </button>
          </div>
        </div>

        <div className={`grid gap-2.5 ${isPhone ? "grid-cols-3" : "grid-cols-3 gap-3"}`}>
          {FITNESS_SLOTS.map((slot) => {
            const proof = fitnessSlotMap[slot.category];
            const url = localPreviewBySlot[slot.category] || (proof?.key ? signedUrls[proof.key] : null);
            const isUploading = uploadingSlot === slot.category;

            return (
              <div
                key={slot.category}
                className={`aurora-card-2d relative overflow-hidden rounded-[22px] border border-white/[0.1] hover:border-white/[0.18] bg-gradient-to-b ${slot.tint} bg-[#090B14]/70 flex flex-col`}
              >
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

                {/* Compact Photo Stage */}
                <div
                  className={`relative w-full ${
                    isPhone ? "h-32" : "h-44"
                  } bg-[#070912]/80 flex items-center justify-center overflow-hidden`}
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
                          className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-[#05060C] transition"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isLocked || isUploading}
                      onClick={() => !isLocked && slotInputRefs.current[slot.category]?.click()}
                      className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center disabled:cursor-default"
                    >
                      <Slot2DArtwork category={slot.category} />
                      {!isPhone && (
                        <span className="text-[11px] text-white/45">
                          {isLocked ? "No photo" : `Add ${slot.label}`}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Top-Left Category Pill */}
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border backdrop-blur-md text-[10px] font-semibold ${slot.badgeCls}`}
                    >
                      {!isPhone && slot.icon}
                      <span>{slot.label}</span>
                    </span>
                    {proof && (
                      <span className="w-4 h-4 rounded-full bg-[#30D158] text-[#05060C] flex items-center justify-center shadow">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Action Strip */}
                <div className="px-2.5 py-2 bg-white/[0.025] border-t border-white/[0.07] flex items-center justify-between gap-1.5">
                  {!isPhone && (
                    <span className="text-[11px] text-white/50 truncate">
                      {slot.subtitle}
                    </span>
                  )}

                  {!isLocked ? (
                    <div className={`flex items-center gap-1 ${isPhone ? "w-full justify-between" : "shrink-0"}`}>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => slotInputRefs.current[slot.category]?.click()}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.1] hover:bg-white text-white hover:text-[#05060C] text-[10px] font-semibold transition disabled:opacity-50"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{isUploading ? "..." : proof ? "Swap" : "Add"}</span>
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
                          className="p-1 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A] text-[#FF6961] hover:text-white transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] text-white/40 font-medium">
                      {proof ? "Verified" : "Empty"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. STUDY MULTI-PHOTO WALL (MERGED INTO SAME BENTO CONTAINER) */}
      <section className="p-4 sm:p-5 space-y-3.5 bg-white/[0.015]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/[0.07] border border-white/[0.11] text-white/90">
              <BookOpen className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white tracking-[-0.015em]">
                Study Proof Wall
              </h3>
              <p className="text-[11px] text-white/50 tabular-nums">
                {studyProofs.length} {studyProofs.length === 1 ? "photo" : "photos"} · Notes, NCERT &amp; PYQ shots
              </p>
            </div>
          </div>

          {!isLocked && (
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <input
                type="text"
                value={studyCaption}
                onChange={(e) => setStudyCaption(e.target.value)}
                placeholder="Caption (e.g. Electrostatics PYQs)"
                className="flex-1 sm:flex-none sm:w-48 px-3.5 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.11] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-white/30"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-[#E5E5EA] text-[#05060C] text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {studyUploadProgress ? `Uploading ${studyUploadProgress}` : "Add Photos"}
                </span>
              </button>
            </div>
          )}
        </div>

        {studyProofs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] py-6 px-4 text-center space-y-1">
            <p className="text-xs font-medium text-white/65">
              {isLocked
                ? "No study proof photos were uploaded on this day."
                : "পড়াশোনা শেষ হলে নোটস, সলভ করা পেজ বা ডেস্কের ছবি এখানে আপলোড করো।"}
            </p>
            {!isLocked && (
              <p className="text-[11px] text-white/35">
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
                  className="aurora-card-2d group relative rounded-2xl overflow-hidden border border-white/[0.1] bg-[#090B14]"
                >
                  <div className="aspect-[4/3] w-full bg-[#060810] overflow-hidden">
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
                  <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 bg-white/[0.03] border-t border-white/[0.06]">
                    <span className="text-[11px] text-white/80 truncate">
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
                        className="p-1 rounded-full text-white/45 hover:bg-[#FF453A] hover:text-white transition shrink-0"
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
          <div className="ios-sheet-up aurora-glass max-w-3xl w-full rounded-[28px] overflow-hidden border border-white/[0.14] shadow-2xl">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <span className="text-xs font-semibold text-white">{lightbox.label}</span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-8 h-8 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white flex items-center justify-center transition"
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
              <div className="px-4 py-2.5 text-xs text-white/75 border-t border-white/[0.08]">
                {lightbox.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
