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
  let availableBanks = [];
  let aiRenaming = false;
  const autoRenamedTimelines = new Set();
  let liveAudioListening = false;
  let liveAudioStatus = "🎙 Live AI Audio Ready";
  let lastAudioAnalyzeAt = 0;
  let lastDetectedSubtopic = "";

  function recordAudioChunkFromVideo(vid, ms = 16000) {
    return new Promise((resolve) => {
      try {
        const cap =
          typeof vid.captureStream === "function"
            ? vid.captureStream()
            : typeof vid.mozCaptureStream === "function"
            ? vid.mozCaptureStream()
            : null;
        if (!cap) {
          resolve({ ok: false, reason: "captureStream unsupported" });
          return;
        }
        const audioTracks = cap.getAudioTracks();
        if (!audioTracks || audioTracks.length === 0) {
          resolve({ ok: false, reason: "No audio track (unmute video)" });
          return;
        }
        const audioOnlyStream = new MediaStream(audioTracks);
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
        const rec = mimeType
          ? new MediaRecorder(audioOnlyStream, { mimeType, audioBitsPerSecond: 32000 })
          : new MediaRecorder(audioOnlyStream);
        const chunks = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onerror = () => resolve({ ok: false, reason: "Recorder error" });
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          if (blob.size < 400) {
            resolve({ ok: false, reason: "Silent clip" });
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            const s = typeof reader.result === "string" ? reader.result : "";
            const i = s.indexOf(",");
            resolve({
              ok: true,
              audioBase64: i >= 0 ? s.slice(i + 1) : s,
              mimeType: (rec.mimeType || "audio/webm").split(";")[0],
            });
          };
          reader.onerror = () => resolve({ ok: false, reason: "Read error" });
          reader.readAsDataURL(blob);
        };
        rec.start();
        setTimeout(() => {
          try {
            if (rec.state !== "inactive") rec.stop();
          } catch {
            resolve({ ok: false, reason: "Stop error" });
          }
        }, ms);
      } catch (err) {
        resolve({ ok: false, reason: (err && err.message) || "Audio capture blocked" });
      }
    });
  }

  function captureBoardFrameBase64(vid) {
    try {
      if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return "";
      const c = document.createElement("canvas");
      const w = 640;
      const h = Math.max(200, Math.round((vid.videoHeight / vid.videoWidth) * w));
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) return "";
      ctx.drawImage(vid, 0, 0, w, h);
      const dataUrl = c.toDataURL("image/jpeg", 0.72);
      const i = dataUrl.indexOf(",");
      return i >= 0 ? dataUrl.slice(i + 1) : "";
    } catch {
      return "";
    }
  }

  async function runLiveAudioTimelineSample(vid) {
    if (liveAudioListening || !currentVideoIsStudy || !currentVideoMeta || !vid || vid.paused) {
      return;
    }
    liveAudioListening = true;
    lastAudioAnalyzeAt = Date.now();
    liveAudioStatus = "🎙 Live AI scanning board & audio (8s)...";
    renderSlidingPanelContent();

    try {
      const sampleStartSec = Math.max(0, Math.floor(vid.currentTime || 0));
      const frameBase64 = captureBoardFrameBase64(vid);
      const rec = vid.muted ? { ok: false, audioBase64: "", mimeType: "audio/webm" } : await recordAudioChunkFromVideo(vid, 8000);
      if ((!rec.ok || !rec.audioBase64) && !frameBase64) {
        liveAudioStatus = `🎙 ${rec.reason || "Waiting for audio/video"}`;
        return;
      }
      liveAudioStatus = "🧠 Gemini detecting live subtopic...";
      renderSlidingPanelContent();

      const bankSubs =
        activeBank && Array.isArray(activeBank.questions)
          ? Array.from(new Set(activeBank.questions.map((q) => q.subtopic).filter(Boolean)))
          : [];
      const alreadyCovered = activeMarkers.map((m) => m.subtopic).filter(Boolean);

      const resp = await chrome.runtime.sendMessage({
        type: "ANALYZE_LIVE_AUDIO",
        payload: {
          audioBase64: rec.audioBase64 || "",
          frameBase64: frameBase64 || "",
          mimeType: rec.mimeType || "audio/webm",
          subject: activeBank ? activeBank.subject : "Physics",
          chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
          subtopics: bankSubs,
          currentSec: sampleStartSec,
          alreadyCoveredSubtopics: alreadyCovered,
        },
      });

      if (resp && resp.ok && resp.detectedSubtopic && (resp.confidence || 0) >= 0.5) {
        const sub = String(resp.detectedSubtopic).trim();
        const isDuplicate = activeMarkers.some(
          (m) =>
            m.subtopic.toLowerCase() === sub.toLowerCase() ||
            Math.abs(m.timeSec - sampleStartSec) < 35
        );
        liveAudioStatus = `🎙 Live: ${sub}`;
        if (!isDuplicate && sub.toLowerCase() !== lastDetectedSubtopic.toLowerCase()) {
          lastDetectedSubtopic = sub;
          const newMarker = {
            timeSec: sampleStartSec,
            subtopic: sub,
            source: "ai_audio",
            summary: resp.summary || "",
          };
          activeMarkers = [...activeMarkers, newMarker].sort((a, b) => a.timeSec - b.timeSec);
          const durSec = Number.isFinite(vid.duration) ? Math.round(vid.duration) : 0;
          void chrome.runtime.sendMessage({
            type: "SAVE_PERMANENT_TIMELINE",
            payload: {
              ...currentVideoMeta,
              subject: activeBank ? activeBank.subject : "Physics",
              chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
              durationSec: durSec,
              markers: activeMarkers,
            },
          });
        }
        // If teacher finished this subtopic and Q-Bank is linked, trigger quiz immediately!
        if (resp.topicFinished && activeBank && !gateOpen && Date.now() - lastGateClosedAt >= 18000) {
          const trigKey = `${currentTimelineId}:live:${sub.toLowerCase()}`;
          if (!triggeredKeys.has(trigKey)) {
            triggeredKeys.add(trigKey);
            void resolveAndLaunchQuiz(sub, vid, 5, true);
          }
        }
      } else {
        liveAudioStatus = resp && resp.summary ? `🎙 ${resp.summary}` : "🎙 Listening live...";
      }
    } catch {
      liveAudioStatus = "🎙 Live AI Audio Ready";
    } finally {
      liveAudioListening = false;
      renderSlidingPanelContent();
    }
  }

  function markersNeedAiRename(markers) {
    if (!Array.isArray(markers) || markers.length === 0) return false;
    let genericCount = 0;
    for (const m of markers) {
      const sub = String(m.subtopic || "").trim();
      if (/^(Slide\s*No\.?\s*\d+|Checkpoint\s*\d+)/i.test(sub)) {
        genericCount += 1;
      }
    }
    return genericCount >= Math.ceil(markers.length * 0.6);
  }

  async function runAiRenameOnce(force = false) {
    if (aiRenaming || !currentVideoMeta || activeMarkers.length === 0) return;
    if (!force && autoRenamedTimelines.has(currentVideoMeta.timelineId)) return;
    if (!force && !markersNeedAiRename(activeMarkers)) return;
    autoRenamedTimelines.add(currentVideoMeta.timelineId);
    aiRenaming = true;
    renderSlidingPanelContent();
    try {
      const vidEl = document.querySelector("video");
      const durSec = vidEl && Number.isFinite(vidEl.duration) ? Math.round(vidEl.duration) : 0;
      const bankSubs =
        activeBank && Array.isArray(activeBank.questions)
          ? Array.from(new Set(activeBank.questions.map((q) => q.subtopic).filter(Boolean)))
          : [];
      const resp = await chrome.runtime.sendMessage({
        type: "AI_RENAME_TIMELINE",
        payload: {
          ...currentVideoMeta,
          subject: activeBank ? activeBank.subject : "Physics",
          chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
          durationSec: durSec,
          markers: activeMarkers,
          subtopics: bankSubs,
        },
      });
      if (resp && resp.ok && Array.isArray(resp.markers) && resp.markers.length > 0) {
        activeMarkers = resp.markers;
      }
    } catch {
      // ignore network error
    } finally {
      aiRenaming = false;
      renderSlidingPanelContent();
    }
  }
  let syncErrorMsg = "";
  let triggeredKeys = new Set();
  let askedQuestionIds = new Set();
  let lastGateClosedAt = 0;
  let lastVideoTime = -1;
  let lastProgressSyncAt = 0;
  let currentVideoIsStudy = false;
  let currentVideoMeta = null;
  let sentThumbnailForVideoKey = "";

  // On Vedstudy lecture list pages, remember the clicked lecture card's thumbnail URL!
  if (IS_VEDSTUDY) {
    document.addEventListener(
      "click",
      (ev) => {
        const target = ev.target;
        if (!target || typeof target.closest !== "function") return;
        const container = target.closest("a, button, div");
        if (!container) return;
        let cur = container;
        for (let depth = 0; depth < 6 && cur; depth += 1) {
          const img = cur.querySelector && cur.querySelector("img[src^='http']");
          if (img && img.src && !img.src.includes("logo") && img.naturalWidth >= 80) {
            try {
              sessionStorage.setItem("m100_ved_last_thumb", img.src);
            } catch {
              // ignore storage error
            }
            break;
          }
          cur = cur.parentElement;
        }
      },
      true
    );
  }

  function captureVideoThumbnail(vid, meta) {
    let thumbUrl = (meta && meta.thumbnailUrl) || "";
    let thumbB64 = "";

    if (!thumbUrl && vid && vid.poster && /^https?:\/\//i.test(vid.poster)) {
      thumbUrl = vid.poster;
    }
    if (!thumbUrl && IS_VEDSTUDY) {
      try {
        const cached = sessionStorage.getItem("m100_ved_last_thumb") || "";
        if (/^https?:\/\//i.test(cached)) thumbUrl = cached;
      } catch {
        // ignore
      }
    }
    if (IS_VEDSTUDY && vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
      try {
        const w = 480;
        const h = Math.max(180, Math.round((vid.videoHeight / vid.videoWidth) * w));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(vid, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          if (dataUrl && dataUrl.length > 2000 && dataUrl.length < 550000) {
            thumbB64 = dataUrl;
          }
        }
      } catch {
        // CORS-tainted video canvas — fall back cleanly to thumbUrl
      }
    }
    return { thumbUrl, thumbB64 };
  }
  let gateOpen = false;
  let youtubeAutoGateEnabled = true;
  let mutedVideoIds = new Set();

  // Sliding Panel & Hideable Floating Button state
  let panelOpen = false;
  let floatingButtonHidden = false;
  let currentVedstudyTitleSig = "";
  const localTopicHintCache = new Map();
  const localSignedImgCache = new Map();
  let panelTab = "timeline"; // "timeline" | "quiz"
  let panelSearch = "";
  let panelQuizIdx = 0;
  let panelQuizTimer = null;
  let panelQuizElapsed = 0;
  let panelQuizAnswered = false;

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
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function formatSolveBadge(sec) {
    const safe = Math.max(1, Math.round(sec));
    if (safe < 60) return `${safe}s`;
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function extractVedstudyLectureTitle() {
    if (!IS_VEDSTUDY) return "";
    const ignoreRe = /^(my downloads|downloads|close|timeline|notes|dpp|vedstudy|mission 100|yakeen|back|cancel|play|delete|completed|00:00|\d+:\d+|\d+%|1\.00|1\.25|1\.50|2\.00)$/i;

    // 1. If a <video> is mounted (especially on /downloads modal player), search its immediate player overlay container first!
    const vid = document.querySelector("video");
    if (vid) {
      let container = vid.parentElement;
      for (let depth = 0; depth < 6 && container && container !== document.body; depth += 1) {
        const rect = container.getBoundingClientRect();
        if (rect.width >= 300 && rect.height >= 200) {
          const headerNodes = container.querySelectorAll("h1, h2, h3, h4, p, span, div");
          for (let i = 0; i < headerNodes.length && i < 60; i += 1) {
            const el = headerNodes[i];
            if (!el || el.children.length > 0) continue;
            if (el.closest("#mission100-sliding-panel") || el.closest("#mission100-quiz-gate-overlay")) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 10 || r.top < -5 || r.top > 110) continue;
            const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
            if (!txt || txt.length < 6 || txt.length > 140) continue;
            if (ignoreRe.test(txt) || /^downloading\s/i.test(txt) || /^keep this page/i.test(txt)) continue;
            return txt;
          }
        }
        container = container.parentElement;
      }
    }

    // On /downloads list page without a playing <video>, do NOT scrape background list items
    if (window.location.pathname.toLowerCase().includes("/downloads")) {
      return "";
    }

    // 2. Fallback for online Vedstudy player pages (/schedule-details etc.)
    const selectors = [
      "header h1", "header h2", "header h3",
      "[class*='player'] h1", "[class*='player'] h2", "[class*='player'] [class*='title']",
      "h1", "h2", "h3"
    ];
    const seen = new Set();
    let best = "";
    let bestScore = 0;

    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (let i = 0; i < nodes.length && i < 50; i += 1) {
        const el = nodes[i];
        if (!el || el.closest("#mission100-sliding-panel") || el.closest("#mission100-quiz-gate-overlay")) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 10 || rect.top < -10 || rect.top > 240) continue;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!txt || txt.length < 6 || txt.length > 140 || seen.has(txt)) continue;
        if (ignoreRe.test(txt)) continue;
        seen.add(txt);
        let sc = 0;
        if (rect.top <= 110) sc += 5;
        if (/[:\-|]/.test(txt) || /\b\d{1,2}\b/.test(txt)) sc += 3;
        if (txt.length >= 12 && txt.length <= 95) sc += 4;
        if (el.children.length === 0) sc += 3;
        if (sc > bestScore) {
          bestScore = sc;
          best = txt;
        }
      }
    }
    return best;
  }

  function buildImageSlotHtml(imageKey, maxHeightPx = 190, extraStyle = "") {
    if (!imageKey || typeof imageKey !== "string") return "";
    const trimmed = imageKey.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:image/")) {
      return `<img src="${escapeHtml(trimmed)}" style="max-height:${maxHeightPx}px;max-width:100%;border-radius:10px;border:1px solid #E6E4DC;margin:8px 0;background:#fff;padding:4px;display:block;${extraStyle}" />`;
    }
    const cached = localSignedImgCache.get(trimmed);
    if (cached && cached.expiresAt > Date.now()) {
      return `<img src="${escapeHtml(cached.url)}" style="max-height:${maxHeightPx}px;max-width:100%;border-radius:10px;border:1px solid #E6E4DC;margin:8px 0;background:#fff;padding:4px;display:block;${extraStyle}" />`;
    }
    return `<div data-m100-img-wrap="1" style="margin:8px 0;">
      <div data-m100-img-status="1" style="font-size:11px;color:#5A5D54;background:#F2F1EC;border:1px dashed #DFDDD4;border-radius:10px;padding:10px 12px;display:inline-block;">Loading diagram...</div>
      <img data-m100-img-key="${escapeHtml(trimmed)}" alt="Question diagram" style="display:none;max-height:${maxHeightPx}px;max-width:100%;border-radius:10px;border:1px solid #E6E4DC;background:#fff;padding:4px;${extraStyle}" />
    </div>`;
  }

  function hydrateQuestionImages(containerEl) {
    if (!containerEl) return;
    const imgs = containerEl.querySelectorAll("img[data-m100-img-key]");
    imgs.forEach((img) => {
      const key = img.getAttribute("data-m100-img-key") || "";
      if (!key) return;
      const wrap = img.closest("[data-m100-img-wrap]");
      const statusEl = wrap ? wrap.querySelector("[data-m100-img-status]") : null;

      const applyUrl = (url) => {
        img.onload = () => {
          img.style.display = "block";
          if (statusEl) statusEl.remove();
        };
        img.onerror = () => {
          img.style.display = "none";
          if (statusEl) {
            statusEl.textContent = "Diagram unavailable (re-upload ZIP in hi.helloaura.in if missing)";
          }
        };
        img.src = url;
      };

      const cached = localSignedImgCache.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        applyUrl(cached.url);
        return;
      }

      chrome.runtime
        .sendMessage({ type: "GET_QBANK_IMAGE_URL", imageKey: key })
        .then((resp) => {
          if (resp && resp.ok && resp.signedUrl) {
            localSignedImgCache.set(key, {
              url: resp.signedUrl,
              expiresAt: Date.now() + 45 * 60 * 1000,
            });
            applyUrl(resp.signedUrl);
          } else if (statusEl) {
            statusEl.textContent = (resp && resp.error) || "Diagram could not load (check Sync Key)";
          }
        })
        .catch(() => {
          if (statusEl) statusEl.textContent = "Diagram load error";
        });
    });
  }

  function showM100Toast(message, durationMs = 3600) {
    const existing = document.getElementById("mission100-mini-toast");
    if (existing) existing.remove();
    const toast = document.createElement("div");
    toast.id = "mission100-mini-toast";
    Object.assign(toast.style, {
      position: "fixed",
      right: "18px",
      bottom: "20px",
      zIndex: "2147483647",
      background: "#2C3618",
      color: "#FFFFFF",
      border: "1px solid #4A5D23",
      borderRadius: "12px",
      padding: "9px 14px",
      fontSize: "12px",
      fontWeight: "600",
      boxShadow: "0 10px 28px rgba(0,0,0,0.3)",
      fontFamily: "Inter, system-ui, sans-serif",
      maxWidth: "360px",
    });
    toast.textContent = message;
    const { root, isFs } = getActiveMountRoot();
    if (isFs) toast.style.position = "absolute";
    root.appendChild(toast);
    setTimeout(() => {
      if (toast.parentElement) toast.remove();
    }, durationMs);
  }

  function getUniqueVideoMeta() {
    const url = window.location.href;
    const docTitle = document.title.replace(/^\(\d+\)\s*/, "").replace(/\s*-\s*YouTube\s*$/i, "").trim();
    if (IS_YOUTUBE) {
      const m = url.match(/[?&]v=([A-Za-z0-9_-]{11})/);
      if (!m) return null;
      const vidId = m[1];
      const activeH1 =
        document.querySelector(`ytd-watch-flexy[video-id="${vidId}"] h1.ytd-watch-metadata yt-formatted-string`) ||
        document.querySelector(`ytd-watch-flexy[video-id="${vidId}"] #title h1 yt-formatted-string`);
      const domTitle = activeH1 && activeH1.textContent ? activeH1.textContent.trim() : "";
      const title = domTitle || docTitle;
      return {
        timelineId: `TIMELINE-YT-${vidId}`,
        lectureId: `YT-${vidId}`,
        videoId: vidId,
        thumbnailUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
        sourceType: "youtube",
        sourceUrl: url,
        videoTitle: title,
      };
    }
    if (IS_VEDSTUDY) {
      const cleanRoute = url.split("#")[0];
      const isDownloadsPage = cleanRoute.toLowerCase().includes("/downloads");
      if (isDownloadsPage && !document.querySelector("video")) {
        return null;
      }
      const domVedTitle = extractVedstudyLectureTitle();
      const genericDocTitle = /^(my downloads|downloads|vedstudy|schedule|home|dashboard|lectures?|batches?)$/i.test(
        (docTitle || "").trim()
      );
      const effectiveTitle =
        domVedTitle || (!genericDocTitle && docTitle) || "";
      if (isDownloadsPage && !effectiveTitle) {
        return null;
      }
      const normTitle = effectiveTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const h = normTitle.length >= 8 ? stableHash(`ved-title::${normTitle}`) : stableHash(cleanRoute);
      return {
        timelineId: `TIMELINE-VED-${h}`,
        lectureId: `VED-${h}`,
        sourceType: "vedstudy",
        sourceUrl: cleanRoute,
        videoTitle: effectiveTitle || "Vedstudy Lecture",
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
    return found.slice(0, 80);
  }

  function scrapeVedstudyTimeline() {
    if (!IS_VEDSTUDY) return [];
    const found = [];
    const seen = new Set();

    // Look for Vedstudy Timeline drawer cards (e.g., "Slide No. 1" + "0:01", "Slide No. 2" + "2:17")
    const candidates = document.querySelectorAll("div, li, button, a, article");
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el || el.id === "mission100-sliding-panel" || el.closest("#mission100-sliding-panel")) continue;
      const text = (el.innerText || el.textContent || "").trim();
      if (!text || text.length > 140) continue;

      const slideMatch = text.match(/Slide\s*No\.?\s*(\d{1,3})/i);
      const timeMatch = text.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
      if (slideMatch && timeMatch) {
        const slideNum = parseInt(slideMatch[1], 10);
        const sec = parseMMSS(timeMatch[1]);
        if (sec >= 0 && !seen.has(slideNum)) {
          seen.add(slideNum);
          found.push({
            timeSec: sec,
            subtopic: `Slide No. ${slideNum}`,
            source: "vedstudy_timeline",
          });
        }
      }
    }

    if (found.length > 0) {
      found.sort((a, b) => a.timeSec - b.timeSec);
      return found.slice(0, 120);
    }
    return [];
  }

  function buildDurationFallbackMarkers(durationSec, bank) {
    if (!Number.isFinite(durationSec) || durationSec < 120) return [];
    if (bank && Array.isArray(bank.questions) && bank.questions.length > 0) {
      const subs = Array.from(new Set(bank.questions.map((q) => q.subtopic).filter(Boolean)));
      if (subs.length > 0) {
        return subs.map((sub, i) => ({
          timeSec: Math.round(durationSec * Math.min(0.95, (i + 1) / (subs.length + 0.15))),
          subtopic: sub,
          source: "auto_split",
        }));
      }
    }
    // Real-time AI audio listener builds exact spoken timestamps live (no fake 15-min intervals)
    return [];
  }

  let savedVedstudyRealTimelineFor = "";

  const M100_MATCH_STOPWORDS = new Set([
    "and", "the", "for", "with", "from", "into", "that", "this", "what", "when",
    "where", "which", "body", "particle", "object", "moving", "along", "given",
    "find", "value", "total", "case", "type", "types", "concept", "concepts",
    "analysis", "study", "lecture", "class", "part", "topic", "subtopic",
    "problem", "problems", "question", "questions", "numerical", "numericals",
    "based", "related", "general", "introduction", "intro", "overview", "basic",
    "basics", "motion", "straight", "line", "chapter", "neet", "ncert"
  ]);

  const M100_SYNONYMS = [
    [/\bvelocity[\s\-]+time\b/gi, " velocity time vtgraph v-t graph "],
    [/\bv[\s\-]*t\s+graph/gi, " velocity time vtgraph v-t graph "],
    [/\b\(v[\s\-]*t\)/gi, " velocity time vtgraph v-t "],
    [/\bposition[\s\-]+time\b/gi, " position time xtgraph x-t graph "],
    [/\bdisplacement[\s\-]+time\b/gi, " displacement position time xtgraph s-t graph "],
    [/\bdistance[\s\-]+time\b/gi, " distance position time xtgraph s-t graph "],
    [/\b[xs][\s\-]*t\s+graph/gi, " position time xtgraph x-t graph "],
    [/\b\([xs][\s\-]*t\)/gi, " position time xtgraph x-t "],
    [/\bacceleration[\s\-]+time\b/gi, " acceleration time atgraph a-t graph "],
    [/\ba[\s\-]*t\s+graph/gi, " acceleration time atgraph a-t graph "],
    [/\b\(a[\s\-]*t\)/gi, " acceleration time atgraph a-t "],
    [/\bgraphs?\b|\bgraphical\b/gi, " graph graphical "],
    [/\bn\s*th\s+(?:half\s+)?second\b|\bs_?nth\b/gi, " nthsecond nth second equation "],
    [/\bfree[\s\-]+fall\b|\bunder\s+gravity\b/gi, " freefall gravity vertical "],
    [/\bretardation\b|\bdeceleration\b/gi, " retardation deceleration stopping equation "],
    [/\binclined\s+plane\b/gi, " inclinedplane incline plane "],
    [/\bcalculus\b|\bdifferentiation\b|\bintegration\b|\bdv\/dt\b|\bdx\/dt\b/gi, " calculus differentiation integration "],
    [/\brelative\s+(?:velocity|motion)\b/gi, " relativevelocity relative "],
    [/\bequations?\s+of\s+motion\b/gi, " equationsofmotion uniform acceleration "]
  ];

  const M100_CONCEPT_ANCHORS = [
    {
      qRe: /\b(?:vtgraph|v[\s\-]*t\s+graph|velocity[\s\-]+time)\b/i,
      cRe: /\b(?:vtgraph|v[\s\-]*t|velocity[\s\-]+time)\b/i,
      bonus: 36,
      penalty: -28
    },
    {
      qRe: /\b(?:xtgraph|[xs][\s\-]*t\s+graph|position[\s\-]+time|displacement[\s\-]+time|distance[\s\-]+time)\b/i,
      cRe: /\b(?:xtgraph|[xs][\s\-]*t|position[\s\-]+time|displacement[\s\-]+time|distance[\s\-]+time)\b/i,
      bonus: 36,
      penalty: -28
    },
    {
      qRe: /\b(?:atgraph|a[\s\-]*t\s+graph|acceleration[\s\-]+time)\b/i,
      cRe: /\b(?:atgraph|a[\s\-]*t|acceleration[\s\-]+time)\b/i,
      bonus: 36,
      penalty: -28
    },
    {
      qRe: /\b(?:graph|graphical|slope|area under|curve)\b/i,
      cRe: /\b(?:graph|graphical|slope|area under|v[\s\-]*t|x[\s\-]*t|s[\s\-]*t|a[\s\-]*t|curve|figure)\b/i,
      bonus: 22,
      penalty: -26
    },
    {
      qRe: /\b(?:nthsecond|nth\s+(?:half\s+)?second|s_?n\b)\b/i,
      cRe: /\b(?:nthsecond|nth\s+(?:half\s+)?second|t\s*=\s*n|last\s+second|\d+(?:st|nd|rd|th)\s+second)\b/i,
      bonus: 32,
      penalty: -18
    },
    {
      qRe: /\b(?:freefall|free[\s\-]+fall|gravity|vertical\s+projection|dropped|thrown\s+up)\b/i,
      cRe: /\b(?:freefall|free[\s\-]+fall|gravity|vertical|dropped|tower|balloon|thrown|g\s*=)\b/i,
      bonus: 24,
      penalty: -18
    },
    {
      qRe: /\b(?:calculus|differentiation|integration|derivative|dv\/dt|dx\/dt)\b/i,
      cRe: /\b(?:calculus|differentiation|integration|derivative|dv\/dt|dx\/dt|instantaneous|t\^2|t2|t3)\b/i,
      bonus: 26,
      penalty: -20
    },
    {
      qRe: /\b(?:relativevelocity|relative\s+motion|river|rain|overtaking|train)\b/i,
      cRe: /\b(?:relativevelocity|relative|river|rain|boat|swimmer|overtak|train)\b/i,
      bonus: 26,
      penalty: -22
    },
    {
      qRe: /\b(?:inclinedplane|inclined|incline)\b/i,
      cRe: /\b(?:inclinedplane|inclined|incline|galileo|smooth\s+plane)\b/i,
      bonus: 28,
      penalty: -16
    },
    {
      qRe: /\b(?:retardation|deceleration|stopping\s+distance|brakes)\b/i,
      cRe: /\b(?:retardation|deceleration|stopping|brake|uniformly\s+accelerated|equations?\s+of\s+motion)\b/i,
      bonus: 22,
      penalty: -12
    }
  ];

  function splitSubtopic2Level(raw) {
    const full = String(raw || "General Concept").trim() || "General Concept";
    const idx = full.indexOf(">");
    if (idx === -1) return { main: full, micro: "", full };
    return {
      main: full.slice(0, idx).trim() || full,
      micro: full.slice(idx + 1).trim(),
      full
    };
  }

  function normConceptStr(raw) {
    let s = String(raw || "").toLowerCase();
    for (const [rx, rep] of M100_SYNONYMS) s = s.replace(rx, rep);
    return s.replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function tokConcept(raw) {
    const n = normConceptStr(raw);
    if (!n) return [];
    return Array.from(
      new Set(n.split(" ").filter((w) => w.length >= 3 && !M100_MATCH_STOPWORDS.has(w) && !/^\d+$/.test(w)))
    );
  }

  function scoreQuestionSmart(qRaw, qNorm, qTokens, q, aiHint) {
    const cRaw = String(q.subtopic || "").trim();
    const qLow = qRaw.toLowerCase();
    const cLow = cRaw.toLowerCase();
    const { main, micro } = splitSubtopic2Level(cRaw);
    const microLow = micro.toLowerCase();

    let score = 0;
    if (qLow && cLow && qLow === cLow) {
      score += 100;
    } else if (microLow && qLow && (microLow === qLow || microLow.includes(qLow) || qLow.includes(microLow))) {
      score += 88;
    } else if (qTokens.length > 0) {
      const microToks = new Set(tokConcept(micro));
      const mainToks = new Set(tokConcept(main));
      let mHits = 0;
      let pHits = 0;
      for (const tok of qTokens) {
        if (microToks.has(tok)) {
          score += 14;
          mHits += 1;
        } else if (tok.length >= 5 && Array.from(microToks).some((mt) => mt.length >= 5 && (mt.startsWith(tok) || tok.startsWith(mt)))) {
          score += 10;
          mHits += 1;
        } else if (mainToks.has(tok)) {
          score += 6;
          pHits += 1;
        }
      }
      score += Math.round(((mHits + pHits * 0.6) / Math.max(1, qTokens.length)) * 18);
    }

    const promptLow = String(q.prompt || "").toLowerCase();
    const expLow = String(q.explanation || "").toLowerCase();
    const fullHay = `${cRaw} ${q.prompt || ""} ${q.explanation || ""}`;
    const fullNorm = normConceptStr(fullHay);
    const cNorm = normConceptStr(cRaw);

    // Apply AI Intermediate Router boost if available
    if (aiHint) {
      const hintSubs = new Set((aiHint.matchedSubtopics || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean));
      if (hintSubs.has(cLow)) {
        score += 55;
      } else if (microLow && Array.from(hintSubs).some((hs) => hs.includes(microLow) || microLow.includes(hs))) {
        score += 42;
      }
      for (const kw of aiHint.targetKeywords || []) {
        const kl = String(kw).trim().toLowerCase();
        if (!kl) continue;
        if (cLow.includes(kl)) score += 16;
        if (promptLow.includes(kl) || expLow.includes(kl)) score += 12;
      }
      for (const ex of aiHint.excludeKeywords || []) {
        const el = String(ex).trim().toLowerCase();
        if (el && cLow.includes(el) && !promptLow.includes(qLow)) score -= 22;
      }
    }

    // Prompt token relevance
    const pToks = new Set(tokConcept(q.prompt || ""));
    let promptHits = 0;
    for (const tok of qTokens) {
      if (pToks.has(tok)) {
        score += 7;
        promptHits += 1;
      }
    }
    if (qTokens.length > 0 && promptHits >= Math.min(2, qTokens.length)) score += 10;

    // Strict domain concept anchor guards (prevents "Velocity-Time Graph" hitting generic "Velocity & Speed")
    for (const anchor of M100_CONCEPT_ANCHORS) {
      if (anchor.qRe.test(qRaw) || anchor.qRe.test(qNorm)) {
        const subHas = anchor.cRe.test(cRaw) || anchor.cRe.test(cNorm);
        const promptHas = anchor.cRe.test(fullHay) || anchor.cRe.test(fullNorm);
        if (subHas) {
          score += anchor.bonus + (promptHas ? 8 : 0);
        } else if (promptHas) {
          score += Math.round(anchor.bonus * 0.75);
        } else {
          score += anchor.penalty;
        }
      }
    }

    if (q.imageKey && /\b(?:graph|diagram|figure|circuit|structure)\b/i.test(qRaw)) {
      score += 6;
    }
    return score;
  }

  function pickQuestionsForSubtopic(subtopic, count = 5, aiHint = null) {
    if (!activeBank || !Array.isArray(activeBank.questions) || activeBank.questions.length === 0) {
      return { questions: [], matchedLabel: subtopic, confidence: 0, topScore: 0 };
    }
    const allFresh = activeBank.questions.filter((q) => !askedQuestionIds.has(q.id));
    const sourcePool = allFresh.length >= Math.min(2, count) ? allFresh : activeBank.questions;
    const qRaw = String(subtopic || "").trim();
    const qNorm = normConceptStr(qRaw);
    const qTokens = tokConcept(qRaw);

    const scored = sourcePool
      .map((q) => ({ q, score: scoreQuestionSmart(qRaw, qNorm, qTokens, q, aiHint) }))
      .sort((a, b) => b.score - a.score);

    const topScore = scored[0] ? scored[0].score : 0;
    const minThreshold = topScore >= 40 ? Math.max(12, topScore * 0.42) : topScore >= 15 ? 8 : -999;
    const qualified = scored.filter((item) => item.score >= minThreshold);
    const picked = (qualified.length > 0 ? qualified : scored).slice(0, count).map((x) => x.q);
    const confidence =
      topScore >= 65 ? 0.95 : topScore >= 40 ? 0.8 : topScore >= 20 ? 0.6 : topScore >= 10 ? 0.4 : 0.2;
    const matchedLabel =
      (aiHint && aiHint.refinedLabel) || (picked[0] && topScore >= 25 ? picked[0].subtopic : qRaw);

    return { questions: picked, matchedLabel, confidence, topScore };
  }

  async function resolveAndLaunchQuiz(subtopic, vid, count = 5, allowNonBlocking = false) {
    if (!activeBank || !Array.isArray(activeBank.questions) || activeBank.questions.length === 0) {
      return false;
    }
    const cacheKey = `${activeBank.bankId}::${String(subtopic || "").trim().toLowerCase()}`;
    let hint = localTopicHintCache.get(cacheKey) || null;
    let res = pickQuestionsForSubtopic(subtopic, count, hint);

    // Intermediate Gemini AI Semantic Router when local confidence < 0.85
    if (!hint && res.confidence < 0.85) {
      try {
        const uniqueSubs = Array.from(
          new Set(activeBank.questions.map((q) => (q.subtopic || "").trim()).filter(Boolean))
        );
        const aiResp = await chrome.runtime.sendMessage({
          type: "MATCH_TOPIC_TO_QBANK",
          payload: {
            bankId: activeBank.bankId,
            timestampLabel: subtopic,
            subject: activeBank.subject,
            chapter: activeBank.chapter,
            availableSubtopics: uniqueSubs,
          },
        });
        if (aiResp && aiResp.ok) {
          hint = {
            matchedSubtopics: aiResp.matchedSubtopics || [],
            targetKeywords: aiResp.targetKeywords || [],
            excludeKeywords: aiResp.excludeKeywords || [],
            refinedLabel: aiResp.refinedLabel || "",
          };
          localTopicHintCache.set(cacheKey, hint);
          res = pickQuestionsForSubtopic(subtopic, count, hint);
        }
      } catch {
        // Use local semantic match
      }
    }

    if (!res.questions || res.questions.length === 0) return false;
    res.questions.forEach((q) => askedQuestionIds.add(q.id));
    if (allowNonBlocking && IS_YOUTUBE && !youtubeAutoGateEnabled) {
      showNonBlockingYouTubePill(res.matchedLabel || subtopic, res.questions, vid);
    } else {
      showQuizGateOverlay(res.matchedLabel || subtopic, res.questions, vid);
    }
    return true;
  }

  function stopPanelQuizTimer() {
    if (panelQuizTimer !== null) {
      clearInterval(panelQuizTimer);
      panelQuizTimer = null;
    }
  }

  function removeSlidingPanel() {
    stopPanelQuizTimer();
    const t = document.getElementById("mission100-panel-toggle");
    const p = document.getElementById("mission100-sliding-panel");
    const e = document.getElementById("mission100-edge-peek");
    if (t) t.remove();
    if (p) p.remove();
    if (e) e.remove();
  }

  function getActiveMountRoot() {
    const fsEl = document.fullscreenElement;
    if (fsEl && fsEl.tagName !== "VIDEO") {
      return { root: fsEl, isFs: true };
    }
    return { root: document.body, isFs: false };
  }

  function getNextUpcomingMarker(curSec) {
    const sorted = [...activeMarkers].sort((a, b) => a.timeSec - b.timeSec);
    return sorted.find((m) => m.timeSec > curSec + 1) || null;
  }

  function renderSlidingPanelContent() {
    const panel = document.getElementById("mission100-sliding-panel");
    const toggle = document.getElementById("mission100-panel-toggle");
    if (!panel || !toggle) return;
    const prevListEl = panel.querySelector("#m100-panel-list");
    const prevScrollTop = prevListEl ? prevListEl.scrollTop : 0;

    const vid = document.querySelector("video");
    const curSec = vid ? Math.floor(vid.currentTime || 0) : 0;
    const bankCount = activeBank && Array.isArray(activeBank.questions) ? activeBank.questions.length : 0;
    const nextMarker = getNextUpcomingMarker(curSec);
    const nextInSec = nextMarker ? Math.max(0, nextMarker.timeSec - curSec) : null;

    const edgePeek = document.getElementById("mission100-edge-peek");
    if (floatingButtonHidden && !panelOpen) {
      toggle.style.display = "none";
      if (edgePeek) edgePeek.style.display = "flex";
    } else {
      toggle.style.display = "flex";
      if (edgePeek) edgePeek.style.display = "none";
    }

    toggle.innerHTML = `
      <img src="${APP_SVG_URL}" alt="M1" style="width:20px;height:20px;border-radius:5px;" />
      <span style="font-size:11px;font-weight:800;letter-spacing:0.02em;">${panelOpen ? "Hide ▶" : `◀ Study (${activeMarkers.length})`}</span>
      ${
        !panelOpen
          ? `<span id="m100-pill-hide-x" title="Hide floating button (Alt+M or hover right edge to restore)" style="margin-left:3px;width:18px;height:18px;border-radius:99px;background:rgba(255,255,255,0.18);display:inline-flex;align-items:center;justify-content:center;font-size:11px;line-height:1;">×</span>`
          : ""
      }
    `;
    const pillHideX = toggle.querySelector("#m100-pill-hide-x");
    if (pillHideX) {
      pillHideX.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        floatingButtonHidden = true;
        panelOpen = false;
        await chrome.runtime.sendMessage({
          type: "SET_FLOATING_BUTTON_HIDDEN",
          hidden: true,
        });
        showM100Toast("Study button hidden · Press Alt+M, hover right edge, or click M1 icon to restore");
        renderSlidingPanelContent();
      });
    }
    panel.style.transform = panelOpen ? "translateX(0)" : "translateX(105%)";

    if (!panelOpen) {
      stopPanelQuizTimer();
      return;
    }

    const chapterTitle = activeBank
      ? `${activeBank.subject} · ${activeBank.chapter}`
      : "No Matching Chapter Bank Yet";

    const bankOptionsHtml =
      availableBanks.length > 0
        ? [
            `<option value="">Auto-Match Chapter Bank</option>`,
            ...availableBanks.map(
              (b) =>
                `<option value="${escapeHtml(b.bankId)}" ${
                  activeBank && activeBank.bankId === b.bankId ? "selected" : ""
                }>${escapeHtml(b.subject)} · ${escapeHtml(b.chapter)} (${b.questionCount} Qs)</option>`
            ),
          ].join("")
        : `<option value="">Upload a Q-Bank in hi.helloaura.in first</option>`;

    const filteredMarkers = activeMarkers
      .slice()
      .sort((a, b) => a.timeSec - b.timeSec)
      .filter((m) =>
        !panelSearch.trim()
          ? true
          : (m.subtopic || "").toLowerCase().includes(panelSearch.trim().toLowerCase())
      );

    let bodyHtml = "";

    if (panelTab === "timeline") {
      stopPanelQuizTimer();
      const markerRows =
        filteredMarkers.length > 0
          ? filteredMarkers
              .map((m, i) => {
                const key = `${currentTimelineId}:${m.timeSec}:${m.subtopic}`;
                const done = triggeredKeys.has(key);
                const isNear = Math.abs(curSec - m.timeSec) <= 15;
                return `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid ${
                    isNear ? "#4A5D23" : "#E6E4DC"
                  };background:${done ? "#EEF1E6" : "#FFFFFF"};margin-bottom:6px;">
                    <button data-jump-sec="${m.timeSec}" style="flex:1;min-width:0;text-align:left;background:transparent;border:none;cursor:pointer;padding:0;display:flex;align-items:center;gap:8px;">
                      <span style="font-family:monospace;font-size:11px;font-weight:700;color:#CC1D24;flex-shrink:0;">${formatTimer(
                        m.timeSec
                      )}</span>
                      <span style="font-size:12px;font-weight:600;color:#18181B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
                        m.subtopic
                      )}</span>
                    </button>
                    <button data-quiz-idx="${i}" data-quiz-sub="${escapeHtml(
                      m.subtopic
                    )}" style="background:${
                      done ? "#2C3618" : "#4A5D23"
                    };color:#FFFFFF;border:none;border-radius:99px;padding:4px 9px;font-size:10px;font-weight:700;cursor:pointer;flex-shrink:0;">
                      ${done ? "✓ Again" : "Quiz"}
                    </button>
                    <button data-del-sec="${m.timeSec}" data-del-sub="${escapeHtml(
                      m.subtopic
                    )}" title="Remove timestamp" style="background:transparent;color:#9CA3AF;border:1px solid #E6E4DC;border-radius:99px;width:20px;height:20px;line-height:18px;text-align:center;font-size:12px;font-weight:700;cursor:pointer;flex-shrink:0;padding:0;">×</button>
                  </div>
                `;
              })
              .join("")
          : `<div style="padding:14px;text-align:center;color:#5A5D54;font-size:12px;line-height:1.55;">
              <div style="font-weight:700;color:#2C3618;margin-bottom:4px;">${escapeHtml(liveAudioStatus)}</div>
              Play video with sound — Gemini AI listens to the teacher and creates real-time timestamps automatically (just like Offline Player)!
            </div>`;

      bodyHtml = `
        <div style="padding:10px 14px;border-bottom:1px solid #E6E4DC;background:#FAF9F6;">
          <input id="m100-panel-search" type="text" value="${escapeHtml(
            panelSearch
          )}" placeholder="Filter ${activeMarkers.length} topics..." style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:9px;border:1px solid #DFDDD4;font-size:12px;background:#FFFFFF;color:#18181B;" />
        </div>
        <div id="m100-panel-list" style="flex:1;overflow-y:auto;padding:10px 14px;">
          ${markerRows}
        </div>
      `;
    } else {
      // Quick Quiz Tab directly inside the sliding side panel!
      const qs = activeBank && Array.isArray(activeBank.questions) ? activeBank.questions : [];
      const q = qs[panelQuizIdx % Math.max(1, qs.length)];
      if (!q) {
        bodyHtml = `<div style="padding:20px;text-align:center;color:#5A5D54;font-size:12px;line-height:1.5;">
          ${
            syncErrorMsg
              ? `<strong>${escapeHtml(syncErrorMsg)}</strong><br/>Open Mission 100 extension popup & save your Sync Key.`
              : "No Question Bank matched this chapter yet. Upload this chapter's ZIP/PDF in Mission 100 Question Bank!"
          }
        </div>`;
      } else {
        const letters = ["A", "B", "C", "D"];
        const imgHtml = buildImageSlotHtml(q.imageKey, 165);
        bodyHtml = `
          <div style="flex:1;overflow-y:auto;padding:12px 14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
              <span style="font-size:10px;font-weight:700;color:#4A5D23;background:#EEF1E6;padding:3px 8px;border-radius:99px;">
                Q ${(panelQuizIdx % qs.length) + 1}/${qs.length} · ${escapeHtml(q.subtopic || "Concept")}
              </span>
              <span id="m100-side-timer" style="font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;color:#2C3618;background:#EEF1E6;padding:3px 8px;border-radius:99px;border:1px solid #C9D3B2;">
                ⏱ ${formatTimer(panelQuizElapsed)}
              </span>
            </div>
            <div style="font-size:13px;font-weight:600;color:#18181B;line-height:1.5;margin-bottom:8px;">
              ${escapeHtml(q.prompt)}
            </div>
            ${imgHtml}
            <div id="m100-side-opts" style="display:grid;gap:7px;margin-top:10px;">
              ${(q.options || [])
                .map(
                  (opt, oi) => `
                  <button data-side-opt="${oi}" style="text-align:left;padding:9px 10px;border-radius:10px;border:1px solid #DFDDD4;background:#FFFFFF;color:#18181B;font-size:12px;font-weight:500;cursor:pointer;">
                    <div><strong>${letters[oi] || oi + 1}.</strong> ${escapeHtml(opt)}</div>
                    ${q.optionImageKeys && q.optionImageKeys[oi] ? buildImageSlotHtml(q.optionImageKeys[oi], 110, "margin-top:6px;") : ""}
                  </button>
                `
                )
                .join("")}
            </div>
            <div id="m100-side-exp" style="display:none;margin-top:10px;padding:10px;border-radius:10px;background:#EEF1E6;color:#2C3618;font-size:11.5px;line-height:1.45;"></div>
          </div>
        `;
      }
    }

    panel.innerHTML = `
      <div style="padding:12px 14px;background:#2C3618;color:#FFFFFF;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <img src="${APP_SVG_URL}" alt="M1" style="width:26px;height:26px;border-radius:7px;flex-shrink:0;" />
          <div style="min-width:0;">
            <div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Mission 100 · Study Panel</div>
            <div style="font-size:10px;opacity:0.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
              chapterTitle
            )} (${bankCount} Qs)</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
          <button id="m100-hide-floating-btn" title="Hide or show the floating Study button on video display" style="background:rgba(255,255,255,0.14);color:#FFFFFF;border:none;padding:4px 8px;border-radius:99px;font-size:10px;font-weight:700;cursor:pointer;">${floatingButtonHidden ? "Show Btn" : "Hide Btn"}</button>
          <button id="m100-panel-close" style="background:rgba(255,255,255,0.16);color:#FFFFFF;border:none;width:26px;height:26px;border-radius:99px;font-size:13px;font-weight:700;cursor:pointer;">✕</button>
        </div>
      </div>

      <div style="padding:9px 14px;background:#FFFFFF;border-bottom:1px solid #E6E4DC;display:flex;flex-direction:column;gap:7px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <span id="m100-next-countdown" style="font-size:11px;font-weight:700;color:${
            nextMarker ? "#2C3618" : "#5A5D54"
          };white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${
              nextMarker
                ? `Next Quiz in ${formatTimer(nextInSec)} · ${escapeHtml(nextMarker.subtopic)}`
                : `${activeMarkers.length} Checkpoints Loaded`
            }
          </span>
          <button id="m100-panel-auto-toggle" style="background:${
            youtubeAutoGateEnabled ? "#4A5D23" : "#F2F1EC"
          };color:${
      youtubeAutoGateEnabled ? "#FFFFFF" : "#5A5D54"
    };border:1px solid #DFDDD4;border-radius:99px;padding:3px 9px;font-size:10px;font-weight:700;cursor:pointer;flex-shrink:0;">
            Auto-Quiz: ${youtubeAutoGateEnabled ? "ON" : "OFF"}
          </button>
        </div>
        <div style="display:flex;gap:6px;">
          <button id="m100-tab-timeline" style="flex:1;padding:6px;border-radius:9px;border:1px solid ${
            panelTab === "timeline" ? "#2C3618" : "#E6E4DC"
          };background:${
      panelTab === "timeline" ? "#2C3618" : "#FAF9F6"
    };color:${
      panelTab === "timeline" ? "#FFFFFF" : "#18181B"
    };font-size:11px;font-weight:700;cursor:pointer;">Timeline (${activeMarkers.length})</button>
          <button id="m100-tab-quiz" style="flex:1;padding:6px;border-radius:9px;border:1px solid ${
            panelTab === "quiz" ? "#2C3618" : "#E6E4DC"
          };background:${
      panelTab === "quiz" ? "#2C3618" : "#FAF9F6"
    };color:${
      panelTab === "quiz" ? "#FFFFFF" : "#18181B"
    };font-size:11px;font-weight:700;cursor:pointer;">Quick Quiz (${bankCount})</button>
          <button id="m100-panel-ask-now" style="padding:6px 10px;border-radius:9px;border:none;background:#CC1D24;color:#FFFFFF;font-size:11px;font-weight:700;cursor:pointer;">Ask Now</button>
        </div>
      </div>

      <div style="padding:7px 14px;background:#F4F3EE;border-bottom:1px solid #E6E4DC;display:flex;align-items:center;gap:6px;">
        <span style="font-size:10px;font-weight:800;color:#4A5D23;white-space:nowrap;">Q-Bank:</span>
        <select id="m100-bank-select" style="flex:1;min-width:0;font-size:11px;font-weight:600;padding:4px 7px;border-radius:8px;border:1px solid #D5D3C9;background:#FFFFFF;color:#18181B;cursor:pointer;">
          ${bankOptionsHtml}
        </select>
        ${
          activeMarkers.length > 0
            ? `<button id="m100-ai-rename" ${
                aiRenaming ? "disabled" : ""
              } title="Rename timestamps into real NEET subtopics using AI" style="background:#2C3618;color:#FFFFFF;border:none;border-radius:8px;padding:4px 8px;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;opacity:${
                aiRenaming ? "0.6" : "1"
              };">${aiRenaming ? "AI..." : "✨ AI Rename"}</button>`
            : ""
        }
      </div>
      ${bodyHtml}
    `;

    hydrateQuestionImages(panel);
    const nextListEl = panel.querySelector("#m100-panel-list");
    if (nextListEl && prevScrollTop > 0) {
      nextListEl.scrollTop = prevScrollTop;
    }

    // Wire events
    const hideFloatBtn = panel.querySelector("#m100-hide-floating-btn");
    if (hideFloatBtn) {
      hideFloatBtn.addEventListener("click", async () => {
        const nextHidden = !floatingButtonHidden;
        floatingButtonHidden = nextHidden;
        await chrome.runtime.sendMessage({
          type: "SET_FLOATING_BUTTON_HIDDEN",
          hidden: nextHidden,
        });
        if (nextHidden) {
          panelOpen = false;
          showM100Toast("Study button hidden · Press Alt+M, hover right edge, or click M1 icon to restore");
        }
        renderSlidingPanelContent();
      });
    }

    const closeBtn = panel.querySelector("#m100-panel-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        panelOpen = false;
        renderSlidingPanelContent();
      });
    }

    const bankSel = panel.querySelector("#m100-bank-select");
    if (bankSel) {
      bankSel.addEventListener("change", async (e) => {
        const chosenId = e.target.value || "";
        if (!currentVideoMeta) return;
        const resp = await chrome.runtime.sendMessage({
          type: "GET_TIMELINE_AND_BANK",
          timelineId: currentVideoMeta.timelineId,
          videoTitle: currentVideoMeta.videoTitle,
          bankId: chosenId,
        });
        if (resp && resp.ok) {
          activeBank = resp.matchingBank || null;
          if (Array.isArray(resp.availableBanks)) availableBanks = resp.availableBanks;
          const vidEl = document.querySelector("video");
          const durSec = vidEl && Number.isFinite(vidEl.duration) ? Math.round(vidEl.duration) : 0;
          const allGeneric =
            activeMarkers.length === 0 ||
            activeMarkers.every((m) => m.source === "auto_interval" || /^Checkpoint \d+/i.test(m.subtopic || ""));
          if (activeBank && allGeneric && durSec > 120) {
            const upgraded = buildDurationFallbackMarkers(durSec, activeBank);
            if (upgraded.length > 0) {
              activeMarkers = upgraded;
            }
          }
          void chrome.runtime.sendMessage({
            type: "SAVE_PERMANENT_TIMELINE",
            payload: {
              ...currentVideoMeta,
              linkedBankId: chosenId || (activeBank ? activeBank.bankId : ""),
              subject: activeBank ? activeBank.subject : "General",
              chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
              durationSec: durSec,
              markers: activeMarkers,
            },
          });
          renderSlidingPanelContent();
        }
      });
    }

    const aiRenameBtn = panel.querySelector("#m100-ai-rename");
    if (aiRenameBtn) {
      aiRenameBtn.addEventListener("click", () => {
        void runAiRenameOnce(true);
      });
    }

    const autoBtn = panel.querySelector("#m100-panel-auto-toggle");
    if (autoBtn) {
      autoBtn.addEventListener("click", async () => {
        const next = !youtubeAutoGateEnabled;
        youtubeAutoGateEnabled = next;
        await chrome.runtime.sendMessage({ type: "SET_YOUTUBE_GATE_MODE", enabled: next });
        renderSlidingPanelContent();
      });
    }

    const tabTl = panel.querySelector("#m100-tab-timeline");
    const tabQz = panel.querySelector("#m100-tab-quiz");
    if (tabTl) {
      tabTl.addEventListener("click", () => {
        panelTab = "timeline";
        renderSlidingPanelContent();
      });
    }
    if (tabQz) {
      tabQz.addEventListener("click", () => {
        panelTab = "quiz";
        panelQuizElapsed = 0;
        panelQuizAnswered = false;
        renderSlidingPanelContent();
      });
    }

    const askNowBtn = panel.querySelector("#m100-panel-ask-now");
    if (askNowBtn) {
      askNowBtn.addEventListener("click", async () => {
        const targetSub = nextMarker ? nextMarker.subtopic : activeBank?.chapter || "Class Revision";
        const launched = await resolveAndLaunchQuiz(targetSub, vid, 5, false);
        if (!launched) {
          panelTab = "quiz";
          renderSlidingPanelContent();
        }
      });
    }

    if (panelTab === "timeline") {
      const searchEl = panel.querySelector("#m100-panel-search");
      if (searchEl) {
        searchEl.addEventListener("input", (e) => {
          panelSearch = e.target.value || "";
          renderSlidingPanelContent();
          const refreshed = document.getElementById("m100-panel-search");
          if (refreshed) {
            refreshed.focus();
            refreshed.setSelectionRange(panelSearch.length, panelSearch.length);
          }
        });
      }

      panel.querySelectorAll("[data-jump-sec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const sec = Number(btn.getAttribute("data-jump-sec") || "0");
          if (vid) {
            vid.currentTime = sec;
            lastVideoTime = sec;
            void vid.play();
          }
        });
      });

      panel.querySelectorAll("[data-quiz-sub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const sub = btn.getAttribute("data-quiz-sub") || "Topic";
          const launched = await resolveAndLaunchQuiz(sub, vid, 5, false);
          if (!launched) {
            panelTab = "quiz";
            renderSlidingPanelContent();
          }
        });
      });

      panel.querySelectorAll("[data-del-sec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const delSec = Number(btn.getAttribute("data-del-sec") || "-1");
          const delSub = btn.getAttribute("data-del-sub") || "";
          activeMarkers = activeMarkers.filter(
            (m) => !(m.timeSec === delSec && (m.subtopic || "") === delSub)
          );
          renderSlidingPanelContent();
          if (currentVideoMeta) {
            const vidEl = document.querySelector("video");
            const durSec = vidEl && Number.isFinite(vidEl.duration) ? Math.round(vidEl.duration) : 0;
            void chrome.runtime.sendMessage({
              type: "SAVE_PERMANENT_TIMELINE",
              payload: {
                ...currentVideoMeta,
                subject: activeBank ? activeBank.subject : "General",
                chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
                durationSec: durSec,
                replaceMarkers: true,
                markers: activeMarkers,
              },
            });
          }
        });
      });
    } else {
      // Quick Quiz Tab wiring + live individual timer
      const qs = activeBank && Array.isArray(activeBank.questions) ? activeBank.questions : [];
      const q = qs[panelQuizIdx % Math.max(1, qs.length)];
      if (q) {
        stopPanelQuizTimer();
        panelQuizElapsed = 0;
        panelQuizAnswered = false;
        const timerEl = panel.querySelector("#m100-side-timer");
        panelQuizTimer = setInterval(() => {
          if (panelQuizAnswered) return;
          panelQuizElapsed += 1;
          if (timerEl) {
            timerEl.textContent = `⏱ ${formatTimer(panelQuizElapsed)}`;
            if (panelQuizElapsed > 75) {
              timerEl.style.background = "#FDF2F2";
              timerEl.style.color = "#CC1D24";
            } else if (panelQuizElapsed > 45) {
              timerEl.style.background = "#FFFBEB";
              timerEl.style.color = "#92400E";
            }
          }
        }, 1000);

        const expEl = panel.querySelector("#m100-side-exp");
        const letters = ["A", "B", "C", "D"];
        panel.querySelectorAll("[data-side-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (panelQuizAnswered) return;
            panelQuizAnswered = true;
            stopPanelQuizTimer();
            const chosen = Number(btn.getAttribute("data-side-opt"));
            const solvedSec = Math.max(1, panelQuizElapsed);
            const correct = chosen === q.correctIndex;
            btn.style.background = correct ? "#EEF1E6" : "#FDF2F2";
            btn.style.borderColor = correct ? "#4A5D23" : "#CC1D24";
            q.solvedCount = (q.solvedCount || 0) + 1;
            if (!correct) q.wrongCount = (q.wrongCount || 0) + 1;
            if (activeBank && activeBank.bankId && q.id) {
              void chrome.runtime.sendMessage({
                type: "RECORD_QUIZ_ATTEMPT",
                payload: {
                  bankId: activeBank.bankId,
                  questionId: q.id,
                  isCorrect: correct,
                  solveTimeSec: solvedSec,
                },
              });
            }
            if (timerEl) timerEl.textContent = `⏱ ${formatSolveBadge(solvedSec)}`;
            if (expEl) {
              expEl.style.display = "block";
              expEl.innerHTML = `
                <strong>${correct ? "Correct ✓" : `Correct Answer: ${letters[q.correctIndex]} · Saved to Wrong Vault`} · ${formatSolveBadge(
                  solvedSec
                )}</strong>
                ${q.explanation ? `<div style="margin-top:4px;">${escapeHtml(q.explanation)}</div>` : ""}
                <div style="margin-top:8px;">
                  <button id="m100-side-next" style="background:#4A5D23;color:#FFFFFF;border:none;padding:6px 12px;border-radius:99px;font-size:11px;font-weight:700;cursor:pointer;">Next Question →</button>
                </div>
              `;
              const nxt = expEl.querySelector("#m100-side-next");
              if (nxt) {
                nxt.addEventListener("click", () => {
                  panelQuizIdx += 1;
                  renderSlidingPanelContent();
                });
              }
            }
          });
        });
      }
    }
  }

  function ensureSlidingPanelMounted() {
    const meta = getUniqueVideoMeta();
    if (!meta) {
      removeSlidingPanel();
      return;
    }

    const { root, isFs } = getActiveMountRoot();
    let toggle = document.getElementById("mission100-panel-toggle");
    let panel = document.getElementById("mission100-sliding-panel");

    if (!toggle) {
      toggle = document.createElement("button");
      toggle.id = "mission100-panel-toggle";
      toggle.type = "button";
      Object.assign(toggle.style, {
        position: isFs ? "absolute" : "fixed",
        right: "0px",
        top: "50%",
        transform: "translateY(-50%)",
        zIndex: "2147483645",
        background: "#2C3618",
        color: "#FFFFFF",
        border: "1px solid #4A5D23",
        borderRight: "none",
        borderRadius: "14px 0 0 14px",
        padding: "9px 11px",
        display: "flex",
        alignItems: "center",
        gap: "7px",
        cursor: "pointer",
        boxShadow: "-6px 8px 24px rgba(0,0,0,0.28)",
        fontFamily: "Inter, system-ui, sans-serif",
      });
      toggle.addEventListener("click", () => {
        panelOpen = !panelOpen;
        renderSlidingPanelContent();
      });
    } else {
      toggle.style.position = isFs ? "absolute" : "fixed";
    }

    if (!panel) {
      panel = document.createElement("aside");
      panel.id = "mission100-sliding-panel";
      Object.assign(panel.style, {
        position: isFs ? "absolute" : "fixed",
        top: isFs ? "0px" : "56px",
        right: "0px",
        bottom: "0px",
        width: "min(365px, 92vw)",
        zIndex: "2147483646",
        background: "#FAF9F6",
        color: "#18181B",
        borderLeft: "1px solid #DFDDD4",
        boxShadow: "-12px 0 36px rgba(0,0,0,0.28)",
        display: "flex",
        flexDirection: "column",
        transform: "translateX(105%)",
        transition: "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)",
        fontFamily: "Inter, system-ui, sans-serif",
      });
    } else {
      panel.style.position = isFs ? "absolute" : "fixed";
      panel.style.top = isFs ? "0px" : "56px";
    }

    let edgePeek = document.getElementById("mission100-edge-peek");
    if (!edgePeek) {
      edgePeek = document.createElement("button");
      edgePeek.id = "mission100-edge-peek";
      edgePeek.type = "button";
      edgePeek.title = "Open Mission 100 Study Panel (Alt+M)";
      Object.assign(edgePeek.style, {
        position: isFs ? "absolute" : "fixed",
        right: "0px",
        top: "50%",
        transform: "translateY(-50%)",
        width: "10px",
        height: "64px",
        zIndex: "2147483645",
        background: "rgba(44,54,24,0.88)",
        color: "#FFFFFF",
        border: "none",
        borderRadius: "10px 0 0 10px",
        padding: "0",
        display: "none",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        opacity: "0",
        transition: "opacity 0.18s ease, width 0.18s ease",
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: "10px",
        fontWeight: "800",
      });
      edgePeek.textContent = "◀";
      edgePeek.addEventListener("mouseenter", () => {
        edgePeek.style.opacity = "0.95";
        edgePeek.style.width = "26px";
      });
      edgePeek.addEventListener("mouseleave", () => {
        edgePeek.style.opacity = "0";
        edgePeek.style.width = "10px";
      });
      edgePeek.addEventListener("click", () => {
        panelOpen = true;
        renderSlidingPanelContent();
      });
    } else {
      edgePeek.style.position = isFs ? "absolute" : "fixed";
    }

    if (toggle.parentElement !== root) root.appendChild(toggle);
    if (edgePeek.parentElement !== root) root.appendChild(edgePeek);
    if (panel.parentElement !== root) root.appendChild(panel);
    renderSlidingPanelContent();
  }

  document.addEventListener("fullscreenchange", () => {
    if (getUniqueVideoMeta()) ensureSlidingPanelMounted();
  });

  function removeNonBlockingPill() {
    const oldPill = document.getElementById("mission100-nonblocking-pill");
    if (oldPill) oldPill.remove();
  }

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
        <div style="font-size:12px;font-weight:600;color:#18181B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(
          subtopic
        )} (${questions.length} Qs)</div>
      </div>
      <button id="m100-pill-open" style="background:#4A5D23;color:#fff;border:none;padding:6px 11px;border-radius:99px;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;">Practice</button>
      <button id="m100-pill-dismiss" title="Dismiss" style="background:#F2F1EC;color:#5A5D54;border:1px solid #E6E4DC;width:24px;height:24px;border-radius:99px;font-size:12px;font-weight:700;cursor:pointer;flex-shrink:0;">✕</button>
    `;

    const { root, isFs } = getActiveMountRoot();
    if (isFs) pill.style.position = "absolute";
    root.appendChild(pill);

    const openBtn = pill.querySelector("#m100-pill-open");
    const dismissBtn = pill.querySelector("#m100-pill-dismiss");
    if (openBtn) {
      openBtn.addEventListener("click", () => {
        removeNonBlockingPill();
        showQuizGateOverlay(subtopic, questions, videoEl);
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener("click", () => removeNonBlockingPill());
    }
    setTimeout(() => {
      if (document.getElementById("mission100-nonblocking-pill") === pill) pill.remove();
    }, 15000);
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
      renderSlidingPanelContent();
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

      const imgHtml = buildImageSlotHtml(q.imageKey, 220);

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
              ${escapeHtml(subtopic)} (${idx + 1}/${questions.length})
            </span>
          </div>
          ${rightControlsHtml}
        </div>
        <div style="font-size:15px;font-weight:600;line-height:1.5;margin-bottom:10px;">${escapeHtml(
          q.prompt
        )}</div>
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
        const optImgKey = q.optionImageKeys && q.optionImageKeys[optIdx];
        if (optImgKey) {
          btn.innerHTML = `<div><strong>${letters[optIdx] || optIdx + 1}.</strong> ${escapeHtml(optText)}</div>${buildImageSlotHtml(optImgKey, 120, "margin-top:6px;")}`;
        } else {
          btn.textContent = `${letters[optIdx] || optIdx + 1}. ${optText}`;
        }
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
          q.solvedCount = (q.solvedCount || 0) + 1;
          if (!correct) q.wrongCount = (q.wrongCount || 0) + 1;
          if (activeBank && activeBank.bankId && q.id) {
            void chrome.runtime.sendMessage({
              type: "RECORD_QUIZ_ATTEMPT",
              payload: {
                bankId: activeBank.bankId,
                questionId: q.id,
                isCorrect: correct,
                solveTimeSec: solvedSec,
              },
            });
          }
          if (timerEl) {
            timerEl.textContent = `⏱ ${formatSolveBadge(solvedSec)}`;
          }
          if (expEl) {
            expEl.style.display = "block";
            expEl.innerHTML = `<strong>${
              correct ? "Correct ✓" : `Correct Answer: ${letters[q.correctIndex]} · Saved to Wrong Vault`
            } · ${formatSolveBadge(solvedSec)}</strong>${
              q.explanation ? ` — ${escapeHtml(q.explanation)}` : ""
            }
              <div style="margin-top:8px;"><button id="m100-next" style="background:#4A5D23;color:#fff;border:none;padding:6px 14px;border-radius:99px;font-size:12px;font-weight:600;cursor:pointer;">${
                idx + 1 < questions.length ? "Next Question →" : "Finish & Resume Video"
              }</button></div>`;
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

      hydrateQuestionImages(card);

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
    if (!meta) {
      removeSlidingPanel();
      return;
    }

    currentTimelineId = meta.timelineId;
    activeMarkers = [];
    activeBank = null;
    lastDetectedSubtopic = "";
    savedVedstudyRealTimelineFor = "";
    sentThumbnailForVideoKey = "";
    lastAudioAnalyzeAt = 0;
    liveAudioStatus = "🎙️ Ready — Gemini AI will detect topic from board + voice";
    triggeredKeys = new Set();
    askedQuestionIds = new Set();
    lastVideoTime = -1;
    syncErrorMsg = "";

    const cls = await chrome.runtime.sendMessage({
      type: "CLASSIFY_TAB",
      url: meta.sourceUrl,
      title: meta.videoTitle,
    });
    if (cls && cls.settings) {
      youtubeAutoGateEnabled = cls.settings.youtubeAutoGate !== false;
      floatingButtonHidden = Boolean(cls.settings.floatingButtonHidden);
      mutedVideoIds = new Set(cls.settings.mutedVideoIds || []);
    }

    currentVideoMeta = meta;
    if (!cls || !cls.ok || !cls.verdict || !cls.verdict.isStudy) {
      currentVideoIsStudy = false;
      activeMarkers = [];
      activeBank = null;
      removeSlidingPanel();
      return;
    }
    currentVideoIsStudy = true;
    lastProgressSyncAt = 0;

    if (IS_YOUTUBE && mutedVideoIds.has(meta.timelineId)) {
      activeMarkers = [];
      activeBank = null;
      ensureSlidingPanelMounted();
      return;
    }

    const existing = await chrome.runtime.sendMessage({
      type: "GET_TIMELINE_AND_BANK",
      timelineId: meta.timelineId,
      videoTitle: meta.videoTitle,
    });

    if (existing && !existing.ok && existing.error) {
      syncErrorMsg = existing.error;
    }

    activeBank = existing && existing.matchingBank ? existing.matchingBank : null;
    availableBanks = existing && Array.isArray(existing.availableBanks) ? existing.availableBanks : [];
    if (
      existing &&
      existing.timeline &&
      Array.isArray(existing.timeline.markers) &&
      existing.timeline.markers.length > 0
    ) {
      activeMarkers = existing.timeline.markers;
      ensureSlidingPanelMounted();
      return;
    }

    const ytChapters = IS_YOUTUBE ? scrapeYouTubeInbuiltChapters() : scrapeVedstudyTimeline();
    const vid = document.querySelector("video");
    const durationSec = vid && Number.isFinite(vid.duration) ? Math.round(vid.duration) : 0;

    let markersToSave = ytChapters;
    if (IS_VEDSTUDY && markersToSave.length > 0) {
      savedVedstudyRealTimelineFor = meta.timelineId;
    }
    if (markersToSave.length === 0 && durationSec > 120) {
      markersToSave = buildDurationFallbackMarkers(durationSec, activeBank);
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

    ensureSlidingPanelMounted();
    if (markersNeedAiRename(activeMarkers)) {
      void runAiRenameOnce(false);
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.youtubeAutoGate) {
      youtubeAutoGateEnabled = changes.youtubeAutoGate.newValue !== false;
      renderSlidingPanelContent();
    }
    if (changes.floatingButtonHidden) {
      floatingButtonHidden = Boolean(changes.floatingButtonHidden.newValue);
      renderSlidingPanelContent();
    }
    if (changes.mutedVideoIds && Array.isArray(changes.mutedVideoIds.newValue)) {
      mutedVideoIds = new Set(changes.mutedVideoIds.newValue);
    }
  });

  // Popup "Open Study Panel Now" message handler
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "M100_OPEN_PANEL") {
      panelOpen = true;
      ensureSlidingPanelMounted();
      renderSlidingPanelContent();
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  // Global Alt+M shortcut to open/close Study Panel anytime (even when floating button is hidden or in fullscreen!)
  document.addEventListener("keydown", (ev) => {
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && (ev.key === "m" || ev.key === "M")) {
      const tag = (ev.target && ev.target.tagName ? ev.target.tagName : "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      ev.preventDefault();
      panelOpen = !panelOpen;
      ensureSlidingPanelMounted();
      renderSlidingPanelContent();
    }
  });

  // 1-second loop: SPA watch + accurate 1.0x–2.0x checkpoint crossing + live panel countdown
  setInterval(() => {
    const isVedDownloads = IS_VEDSTUDY && window.location.href.toLowerCase().includes("/downloads");
    const liveVedSig = isVedDownloads ? extractVedstudyLectureTitle() : "";
    const vedDownloadsModalChanged = isVedDownloads && liveVedSig !== currentVedstudyTitleSig;
    if (window.location.href !== currentUrl || vedDownloadsModalChanged) {
      currentUrl = window.location.href;
      currentVedstudyTitleSig = liveVedSig;
      activeMarkers = [];
      activeBank = null;
      currentVideoMeta = null;
      lastDetectedSubtopic = "";
      savedVedstudyRealTimelineFor = "";
      sentThumbnailForVideoKey = "";
      lastAudioAnalyzeAt = 0;
      liveAudioStatus = "🎙️ Ready — Gemini AI will detect topic from board + voice";
      if (!getUniqueVideoMeta()) {
        removeSlidingPanel();
      } else {
        renderSlidingPanelContent();
        setTimeout(() => void initForCurrentVideo(), 1800);
      }
    }

    const vid = document.querySelector("video");
    if (!vid) return;

    // Auto-sync Study Video Thumbnail + Watch Time + Progress % to Mission 100 Server (STUDY ONLY, NEVER SONGS!)
    if (
      currentVideoIsStudy &&
      currentVideoMeta &&
      Number.isFinite(vid.duration) &&
      vid.duration > 30 &&
      (!vid.paused || vid.ended) &&
      Date.now() - lastProgressSyncAt >= 25000
    ) {
      lastProgressSyncAt = Date.now();
      const curSec = Math.floor(vid.currentTime || 0);
      const durSec = Math.floor(vid.duration || 0);
      const pct = durSec > 0 ? Math.min(100, Math.round((curSec / durSec) * 100)) : 0;
      const needThumb = sentThumbnailForVideoKey !== currentVideoMeta.timelineId;
      const { thumbUrl, thumbB64 } = needThumb
        ? captureVideoThumbnail(vid, currentVideoMeta)
        : { thumbUrl: currentVideoMeta.thumbnailUrl || "", thumbB64: "" };
      if (needThumb && (thumbUrl || thumbB64)) {
        sentThumbnailForVideoKey = currentVideoMeta.timelineId;
      }
      void chrome.runtime.sendMessage({
        type: "SYNC_STUDY_PROGRESS",
        payload: {
          title: currentVideoMeta.videoTitle,
          chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
          videoUrl: currentVideoMeta.sourceUrl,
          videoId: currentVideoMeta.videoId || "",
          thumbnailUrl: thumbUrl,
          thumbnailBase64: thumbB64,
          currentSec: curSec,
          durationSec: durSec,
          progressPct: pct,
          ended: Boolean(vid.ended),
        },
      });
    }

    // Live Vedstudy Timeline auto-capture: whenever user opens Vedstudy's ⋮ -> Timeline drawer, capture & permanently save all exact slides!
    if (IS_VEDSTUDY && currentVideoIsStudy && currentVideoMeta) {
      if (savedVedstudyRealTimelineFor !== currentVideoMeta.timelineId) {
        const vedSlides = scrapeVedstudyTimeline();
        if (vedSlides.length > 0) {
          savedVedstudyRealTimelineFor = currentVideoMeta.timelineId;
          activeMarkers = vedSlides;
          const durSec = Number.isFinite(vid.duration) ? Math.round(vid.duration) : 0;
          void chrome.runtime.sendMessage({
            type: "SAVE_PERMANENT_TIMELINE",
            payload: {
              ...currentVideoMeta,
              subject: activeBank ? activeBank.subject : "General",
              chapter: activeBank ? activeBank.chapter : currentVideoMeta.videoTitle,
              durationSec: durSec,
              markers: vedSlides,
            },
          });
          ensureSlidingPanelMounted();
          renderSlidingPanelContent();
          void runAiRenameOnce(false);
        } else if (activeMarkers.length === 0 && Number.isFinite(vid.duration) && vid.duration > 120) {
          // Late-loaded video duration -> populate fallback checkpoints immediately & auto-rename via AI!
          const fallback = buildDurationFallbackMarkers(Math.round(vid.duration), activeBank);
          if (fallback.length > 0) {
            activeMarkers = fallback;
            ensureSlidingPanelMounted();
            renderSlidingPanelContent();
            void runAiRenameOnce(false);
          }
        }
      }
    }

    // Real-time AI Audio Timestamp Engine (same as Offline Video StudyPlayerStudio!)
    if (
      currentVideoIsStudy &&
      currentVideoMeta &&
      !vid.paused &&
      !gateOpen &&
      !liveAudioListening &&
      Number.isFinite(vid.currentTime) &&
      vid.currentTime >= 3 &&
      Date.now() - lastAudioAnalyzeAt >= 18000
    ) {
      void runLiveAudioTimelineSample(vid);
    }

    if (panelOpen && panelTab === "timeline") {
      // Smoothly update ONLY the countdown text every second (never wipe DOM or reset scroll position!)
      const cdEl = document.getElementById("m100-next-countdown");
      if (cdEl) {
        const curSecNow = Math.floor(vid.currentTime || 0);
        const nxtM = getNextUpcomingMarker(curSecNow);
        cdEl.textContent = nxtM
          ? `Next Quiz in ${formatTimer(Math.max(0, nxtM.timeSec - curSecNow))} · ${nxtM.subtopic}`
          : `${activeMarkers.length} Checkpoints Loaded`;
      }
    }

    if (vid.paused || gateOpen || !activeBank || activeMarkers.length === 0) return;
    if (IS_YOUTUBE && mutedVideoIds.has(currentTimelineId)) return;
    if (Date.now() - lastGateClosedAt < 18000) return;

    const curTime = vid.currentTime;
    const prevTime = lastVideoTime < 0 ? curTime : lastVideoTime;
    const delta = curTime - prevTime;
    lastVideoTime = curTime;

    // Rewind / manual seek guard (allows up to 2.0x speed safely!)
    if (vid.seeking || delta < 0 || delta > 8) return;

    const now = Math.floor(curTime);
    for (const m of activeMarkers) {
      if (m.timeSec <= 5) continue; // Skip 00:00 intro marker
      const key = `${currentTimelineId}:${m.timeSec}:${m.subtopic}`;
      const crossed = prevTime < m.timeSec && curTime >= m.timeSec;
      const inWindow = now >= m.timeSec && now <= m.timeSec + 6;
      if (!triggeredKeys.has(key) && (crossed || inWindow)) {
        triggeredKeys.add(key);
        void resolveAndLaunchQuiz(m.subtopic, vid, 5, true);
        break;
      }
    }
  }, 1000);
})();
