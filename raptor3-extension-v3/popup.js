document.addEventListener("DOMContentLoaded", async () => {
  const modeBadge = document.getElementById("modeBadge");
  const tabInfo = document.getElementById("tabInfo");
  const timelineInfo = document.getElementById("timelineInfo");
  const syncKeyInput = document.getElementById("syncKey");
  const saveKeyBtn = document.getElementById("saveKeyBtn");
  const saveStatus = document.getElementById("saveStatus");
  const ytFocusToggle = document.getElementById("ytFocusToggle");
  const ytFocusHint = document.getElementById("ytFocusHint");
  const ytGateToggle = document.getElementById("ytGateToggle");
  const ytGateHint = document.getElementById("ytGateHint");

  let ytFocusBlocker = true;
  let ytAutoGate = true;

  function renderFocusToggle(enabled) {
    ytFocusBlocker = Boolean(enabled);
    if (!ytFocusToggle || !ytFocusHint) return;
    ytFocusToggle.textContent = ytFocusBlocker ? "ON" : "OFF";
    ytFocusToggle.className = ytFocusBlocker ? "toggle-btn danger-on" : "toggle-btn";
    ytFocusHint.textContent = ytFocusBlocker
      ? "ON — Only Search & Video Player shown. Home, Shorts, Sidebar & Comments hidden."
      : "OFF — Standard YouTube layout visible.";
  }

  function renderYtToggle(enabled) {
    ytAutoGate = Boolean(enabled);
    if (!ytGateToggle || !ytGateHint) return;
    ytGateToggle.textContent = ytAutoGate ? "ON" : "OFF";
    ytGateToggle.className = ytAutoGate ? "toggle-btn on" : "toggle-btn";
    ytGateHint.textContent = ytAutoGate
      ? "ON — Auto-pauses & asks NEET questions at checkpoints (Skip always available)."
      : "OFF — Never pauses video; shows optional practice pill + Sliding Panel.";
  }

  const stored = await chrome.storage.local.get(["raptorSyncKey", "ytFocusBlocker"]);
  if (stored.raptorSyncKey && syncKeyInput) {
    syncKeyInput.value = stored.raptorSyncKey;
  }
  renderFocusToggle(stored.ytFocusBlocker !== false);

  const res = await chrome.runtime.sendMessage({ type: "GET_POPUP_STATE" });
  if (res && res.ok) {
    renderYtToggle(res.settings ? res.settings.youtubeAutoGate !== false : true);

    const mt = res.multiTab;
    if (mt.mode === "STUDY_ACTIVE") {
      modeBadge.textContent = "STUDY FOCUS ACTIVE";
      modeBadge.className = "pill";
      tabInfo.textContent = `${mt.activeStudyTab?.title || "Lecture"} ${
        mt.ignoredSongCount > 0 ? `(${mt.ignoredSongCount} other tab)` : ""
      }`;
    } else if (mt.mode === "SONG_IGNORED") {
      modeBadge.textContent = "YOUTUBE FOCUS READY";
      modeBadge.className = "pill";
      tabInfo.textContent = "Distractions hidden — search & play your One-Shot lecture.";
    } else {
      modeBadge.textContent = "IDLE";
      modeBadge.className = "pill";
      tabInfo.textContent = "Open YouTube (Search-Only Focus) or stream.testuk.org.";
    }

    if (res.lastTimeline && res.lastTimeline.timelineId) {
      const qCount = res.lastTimeline.bankQuestionsCount || 0;
      const chap = res.lastTimeline.chapter ? ` · ${res.lastTimeline.chapter} (${qCount} Qs)` : "";
      timelineInfo.textContent = `${res.lastTimeline.timelineId} · ${
        res.lastTimeline.markersCount || 0
      } checkpoints synced${chap}`;
    }
  }

  if (ytFocusToggle) {
    ytFocusToggle.addEventListener("click", async () => {
      const next = !ytFocusBlocker;
      await chrome.storage.local.set({ ytFocusBlocker: next });
      renderFocusToggle(next);
    });
  }

  if (ytGateToggle) {
    ytGateToggle.addEventListener("click", async () => {
      const next = !ytAutoGate;
      const upd = await chrome.runtime.sendMessage({
        type: "SET_YOUTUBE_GATE_MODE",
        enabled: next,
      });
      if (upd && upd.ok) {
        renderYtToggle(Boolean(upd.youtubeAutoGate));
      }
    });
  }

  saveKeyBtn.addEventListener("click", async () => {
    const val = (syncKeyInput.value || "").trim();
    await chrome.storage.local.set({ raptorSyncKey: val });
    saveStatus.textContent = val ? "Saved! Real-time sync enabled ✓" : "Cleared key.";
  });
});
