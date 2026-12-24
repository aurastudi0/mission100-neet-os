"use client";

import React, { useEffect, useState } from "react";
import {
  BookHeart,
  Check,
  Eye,
  EyeOff,
  Lock,
} from "lucide-react";
import type { DailyDiaryRecord } from "@/hooks/useScheduleSync";

interface PrivateDiaryPanelProps {
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  entry?: DailyDiaryRecord;
  onSaveDiary: (input: {
    scheduleDate: string;
    moodTag: string;
    title: string;
    bodyText: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNotify: (msg: string) => void;
}

const MOOD_OPTIONS = [
  { id: "Focused", emoji: "🎯" },
  { id: "Fired Up", emoji: "🔥" },
  { id: "Calm", emoji: "🌊" },
  { id: "Grateful", emoji: "✨" },
  { id: "Tired", emoji: "🌙" },
  { id: "Stressed", emoji: "⚡" },
] as const;

export const PrivateDiaryPanel: React.FC<PrivateDiaryPanelProps> = ({
  selectedDate,
  dateStatus,
  entry,
  onSaveDiary,
  onNotify,
}) => {
  const isLocked = dateStatus !== "today";

  const [moodTag, setMoodTag] = useState(entry?.mood_tag || "Focused");
  const [title, setTitle] = useState(entry?.title || "");
  const [bodyText, setBodyText] = useState(entry?.body_text || "");
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMoodTag(entry?.mood_tag || "Focused");
    setTitle(entry?.title || "");
    setBodyText(entry?.body_text || "");
  }, [selectedDate, entry?.mood_tag, entry?.title, entry?.body_text, entry?.updated_at]);

  const wordCount = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    if (!bodyText.trim() && !title.trim()) {
      onNotify("আগে ডায়েরিতে কিছু লেখো");
      return;
    }
    setSaving(true);
    const res = await onSaveDiary({
      scheduleDate: selectedDate,
      moodTag,
      title: title.trim(),
      bodyText: bodyText.trim(),
    });
    setSaving(false);
    if (res.ok) onNotify("✓ Private Diary Synced");
    else onNotify(res.error || "Failed to save diary");
  };

  return (
    <section className="space-y-4">
      {/* Apple Journal Header */}
      <div className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-white/[0.08] border border-white/[0.12] text-white/90 flex items-center justify-center">
            <BookHeart className="w-5 h-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-white tracking-[-0.02em]">
                Private Diary
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                  dateStatus === "today"
                    ? "bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30"
                    : "bg-white/[0.05] text-white/60 border-white/[0.1]"
                }`}
              >
                {dateStatus === "today" ? (
                  "Private · Live"
                ) : (
                  <>
                    <Lock className="w-3 h-3" /> Read-only
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-white/50 mt-0.5 tabular-nums">
              {selectedDate} · {wordCount} words
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPrivacyBlur((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium transition ${
            privacyBlur
              ? "bg-white text-[#05060C] border-white"
              : "bg-white/[0.06] border-white/[0.12] text-white/85 hover:bg-white/[0.12]"
          }`}
        >
          {privacyBlur ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{privacyBlur ? "Reveal" : "Privacy Blur"}</span>
        </button>
      </div>

      {/* Mood Selector + Distraction-Free Journal Editor */}
      <form
        onSubmit={handleSave}
        className="aurora-glass rounded-[28px] border border-white/[0.11] p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap gap-2">
          {MOOD_OPTIONS.map((m) => {
            const active = moodTag === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isLocked}
                onClick={() => setMoodTag(m.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition disabled:opacity-60 ${
                  active
                    ? "bg-white/[0.16] border-white/30 text-white shadow-sm"
                    : "border-white/[0.09] bg-white/[0.04] text-white/60 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <span>{m.emoji}</span>
                <span>{m.id}</span>
              </button>
            );
          })}
        </div>

        <div className={`space-y-3 transition-all duration-300 ${privacyBlur ? "blur-md select-none pointer-events-none" : ""}`}>
          <input
            type="text"
            disabled={isLocked}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isLocked
                ? "No diary headline recorded on this date"
                : "আজকের দিনের শিরোনাম..."
            }
            className="w-full px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/[0.1] text-base font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-white/30 disabled:opacity-70"
          />

          <textarea
            rows={8}
            disabled={isLocked}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder={
              isLocked
                ? "এই তারিখে কোনো প্রাইভেট নোট বা ডায়েরি লেখা হয়নি।"
                : "এখানে মন খুলে তোমার প্রাইভেট নোট, অনুভূতি, আজ কী ভালো হয়েছে, কোথায় মন বিক্ষিপ্ত হয়েছিল বা আগামীকালের জন্য নিজের প্রতি নোট লিখে রাখো..."
            }
            className="w-full px-4 py-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.1] text-sm leading-relaxed text-[#F5F5F7] placeholder:text-white/30 focus:outline-none focus:border-white/30 resize-y min-h-[200px] disabled:opacity-75"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-white/40">
            {isLocked
              ? "Permanently locked by Strict Today-Only IST Lock"
              : "Synced privately · Locks automatically after midnight IST"}
          </span>

          {!isLocked && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white hover:bg-[#E5E5EA] text-[#05060C] text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-45"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Diary"}</span>
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
