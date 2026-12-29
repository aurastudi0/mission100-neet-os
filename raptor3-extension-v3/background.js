const API_BASE = "https://hi.helloaura.in";

const STUDY_KEYWORDS = [
  "neet", "yakeen", "physics wallah", "pw", "ncert",
  "organic chemistry", "inorganic chemistry", "physical chemistry",
  "botany", "zoology", "neet pyq", "neet dpp", "neet 2027", "neet 2026",
  "one shot", "oneshot", "class 11", "class 12",
  "kinematics", "thermodynamics", "electrostatics", "magnetism", "ray optics",
  "wave optics", "genetics", "plant physiology", "human physiology",
  "body fluids", "circulation", "breathing", "excretory", "neural",
  "goc", "iupac", "hydrocarbon", "isomerism", "aldehydes", "biomolecules",
  "mr sir", "pankaj sir", "amit mahajan", "tarun sir", "samapti", "alakh",
  "stream.testuk.org", "vedstudy"
];

const NON_STUDY_KEYWORDS = [
  "official video", "official music", "lyrical", "full song", "audio song",
  "jukebox", "lofi", "lo-fi", "chill beats", "remix", "mashup", "status video",
  "trailer", "teaser", "standup", "comedy", "vlog", "prank", "gaming",
  "bgmi", "valorant", "podcast", "shorts", "arijit", "shreya ghoshal",
  "coke studio", "dewana", "fuad", "bollywood song", "bengali song", "rabindra sangeet"
];

const OTHER_STUDY_EXCLUSIONS = [
  "coding", "programming", "javascript", "typescript", "python", "react",
  "next.js", "nextjs", "html", "css", "tailwind", "node.js", "sql", "supabase",
  "web development", "full stack", "dsa", "leetcode", "git", "github",
  "english grammar", "spoken english", "upsc", "ssc", "banking", "ca foundation",
  "stock market", "trading", "excel", "tally", "photoshop", "video editing",
  "motivation", "strategy", "timetable", "study vlog", "day in my life"
];

// In-memory caches (45-min TTL for signed B2 diagram URLs, session cache for AI topic matches)
const signedImageCache = new Map();
const topicMatchCache = new Map();

function classifyTab(url, title) {
  const u = (url || "").toLowerCase();
  const t = (title || "").toLowerCase();

  if (u.includes("stream.testuk.org")) {
    return { isStudy: true, platform: "vedstudy", reason: "Vedstudy Lecture Platform" };
  }
  if (!u.includes("youtube.com/watch")) {
    return { isStudy: false, platform: "other", reason: "Not a watch page" };
  }

  for (const kw of OTHER_STUDY_EXCLUSIONS) {
    if (t.includes(kw)) {
      return { isStudy: false, platform: "youtube", reason: "Other Study Content (Not Interrupted)" };
    }
  }

  let studyScore = 0;
  let songScore = 0;
  for (const kw of STUDY_KEYWORDS) {
    if (t.includes(kw)) studyScore += 2;
  }
  for (const kw of NON_STUDY_KEYWORDS) {
    if (t.includes(kw)) songScore += 3;
  }

  if (studyScore >= 2 && studyScore >= songScore) {
    return { isStudy: true, platform: "youtube", reason: "NEET Study Lecture Detected" };
  }
  if (songScore > 0) {
    return { isStudy: false, platform: "youtube", reason: "Song / Entertainment Ignored" };
  }
  return { isStudy: false, platform: "youtube", reason: "General YouTube Tab" };
}

async function getSyncKey() {
  const res = await chrome.storage.local.get(["raptorSyncKey"]);
  return (res.raptorSyncKey || "").trim();
}

async function getSettings() {
  const res = await chrome.storage.local.get([
    "youtubeAutoGate",
    "mutedVideoIds",
    "ytFocusBlocker",
    "floatingButtonHidden",
  ]);
  return {
    youtubeAutoGate: res.youtubeAutoGate !== false,
    ytFocusBlocker: res.ytFocusBlocker !== false,
    floatingButtonHidden: Boolean(res.floatingButtonHidden),
    mutedVideoIds: Array.isArray(res.mutedVideoIds) ? res.mutedVideoIds : [],
  };
}

