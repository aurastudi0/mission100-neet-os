document.addEventListener("DOMContentLoaded", async () => {
  const modeBadge = document.getElementById("modeBadge");
  const tabInfo = document.getElementById("tabInfo");
  const timelineInfo = document.getElementById("timelineInfo");
  const syncKeyInput = document.getElementById("syncKey");
  const saveKeyBtn = document.getElementById("saveKeyBtn");
  const saveStatus = document.getElementById("saveStatus");

  const stored = await chrome.storage.local.get(["raptorSyncKey"]);
  if (stored.raptorSyncKey && syncKeyInput) {
    syncKeyInput.value = stored.raptorSyncKey;
  }

  const res = await chrome.runtime.sendMessage({ type: "GET_POPUP_STATE" });
  if (res && res.ok) {
    const mt = res.multiTab;
    if (mt.mode === "STUDY_ACTIVE") {
      modeBadge.textContent = "STUDY ACTIVE (PRIORITIZED)";
      modeBadge.className = "pill";
      tabInfo.textContent = `${mt.activeStudyTab?.title || "Lecture"} ${
        mt.ignoredSongCount > 0 ? `(${mt.ignoredSongCount} song tab ignored)` : ""
      }`;
    } else if (mt.mode === "SONG_IGNORED") {
      modeBadge.textContent = "SONG IGNORED (NOT STUDY)";
      modeBadge.className = "pill ignored";
      tabInfo.textContent = `${mt.ignoredSongCount} song/entertainment tab ignored.`;
    } else {
      modeBadge.textContent = "IDLE";
      modeBadge.className = "pill";
      tabInfo.textContent = "Open a YouTube lecture or stream.testuk.org video.";
    }

    if (res.lastTimeline && res.lastTimeline.timelineId) {
      timelineInfo.textContent = `${res.lastTimeline.timelineId} · ${
        res.lastTimeline.markersCount || 0
      } checkpoints synced permanently`;
    }
  }

  saveKeyBtn.addEventListener("click", async () => {
    const val = (syncKeyInput.value || "").trim();
    await chrome.storage.local.set({ raptorSyncKey: val });
    saveStatus.textContent = val ? "Saved! Real-time sync enabled ✓" : "Cleared key.";
  });
});
