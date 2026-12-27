(() => {
  const HOST = window.location.hostname.toLowerCase();
  const IS_YOUTUBE = HOST.includes("youtube.com");
  const IS_VEDSTUDY = HOST.includes("stream.testuk.org");
  if (!IS_YOUTUBE && !IS_VEDSTUDY) return;

  const APP_SVG_URL = chrome.runtime.getURL("icons/icon.svg");

  let currentUrl = "";
  let currentTimelineId = "";
  let activeMarkers = [];
  let activeBank = null;
  let triggeredKeys = new Set();
  let askedQuestionIds = new Set();
  let lastGateClosedAt = 0;
  let lastVideoTime = 0;
  let gateOpen = false;
  let youtubeAutoGateEnabled = false;
  let mutedVideoIds = new Set();

  function stableHash(str) {
    let h = 0x811c9dc5;
    const s = (str || "").trim().toLowerCase();
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function parseMMSS(str) {
    const parts = str.trim().split(":").map(Number);
    if (parts.some((n) => Number.isNaN(n))) return -1;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return -1;
  }

  function formatTimer(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function formatSolveBadge(sec) {
    const safe = Math.max(1, Math.round(sec));
    if (safe < 60) return `${safe}s`;
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }

  function getUniqueVideoMeta() {
    const url = window.location.href;
    const title = document.title.replace(/\s*-\s*YouTube\s*$/i, "").trim();
    if (IS_YOUTUBE) {
      const m = url.match(/[?&]v=([A-Za-z0-9_-]{11})/);
      if (!m) return null;
      return {
        timelineId: `TIMELINE-YT-${m[1]}`,
        lectureId: `YT-${m[1]}`,
        sourceType: "youtube",
        sourceUrl: url,
        videoTitle: title,
      };
    }
    if (IS_VEDSTUDY) {
      const cleanRoute = url.split("#")[0];
      const h = stableHash(cleanRoute);
      return {
        timelineId: `TIMELINE-VED-${h}`,
        lectureId: `VED-${h}`,
        sourceType: "vedstudy",
        sourceUrl: cleanRoute,
        videoTitle: title || "Vedstudy Lecture",
      };
    }
    return null;
  }

  function scrapeYouTubeInbuiltChapters() {
    if (!IS_YOUTUBE) return [];
    const found = [];
    const seen = new Set();

    const chapterEls = document.querySelectorAll("ytd-macro-markers-list-item-renderer");
    chapterEls.forEach((el) => {
      const timeEl = el.querySelector("#time");
      const titleEl = el.querySelector("h4, .macro-markers");
      const sec = parseMMSS(timeEl ? timeEl.textContent || "" : "");
      const label = (titleEl ? titleEl.textContent || "" : "").trim();
      if (sec >= 0 && label && !seen.has(`${sec}:${label}`)) {
        seen.add(`${sec}:${label}`);
        found.push({ timeSec: sec, subtopic: label, source: "youtube_chapters" });
      }
    });

    if (found.length > 0) return found;

    const descEl = document.querySelector("#description-inline-expander, #description");
    const descText = descEl ? descEl.textContent || "" : "";
    const lines = descText.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—|:]?\s*(.{3,80})/);
      if (!m) continue;
      const sec = parseMMSS(m[1]);
      const label = m[2].trim();
      if (sec >= 0 && label && !seen.has(`${sec}:${label}`)) {
        seen.add(`${sec}:${label}`);
        found.push({ timeSec: sec, subtopic: label, source: "youtube_chapters" });
      }
    }
    return found.slice(0, 40);
  }

  function removeNonBlockingPill() {
    const oldPill = document.getElementById("mission100-nonblocking-pill");
    if (oldPill) oldPill.remove();
  }

  // Non-blocking floating pill on YouTube: NEVER pauses or blocks your video!
  function showNonBlockingYouTubePill(subtopic, questions, videoEl) {
    if (gateOpen || !questions || questions.length === 0) return;
    removeNonBlockingPill();

    const pill = document.createElement("div");
    pill.id = "mission100-nonblocking-pill";
    Object.assign(pill.style, {
      position: "fixed",
      right: "18px",
      bottom: "20px",
      zIndex: "2147483646",
      background: "#FAF9F6",
      color: "#18181B",
      border: "1px solid #DFDDD4",
      borderRadius: "16px",
      padding: "10px 12px",
      boxShadow: "0 12px 30px rgba(0,0,0,0.22)",
      display: "flex",
      alignItems: "center",
      gap: "10px",
      maxWidth: "360px",
      fontFamily: "Inter, system-ui, sans-serif",
    });

    pill.innerHTML = `
      <img src="${APP_SVG_URL}" alt="M1" style="width:28px;height:28px;border-radius:7px;flex-shrink:0;" />
      <div style="min-width:0;flex:1;">
        <div style="font-size:10px;font-weight:700;color:#4A5D23;text-transform:uppercase;letter-spacing:0.04em;">Optional Practice Ready</div>
        <div style="font-size:12px;font-weight:600;color:#18181B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${subtopic} (${questions.length} Qs)</div>
      </div>
      <button id="m100-pill-open" style="background:#4A5D23;color:#fff;border:none;padding:6px 11px;border-radius:99px;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">Practice</button>
      <button id="m100-pill-dismiss" title="Dismiss (Never Block)" style="background:#F2F1EC;color:#5A5D54;border:1px solid #E6E4DC;width:24px;height:24px;border-radius:99px;font-size:12px;font-weight:700;cursor:pointer;flex-shrink:0;">✕</button>
    `;

    const fsEl = document.fullscreenElement;
    if (fsEl && fsEl.tagName !== "VIDEO") {
      pill.style.position = "absolute";
      fsEl.appendChild(pill);
    } else {
      document.body.appendChild(pill);
    }

    const openBtn = pill.querySelector("#m100-pill-open");
    const dismissBtn = pill.querySelector("#m100-pill-dismiss");
    if (openBtn) {
      openBtn.addEventListener("click", () => {
        removeNonBlockingPill();
        showQuizGateOverlay(subtopic, questions, videoEl);
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener("click", () => {
        removeNonBlockingPill();
      });
    }

    // Auto-fade out after 14s so it never clutters the screen
    setTimeout(() => {
      if (document.getElementById("mission100-nonblocking-pill") === pill) {
        pill.remove();
      }
    }, 14000);
  }

  function showQuizGateOverlay(subtopic, questions, videoEl) {
    if (gateOpen || !questions || questions.length === 0) return;
    removeNonBlockingPill();
    const stale = document.getElementById("mission100-quiz-gate-overlay");
    if (stale) stale.remove();
    gateOpen = true;
    if (videoEl && !videoEl.paused) videoEl.pause();

    let idx = 0;
    let activeQuestionTimer = null;
    let currentQElapsedSec = 0;

    const host = document.createElement("div");
    host.id = "mission100-quiz-gate-overlay";
    Object.assign(host.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      background: "rgba(24,24,27,0.78)",
      backdropFilter: "blur(6px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px",
      fontFamily: "Inter, system-ui, sans-serif",
    });

    const card = document.createElement("div");
    Object.assign(card.style, {
      background: "#FAF9F6",
      color: "#18181B",
      border: "1px solid #E6E4DC",
      borderRadius: "20px",
      maxWidth: "620px",
      width: "100%",
      padding: "22px",
      boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
      maxHeight: "88vh",
      overflowY: "auto",
    });

    function stopQuestionTimer() {
      if (activeQuestionTimer !== null) {
        clearInterval(activeQuestionTimer);
        activeQuestionTimer = null;
      }
    }

    function mountIntoActiveLayer() {
      const fsEl = document.fullscreenElement;
      if (fsEl && fsEl.tagName !== "VIDEO") {
        host.style.position = "absolute";
        if (host.parentElement !== fsEl) fsEl.appendChild(host);
        return;
      }
      if (fsEl && fsEl.tagName === "VIDEO") {
        void document.exitFullscreen().catch(() => {});
      }
      host.style.position = "fixed";
      if (host.parentElement !== document.body) document.body.appendChild(host);
    }

    function onFsChange() {
      if (gateOpen) mountIntoActiveLayer();
    }
    document.addEventListener("fullscreenchange", onFsChange);

    function closeGate() {
      stopQuestionTimer();
      document.removeEventListener("fullscreenchange", onFsChange);
      host.remove();
      gateOpen = false;
      lastGateClosedAt = Date.now();
      if (videoEl) void videoEl.play();
    }

    function render() {
      stopQuestionTimer();
      const q = questions[idx];
      if (!q) {
        closeGate();
        return;
      }

      currentQElapsedSec = 0;
      let answered = false;

      const imgHtml = q.imageKey
        ? `<img src="https://hi.helloaura.in/api/qbank/image?key=${encodeURIComponent(q.imageKey)}" style="max-height:200px;border-radius:10px;border:1px solid #E6E4DC;margin:10px 0;background:#fff;padding:4px;" />`
        : "";

      const rightControlsHtml = IS_YOUTUBE
        ? `<div style="display:flex;align-items:center;gap:6px;">
             <span id="m100-q-timer" style="font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;color:#2C3618;background:#EEF1E6;padding:4px 9px;border-radius:99px;border:1px solid #C9D3B2;">⏱ 00:00</span>
             <button id="m100-skip" style="font-size:10px;font-weight:700;color:#5A5D54;background:#F2F1EC;padding:4px 10px;border-radius:99px;border:1px solid #DFDDD4;cursor:pointer;">Skip / Resume ✕</button>
           </div>`
        : `<div style="display:flex;align-items:center;gap:6px;">
             <span id="m100-q-timer" style="font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;color:#2C3618;background:#EEF1E6;padding:4px 9px;border-radius:99px;border:1px solid #C9D3B2;">⏱ 00:00</span>
             <span style="font-size:10px;font-weight:700;color:#CC1D24;background:#FDF2F2;padding:4px 10px;border-radius:99px;border:1px solid #F5C6C8;">No-Skip Mode</span>
           </div>`;

      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <img src="${APP_SVG_URL}" alt="M1" style="width:22px;height:22px;border-radius:6px;" />
            <span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#4A5D23;background:#EEF1E6;padding:4px 10px;border-radius:99px;">
              ${subtopic} (${idx + 1}/${questions.length})
            </span>
          </div>
          ${rightControlsHtml}
        </div>
        <div style="font-size:15px;font-weight:600;line-height:1.5;margin-bottom:10px;">${q.prompt}</div>
        ${imgHtml}
        <div id="m100-opts" style="display:grid;gap:8px;margin-top:12px;"></div>
        <div id="m100-exp" style="margin-top:12px;font-size:12px;color:#2C3618;display:none;background:#EEF1E6;padding:10px;border-radius:10px;"></div>
        ${
          IS_YOUTUBE
            ? `<div style="margin-top:10px;display:flex;justify-content:flex-end;">
                 <button id="m100-mute-video" style="background:transparent;border:none;color:#7B7E74;font-size:11px;text-decoration:underline;cursor:pointer;">Don't show quiz on this video</button>
               </div>`
            : ""
        }
      `;

      const timerEl = card.querySelector("#m100-q-timer");
      activeQuestionTimer = setInterval(() => {
        if (answered) return;
        currentQElapsedSec += 1;
        if (timerEl) {
          timerEl.textContent = `⏱ ${formatTimer(currentQElapsedSec)}`;
          if (currentQElapsedSec > 75) {
            timerEl.style.background = "#FDF2F2";
            timerEl.style.color = "#CC1D24";
            timerEl.style.borderColor = "#F5C6C8";
          } else if (currentQElapsedSec > 45) {
            timerEl.style.background = "#FFFBEB";
            timerEl.style.color = "#92400E";
            timerEl.style.borderColor = "#FCD34D";
          }
        }
      }, 1000);

      const optsWrap = card.querySelector("#m100-opts");
      const expEl = card.querySelector("#m100-exp");
      const letters = ["A", "B", "C", "D"];

      (q.options || []).forEach((optText, optIdx) => {
        const btn = document.createElement("button");
        btn.textContent = `${letters[optIdx] || optIdx + 1}. ${optText}`;
        Object.assign(btn.style, {
          textAlign: "left",
          padding: "10px 12px",
          borderRadius: "12px",
          border: "1px solid #DFDDD4",
          background: "#FFFFFF",
          color: "#18181B",
          fontSize: "13px",
          fontWeight: "500",
          cursor: "pointer",
        });
        btn.addEventListener("click", () => {
          if (answered) return;
          answered = true;
          stopQuestionTimer();
          const solvedSec = Math.max(1, currentQElapsedSec);
          const correct = optIdx === q.correctIndex;
          btn.style.background = correct ? "#EEF1E6" : "#FDF2F2";
          btn.style.borderColor = correct ? "#4A5D23" : "#CC1D24";
          if (timerEl) {
            timerEl.textContent = `⏱ ${formatSolveBadge(solvedSec)}`;
          }
          if (expEl) {
            expEl.style.display = "block";
            expEl.innerHTML = `<strong>${correct ? "Correct ✓" : `Correct Answer: ${letters[q.correctIndex]}`} · Solved in ${formatSolveBadge(solvedSec)}</strong>${q.explanation ? ` — ${q.explanation}` : ""}
              <div style="margin-top:8px;"><button id="m100-next" style="background:#4A5D23;color:#fff;border:none;padding:6px 14px;border-radius:99px;font-size:12px;font-weight:600;cursor:pointer;">${idx + 1 < questions.length ? "Next Question →" : "Finish & Resume Video"}</button></div>`;
            const nextBtn = expEl.querySelector("#m100-next");
            if (nextBtn) {
              nextBtn.addEventListener("click", () => {
                idx += 1;
                render();
              });
            }
          }
        });
        if (optsWrap) optsWrap.appendChild(btn);
      });

      const skipBtn = card.querySelector("#m100-skip");
      if (skipBtn) skipBtn.addEventListener("click", closeGate);

      const muteBtn = card.querySelector("#m100-mute-video");
      if (muteBtn) {
        muteBtn.addEventListener("click", async () => {
          if (currentTimelineId) {
            mutedVideoIds.add(currentTimelineId);
            await chrome.runtime.sendMessage({
              type: "MUTE_VIDEO_ID",
              timelineId: currentTimelineId,
            });
          }
          closeGate();
        });
      }
    }

    render();
    host.appendChild(card);
    mountIntoActiveLayer();
  }

  async function initForCurrentVideo() {
    removeNonBlockingPill();
    const meta = getUniqueVideoMeta();
    if (!meta) return;
    currentTimelineId = meta.timelineId;
    triggeredKeys = new Set();
    askedQuestionIds = new Set();

    const cls = await chrome.runtime.sendMessage({
      type: "CLASSIFY_TAB",
      url: meta.sourceUrl,
      title: meta.videoTitle,
    });
    if (cls && cls.settings) {
      youtubeAutoGateEnabled = Boolean(cls.settings.youtubeAutoGate);
      mutedVideoIds = new Set(cls.settings.mutedVideoIds || []);
    }

    if (!cls || !cls.ok || !cls.verdict || !cls.verdict.isStudy) {
      activeMarkers = [];
      activeBank = null;
      return;
    }

    if (IS_YOUTUBE && mutedVideoIds.has(meta.timelineId)) {
      activeMarkers = [];
      activeBank = null;
      return;
    }

    const existing = await chrome.runtime.sendMessage({
      type: "GET_TIMELINE_AND_BANK",
      timelineId: meta.timelineId,
      videoTitle: meta.videoTitle,
    });

    activeBank = existing && existing.matchingBank ? existing.matchingBank : null;
    if (existing && existing.timeline && Array.isArray(existing.timeline.markers) && existing.timeline.markers.length > 0) {
      activeMarkers = existing.timeline.markers;
      return;
    }

    const ytChapters = scrapeYouTubeInbuiltChapters();
    const vid = document.querySelector("video");
    const durationSec = vid && Number.isFinite(vid.duration) ? Math.round(vid.duration) : 0;

    let markersToSave = ytChapters;
    if (markersToSave.length === 0 && activeBank && activeBank.questions && durationSec > 60) {
      const subs = Array.from(new Set(activeBank.questions.map((q) => q.subtopic).filter(Boolean)));
      markersToSave = subs.map((sub, i) => ({
        timeSec: Math.round(durationSec * Math.min(0.95, (i + 1) / (subs.length + 0.15))),
        subtopic: sub,
        source: "auto_split",
      }));
    }

    if (markersToSave.length > 0) {
      activeMarkers = markersToSave;
      await chrome.runtime.sendMessage({
        type: "SAVE_PERMANENT_TIMELINE",
        payload: {
          ...meta,
          subject: activeBank ? activeBank.subject : "General",
          chapter: activeBank ? activeBank.chapter : meta.videoTitle,
          durationSec,
          markers: markersToSave,
        },
      });
    }
  }

  // Listen for live setting toggle updates from popup
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.youtubeAutoGate) {
      youtubeAutoGateEnabled = Boolean(changes.youtubeAutoGate.newValue);
    }
    if (changes.mutedVideoIds && Array.isArray(changes.mutedVideoIds.newValue)) {
      mutedVideoIds = new Set(changes.mutedVideoIds.newValue);
    }
  });

  setInterval(() => {
    if (window.location.href !== currentUrl) {
      currentUrl = window.location.href;
      setTimeout(() => void initForCurrentVideo(), 2200);
    }

    const vid = document.querySelector("video");
    if (!vid || vid.paused || gateOpen || !activeBank || activeMarkers.length === 0) return;
    if (IS_YOUTUBE && mutedVideoIds.has(currentTimelineId)) return;
    if (Date.now() - lastGateClosedAt < 20000) return;

    const curTime = vid.currentTime;
    const delta = curTime - lastVideoTime;
    lastVideoTime = curTime;
    if (vid.seeking || delta < 0 || delta > 4.5) return;

    const now = Math.floor(curTime);
    for (const m of activeMarkers) {
      const key = `${currentTimelineId}:${m.timeSec}:${m.subtopic}`;
      if (!triggeredKeys.has(key) && now >= m.timeSec && now <= m.timeSec + 3) {
        triggeredKeys.add(key);
        const allFresh = (activeBank.questions || []).filter((q) => !askedQuestionIds.has(q.id));
        const subQs = allFresh
          .filter((q) => (q.subtopic || "").toLowerCase() === (m.subtopic || "").toLowerCase())
          .slice(0, 10);
        const fuzzyQs =
          subQs.length > 0
            ? subQs
            : allFresh
                .filter(
                  (q) =>
                    (q.subtopic || "").toLowerCase().includes((m.subtopic || "").toLowerCase()) ||
                    (m.subtopic || "").toLowerCase().includes((q.subtopic || "").toLowerCase())
                )
                .slice(0, 10);
        const pool = fuzzyQs.length > 0 ? fuzzyQs : allFresh.slice(0, 5);
        if (pool.length > 0) {
          pool.forEach((q) => askedQuestionIds.add(q.id));
          if (IS_YOUTUBE && !youtubeAutoGateEnabled) {
            // Non-blocking YouTube mode: show tiny optional pill without pausing or blocking!
            showNonBlockingYouTubePill(m.subtopic, pool, vid);
          } else {
            showQuizGateOverlay(m.subtopic, pool, vid);
          }
        }
        break;
      }
    }
  }, 1500);
})();
