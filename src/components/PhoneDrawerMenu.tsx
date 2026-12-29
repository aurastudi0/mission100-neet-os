"use client";

import React, { useEffect } from "react";
import {
  BookMarked,
  BookOpenCheck,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Feather,
  Film,
  Flame,
  Images,
  LogOut,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  Tv,
  X,
} from "lucide-react";
import { InstallAppButton } from "@/components/InstallAppButton";
import { TrishulBrandLogo } from "@/components/MaaDurgaWatermark";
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
  questionBankCount?: number;
  onShiftDate: (deltaDays: number) => void;
  onGoToday: () => void;
  onOpenQuestionBank?: () => void;
  onOpenStudyPlayer?: () => void;
  onOpenRevision?: () => void;
  onOpenDiary?: () => void;
  onOpenCalendar: () => void;
  onOpenFireTv?: () => void;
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
  questionBankCount = 0,
  onShiftDate,
  onGoToday,
  onOpenQuestionBank,
  onOpenStudyPlayer,
  onOpenRevision,
  onOpenDiary,
  onOpenCalendar,
  onOpenFireTv,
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
      ? "bg-[#4A5D23]"
      : syncStatus === "saving" || syncStatus === "syncing"
      ? "bg-amber-500 animate-pulse"
      : "bg-[#CC1D24]";

  return (
    <div
      className="ios-fade-in fixed inset-0 z-50 flex bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Mission 100 Navigation Menu"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="ios-drawer-left relative w-[84vw] max-w-[316px] h-full bg-[#FAF9F6] border-r border-[#E6E4DC] shadow-2xl flex flex-col justify-between overflow-y-auto no-scrollbar text-[#18181B]">
        {/* Top Section: Brand + Quick Date Switcher + Modules & Tools */}
        <div className="p-5 space-y-5">
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <TrishulBrandLogo size="sm" />
              <div>
                <h2 className="text-sm font-bold tracking-tight text-[#18181B]">
                  Mission 100 · v19
                </h2>
                <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#CC1D24]">
                    <Flame className="w-3 h-3 fill-[#CC1D24] text-[#CC1D24]" />
                    {streakCount}d{thermal ? ` · ${thermal.shortLabel}` : " streak"}
                  </span>
                  <span className="text-[#A0A39A]">·</span>
                  <span className="text-[#5A5D54] font-medium">IST Lock</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-8 h-8 rounded-full bg-white hover:bg-[#F2F1EC] border border-[#E6E4DC] text-[#18181B] flex items-center justify-center active:scale-90 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Segmented Quick Date Navigator */}
          <div className="p-1 rounded-2xl bg-[#F2F1EC] border border-[#E6E4DC] flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => onShiftDate(-1)}
              aria-label="Previous day"
              className="w-9 h-9 rounded-xl hover:bg-white text-[#3F4238] flex items-center justify-center active:scale-90 transition"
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
                  ? "bg-white text-[#2C3618] border border-[#E6E4DC] shadow-sm"
                  : "text-[#3F4238] hover:bg-white"
              }`}
            >
              {dateStatus === "today" ? "Today" : `Jump Today (${selectedDate.slice(5)})`}
            </button>
            <button
              type="button"
              onClick={() => onShiftDate(1)}
              aria-label="Next day"
              className="w-9 h-9 rounded-xl hover:bg-white text-[#3F4238] flex items-center justify-center active:scale-90 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Study Modules */}
          <div className="space-y-1.5">
            <p className="px-2 text-[10px] font-bold uppercase tracking-widest text-[#5A5D54]">
              Study Modules
            </p>
            <div className="rounded-2xl bg-white border border-[#E6E4DC] divide-y divide-[#F0EFEA] overflow-hidden shadow-sm">
              {onOpenQuestionBank && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenQuestionBank();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF1E6] flex items-center justify-center text-[#4A5D23]">
                      <BookMarked className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#18181B]">Question Bank</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {questionBankCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#EEF1E6] text-[#2C3618] text-[10px] font-bold">
                        {questionBankCount}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                  </span>
                </button>
              )}

              {onOpenStudyPlayer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenStudyPlayer();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#FDF2F2] flex items-center justify-center text-[#CC1D24]">
                      <Film className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#18181B]">Study Player</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                </button>
              )}

              {onOpenRevision && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRevision();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#F2F1EC] flex items-center justify-center text-[#2C3618]">
                      <BookOpenCheck className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#18181B]">Reverse Revision</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                </button>
              )}

              {onOpenDiary && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDiary();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#F2F1EC] flex items-center justify-center text-[#2C3618]">
                      <Feather className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#18181B]">Clarity Diary</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                </button>
              )}
            </div>
          </div>

          {/* Tools & Archive */}
          <div className="space-y-1.5">
            <p className="px-2 text-[10px] font-bold uppercase tracking-widest text-[#5A5D54]">
              Tools &amp; Archive
            </p>
            <div className="rounded-2xl bg-white border border-[#E6E4DC] divide-y divide-[#F0EFEA] overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCalendar();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#F2F1EC] flex items-center justify-center text-[#18181B]">
                    <Calendar className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-[#18181B]">112-Day Calendar</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
              </button>

              {onOpenFireTv && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFireTv();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#2C3618] bg-[#EEF1E6]/60 hover:bg-[#DFE6CF] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-[#2C3618] flex items-center justify-center text-[#D9F0A3]">
                      <Tv className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-bold">Fire TV Study Mode</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#4A5D23]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGallery();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#EEF1E6] flex items-center justify-center text-[#4A5D23]">
                    <Images className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-[#18181B]">Proof Photo Gallery</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenConfession();
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-[#FDF2F2] flex items-center justify-center text-[#CC1D24]">
                    <Mic className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-[#18181B]">Voice Confession</span>
                </span>
                <span className="flex items-center gap-2">
                  {hasConfession && <span className="w-2 h-2 rounded-full bg-[#CC1D24]" />}
                  <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                </span>
              </button>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddStudyBlock();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-[#18181B] hover:bg-[#FAF9F6] transition"
                >
                  <span className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center text-amber-700">
                      <Plus className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#18181B]">Add Study Block</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#7B7E74]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Section: Cloud Sync + Install + Owner Lock */}
        <div className="p-5 pt-3.5 border-t border-[#E6E4DC] space-y-2.5 bg-white">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="flex-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#FAF9F6] hover:bg-[#F2F1EC] border border-[#E6E4DC] text-xs font-semibold text-[#18181B] transition active:scale-[0.98]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#4A5D23] ${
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
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] hover:bg-[#FCE4E4] border border-[#F5C6C8] text-[#CC1D24] text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{loggingOut ? "Locking Vault..." : "Lock & Sign Out"}</span>
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[10px] font-medium text-[#5A5D54] pt-0.5">
            <ShieldCheck className="w-3 h-3 text-[#4A5D23]" />
            <span>Owner Protected · Private Session</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
