"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquareText,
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

  const [mode, setMode] = useState<TaskItemType>("text");
  const [title, setTitle] = useState("");
  const [contentText, setContentText] = useState("");
  const [subjectTag, setSubjectTag] = useState("Physics");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [fallbackSignedUrls, setFallbackSignedUrls] = useState<Record<string, string>>({});
  const signedUrls = useMemo(() => ({ ...fallbackSignedUrls, ...preSignedUrls }), [fallbackSignedUrls, preSignedUrls]);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; title: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setTitle("");
    setContentText("");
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

  // Sign B2 image thumbnails cleanly with AbortController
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
    if (isLocked || !title.trim()) return;
    if ((mode === "pdf" || mode === "image") && !selectedFile) {
      onNotify(`Please choose a ${mode.toUpperCase()} file first`);
      return;
    }

    setSubmitting(true);
    try {
      let uploadFile = selectedFile;
      if (mode === "image" && selectedFile) {
        const compressed = await compressWorkoutImage(selectedFile, 1400, 0.8);
        uploadFile = compressed.file;
      }

      const res = await onCreateTask({
        dateISO: selectedDate,
        itemType: mode,
        title: title.trim(),
        contentText: contentText.trim(),
        subjectTag,
        file: uploadFile,
      });

      if (res.ok) {
        setTitle("");
        setContentText("");
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        onNotify("✓ Task saved to Daily Vault");
      } else {
        onNotify(res.error || "Failed to save task");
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
  const textCount = tasks.filter((t) => t.item_type === "text").length;

  return (
    <div className="space-y-4">
      {/* Vault Summary Strip */}
      <div className="aurora-glass rounded-[26px] border border-indigo-400/25 bg-gradient-to-r from-indigo-500/15 via-[#101631]/90 to-cyan-500/10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-white tracking-tight">
              Daily Tasks &amp; Question Vault
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                dateStatus === "today"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                  : "bg-white/[0.06] text-indigo-200/75 border-white/15"
              }`}
            >
              {dateStatus === "today" ? "● LIVE UPLOAD" : <><Lock className="w-2.5 h-2.5" /> READ-ONLY ARCHIVE</>}
            </span>
          </div>
          <p className="font-mono text-[11px] text-indigo-200/65 mt-0.5">
            {tasks.length} saved ({doneCount} done) · {pdfCount} PDF · {imgCount} Img · {textCount} Q&amp;A
          </p>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          <span className="px-2.5 py-1 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200">
            PDFs: {pdfCount}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
            Images: {imgCount}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-200">
            Questions: {textCount}
          </span>
        </div>
      </div>

      {/* Composer (Today Only — Strict IST Lock) */}
      {!isLocked && (
        <form
          onSubmit={handleSubmit}
          className="aurora-glass rounded-[26px] border border-white/[0.12] p-4 sm:p-5 space-y-3.5"
        >
          {/* 3-Type Switcher */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "text", label: "Text / Question", icon: <MessageSquareText className="w-4 h-4" />, active: "from-violet-500 to-indigo-500 border-violet-300/50" },
                { id: "pdf", label: "PDF File", icon: <FileText className="w-4 h-4" />, active: "from-rose-500 to-orange-500 border-rose-300/50" },
                { id: "image", label: "Image / Notes", icon: <ImageIcon className="w-4 h-4" />, active: "from-cyan-500 to-blue-500 border-cyan-300/50" },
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
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl border font-mono text-[11px] font-bold transition ${
                    active
                      ? `bg-gradient-to-r ${tab.active} text-white shadow-lg`
                      : "bg-white/[0.04] border-white/10 text-indigo-200/75 hover:bg-white/[0.08]"
                  }`}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                mode === "pdf"
                  ? "PDF Title (e.g. Kinematics 45 PYQ Sheet)"
                  : mode === "image"
                  ? "Image Title (e.g. Organic Mechanism Chart)"
                  : "Question / Task Title (e.g. Rotational Inertia Q14)"
              }
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-[#090d20]/85 border border-white/15 text-sm text-white placeholder:text-indigo-200/40 focus:outline-none focus:border-cyan-400"
            />
            <select
              value={subjectTag}
              onChange={(e) => setSubjectTag(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#090d20]/85 border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
            >
              {SUBJECT_TAGS.map((tag) => (
                <option key={tag} value={tag} className="bg-[#0b1024]">
                  {tag}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={mode === "text" ? 3 : 2}
            value={contentText}
            onChange={(e) => setContentText(e.target.value)}
            placeholder={
              mode === "text"
                ? "এখানে পুরো প্রশ্ন, সূত্র বা আজকের টাস্কের নোট লিখে রাখো যেন ভবিষ্যতে এই তারিখে এসে সব দেখতে পাও..."
                : "Optional notes / page numbers / mistakes to remember..."
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#090d20]/85 border border-white/15 text-sm text-white placeholder:text-indigo-200/40 focus:outline-none focus:border-violet-400 resize-none"
          />

          {(mode === "pdf" || mode === "image") && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-cyan-400/35 bg-cyan-500/[0.06] px-3.5 py-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept={mode === "pdf" ? "application/pdf,.pdf" : "image/*"}
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
              <div className="text-xs text-indigo-100/85 truncate">
                {selectedFile ? (
                  <span>
                    Selected: <strong>{selectedFile.name}</strong> ({formatKB(selectedFile.size)})
                  </span>
                ) : (
                  <span className="text-indigo-200/60">
                    {mode === "pdf" ? "Choose a PDF file (max 15 MB)" : "Choose an image (auto HD WebP)"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white text-white hover:text-slate-950 font-mono text-[11px] font-bold transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{selectedFile ? "Change File" : `Pick ${mode.toUpperCase()}`}</span>
              </button>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 hover:brightness-110 text-white font-mono text-xs font-bold shadow-lg shadow-indigo-500/25 transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? "SAVING TO VAULT..." : "SAVE TO TODAY'S VAULT"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Saved Tasks Grid */}
      {tasks.length === 0 ? (
        <div className="aurora-glass rounded-[26px] border border-white/10 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-indigo-100/85">
            {isLocked
              ? "এই তারিখে কোনো PDF, ছবি বা টেক্সট প্রশ্ন সেভ করা হয়নি।"
              : "আজকের প্রথম টাস্ক (PDF, প্রশ্ন বা ছবির নোট) উপরের ফর্ম থেকে সেভ করো।"}
          </p>
          <p className="font-mono text-[11px] text-indigo-300/50">
            Everything saved here stays permanently archived by date for future revision.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {tasks.map((task) => {
            const typeTheme =
              task.item_type === "pdf"
                ? {
                    border: "border-rose-400/30",
                    bg: "from-rose-500/15 via-[#0f142b]/90 to-orange-500/5",
                    badge: "bg-rose-500/20 text-rose-200 border-rose-400/35",
                    label: "PDF",
                  }
                : task.item_type === "image"
                ? {
                    border: "border-cyan-400/30",
                    bg: "from-cyan-500/15 via-[#0f142b]/90 to-blue-500/5",
                    badge: "bg-cyan-500/20 text-cyan-200 border-cyan-400/35",
                    label: "IMAGE",
                  }
                : {
                    border: "border-violet-400/30",
                    bg: "from-violet-500/15 via-[#0f142b]/90 to-indigo-500/5",
                    badge: "bg-violet-500/20 text-violet-200 border-violet-400/35",
                    label: "QUESTION",
                  };

            const imgUrl = task.item_type === "image" && task.b2_key ? signedUrls[task.b2_key] : null;

            return (
              <article
                key={task.id}
                className={`aurora-card-2d rounded-[24px] border ${typeTheme.border} bg-gradient-to-br ${typeTheme.bg} p-4 flex flex-col justify-between gap-3`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full border font-mono text-[10px] font-bold ${typeTheme.badge}`}>
                        {typeTheme.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 font-mono text-[10px] text-indigo-200/80">
                        {task.subject_tag}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onToggleDone(task.id, selectedDate, !task.is_done)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[10px] font-bold border transition ${
                          task.is_done
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                            : "bg-white/[0.05] text-indigo-200/70 border-white/15 hover:bg-white/10"
                        } disabled:cursor-default`}
                      >
                        <Check className="w-3 h-3" />
                        <span>{task.is_done ? "DONE" : "TODO"}</span>
                      </button>

                      {!isLocked && (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await onDeleteTask(task.id, selectedDate);
                            if (r.ok) onNotify("Task deleted");
                            else onNotify(r.error || "Delete failed");
                          }}
                          aria-label="Delete task"
                          className="p-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h4
                    className={`text-sm font-semibold leading-snug ${
                      task.is_done ? "line-through text-indigo-200/50" : "text-white"
                    }`}
                  >
                    {task.title}
                  </h4>

                  {task.content_text && (
                    <p className="text-xs text-indigo-100/75 whitespace-pre-wrap leading-relaxed bg-[#080c1c]/65 rounded-xl p-3 border border-white/[0.07]">
                      {task.content_text}
                    </p>
                  )}

                  {task.item_type === "image" && task.b2_key && (
                    <div className="rounded-xl overflow-hidden border border-white/10 bg-black/50 h-48">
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
                  <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-indigo-200/55 truncate">
                      {task.file_name || "Attachment"}
                      {task.file_size_bytes ? ` · ${formatKB(task.file_size_bytes)}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenAsset(task.b2_key!)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-white/10 hover:bg-white text-white hover:text-slate-950 font-mono text-[10px] font-bold transition shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{task.item_type === "pdf" ? "Open PDF" : "Open Full"}</span>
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
          <div className="ios-sheet-up max-w-3xl w-full rounded-[28px] overflow-hidden border border-white/15 bg-[#0b1024]">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-white truncate">{lightboxImg.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500 text-white flex items-center justify-center transition"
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
