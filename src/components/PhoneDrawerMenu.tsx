"use client";

import React, { useEffect } from "react";
import {
  BookHeart,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flame,
  Images,
  Layers,
  LogOut,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { InstallAppButton } from "@/components/InstallAppButton";

interface PhoneDrawerMenuProps {
  open: boolean;
  onClose: () => void;
  streakCount: number;
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  isLocked: boolean;
  activeDayTab: "schedule" | "tasks" | "diary";
  tasksCount: number;
  hasDiaryEntry: boolean;
  hasConfession: boolean;
  syncStatus: "synced" | "saving" | "syncing" | "offline" | "error";
  isStandaloneApp: boolean;
  loggingOut: boolean;
  onSelectTab: (tab: "schedule" | "tasks" | "diary") => void;
  onShiftDate: (deltaDays: number) => void;
  onGoToday: () => void;
  onOpenCalendar: () => void;
  onOpenGallery: () => void;
  onOpenConfession: () => void;
  onAddStudyBlock: () => void;
  onSyncNow: () => void;
  onLogout: () => void;
}

export function PhoneDrawerMenu({
  open,
  onClose,
  streakCount,
  selectedDate,
  dateStatus,
  isLocked,
  activeDayTab,
  tasksCount,
  hasDiaryEntry,
  hasConfession,
  syncStatus,
  isStandaloneApp,
  loggingOut,
  onSelectTab,
  onShiftDate,
  onGoToday,
  onOpenCalendar,
  onOpenGallery,
  onOpenConfession,
  onAddStudyBlock,
  onSyncNow,
  onLogout,
}: PhoneDrawerMenuProps) {
  // Lock body scroll & close on Escape while drawer is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const syncLabel =
    syncStatus === "synced"
      ? "Cloud Synced"
      : syncStatus === "saving"
      ? "Saving..."
      : syncStatus === "syncing"
      ? "Syncing..."
      : syncStatus === "offline"
      ? "Offline · Tap Retry"
      : "Sync Error · Tap Retry";

  const syncDotCls =
    syncStatus === "synced"
      ? "bg-emerald-400"
      : syncStatus === "saving" || syncStatus === "syncing"
      ? "bg-cyan-400 animate-pulse"
      : "bg-rose-500";

  return (
    <div
      className="ios-fade-in fixed inset-0 z-50 flex bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Mission 100 Navigation Menu"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="ios-drawer-left relative w-[84vw] max-w-[320px] h-full bg-[#0B0E1D]/95 backdrop-blur-2xl border-r border-white/[0.11] shadow-[20px_0_60px_rgba(0,0,0,0.8)] flex flex-col justify-between overflow-y-auto no-scrollbar">
        {/* Top Section: Brand + Quick Date Switcher + Navigation */}
        <div className="p-5 space-y-6">
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-rose-500 flex items-center justify-center font-mono font-bold text-sm text-white shadow-lg shadow-violet-500/30">
                M1
              </div>
              <div>
                <h2 className="font-mono font-bold text-xs tracking-[0.16em] uppercase text-white">
                  MISSION 100
                </h2>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-amber-300">
                    <Flame className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {streakCount}d streak
                  </span>
                  <span className="text-zinc-600">·</span>
                  <span className="font-mono text-[10px] text-indigo-300/60">
                    IST LOCK
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-300 flex items-center justify-center active:scale-90 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Merged Quick Date Navigator */}
          <div className="p-1.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => onShiftDate(-1)}
              aria-label="Previous day"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center active:scale-90 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onGoToday();
                onClose();
              }}
              className={`flex-1 py-2 rounded-xl font-mono text-[11px] font-bold tracking-wide transition ${
                dateStatus === "today"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                  : "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.1]"
              }`}
            >
              {dateStatus === "today" ? "● TODAY" : `JUMP TODAY (${selectedDate.slice(5)})`}
            </button>
            <button
              type="button"
              onClick={() => onShiftDate(1)}
              aria-label="Next day"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center active:scale-90 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Spaces */}
          <div className="space-y-1.5">
            <p className="px-2 font-mono text-[10px] tracking-[0.18em] uppercase text-indigo-200/45">
              DAILY WORKSPACE
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectTab("schedule");
                onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-left transition active:scale-[0.98] ${
                activeDayTab === "schedule"
                  ? "bg-gradient-to-r from-cyan-500/20 via-indigo-500/20 to-violet-500/20 border border-indigo-400/40 text-white"
                  : "text-zinc-300 hover:bg-white/[0.05] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-3">
                <Layers className="w-4 h-4 text-cyan-300" />
                <span className="text-sm font-medium">Schedule &amp; Proofs</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectTab("tasks");
                onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-left transition active:scale-[0.98] ${
                activeDayTab === "tasks"
                  ? "bg-gradient-to-r from-violet-500/20 via-indigo-500/20 to-blue-500/20 border border-violet-400/40 text-white"
                  : "text-zinc-300 hover:bg-white/[0.05] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-3">
                <ClipboardList className="w-4 h-4 text-violet-300" />
                <span className="text-sm font-medium">Tasks Vault</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/30 font-mono text-[10px] font-bold text-violet-200">
                {tasksCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectTab("diary");
                onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-left transition active:scale-[0.98] ${
                activeDayTab === "diary"
                  ? "bg-gradient-to-r from-fuchsia-500/20 via-pink-500/20 to-rose-500/20 border border-fuchsia-400/40 text-white"
                  : "text-zinc-300 hover:bg-white/[0.05] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-3">
                <BookHeart className="w-4 h-4 text-fuchsia-300" />
                <span className="text-sm font-medium">Private Diary</span>
              </span>
              {hasDiaryEntry && (
                <span className="w-2 h-2 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
              )}
            </button>
          </div>

          {/* Secondary Tools (Moved out of crowded top bar) */}
          <div className="space-y-1.5">
            <p className="px-2 font-mono text-[10px] tracking-[0.18em] uppercase text-indigo-200/45">
              TOOLS &amp; ARCHIVE
            </p>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCalendar();
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-zinc-200 hover:bg-white/[0.06] transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <Calendar className="w-4 h-4 text-indigo-300" />
                <span className="text-sm font-medium">88-Day Calendar</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGallery();
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-zinc-200 hover:bg-white/[0.06] transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <Images className="w-4 h-4 text-emerald-300" />
                <span className="text-sm font-medium">Proof Photo Gallery</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenConfession();
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-zinc-200 hover:bg-white/[0.06] transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <Mic className="w-4 h-4 text-rose-300" />
                <span className="text-sm font-medium">Daily Voice Confession</span>
              </span>
              {hasConfession && (
                <span className="w-2 h-2 rounded-full bg-[#E51D26]" />
              )}
            </button>

            {!isLocked && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddStudyBlock();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-zinc-200 hover:bg-white/[0.06] transition active:scale-[0.98]"
              >
                <span className="flex items-center gap-3">
                  <Plus className="w-4 h-4 text-amber-300" />
                  <span className="text-sm font-medium">Add Study Block</span>
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Section: Cloud Sync + Install + Owner Lock / Sign Out */}
        <div className="p-5 pt-3 border-t border-white/[0.08] space-y-2.5 bg-white/[0.015]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="flex-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-mono text-indigo-100/80 transition active:scale-[0.98]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-cyan-300 ${
                  syncStatus === "syncing" || syncStatus === "saving" ? "animate-spin" : ""
                }`}
              />
              <span className="truncate">{syncLabel}</span>
              <span className={`ml-auto w-2 h-2 rounded-full shrink-0 ${syncDotCls}`} />
            </button>
            <InstallAppButton isStandaloneApp={isStandaloneApp} />
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/30 text-rose-200 font-mono text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{loggingOut ? "Locking Vault..." : "Lock & Sign Out"}</span>
          </button>

          <p className="flex items-center justify-center gap-1.5 font-mono text-[9px] text-indigo-200/40 pt-0.5">
            <ShieldCheck className="w-3 h-3 text-emerald-400/70" />
            <span>Owner Protected · Private Session</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
