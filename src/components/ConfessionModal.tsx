"use client";

import React, { useEffect, useRef, useState } from "react";
import { Lock, Mic, MicOff, ShieldAlert, X } from "lucide-react";
import type { DailyConfessionRecord } from "@/hooks/useScheduleSync";

export const MISTAKE_TAGS = [
  "Phone/Reels",
  "Late Start",
  "Procrastination",
  "Skipped Revision",
  "Sleep/Diet",
  "Other",
] as const;

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ConfessionModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  existing?: DailyConfessionRecord;
  recentTagCounts: Record<string, number>;
  onSave: (input: {
    scheduleDate: string;
    mistakeTag: string;
    confessionText: string;
    nextDayRule: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  notify: (msg: string) => void;
}

export const ConfessionModal: React.FC<ConfessionModalProps> = ({
  open,
  onClose,
  selectedDate,
  dateStatus,
  existing,
  recentTagCounts,
  onSave,
  notify,
}) => {
  const isLocked = dateStatus !== "today";
  const [mistakeTag, setMistakeTag] = useState<string>(existing?.mistake_tag || "Phone/Reels");
  const [text, setText] = useState(existing?.confession_text || "");
  const [rule, setRule] = useState(existing?.next_day_rule || "");
  const [lang, setLang] = useState<"bn-IN" | "en-IN">("bn-IN");
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);

  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    setMistakeTag(existing?.mistake_tag || "Phone/Reels");
    setText(existing?.confession_text || "");
    setRule(existing?.next_day_rule || "");
  }, [selectedDate, existing?.mistake_tag, existing?.confession_text, existing?.next_day_rule, open]);

  // Guaranteed microphone cleanup on close or unmount
  useEffect(() => {
    return () => {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {}
        recRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open && recRef.current) {
      try {
        recRef.current.stop();
      } catch {}
      setListening(false);
    }
  }, [open]);

  if (!open) return null;

  const toggleVoice = () => {
    if (isLocked) return;
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      notify("Voice input not supported in this browser — type directly");
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang;
      const isIOS = /iPad|iPhone|iPod/.test(window.navigator.userAgent || "") || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
      rec.continuous = !isIOS;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          if (item?.[0]?.transcript) chunks.push(item[0].transcript.trim());
        }
        const spoken = chunks.join(" ").trim();
        if (spoken) {
          setText((prev) => (prev ? `${prev} ${spoken}` : spoken));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      notify("Could not start microphone");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    if (!text.trim()) {
      notify("Speak or write your honest mistake first");
      return;
    }
    setSaving(true);
    const res = await onSave({
      scheduleDate: selectedDate,
      mistakeTag,
      confessionText: text.trim(),
      nextDayRule: rule.trim(),
    });
    setSaving(false);
    if (res.ok) {
      notify("✓ Honest Confession Locked & Synced");
      onClose();
    } else {
      notify(`Failed: ${res.error || "Run v6_confessions_migration.sql"}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-lg rounded-3xl border border-[#D71921]/35 bg-[#121216]/95 backdrop-blur-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D71921]/20 border border-[#D71921]/40 text-[#ff7b81] flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-mono font-bold text-sm text-white uppercase">
                HONEST MIRROR · {selectedDate}
              </h3>
              <p className="font-mono text-[10px] text-zinc-400">
                {isLocked ? "🔒 READ-ONLY PERMANENT RECORD" : "SPEAK MISTAKE → SET TOMORROW'S RULE"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Mistake Tag Chips with 7-day Repeat Badge */}
          <div className="flex flex-wrap gap-1.5">
            {MISTAKE_TAGS.map((tag) => {
              const count = recentTagCounts[tag] || 0;
              const active = mistakeTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={isLocked}
                  onClick={() => setMistakeTag(tag)}
                  className={`px-3 py-1.5 rounded-full font-mono text-[11px] font-bold border transition disabled:opacity-50 ${
                    active
                      ? "bg-[#D71921] text-white border-[#D71921]"
                      : "bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/30"
                  }`}
                >
                  {tag}
                  {count > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-black/35 text-[9px]">
                      {count}x
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 1-Tap Voice Record Controls */}
          {!isLocked && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleVoice}
                className={`flex-1 py-3 px-4 rounded-2xl font-mono text-xs font-extrabold flex items-center justify-center gap-2 transition ${
                  listening
                    ? "bg-[#D71921] text-white animate-pulse shadow-lg shadow-[#D71921]/40"
                    : "bg-white text-zinc-950 hover:bg-zinc-200"
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{listening ? "LISTENING... TAP TO STOP" : "🎙️ TAP & SPEAK MISTAKE"}</span>
              </button>

              <button
                type="button"
                onClick={() => setLang((l) => (l === "bn-IN" ? "en-IN" : "bn-IN"))}
                className="px-3 py-3 rounded-2xl bg-zinc-900 border border-white/15 font-mono text-xs font-bold text-zinc-200"
              >
                {lang === "bn-IN" ? "বাংলা" : "ENG"}
              </button>
            </div>
          )}

          {/* Honest Confession Text */}
          <textarea
            rows={3}
            disabled={isLocked}
            placeholder="আজ ঠিক কোন ভুলটা করলে? (যেমন: সকালে ১ ঘণ্টা রিলস দেখে Physics মিস করেছি)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-950/90 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D71921] disabled:opacity-55"
          />

          {/* Tomorrow's Anti-Repeat Rule */}
          <input
            type="text"
            disabled={isLocked}
            placeholder="কালকের অ্যাকশন রুল (যাতে আর রিপিট না হয়): যেমন — পড়ার সময় ফোন অন্য ঘরে রাখব"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950/90 border border-amber-400/25 text-xs text-amber-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 disabled:opacity-55"
          />

          <button
            type="submit"
            disabled={isLocked || saving}
            className="w-full py-3.5 rounded-2xl bg-[#D71921] hover:bg-[#b9151c] text-white font-mono text-xs sm:text-sm font-extrabold disabled:opacity-40 transition flex items-center justify-center gap-2"
          >
            {isLocked ? (
              <>
                <Lock className="w-4 h-4" />
                <span>{dateStatus === "past" ? "LOCKED · PAST MIRROR" : "LOCKED · FUTURE"}</span>
              </>
            ) : saving ? (
              <span>SAVING...</span>
            ) : (
              <span>SAVE HONEST CONFESSION</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
