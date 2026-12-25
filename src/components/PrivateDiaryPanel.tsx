"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Mic,
  MicOff,
} from "lucide-react";
import type { DailyDiaryRecord } from "@/hooks/useScheduleSync";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface PrivateDiaryPanelProps {
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  entry?: DailyDiaryRecord;
  onShiftDate?: (deltaDays: number) => void;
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

function formatBookDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function detectIOSDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1)
  );
}

export const PrivateDiaryPanel: React.FC<PrivateDiaryPanelProps> = ({
  selectedDate,
  dateStatus,
  entry,
  onShiftDate,
  onSaveDiary,
  onNotify,
}) => {
  const isLocked = dateStatus !== "today";

  const [moodTag, setMoodTag] = useState(entry?.mood_tag || "Focused");
  const [title, setTitle] = useState(entry?.title || "");
  const [bodyText, setBodyText] = useState(entry?.body_text || "");
  const [interimText, setInterimText] = useState("");
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [saving, setSaving] = useState(false);
  const [iosKeyboardHint, setIosKeyboardHint] = useState(false);

  // Voice auto-writing state (iOS Safari + Desktop Chrome compatible)
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<"bn-IN" | "en-IN">("bn-IN");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const interimRef = useRef("");

  // 3D book page-turn direction
  const [pageDir, setPageDir] = useState<"next" | "prev">("next");
  const prevDateRef = useRef(selectedDate);

  useEffect(() => {
    if (selectedDate !== prevDateRef.current) {
      setPageDir(selectedDate > prevDateRef.current ? "next" : "prev");
      prevDateRef.current = selectedDate;
    }
    setMoodTag(entry?.mood_tag || "Focused");
    setTitle(entry?.title || "");
    setBodyText(entry?.body_text || "");
    setInterimText("");
    interimRef.current = "";
    setIosKeyboardHint(false);

    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {}
      recRef.current = null;
      setListening(false);
    }
  }, [selectedDate, entry?.mood_tag, entry?.title, entry?.body_text, entry?.updated_at]);

  // Guaranteed microphone cleanup on unmount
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

  const stopVoice = () => {
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {}
      recRef.current = null;
    }
    if (interimRef.current.trim()) {
      const pending = interimRef.current.trim();
      setBodyText((prev) => (prev ? `${prev.trimEnd()} ${pending}` : pending));
      interimRef.current = "";
      setInterimText("");
    }
    setListening(false);
  };

  const focusIOSDictationFallback = (msg: string) => {
    setIosKeyboardHint(true);
    onNotify(msg);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
  };

  const toggleVoice = () => {
    if (isLocked) return;
    if (listening) {
      stopVoice();
      return;
    }

    const isIOS = detectIOSDevice();
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      if (isIOS) {
        focusIOSDictationFallback("iPhone কিবোর্ডের নিচে ডানদিকে 🎙️ আইকনে ট্যাপ করে বলো");
      } else {
        onNotify("Voice input not supported in this browser");
      }
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      // CRITICAL iOS Safari fix: continuous=true breaks webkitSpeechRecognition on iPhone!
      rec.continuous = !isIOS;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let finalChunk = "";
        let liveChunk = "";
        const startIdx = event.resultIndex ?? 0;

        for (let i = startIdx; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript?.trim() ?? "";
          if (!transcript) continue;
          if (result?.isFinal) {
            finalChunk += (finalChunk ? " " : "") + transcript;
          } else {
            liveChunk += (liveChunk ? " " : "") + transcript;
          }
        }

        if (finalChunk) {
          setBodyText((prev) => (prev ? `${prev.trimEnd()} ${finalChunk}` : finalChunk));
          interimRef.current = "";
          setInterimText("");
        } else {
          interimRef.current = liveChunk;
          setInterimText(liveChunk);
        }
      };

      rec.onerror = (event) => {
        const code = event?.error || "";
        recRef.current = null;
        setListening(false);
        interimRef.current = "";
        setInterimText("");

        if (code === "not-allowed" || code === "service-not-allowed") {
          if (isIOS) {
            focusIOSDictationFallback("iPhone Safari/PWA-তে কিবোর্ডের 🎙️ বাটন দিয়ে বলো (১০০% কাজ করবে)");
          } else {
            onNotify("Microphone permission blocked — allow mic in browser settings");
          }
        } else if (code === "language-not-supported") {
          if (isIOS) {
            focusIOSDictationFallback("এই ভাষার জন্য iPhone কিবোর্ডের 🎙️ বাটন ব্যবহার করো বা ENG সিলেক্ট করো");
          } else {
            onNotify("Language not supported — switch to ENG");
          }
        } else if (code === "no-speech") {
          onNotify("কোনো কথা শোনা যায়নি — আবার ট্যাপ করে বলো");
        } else if (code && code !== "aborted") {
          if (isIOS) {
            focusIOSDictationFallback("iPhone কিবোর্ডের 🎙️ আইকনে ট্যাপ করে অটো-রাইট করো");
          } else {
            onNotify(`Mic error: ${code}`);
          }
        }
      };

      rec.onend = () => {
        if (interimRef.current.trim()) {
          const pending = interimRef.current.trim();
          setBodyText((prev) => (prev ? `${prev.trimEnd()} ${pending}` : pending));
          interimRef.current = "";
          setInterimText("");
        }
        recRef.current = null;
        setListening(false);
      };

      recRef.current = rec;
      rec.start();
      setIosKeyboardHint(false);
      setListening(true);
      onNotify(voiceLang === "bn-IN" ? "🎙️ বাংলায় বলো—নিজেই লেখা হবে" : "🎙️ Speak now—writing automatically");
    } catch {
      recRef.current = null;
      setListening(false);
      if (isIOS) {
        focusIOSDictationFallback("iPhone কিবোর্ডের নিচে ডানদিকে 🎙️ বাটনে ট্যাপ করে বলো");
      } else {
        onNotify("Could not start microphone");
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    if (listening) stopVoice();

    const combinedBody = `${bodyText} ${interimText}`.trim();
    if (!combinedBody && !title.trim()) {
      onNotify("আগে ভয়েস দিয়ে বলো বা কিছু লেখো");
      return;
    }

    const autoTitle =
      title.trim() ||
      combinedBody.split(/\s+/).slice(0, 6).join(" ").slice(0, 60);

    setSaving(true);
    const res = await onSaveDiary({
      scheduleDate: selectedDate,
      moodTag,
      title: autoTitle,
      bodyText: combinedBody,
    });
    setSaving(false);
    if (res.ok) {
      setTitle(autoTitle);
      setBodyText(combinedBody);
      setInterimText("");
      interimRef.current = "";
      onNotify("✓ Diary Page Saved");
    } else {
      onNotify(res.error || "Failed to save diary");
    }
  };

  const fullDisplayText = interimText
    ? `${bodyText}${bodyText ? " " : ""}${interimText}`
    : bodyText;
  const wordCount = fullDisplayText.trim() ? fullDisplayText.trim().split(/\s+/).length : 0;

  return (
    <section className="space-y-3.5" style={{ perspective: "1400px" }}>
      {/* Realistic Ruled Book Page with 3D Page-Turn Animation */}
      <form
        key={selectedDate}
        onSubmit={handleSave}
        className={`${
          pageDir === "next" ? "book-page-next" : "book-page-prev"
        } relative overflow-hidden rounded-[28px] border border-white/[0.14] bg-gradient-to-br from-[#141726]/95 via-[#0E111E]/96 to-[#090B14]/98 shadow-[0_28px_80px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.16)]`}
      >
        {/* Subtle Left Book Spine & Binding Crease */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-black/55 via-black/15 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 left-7 sm:left-10 w-[1px] bg-rose-400/25" />

        {/* Page Top Header Bar: Date Stamp + Page Flip Arrows + Privacy Blur */}
        <div className="relative z-10 pl-10 sm:pl-14 pr-4 sm:pr-6 pt-4 pb-3 border-b border-white/[0.09] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-white tracking-[-0.015em] truncate">
                {formatBookDate(selectedDate)}
              </span>
              {isLocked ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[10px] text-white/55 shrink-0">
                  <Lock className="w-2.5 h-2.5" />
                  Read-only
                </span>
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-white/40 tabular-nums mt-0.5">
              Private Journal · {wordCount} words
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onShiftDate && (
              <div className="inline-flex items-center rounded-full bg-white/[0.05] border border-white/[0.1] p-0.5">
                <button
                  type="button"
                  onClick={() => onShiftDate(-1)}
                  aria-label="Previous diary page"
                  className="w-7 h-7 rounded-full hover:bg-white/[0.1] text-white/70 hover:text-white flex items-center justify-center active:scale-90 transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onShiftDate(1)}
                  aria-label="Next diary page"
                  className="w-7 h-7 rounded-full hover:bg-white/[0.1] text-white/70 hover:text-white flex items-center justify-center active:scale-90 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setPrivacyBlur((v) => !v)}
              aria-label={privacyBlur ? "Reveal diary" : "Blur diary"}
              title={privacyBlur ? "Reveal" : "Privacy Blur"}
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition ${
                privacyBlur
                  ? "bg-white text-[#05060C] border-white"
                  : "bg-white/[0.06] border-white/[0.1] text-white/70 hover:text-white"
              }`}
            >
              {privacyBlur ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Compact Single-Row Mood Strip */}
        <div className="relative z-10 pl-10 sm:pl-14 pr-4 sm:pr-6 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {MOOD_OPTIONS.map((m) => {
            const active = moodTag === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isLocked}
                onClick={() => setMoodTag(m.id)}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition disabled:opacity-60 ${
                  active
                    ? "bg-white/[0.15] border-white/30 text-white"
                    : "border-white/[0.08] bg-white/[0.03] text-white/55 hover:text-white"
                }`}
              >
                <span>{m.emoji}</span>
                <span>{m.id}</span>
              </button>
            );
          })}
        </div>

        {/* iPhone Native Keyboard Dictation Helper Pill (Only appears if iOS blocks web mic) */}
        {iosKeyboardHint && !isLocked && (
          <div className="relative z-10 mx-4 sm:mx-6 mt-3 px-3.5 py-2 rounded-2xl bg-sky-500/15 border border-sky-400/30 text-[11px] text-sky-100 flex items-center justify-between gap-2">
            <span>
              iPhone-এ নিখুঁত ভয়েস টাইপিংয়ের জন্য কিবোর্ডের নিচে ডানদিকে <strong>🎙️ Dictation</strong> আইকনে ট্যাপ করো।
            </span>
            <button
              type="button"
              onClick={() => setIosKeyboardHint(false)}
              className="text-sky-200/80 hover:text-white font-semibold shrink-0"
            >
              OK
            </button>
          </div>
        )}

        {/* Ruled Notebook Paper Writing Area (32px exact rule alignment) */}
        <div
          className={`relative z-10 pl-10 sm:pl-14 pr-4 sm:pr-7 pt-2 pb-4 transition-all duration-300 ${
            privacyBlur ? "blur-md select-none pointer-events-none" : ""
          }`}
        >
          <input
            type="text"
            disabled={isLocked}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isLocked ? "Untitled page" : "Page title (optional)..."}
            className="w-full bg-transparent border-b border-white/[0.1] pb-2 mb-1 text-base font-semibold text-white placeholder:text-white/25 focus:outline-none focus:border-white/30 disabled:opacity-70"
          />

          <textarea
            ref={textareaRef}
            rows={9}
            disabled={isLocked}
            value={fullDisplayText}
            onChange={(e) => {
              interimRef.current = "";
              setInterimText("");
              setBodyText(e.target.value);
            }}
            placeholder={
              isLocked
                ? "এই তারিখে কোনো ডায়েরি রেকর্ড নেই।"
                : "নিচের মাইক বাটনে ট্যাপ করে মন খুলে বলো—কথাগুলো অটোমেটিক এই রুল-টানা খাতায় লেখা হয়ে যাবে..."
            }
            className="ruled-diary-paper w-full bg-transparent text-[15px] text-[#F5F5F7]/92 placeholder:text-white/25 focus:outline-none resize-none min-h-[288px] disabled:opacity-75"
          />
        </div>

        {/* Easy 1-Tap Voice Auto-Write & Save Bar (Bottom of Page) */}
        {!isLocked && (
          <div className="relative z-10 pl-10 sm:pl-14 pr-4 sm:pr-6 py-3.5 border-t border-white/[0.09] bg-white/[0.025] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <button
                type="button"
                onClick={toggleVoice}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold transition active:scale-95 ${
                  listening
                    ? "bg-[#FF453A] text-white shadow-[0_0_24px_rgba(255,69,58,0.45)] animate-pulse"
                    : "bg-white/[0.12] hover:bg-white/[0.18] border border-white/[0.18] text-white"
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{listening ? "Listening · Tap to Stop" : "Tap & Speak"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (listening) stopVoice();
                  setVoiceLang((l) => (l === "bn-IN" ? "en-IN" : "bn-IN"));
                }}
                className="px-3 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-white/80 transition active:scale-95 shrink-0"
              >
                {voiceLang === "bn-IN" ? "বাংলা" : "ENG"}
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-white hover:bg-[#E5E5EA] text-[#05060C] text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-45 shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Page"}</span>
            </button>
          </div>
        )}
      </form>
    </section>
  );
};
