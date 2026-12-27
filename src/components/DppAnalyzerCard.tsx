"use client";

import React, { useState } from "react";
import { Check, Copy, FileUp, Loader2, Sparkles } from "lucide-react";

interface DppAnalyzerCardProps {
  defaultChapter: string;
  defaultSubject: string;
}

interface AnalyzeResponse {
  ok?: boolean;
  mode?: "ai_generated" | "prompt_fallback";
  message?: string;
  prompt?: string;
  cloudSynced?: boolean;
  pack?: {
    chapter: string;
    topics: Array<{
      title: string;
      endSec: number;
      questions: Array<{ q: string; source: "DPP" | "AI-NTA" }>;
    }>;
  };
  error?: string;
}

export function DppAnalyzerCard({ defaultChapter, defaultSubject }: DppAnalyzerCardProps) {
  const [videoId, setVideoId] = useState<string>("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || "application/pdf");
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === "string" ? reader.result : "";
      const b64 = str.includes(",") ? str.split(",")[1] : str;
      setFileBase64(b64);
    };
    reader.readAsDataURL(file);
  }

  async function handleAnalyze() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/analyze-dpp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapter: defaultChapter,
          subject: defaultSubject,
          videoId: videoId.trim() || undefined,
          fileBase64: fileBase64 || undefined,
          mimeType: mimeType || undefined,
          hasDpp: Boolean(fileBase64),
          questionCount: 6,
        }),
      });
      const json = (await res.json()) as AnalyzeResponse;
      setResult(json);
    } catch {
      setResult({ error: "Network error while analyzing DPP." });
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="rounded-2xl border border-[#E6E4DC] bg-[#FAF9F6] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A5D23]">
            DPP PDF + AI-NTA In-Class Boss Gate
          </div>
          <div className="text-xs font-semibold text-[#18181B] mt-0.5">
            Upload DPP PDF or generate AI questions for {defaultChapter}
          </div>
        </div>
        <Sparkles className="w-4 h-4 text-[#CC1D24] shrink-0" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="cursor-pointer flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-[#C7D0B3] bg-white text-xs font-semibold text-[#2C3618] hover:border-[#4A5D23] transition">
          <FileUp className="w-4 h-4 text-[#4A5D23]" />
          <span className="truncate">{fileName || "Attach DPP PDF (Optional)"}</span>
          <input
            type="file"
            accept="application/pdf,image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        <input
          type="text"
          value={videoId}
          onChange={(e) => setVideoId(e.target.value)}
          placeholder="Optional Video ID (for Cloud Auto-Sync)"
          className="px-3 py-2 rounded-xl border border-[#DFDDD4] bg-white text-xs text-[#18181B] placeholder-[#7B7E74] focus:outline-none focus:border-[#4A5D23]"
        />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleAnalyze}
        className="w-full py-2.5 rounded-full bg-[#4A5D23] hover:bg-[#3B4B1B] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        <span>{busy ? "Analyzing DPP & Generating MCQs..." : "Generate DPP + AI-NTA Boss Gate Pack"}</span>
      </button>

      {result?.error && (
        <p className="text-xs text-[#CC1D24] font-medium">{result.error}</p>
      )}

      {result?.mode === "prompt_fallback" && result.prompt && (
        <div className="rounded-xl bg-white border border-[#E6E4DC] p-3 space-y-2">
          <p className="text-[11px] text-[#5A5D54]">{result.message}</p>
          <button
            type="button"
            onClick={() => copyText(result.prompt || "")}
            className="px-3 py-1.5 rounded-full bg-[#EEF1E6] text-[#2C3618] text-[11px] font-semibold inline-flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied Prompt ✓" : "Copy @neet-2027 Prompt"}</span>
          </button>
        </div>
      )}

      {result?.mode === "ai_generated" && result.pack && (
        <div className="rounded-xl bg-white border border-[#C9D3B3] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#2C3618]">
            <span>
              Generated {result.pack.topics.reduce((acc, t) => acc + t.questions.length, 0)} MCQs
              {result.cloudSynced ? " · Synced to Extension ✓" : ""}
            </span>
            <button
              type="button"
              onClick={() => copyText(JSON.stringify(result.pack))}
              className="px-2.5 py-1 rounded-full bg-[#EEF1E6] text-[11px] font-semibold inline-flex items-center gap-1"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? "Copied JSON" : "Copy JSON"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
