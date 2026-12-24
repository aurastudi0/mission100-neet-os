"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, ShieldCheck, Sparkles } from "lucide-react";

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
    <main className="min-h-[100dvh] w-full flex items-center justify-center px-5 py-8 text-zinc-100">
      <div className="ios-sheet-up aurora-glass w-full max-w-sm rounded-[32px] border border-indigo-300/20 p-6 sm:p-8 space-y-6">
        {/* Brand Emblem */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-rose-500 flex items-center justify-center font-mono font-extrabold text-lg text-white shadow-xl shadow-violet-500/30">
            M1
          </div>
          <div className="space-y-1">
            <h1 className="font-mono font-bold text-base tracking-[0.16em] uppercase text-white">
              MISSION 100
            </h1>
            <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 font-mono text-[10px] text-cyan-200">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-300" />
              <span>PRIVATE DISCIPLINE OS</span>
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="m100-username"
              className="block font-mono text-[10px] tracking-[0.14em] uppercase text-indigo-200/65 pl-1"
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
              className="w-full px-4 py-3 rounded-2xl bg-[#080c1e]/85 border border-white/15 text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-cyan-400 transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="m100-password"
              className="block font-mono text-[10px] tracking-[0.14em] uppercase text-indigo-200/65 pl-1"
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
                placeholder="Enter your secret passcode"
                className="w-full pl-4 pr-11 py-3 rounded-2xl bg-[#080c1e]/85 border border-white/15 text-sm text-white placeholder:text-indigo-200/35 focus:outline-none focus:border-violet-400 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide passcode" : "Show passcode"}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-indigo-200/60 hover:text-white transition"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 font-mono text-[11px] text-rose-200 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !password}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 hover:brightness-110 text-white font-mono text-xs font-extrabold tracking-wider shadow-lg shadow-violet-500/30 transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? "UNLOCKING..." : "UNLOCK VAULT"}</span>
          </button>
        </form>

        <p className="text-center font-mono text-[10px] text-indigo-200/45 flex items-center justify-center gap-1.5">
          <Sparkles className="w-3 h-3 text-violet-300" />
          <span>Protected by HttpOnly HMAC-SHA256 Session</span>
        </p>
      </div>
    </main>
  );
}
