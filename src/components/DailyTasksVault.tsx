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
      {/* Clean Apple Vault Header (Zero Duplicated Counter Chips) */}
      <div className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white tracking-[-0.02em]">
            Tasks &amp; Question Vault
          </h2>
          <p className="text-xs text-white/50 mt-0.5 tabular-nums">
            {tasks.length} saved ({doneCount} done) · {pdfCount} PDF · {imgCount} Image · {textCount} Q&amp;A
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

      {/* Composer (Today Only — Strict IST Lock) */}
      {!isLocked && (
        <form
          onSubmit={handleSubmit}
          className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-5 space-y-3.5"
        >
          {/* Apple Segmented Control */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/[0.08]">
            {(
              [
                { id: "text", label: "Question", icon: <MessageSquareText className="w-3.5 h-3.5" /> },
                { id: "pdf", label: "PDF File", icon: <FileText className="w-3.5 h-3.5" /> },
                { id: "image", label: "Image", icon: <ImageIcon className="w-3.5 h-3.5" /> },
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
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                    active
                      ? "bg-white/[0.14] text-white border border-white/[0.16] shadow-sm"
                      : "text-white/55 hover:text-white border border-transparent"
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
                  ? "PDF title (e.g. Kinematics 45 PYQ Sheet)"
                  : mode === "image"
                  ? "Image title (e.g. Organic Mechanism Chart)"
                  : "Question or task title..."
              }
              className="sm:col-span-2 px-3.5 py-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-white/30"
            />
            <select
              value={subjectTag}
              onChange={(e) => setSubjectTag(e.target.value)}
              className="px-3.5 py-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-white/30"
            >
              {SUBJECT_TAGS.map((tag) => (
                <option key={tag} value={tag} className="bg-[#0B0D18]">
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
                ? "এখানে পুরো প্রশ্ন, সূত্র বা আজকের টাস্কের নোট লিখে রাখো..."
                : "Optional notes, page numbers, or mistakes to remember..."
            }
            className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.1] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-white/30 resize-none"
          />

          {(mode === "pdf" || mode === "image") && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-white/[0.16] bg-white/[0.025] px-3.5 py-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept={mode === "pdf" ? "application/pdf,.pdf" : "image/*"}
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
              <div className="text-xs text-white/75 truncate">
                {selectedFile ? (
                  <span>
                    Selected: <strong>{selectedFile.name}</strong> ({formatKB(selectedFile.size)})
                  </span>
                ) : (
                  <span className="text-white/45">
                    {mode === "pdf" ? "Choose a PDF file (max 15 MB)" : "Choose an image (auto HD WebP)"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.1] hover:bg-white text-white hover:text-[#05060C] text-xs font-semibold transition"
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
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white hover:bg-[#E5E5EA] text-[#05060C] text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-45"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? "Saving..." : "Save to Vault"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Saved Tasks Grid */}
      {tasks.length === 0 ? (
        <div className="aurora-glass rounded-[28px] border border-white/[0.1] p-10 text-center space-y-1.5">
          <p className="text-sm font-medium text-white/75">
            {isLocked
              ? "এই তারিখে কোনো PDF, ছবি বা টেক্সট প্রশ্ন সেভ করা হয়নি।"
              : "আজকের প্রথম টাস্ক (PDF, প্রশ্ন বা ছবির নোট) উপরের ফর্ম থেকে সেভ করো।"}
          </p>
          <p className="text-xs text-white/40">
            Everything saved here stays permanently archived by date.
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
                : { badge: "bg-indigo-400/15 text-indigo-200 border-indigo-400/25", label: "Question" };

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
                            if (r.ok) onNotify("Task deleted");
                            else onNotify(r.error || "Delete failed");
                          }}
                          aria-label="Delete task"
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
