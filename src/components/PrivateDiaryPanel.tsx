"use client";

import React, { useEffect, useState } from "react";
import {
  BookHeart,
  Check,
  Eye,
  EyeOff,
  Lock,
  Sparkles,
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
  { id: "Focused", emoji: "🎯", active: "border-cyan-400/60 bg-cyan-500/20 text-cyan-100" },
  { id: "Fired Up", emoji: "🔥", active: "border-orange-400/60 bg-orange-500/20 text-orange-100" },
  { id: "Calm", emoji: "🌊", active: "border-emerald-400/60 bg-emerald-500/20 text-emerald-100" },
  { id: "Grateful", emoji: "✨", active: "border-amber-400/60 bg-amber-500/20 text-amber-100" },
  { id: "Tired", emoji: "🌙", active: "border-indigo-400/60 bg-indigo-500/20 text-indigo-100" },
  { id: "Stressed", emoji: "⚡", active: "border-rose-400/60 bg-rose-500/20 text-rose-100" },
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
      {/* Header Banner */}
      <div className="aurora-glass rounded-[26px] border border-fuchsia-400/25 bg-gradient-to-r from-fuchsia-500/15 via-[#101631]/90 to-violet-500/10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-fuchsia-500/25">
            <BookHeart className="w-5 h-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white tracking-tight">
                Private Daily Diary
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                  dateStatus === "today"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                    : "bg-white/[0.06] text-indigo-200/75 border-white/15"
                }`}
              >
                {dateStatus === "today" ? (
                  "● PRIVATE · LIVE"
                ) : (
                  <>
                    <Lock className="w-2.5 h-2.5" /> READ-ONLY MEMORY
                  </>
                )}
              </span>
            </div>
            <p className="font-mono text-[11px] text-indigo-200/65 mt-0.5">
              {selectedDate} · {wordCount} words · Personal thoughts &amp; honest reflection
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPrivacyBlur((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[11px] font-semibold transition ${
            privacyBlur
              ? "bg-fuchsia-500/25 border-fuchsia-400/45 text-fuchsia-100"
              : "bg-white/[0.06] border-white/15 text-indigo-100 hover:bg-white/10"
          }`}
        >
          {privacyBlur ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{privacyBlur ? "Reveal Text" : "Privacy Blur"}</span>
        </button>
      </div>

      {/* Mood Selector + Journal Editor */}
      <form
        onSubmit={handleSave}
        className="aurora-glass rounded-[28px] border border-white/[0.12] p-4 sm:p-6 space-y-4"
      >
        <div className="space-y-2">
          <span className="block font-mono text-[10px] tracking-[0.16em] uppercase text-indigo-200/55">
            Today&apos;s Mindset &amp; Energy
          </span>
          <div className="flex flex-wrap gap-2">
            {MOOD_OPTIONS.map((m) => {
              const active = moodTag === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => setMoodTag(m.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-mono text-[11px] font-semibold transition disabled:opacity-60 ${
                    active
                      ? m.active
                      : "border-white/10 bg-white/[0.04] text-indigo-200/70 hover:bg-white/[0.08]"
                  }`}
                >
                  <span>{m.emoji}</span>
                  <span>{m.id}</span>
                </button>
              );
            })}
          </div>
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
                : "আজকের দিনের শিরোনাম (যেমন: দারুণ ফোকাসড সকাল, কিন্তু বিকেলে ক্লান্তি...)"
            }
            className="w-full px-4 py-3 rounded-2xl bg-[#080c1e]/85 border border-white/15 text-base font-semibold text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-fuchsia-400 disabled:opacity-70"
          />

          <textarea
            rows={8}
            disabled={isLocked}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder={
              isLocked
                ? "এই তারিখে কোনো প্রাইভেট নোট বা ডায়েরি লেখা হয়নি।"
                : "এখানে মন খুলে তোমার প্রাইভেট নোট, অনুভূতি, আজ কী ভালো হয়েছে, কোথায় মন বিক্ষিপ্ত হয়েছিল বা আগামীকালের জন্য নিজের প্রতি কোনো নোট লিখে রাখো..."
            }
            className="w-full px-4 py-3.5 rounded-2xl bg-[#080c1e]/85 border border-white/15 text-sm leading-relaxed text-indigo-50 placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400 resize-y min-h-[200px] disabled:opacity-75"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-indigo-200/55">
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
            <span>
              {isLocked
                ? "Permanently locked by Strict Today-Only IST Lock"
                : "Synced privately across your devices · Locked automatically after midnight IST"}
            </span>
          </span>

          {!isLocked && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-fuchsia-500 via-violet-500 to-indigo-500 hover:brightness-110 text-white font-mono text-xs font-bold shadow-lg shadow-fuchsia-500/25 transition active:scale-95 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "SAVING DIARY..." : "SAVE PRIVATE DIARY"}</span>
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
