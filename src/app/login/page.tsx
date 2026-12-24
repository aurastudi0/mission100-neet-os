"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("owner");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Invalid credentials");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-[100dvh] w-full flex items-center justify-center px-5 py-8 text-[#F5F5F7]">
      <div className="ios-sheet-up aurora-glass w-full max-w-[380px] rounded-[34px] border border-white/[0.12] p-7 sm:p-8 space-y-7">
        {/* Minimal Apple Vault Emblem */}
        <div className="flex flex-col items-center text-center space-y-3.5">
          <div className="w-14 h-14 rounded-[20px] bg-white/[0.08] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_32px_rgba(0,0,0,0.45)] flex items-center justify-center font-semibold tracking-tight text-lg text-white">
            M1
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-[-0.025em] text-white">
              Mission 100
            </h1>
            <p className="text-xs text-white/55">
              Private NEET 2027 Discipline OS
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="m100-username"
              className="block text-[11px] font-medium text-white/55 pl-1"
            >
              Owner ID
            </label>
            <input
              id="m100-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="owner"
              className="w-full px-4 py-3 rounded-2xl bg-white/[0.05] border border-white/[0.11] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.07] transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="m100-password"
              className="block text-[11px] font-medium text-white/55 pl-1"
            >
              Passcode
            </label>
            <div className="relative">
              <input
                id="m100-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your passcode"
                className="w-full pl-4 pr-11 py-3 rounded-2xl bg-white/[0.05] border border-white/[0.11] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/35 focus:bg-white/[0.07] transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide passcode" : "Show passcode"}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-white/45 hover:text-white transition"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-[#FF453A]/15 border border-[#FF453A]/35 text-xs text-[#FF8A80] text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-3.5 rounded-2xl bg-white hover:bg-[#E5E5EA] text-[#05060C] text-sm font-semibold tracking-[-0.01em] shadow-[0_8px_28px_rgba(255,255,255,0.14)] transition active:scale-[0.98] disabled:opacity-45 flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? "Unlocking..." : "Unlock Vault"}</span>
          </button>
        </form>

        <p className="text-center text-[11px] text-white/40 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#30D158]/80" />
          <span>End-to-end private owner session</span>
        </p>
      </div>
    </main>
  );
}
