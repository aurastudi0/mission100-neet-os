"use client";

import React, { useEffect } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flame,
  Images,
  LogOut,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { InstallAppButton } from "@/components/InstallAppButton";
import type { ThermalTheme } from "@/lib/thermalHeat";

interface PhoneDrawerMenuProps {
  open: boolean;
  onClose: () => void;
  streakCount: number;
  thermal?: ThermalTheme;
  selectedDate: string;
  dateStatus: "past" | "today" | "future";
  isLocked: boolean;
  hasConfession: boolean;
  syncStatus: "synced" | "saving" | "syncing" | "offline" | "error";
  isStandaloneApp: boolean;
  loggingOut: boolean;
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
  thermal,
  selectedDate,
  dateStatus,
  isLocked,
  hasConfession,
  syncStatus,
  isStandaloneApp,
  loggingOut,
  onShiftDate,
  onGoToday,
  onOpenCalendar,
  onOpenGallery,
  onOpenConfession,
  onAddStudyBlock,
  onSyncNow,
  onLogout,
}: PhoneDrawerMenuProps) {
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
      : "Sync Error · Retry";

  const syncDotCls =
    syncStatus === "synced"
      ? "bg-[#30D158]"
      : syncStatus === "saving" || syncStatus === "syncing"
      ? "bg-sky-400 animate-pulse"
      : "bg-[#FF453A]";

  return (
    <div
      className="ios-fade-in fixed inset-0 z-50 flex bg-black/50 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Mission 100 Navigation Menu"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="ios-drawer-left aurora-phone-glass relative w-[82vw] max-w-[310px] h-full border-r border-white/[0.14] flex flex-col justify-between overflow-y-auto no-scrollbar">
        {/* Top Section: Brand + Quick Date Switcher + Utilities (Zero Bottom-Dock Duplication) */}
        <div className="p-5 space-y-6">
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[14px] bg-white/[0.09] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] flex items-center justify-center font-semibold text-sm text-white">
                M1
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-[-0.02em] text-white">
                  Yakeen 3.0
                </h2>
                <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 font-medium tabular-nums transition-colors duration-300 ${
                      thermal ? thermal.textClass : "text-[#FF9F0A]"
                    }`}
                  >
                    <Flame
                      className={`w-3 h-3 ${
                        thermal ? thermal.iconClass : "fill-[#FF9F0A] text-[#FF9F0A]"
                      }`}
                    />
                    {streakCount}d{thermal ? ` · ${thermal.shortLabel}` : " streak"}
                  </span>
                  <span className="text-white/25">·</span>
                  <span className="text-white/45">IST Lock</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.1] text-white/75 flex items-center justify-center active:scale-90 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Apple Segmented Quick Date Navigator */}
          <div className="p-1 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => onShiftDate(-1)}
              aria-label="Previous day"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-white/75 flex items-center justify-center active:scale-90 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onGoToday();
                onClose();
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-semibold tabular-nums transition ${
                dateStatus === "today"
                  ? "bg-white/[0.12] text-white border border-white/[0.14]"
                  : "text-white/75 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              {dateStatus === "today" ? "Today" : `Jump Today (${selectedDate.slice(5)})`}
            </button>
            <button
              type="button"
              onClick={() => onShiftDate(1)}
              aria-label="Next day"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-white/75 flex items-center justify-center active:scale-90 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Clean Apple Grouped Utility List */}
          <div className="space-y-2">
            <p className="px-2 text-[11px] font-medium text-white/40">
              Tools &amp; Archive
            </p>
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] divide-y divide-white/[0.07] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCalendar();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3.5 text-[#F5F5F7] hover:bg-white/[0.06] transition active:bg-white/[0.08]"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-white/[0.08] flex items-center justify-center text-white/85">
                    <Calendar className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-medium">112-Day Calendar</span>
                </span>
                <ChevronRight className="w-4 h-4 text-white/30" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGallery();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3.5 text-[#F5F5F7] hover:bg-white/[0.06] transition active:bg-white/[0.08]"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#30D158]/15 flex items-center justify-center text-[#30D158]">
                    <Images className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-medium">Proof Photo Gallery</span>
                </span>
                <ChevronRight className="w-4 h-4 text-white/30" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenConfession();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3.5 text-[#F5F5F7] hover:bg-white/[0.06] transition active:bg-white/[0.08]"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#FF453A]/15 flex items-center justify-center text-[#FF6961]">
                    <Mic className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-medium">Voice Confession</span>
                </span>
                <span className="flex items-center gap-2">
                  {hasConfession && <span className="w-2 h-2 rounded-full bg-[#FF453A]" />}
                  <ChevronRight className="w-4 h-4 text-white/30" />
                </span>
              </button>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddStudyBlock();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3.5 text-[#F5F5F7] hover:bg-white/[0.06] transition active:bg-white/[0.08]"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#FF9F0A]/15 flex items-center justify-center text-[#FF9F0A]">
                      <Plus className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-medium">Add Study Block</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-white/30" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Section: Cloud Sync + Install + Owner Lock */}
        <div className="p-5 pt-3.5 border-t border-white/[0.08] space-y-2.5 bg-white/[0.015]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="flex-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-xs font-medium text-white/80 transition active:scale-[0.98]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-white/70 ${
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
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#FF453A]/12 hover:bg-[#FF453A]/20 border border-[#FF453A]/25 text-[#FF8A80] text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{loggingOut ? "Locking Vault..." : "Lock & Sign Out"}</span>
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[10px] text-white/35 pt-0.5">
            <ShieldCheck className="w-3 h-3 text-[#30D158]/70" />
            <span>Owner Protected · Private Session</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
