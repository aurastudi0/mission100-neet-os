"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { DailyTaskRecord, TaskItemType } from "@/hooks/useScheduleSync";
import { compressWorkoutImage, formatKB } from "@/lib/compressImage";
import { AuroraImage } from "@/components/AuroraImage";

interface DailyTasksVaultProps {
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  tasks: DailyTaskRecord[];
  preSignedUrls: Record<string, string>;
  onCreateTask: (input: {
    dateISO: string;
    itemType: TaskItemType;
    title: string;
    contentText?: string;
    subjectTag?: string;
    file?: File | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggleDone: (id: string, dateISO: string, isDone: boolean) => Promise<{ ok: boolean; error?: string }>;
  onDeleteTask: (id: string, dateISO: string) => Promise<{ ok: boolean; error?: string }>;
  onNotify: (msg: string) => void;
}

const SUBJECT_TAGS = ["Physics", "Chemistry", "Biology", "General"];

export const DailyTasksVault: React.FC<DailyTasksVaultProps> = ({
  selectedDate,
  dateStatus,
  tasks,
  preSignedUrls,
  onCreateTask,
  onToggleDone,
  onDeleteTask,
  onNotify,
}) => {
  const isLocked = dateStatus !== "today";

  const [mode, setMode] = useState<"pdf" | "image">("pdf");
  const [title, setTitle] = useState("");
  const [subjectTag, setSubjectTag] = useState("Physics");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [fallbackSignedUrls, setFallbackSignedUrls] = useState<Record<string, string>>({});
  const signedUrls = useMemo(
    () => ({ ...fallbackSignedUrls, ...preSignedUrls }),
    [fallbackSignedUrls, preSignedUrls]
  );
  const [lightboxImg, setLightboxImg] = useState<{ url: string; title: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setTitle("");
    setSelectedFile(null);
    setLightboxImg(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [selectedDate]);

  useEffect(() => {
    if (!lightboxImg) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImg(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxImg]);

  const imageKeys = useMemo(
    () => tasks.filter((t) => t.item_type === "image" && t.b2_key).map((t) => t.b2_key!),
    [tasks]
  );

  useEffect(() => {
    const missing = imageKeys.filter((k) => !preSignedUrls[k] && !requestedKeysRef.current.has(k));
    if (missing.length === 0) return;
    const controller = new AbortController();

    missing.forEach((key) => {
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
  }, [imageKeys, preSignedUrls]);

  const handleOpenAsset = async (b2Key: string) => {
    try {
      const existing = signedUrls[b2Key];
      if (existing) {
        window.open(existing, "_blank", "noopener,noreferrer");
        return;
      }
      const res = await fetch(`/api/workout-photo/view?key=${encodeURIComponent(b2Key)}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || "Could not open file");
      setFallbackSignedUrls((prev) => ({ ...prev, [b2Key]: json.url! }));
      window.open(json.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      onNotify((err as Error).message || "Failed to open file");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    if (!selectedFile) {
      onNotify(`Please choose a ${mode.toUpperCase()} file first`);
      return;
    }

    const finalTitle =
      title.trim() || selectedFile.name.replace(/\.[^/.]+$/, "").slice(0, 120);

    setSubmitting(true);
    try {
      let uploadFile = selectedFile;
      if (mode === "image") {
        const compressed = await compressWorkoutImage(selectedFile, 1400, 0.8);
        uploadFile = compressed.file;
      }

      const res = await onCreateTask({
        dateISO: selectedDate,
        itemType: mode,
        title: finalTitle,
        contentText: "",
        subjectTag,
        file: uploadFile,
      });

      if (res.ok) {
        setTitle("");
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        onNotify("✓ Saved to Tasks Vault");
      } else {
        onNotify(res.error || "Failed to save file");
      }
    } catch (err) {
      onNotify((err as Error).message || "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const doneCount = tasks.filter((t) => t.is_done).length;
  const pdfCount = tasks.filter((t) => t.item_type === "pdf").length;
  const imgCount = tasks.filter((t) => t.item_type === "image").length;

  return (
    <div className="space-y-4">
      {/* Clean Apple Vault Header */}
      <div className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white tracking-[-0.02em]">
            Tasks Vault
          </h2>
          <p className="text-xs text-white/50 mt-0.5 tabular-nums">
            {tasks.length} saved ({doneCount} done) · {pdfCount} PDF · {imgCount} Image
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border ${
            dateStatus === "today"
              ? "bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30"
              : "bg-white/[0.05] text-white/60 border-white/[0.1]"
          }`}
        >
          {dateStatus === "today" ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" />
              <span>Live Today</span>
            </>
          ) : (
            <>
              <Lock className="w-3 h-3" />
              <span>Read-only Archive</span>
            </>
          )}
        </span>
      </div>

      {/* Zero-Typing Fast Uploader (PDF & Image Only — Strict IST Lock) */}
      {!isLocked && (
        <form
          onSubmit={handleSubmit}
          className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-5 space-y-3.5"
        >
          {/* 2-Segment Apple Control: PDF File | Image */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/[0.08]">
            {(
              [
                { id: "pdf", label: "PDF Sheet", icon: <FileText className="w-3.5 h-3.5" /> },
                { id: "image", label: "Photo / Notes", icon: <ImageIcon className="w-3.5 h-3.5" /> },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold transition ${
                    active
                      ? "bg-white/[0.14] text-white border border-white/[0.16] shadow-sm"
                      : "text-white/55 hover:text-white border border-transparent"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* 1-Tap Subject Pills */}
          <div className="flex flex-wrap gap-1.5">
            {SUBJECT_TAGS.map((tag) => {
              const active = subjectTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSubjectTag(tag)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition active:scale-95 ${
                    active
                      ? "bg-white text-[#05060C] border-white"
                      : "bg-white/[0.04] text-white/65 border-white/[0.09] hover:text-white"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          {/* Tap-to-Pick File Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-2xl border border-dashed border-white/[0.18] hover:border-white/35 bg-white/[0.03] hover:bg-white/[0.05] px-4 py-5 text-center space-y-1.5 transition"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={mode === "pdf" ? "application/pdf,.pdf" : "image/*"}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedFile(file);
                if (file && !title.trim()) {
                  setTitle(file.name.replace(/\.[^/.]+$/, "").slice(0, 80));
                }
              }}
            />
            <div className="w-10 h-10 mx-auto rounded-2xl bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white/85">
              <Upload className="w-4 h-4" />
            </div>
            {selectedFile ? (
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-white truncate px-2">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-[#30D158] tabular-nums">
                  Ready · {formatKB(selectedFile.size)} (Tap to change)
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-white/85">
                  {mode === "pdf" ? "Tap to upload PDF question sheet" : "Tap to upload photo or notes"}
                </p>
                <p className="text-[11px] text-white/40">
                  {mode === "pdf" ? "Max 15 MB · Instant cloud archive" : "Auto HD WebP compression"}
                </p>
              </div>
            )}
          </div>

          {/* Optional Short Label + Save CTA */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional short label..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-white/[0.04] border border-white/[0.1] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              disabled={submitting || !selectedFile}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white hover:bg-[#E5E5EA] text-[#05060C] text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-40 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? "Saving..." : "Save"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Saved Files Grid */}
      {tasks.length === 0 ? (
        <div className="aurora-glass rounded-[28px] border border-white/[0.1] p-10 text-center space-y-1.5">
          <p className="text-sm font-medium text-white/75">
            {isLocked
              ? "এই তারিখে কোনো PDF বা ছবি সেভ করা হয়নি।"
              : "উপরের বক্সে ট্যাপ করে আজকের PDF বা ছবির নোট সরাসরি সেভ করো।"}
          </p>
          <p className="text-xs text-white/40">
            Zero typing required · Permanently archived by date.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {tasks.map((task) => {
            const typeMeta =
              task.item_type === "pdf"
                ? { badge: "bg-[#FF453A]/15 text-[#FF8A80] border-[#FF453A]/25", label: "PDF" }
                : task.item_type === "image"
                ? { badge: "bg-[#64D2FF]/15 text-[#64D2FF] border-[#64D2FF]/25", label: "Image" }
                : { badge: "bg-indigo-400/15 text-indigo-200 border-indigo-400/25", label: "Note" };

            const imgUrl = task.item_type === "image" && task.b2_key ? signedUrls[task.b2_key] : null;

            return (
              <article
                key={task.id}
                className="aurora-glass aurora-card-2d rounded-[24px] border border-white/[0.1] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${typeMeta.badge}`}>
                        {typeMeta.label}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[11px] text-white/70">
                        {task.subject_tag}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onToggleDone(task.id, selectedDate, !task.is_done)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                          task.is_done
                            ? "bg-[#30D158]/18 text-[#30D158] border-[#30D158]/35"
                            : "bg-white/[0.05] text-white/65 border-white/[0.12] hover:bg-white/[0.1]"
                        } disabled:cursor-default`}
                      >
                        <Check className="w-3 h-3" />
                        <span>{task.is_done ? "Done" : "To-do"}</span>
                      </button>

                      {!isLocked && (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await onDeleteTask(task.id, selectedDate);
                            if (r.ok) onNotify("Removed from vault");
                            else onNotify(r.error || "Delete failed");
                          }}
                          aria-label="Delete item"
                          className="p-1.5 rounded-full bg-white/[0.05] hover:bg-[#FF453A] text-white/50 hover:text-white transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h4
                    className={`text-sm font-semibold leading-snug ${
                      task.is_done ? "line-through text-white/40" : "text-white"
                    }`}
                  >
                    {task.title}
                  </h4>

                  {task.content_text && (
                    <p className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed bg-white/[0.03] rounded-2xl p-3 border border-white/[0.07]">
                      {task.content_text}
                    </p>
                  )}

                  {task.item_type === "image" && task.b2_key && (
                    <div className="rounded-2xl overflow-hidden border border-white/[0.1] bg-black/50 h-48">
                      <AuroraImage
                        src={imgUrl}
                        alt={task.title}
                        onClick={imgUrl ? () => setLightboxImg({ url: imgUrl, title: task.title }) : undefined}
                        className="w-full h-full object-cover cursor-pointer hover:opacity-95"
                        containerClassName="relative w-full h-full"
                      />
                    </div>
                  )}
                </div>

                {task.b2_key && (
                  <div className="pt-2.5 border-t border-white/[0.07] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-white/45 truncate tabular-nums">
                      {task.file_name || "Attachment"}
                      {task.file_size_bytes ? ` · ${formatKB(task.file_size_bytes)}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenAsset(task.b2_key!)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/[0.1] hover:bg-white text-white hover:text-[#05060C] text-[11px] font-semibold transition shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{task.item_type === "pdf" ? "Open PDF" : "Open"}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setLightboxImg(null)}
        >
          <div className="ios-sheet-up aurora-glass max-w-3xl w-full rounded-[28px] overflow-hidden border border-white/[0.14]">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <span className="text-xs font-semibold text-white truncate">{lightboxImg.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="w-8 h-8 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75dvh]">
              <img
                src={lightboxImg.url}
                alt={lightboxImg.title}
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
