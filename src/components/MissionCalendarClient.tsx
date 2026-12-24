"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMemorySafeObjectUrl } from "@/hooks/useMemorySafeObjectUrl";

export interface LectureItem {
  id: string;
  sub_subject: string;
  chapter: string;
  topic: string;
  lecture_no: string;
  date: string;
  faculty: string;
  time: string;
  start_24: string;
  mode: string;
  isCustom?: boolean;
}

interface GoalState {
  type: "Run" | "Gym" | "Walking";
  duration: string;
  distance: string;
  note: string;
  photoB2Key?: string | null;
}

interface Props {
  lectures: LectureItem[];
  initialTodayIST: string;
}

const SUB_STYLES: Record<string, { dot: string; badge: string }> = {
  Physics: { dot: "bg-sky-500", badge: "bg-sky-500/15 text-sky-400 border-sky-500/30" },
  "Physical Chemistry": { dot: "bg-amber-500", badge: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  "Organic Chemistry": { dot: "bg-violet-500", badge: "bg-violet-500/15 text-violet-400 border-violet-500/30" },
  "Inorganic Chemistry": { dot: "bg-teal-500", badge: "bg-teal-500/15 text-teal-400 border-teal-500/30" },
  Botany: { dot: "bg-emerald-500", badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  Zoology: { dot: "bg-rose-500", badge: "bg-rose-500/15 text-rose-400 border-rose-500/30" },
  "Self Revision": { dot: "bg-zinc-400", badge: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30" },
};

const STORAGE_KEY = "mission100_next_state_v1";

export default function MissionCalendarClient({ lectures, initialTodayIST }: Props) {
  const [year, setYear] = useState(2027);
  const [month, setMonth] = useState(0); // Jan 2027
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [deviceMode, setDeviceMode] = useState<"desktop" | "tablet" | "phone">("desktop");
  const [activeToday, setActiveToday] = useState(initialTodayIST);
  const [selectedDate, setSelectedDate] = useState("2027-01-04");
  const [modalOpen, setModalOpen] = useState(false);

  const [timeOverrides, setTimeOverrides] = useState<Record<string, string>>({});
  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>({});
  const [customClasses, setCustomClasses] = useState<Record<string, LectureItem[]>>({});
  const [physicalGoals, setPhysicalGoals] = useState<Record<string, GoalState>>({});

  // Modal draft states
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSub, setNewSub] = useState("Physics");
  const [newTime, setNewTime] = useState("18:00");
  const [newChapter, setNewChapter] = useState("");
  const [draftGoalType, setDraftGoalType] = useState<"Run" | "Gym" | "Walking" | null>(null);
  const [draftDuration, setDraftDuration] = useState("");
  const [draftDistance, setDraftDistance] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingB2, setUploadingB2] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Memory-safe ObjectURL hook (auto-revokes on file change or unmount)
  const previewUrl = useMemorySafeObjectUrl(selectedFile);

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  };

  // Cleanup toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Load persisted local cache safely
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.timeOverrides) setTimeOverrides(parsed.timeOverrides);
        if (parsed.completedIds) setCompletedIds(parsed.completedIds);
        if (parsed.customClasses) setCustomClasses(parsed.customClasses);
        if (parsed.physicalGoals) setPhysicalGoals(parsed.physicalGoals);
      }
    } catch {}
  }, []);

  // Persist local cache debounced
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ timeOverrides, completedIds, customClasses, physicalGoals })
        );
      } catch {}
    }, 180);
    return () => clearTimeout(id);
  }, [timeOverrides, completedIds, customClasses, physicalGoals]);

  // Index lectures by date once
  const lecturesByDate = useMemo(() => {
    const map = new Map<string, LectureItem[]>();
    for (const lec of lectures) {
      const arr = map.get(lec.date) ?? [];
      arr.push(lec);
      map.set(lec.date, arr);
    }
    return map;
  }, [lectures]);

  const isClosed = (iso: string) => iso < activeToday;

  const getDayClasses = (iso: string) => {
    const base = lecturesByDate.get(iso) ?? [];
    const custom = customClasses[iso] ?? [];
    return [...base, ...custom]
      .map((c) => ({ ...c, effectiveStart: timeOverrides[c.id] || c.start_24 || "09:00" }))
      .sort((a, b) => a.effectiveStart.localeCompare(b.effectiveStart));
  };

  const openModal = (iso: string) => {
    setSelectedDate(iso);
    const existing = physicalGoals[iso];
    setDraftGoalType(existing?.type ?? null);
    setDraftDuration(existing?.duration ?? "");
    setDraftDistance(existing?.distance ?? "");
    setDraftNote(existing?.note ?? "");
    setSelectedFile(null);
    setShowAddForm(false);
    setModalOpen(true);
  };

  // Single managed Escape listener
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSaveGoal = async () => {
    if (isClosed(selectedDate)) return;
    if (!draftGoalType) {
      notify("Select Run, Gym, or Walking first");
      return;
    }

    let photoB2Key = physicalGoals[selectedDate]?.photoB2Key ?? null;

    // Upload to Backblaze B2 via presigned URL if file selected
    if (selectedFile) {
      setUploadingB2(true);
      try {
        const res = await fetch("/api/workout-photo/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: "owner",
            dateISO: selectedDate,
            contentType: selectedFile.type || "image/jpeg",
            fileSize: selectedFile.size,
          }),
        });
        if (res.ok) {
          const { uploadUrl, objectKey } = await res.json();
          const putRes = await fetch(uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": selectedFile.type || "image/jpeg" },
            body: selectedFile,
          });
          if (putRes.ok) {
            photoB2Key = objectKey;
            notify("Photo uploaded to Backblaze B2 ✓");
          }
        }
      } catch {
        notify("Saved locally (connect B2 keys in .env.local for cloud upload)");
      } finally {
        setUploadingB2(false);
      }
    }

    setPhysicalGoals((prev) => ({
      ...prev,
      [selectedDate]: {
        type: draftGoalType,
        duration: draftDuration,
        distance: draftDistance,
        note: draftNote,
        photoB2Key,
      },
    }));
    notify(`${draftGoalType} goal saved ✓`);
  };

  const handleAddCustomClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (isClosed(selectedDate) || !newChapter.trim()) return;
    const item: LectureItem = {
      id: `CUST-${Date.now()}`,
      sub_subject: newSub,
      chapter: newChapter.trim(),
      topic: "Custom Revision Block",
      lecture_no: "",
      date: selectedDate,
      faculty: "Self Study",
      time: newTime,
      start_24: newTime,
      mode: "Custom",
      isCustom: true,
    };
    setCustomClasses((prev) => ({
      ...prev,
      [selectedDate]: [...(prev[selectedDate] ?? []), item],
    }));
    setNewChapter("");
    setShowAddForm(false);
    notify("Custom class added ✓");
  };

  const firstDay = new Date(year, month, 1);
  const startDow = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthNames = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
  ];

  const shellWidth =
    deviceMode === "phone"
      ? "max-w-[420px] rounded-[34px] border border-white/10 p-3.5 my-4"
      : deviceMode === "tablet"
      ? "max-w-[920px] rounded-[28px] border border-white/10 p-4 my-4"
      : "max-w-[1360px] px-4 py-5";

  const selectedDayClasses = getDayClasses(selectedDate);
  const selectedClosed = isClosed(selectedDate);
  const selectedGoal = physicalGoals[selectedDate];

  return (
    <div className={`mx-auto transition-all duration-300 ${shellWidth}`}>
      {/* Header */}
      <header className="rounded-2xl border border-white/10 bg-[#141417]/80 backdrop-blur-xl px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#D71921] flex items-center justify-center font-mono font-bold text-sm text-white">
            M1
          </div>
          <div>
            <h1 className="font-mono font-bold text-sm sm:text-base tracking-wider uppercase">
              MISSION 100 // hi.helloaura.in
            </h1>
            <p className="font-mono text-[11px] text-zinc-400">
              {deviceMode.toUpperCase()} PSYCHOLOGY · {lectures.length} CLASSES MERGED
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex p-1 rounded-xl bg-zinc-900 border border-white/10">
            {(["desktop", "tablet", "phone"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDeviceMode(m)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono capitalize ${
                  deviceMode === m ? "bg-white text-zinc-950 font-bold" : "text-zinc-400 hover:text-white"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={activeToday}
            onChange={(e) => e.target.value && setActiveToday(e.target.value)}
            title="Active Today (IST Lock Reference)"
            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-white/10 font-mono text-xs text-zinc-200"
          />
        </div>
      </header>

      {/* Month & Subject Controls */}
      <div className="rounded-2xl border border-white/10 bg-[#141417]/80 backdrop-blur-xl p-3.5 mb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (month === 0) { setMonth(11); setYear((y) => y - 1); }
                else setMonth((m) => m - 1);
              }}
              className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 font-mono text-xs"
            >
              ←
            </button>
            <h2 className="font-mono font-bold text-base min-w-[155px] text-center">
              {monthNames[month]} {year}
            </h2>
            <button
              type="button"
              onClick={() => {
                if (month === 11) { setMonth(0); setYear((y) => y + 1); }
                else setMonth((m) => m + 1);
              }}
              className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 font-mono text-xs"
            >
              →
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {["ALL", "Physics", "Physical Chemistry", "Organic Chemistry", "Inorganic Chemistry", "Botany", "Zoology"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubjectFilter(s)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono ${
                  subjectFilter === s ? "bg-[#D71921] text-white font-bold" : "bg-zinc-800/80 text-zinc-400 hover:text-white"
                }`}
              >
                {s === "ALL" ? "All" : s.replace(" Chemistry", "-Chem")}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="rounded-2xl border border-white/10 bg-[#141417]/80 backdrop-blur-xl p-3 sm:p-4">
        <div className="grid grid-cols-7 gap-1.5 mb-2 text-center font-mono text-[10px] text-zinc-500 uppercase tracking-widest">
          <div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div><div className="text-[#D71921]">Sun</div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {Array.from({ length: startDow }).map((_, i) => (
            <div key={`b-${i}`} className="rounded-xl opacity-20" />
          ))}

          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const day = idx + 1;
            const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const dayClasses = getDayClasses(iso).filter((c) => subjectFilter === "ALL" || c.sub_subject === subjectFilter);
            const closed = isClosed(iso);
            const goal = physicalGoals[iso];
            const autoCrossed = closed && !goal?.type;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => openModal(iso)}
                className={`text-left rounded-2xl p-2 border transition-all flex flex-col justify-between ${
                  deviceMode === "phone" ? "min-h-[64px]" : "min-h-[92px]"
                } ${
                  selectedDate === iso
                    ? "border-[#D71921] ring-2 ring-[#D71921]/30 bg-zinc-900"
                    : "border-white/10 bg-zinc-900/50 hover:border-white/30"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className={`font-mono text-xs sm:text-sm font-bold ${iso === activeToday ? "text-[#D71921]" : ""}`}>
                    {day} {closed && <span className="text-[9px] opacity-60">🔒</span>}
                  </span>
                  {goal?.type ? (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/15 text-emerald-400">
                      ✓ {goal.type.slice(0, 3).toUpperCase()}
                    </span>
                  ) : autoCrossed ? (
                    <span className="w-5 h-5 rounded bg-[#D71921] text-white flex items-center justify-center font-mono text-[11px] font-bold">
                      ✕
                    </span>
                  ) : null}
                </div>

                <div className="w-full mt-1">
                  {dayClasses.length > 0 ? (
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold text-zinc-200">{dayClasses.length} CLS</span>
                      <div className="flex gap-0.5">
                        {dayClasses.slice(0, 4).map((c) => (
                          <span key={c.id} className={`w-1.5 h-1.5 rounded-full ${(SUB_STYLES[c.sub_subject] || SUB_STYLES["Self Revision"]).dot}`} />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <span className="font-mono text-[9px] text-zinc-600">REST</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2D Page Layout Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-md"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl border border-white/15 bg-[#141417]/95 backdrop-blur-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-mono font-bold text-sm sm:text-base">{selectedDate}</h3>
                <p className="font-mono text-[11px] text-zinc-400">
                  {selectedDayClasses.length} Classes · {selectedClosed ? "🔒 CLOSED (READ-ONLY)" : "● EDITABLE"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-[#D71921] text-white font-mono text-xs"
              >
                ✕
              </button>
            </div>

            <div className={`grid flex-1 overflow-y-auto ${deviceMode === "phone" ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"}`}>
              {/* Page 1: Classes */}
              <section className="p-4 sm:p-5 border-b md:border-b-0 md:border-r border-dashed border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-zinc-400 uppercase">PAGE 01 // CLASSES</span>
                  <button
                    type="button"
                    disabled={selectedClosed}
                    onClick={() => setShowAddForm((v) => !v)}
                    className="px-3 py-1 rounded-xl bg-white text-zinc-950 font-mono text-xs font-bold disabled:opacity-35"
                  >
                    + Add Class
                  </button>
                </div>

                {showAddForm && !selectedClosed && (
                  <form onSubmit={handleAddCustomClass} className="p-3 rounded-2xl bg-zinc-900 border border-white/10 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <select value={newSub} onChange={(e) => setNewSub(e.target.value)} className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs">
                        {Object.keys(SUB_STYLES).map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                      <input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs font-mono" />
                    </div>
                    <input type="text" placeholder="Chapter / Revision Block" value={newChapter} onChange={(e) => setNewChapter(e.target.value)} required className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs" />
                    <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#D71921] text-white font-mono text-xs font-bold">Save Block</button>
                  </form>
                )}

                <div className="space-y-2.5">
                  {selectedDayClasses.length === 0 ? (
                    <div className="p-5 rounded-2xl border border-dashed border-white/10 text-center text-xs font-mono text-zinc-500">
                      No classes scheduled.
                    </div>
                  ) : (
                    selectedDayClasses.map((c) => (
                      <div key={c.id} className="p-3 rounded-2xl border border-white/10 bg-zinc-900/70">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${(SUB_STYLES[c.sub_subject] || SUB_STYLES["Self Revision"]).badge}`}>
                            {c.sub_subject}
                          </span>
                          <button
                            type="button"
                            disabled={selectedClosed}
                            onClick={() => setCompletedIds((p) => ({ ...p, [c.id]: !p[c.id] }))}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                              completedIds[c.id] ? "bg-emerald-500 text-white border-emerald-500" : "border-white/20 text-zinc-400"
                            } disabled:opacity-40`}
                          >
                            {completedIds[c.id] ? "✓ DONE" : "MARK DONE"}
                          </button>
                        </div>
                        <div className="font-semibold text-xs sm:text-sm">{c.chapter}</div>
                        <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
                          <span>{c.faculty}</span>
                          <input
                            type="time"
                            disabled={selectedClosed}
                            value={c.effectiveStart}
                            onChange={(e) => {
                              setTimeOverrides((p) => ({ ...p, [c.id]: e.target.value }));
                              notify("Start time updated");
                            }}
                            className="px-2 py-1 rounded-lg bg-zinc-950 border border-white/15 font-mono text-xs text-white disabled:opacity-40"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Page 2: Daily Physical Goal + Backblaze B2 Photo */}
              <section className="p-4 sm:p-5 bg-zinc-950/40 flex flex-col gap-3">
                <span className="font-mono text-[11px] text-zinc-400 uppercase">PAGE 02 // PHYSICAL GOAL &amp; B2 PHOTO</span>

                {selectedClosed && !selectedGoal?.type && (
                  <div className="p-3 rounded-2xl border border-[#D71921] bg-[#D71921]/10 text-[#D71921] font-mono text-xs font-bold">
                    ✕ AUTO-CROSSED · DATE CLOSED WITH NO PHYSICAL ACTIVITY
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  {(["Run", "Gym", "Walking"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      disabled={selectedClosed}
                      onClick={() => setDraftGoalType(g)}
                      className={`p-3 rounded-2xl border font-mono text-xs font-bold ${
                        draftGoalType === g ? "border-emerald-500 bg-emerald-500/15 text-emerald-400" : "border-white/10 bg-zinc-900/70 text-zinc-300"
                      } disabled:opacity-40`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input type="number" disabled={selectedClosed} placeholder="Duration (min)" value={draftDuration} onChange={(e) => setDraftDuration(e.target.value)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-mono disabled:opacity-40" />
                  <input type="text" disabled={selectedClosed} placeholder="Distance / Sets" value={draftDistance} onChange={(e) => setDraftDistance(e.target.value)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs disabled:opacity-40" />
                </div>
                <input type="text" disabled={selectedClosed} placeholder="Session Note" value={draftNote} onChange={(e) => setDraftNote(e.target.value)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs disabled:opacity-40" />

                {previewUrl && (
                  <img src={previewUrl} alt="Workout proof preview" className="w-full h-36 object-cover rounded-2xl border border-white/10" />
                )}

                <label className={`block text-center py-2.5 rounded-xl border border-dashed border-white/20 font-mono text-xs cursor-pointer ${selectedClosed ? "opacity-40 pointer-events-none" : "hover:border-[#D71921]"}`}>
                  📷 Attach Daily Workout Photo (Backblaze B2)
                  <input type="file" accept="image/*" disabled={selectedClosed} onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)} className="hidden" />
                </label>

                <button
                  type="button"
                  disabled={selectedClosed || uploadingB2}
                  onClick={handleSaveGoal}
                  className="mt-auto py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold disabled:opacity-40"
                >
                  {uploadingB2 ? "Uploading to Backblaze B2..." : "Save Daily Goal"}
                </button>
              </section>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2 rounded-2xl bg-white text-zinc-950 font-mono text-xs font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