async function evaluateMultiTabPriority() {
  const tabs = await chrome.tabs.query({});
  const studyTabs = [];
  const songTabs = [];

  for (const tab of tabs) {
    if (!tab.url) continue;
    const verdict = classifyTab(tab.url, tab.title || "");
    if (verdict.isStudy) {
      studyTabs.push({ id: tab.id, title: tab.title || "", url: tab.url, active: tab.active });
    } else if (tab.url.includes("youtube.com/watch")) {
      songTabs.push({ id: tab.id, title: tab.title || "", url: tab.url });
    }
  }

  const chosenStudyTab =
    studyTabs.find((t) => t.active) || studyTabs[0] || null;

  const state = {
    mode: chosenStudyTab ? "STUDY_ACTIVE" : songTabs.length > 0 ? "SONG_IGNORED" : "IDLE",
    activeStudyTab: chosenStudyTab,
    ignoredSongCount: songTabs.length,
    updatedAt: Date.now(),
  };

  await chrome.storage.local.set({ mission100TabState: state });
  return state;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "CLASSIFY_TAB") {
        const verdict = classifyTab(msg.url, msg.title);
        const multiTab = await evaluateMultiTabPriority();
        const settings = await getSettings();
        sendResponse({ ok: true, verdict, multiTab, settings });
        return;
      }

      if (msg.type === "GET_SETTINGS") {
        const settings = await getSettings();
        sendResponse({ ok: true, settings });
        return;
      }

      if (msg.type === "SET_YOUTUBE_GATE_MODE") {
        const enabled = Boolean(msg.enabled);
        await chrome.storage.local.set({ youtubeAutoGate: enabled });
        sendResponse({ ok: true, youtubeAutoGate: enabled });
        return;
      }

      if (msg.type === "SET_FLOATING_BUTTON_HIDDEN") {
        const hidden = Boolean(msg.hidden);
        await chrome.storage.local.set({ floatingButtonHidden: hidden });
        sendResponse({ ok: true, floatingButtonHidden: hidden });
        return;
      }

      if (msg.type === "OPEN_STUDY_PANEL_ON_ACTIVE_TAB") {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (activeTab && activeTab.id) {
          try {
            await chrome.tabs.sendMessage(activeTab.id, { type: "M100_OPEN_PANEL" });
            sendResponse({ ok: true });
            return;
          } catch {
            // Fall through to find any study tab
          }
        }
        const multiTab = await evaluateMultiTabPriority();
        if (multiTab.activeStudyTab && multiTab.activeStudyTab.id) {
          try {
            await chrome.tabs.update(multiTab.activeStudyTab.id, { active: true });
            await chrome.tabs.sendMessage(multiTab.activeStudyTab.id, { type: "M100_OPEN_PANEL" });
            sendResponse({ ok: true });
            return;
          } catch {
            sendResponse({ ok: false, error: "Reload the lecture tab once to activate panel." });
            return;
          }
        }
        sendResponse({ ok: false, error: "Open a YouTube or Vedstudy lecture tab first." });
        return;
      }

      if (msg.type === "MUTE_VIDEO_ID") {
        const vidId = String(msg.timelineId || "").trim();
        const settings = await getSettings();
        const nextMuted = vidId
          ? Array.from(new Set([...settings.mutedVideoIds, vidId])).slice(-100)
          : settings.mutedVideoIds;
        await chrome.storage.local.set({ mutedVideoIds: nextMuted });
        sendResponse({ ok: true, mutedVideoIds: nextMuted });
        return;
      }

      if (msg.type === "GET_QBANK_IMAGE_URL") {
        const rawKey = String(msg.imageKey || "").trim();
        if (!rawKey) {
          sendResponse({ ok: false, error: "Missing imageKey" });
          return;
        }
        if (/^https?:\/\//i.test(rawKey) || rawKey.startsWith("data:image/")) {
          sendResponse({ ok: true, signedUrl: rawKey });
          return;
        }
        const cached = signedImageCache.get(rawKey);
        if (cached && cached.expiresAt > Date.now()) {
          sendResponse({ ok: true, signedUrl: cached.url });
          return;
        }
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(
          `${API_BASE}/api/qbank/image?key=${encodeURIComponent(rawKey)}&format=json`,
          { headers: { "X-Raptor-Key": key } }
        );
        const data = await res.json();
        if (res.ok && data && data.ok && data.signedUrl) {
          if (signedImageCache.size > 250) {
            const firstKey = signedImageCache.keys().next().value;
            if (firstKey) signedImageCache.delete(firstKey);
          }
          signedImageCache.set(rawKey, {
            url: data.signedUrl,
            expiresAt: Date.now() + 45 * 60 * 1000,
          });
          sendResponse({ ok: true, signedUrl: data.signedUrl });
          return;
        }
        sendResponse({ ok: false, error: (data && data.error) || "Image sign failed" });
        return;
      }

      if (msg.type === "RECORD_QUIZ_ATTEMPT") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const p = msg.payload || {};
        const res = await fetch(`${API_BASE}/api/qbank/attempt`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify({
            bankId: p.bankId || "",
            questionId: p.questionId || "",
            isCorrect: Boolean(p.isCorrect),
            solveTimeSec: Math.max(1, Math.round(Number(p.solveTimeSec) || 1)),
          }),
        });
        const data = await res.json();
        sendResponse(data);
        return;
      }

      if (msg.type === "MATCH_TOPIC_TO_QBANK") {
        const p = msg.payload || {};
        const cacheKey = `${p.bankId || ""}::${String(p.timestampLabel || "").trim().toLowerCase()}`;
        if (topicMatchCache.has(cacheKey)) {
          sendResponse(topicMatchCache.get(cacheKey));
          return;
        }
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(`${API_BASE}/api/quiz-match`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify({
            timestampLabel: p.timestampLabel || "",
            subject: p.subject || "",
            chapter: p.chapter || "",
            availableSubtopics: Array.isArray(p.availableSubtopics) ? p.availableSubtopics : [],
          }),
        });
        const data = await res.json();
        if (res.ok && data && data.ok) {
          if (topicMatchCache.size > 200) {
            const firstKey = topicMatchCache.keys().next().value;
            if (firstKey) topicMatchCache.delete(firstKey);
          }
          topicMatchCache.set(cacheKey, data);
        }
        sendResponse(data);
        return;
      }

      if (msg.type === "GET_TIMELINE_AND_BANK") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const storedLinks = await chrome.storage.local.get(["linkedBanksByTimeline"]);
        const linkMap = storedLinks.linkedBanksByTimeline || {};
        const chosenBankId =
          typeof msg.bankId === "string"
            ? msg.bankId
            : (msg.timelineId && linkMap[msg.timelineId]) || "";
        if (typeof msg.bankId === "string" && msg.timelineId) {
          if (msg.bankId) linkMap[msg.timelineId] = msg.bankId;
          else delete linkMap[msg.timelineId];
          await chrome.storage.local.set({ linkedBanksByTimeline: linkMap });
        }
        const qs = new URLSearchParams({
          id: msg.timelineId || "",
          title: msg.videoTitle || "",
        });
        if (chosenBankId) qs.set("bankId", chosenBankId);
        const res = await fetch(`${API_BASE}/api/lecture-timeline?${qs.toString()}`, {
          headers: { "X-Raptor-Key": key },
        });
        const data = await res.json();
        await chrome.storage.local.set({
          mission100LastTimeline: {
            timelineId: msg.timelineId,
            markersCount: data?.timeline?.markers?.length || 0,
            bankQuestionsCount: data?.matchingBank?.questions?.length || 0,
            chapter: data?.matchingBank?.chapter || "",
            updatedAt: Date.now(),
          },
        });
        sendResponse(data);
        return;
      }

      if (msg.type === "ANALYZE_LIVE_AUDIO") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(`${API_BASE}/api/auto-timeline`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify(msg.payload || {}),
        });
        const data = await res.json();
        sendResponse(data);
        return;
      }

      if (msg.type === "AI_RENAME_TIMELINE") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(`${API_BASE}/api/lecture-timeline/rename-ai`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify(msg.payload || {}),
        });
        const data = await res.json();
        sendResponse(data);
        return;
      }

      if (msg.type === "SAVE_PERMANENT_TIMELINE") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(`${API_BASE}/api/lecture-timeline`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify(msg.payload),
        });
        const data = await res.json();
        if (data?.ok) {
          await chrome.storage.local.set({
            mission100LastTimeline: {
              timelineId: msg.payload?.timelineId,
              markersCount: data?.timeline?.markers?.length || 0,
              updatedAt: Date.now(),
            },
          });
        }
        sendResponse(data);
        return;
      }

      if (msg.type === "SYNC_STUDY_PROGRESS") {
        const p = msg.payload || {};
        const verdict = classifyTab(p.videoUrl || "", p.title || "");
        if (!verdict.isStudy) {
          sendResponse({ ok: true, skippedNonStudy: true });
          return;
        }
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const res = await fetch(`${API_BASE}/api/raptor-telemetry`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Raptor-Key": key,
          },
          body: JSON.stringify({
            source: "extension",
            activeVideoTitle: p.title || "",
            activeChapter: p.chapter || p.title || "",
            activeSession: {
              title: p.title || "",
              mode: "online",
              videoUrl: p.videoUrl || "",
              videoId: p.videoId || "",
              thumbnailUrl: p.thumbnailUrl || "",
              thumbnailBase64: p.thumbnailBase64 || "",
              currentSec: Math.max(0, Math.round(Number(p.currentSec) || 0)),
              durationSec: Math.max(0, Math.round(Number(p.durationSec) || 0)),
              progressPct: Math.min(100, Math.max(0, Math.round(Number(p.progressPct) || 0))),
              ended: Boolean(p.ended),
            },
          }),
        });
        const data = await res.json();
        sendResponse(data);
        return;
      }

      if (msg.type === "GET_POPUP_STATE") {
        const multiTab = await evaluateMultiTabPriority();
        const settings = await getSettings();
        const stored = await chrome.storage.local.get([
          "raptorSyncKey",
          "mission100LastTimeline",
        ]);
        sendResponse({
          ok: true,
          hasKey: Boolean(stored.raptorSyncKey),
          multiTab,
          settings,
          lastTimeline: stored.mission100LastTimeline || null,
        });
        return;
      }

      sendResponse({ ok: false, error: "Unknown message type" });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  })();
  return true;
});

chrome.tabs.onUpdated.addListener(() => {
  void evaluateMultiTabPriority();
});
chrome.tabs.onActivated.addListener(() => {
  void evaluateMultiTabPriority();
});
chrome.tabs.onRemoved.addListener(() => {
  void evaluateMultiTabPriority();
});
