const API_BASE = "https://hi.helloaura.in";

const STUDY_KEYWORDS = [
  "neet", "physics", "chemistry", "biology", "botany", "zoology",
  "organic", "inorganic", "physical chemistry", "ncert", "yakeen",
  "physics wallah", "pw", "lecture", "one shot", "oneshot", "class 11",
  "class 12", "pyq", "dpp", "kinematics", "thermodynamics", "electrostatics",
  "magnetism", "optics", "genetics", "cell", "plant", "human physiology",
  "goc", "iupac", "hydrocarbon", "isomerism", "aldehydes", "biomolecules",
  "mr sir", "pankaj sir", "amit mahajan", "tarun sir", "samapti", "alakh",
  "stream.testuk.org", "vedstudy"
];

const NON_STUDY_KEYWORDS = [
  "official video", "official music", "lyrical", "full song", "audio song",
  "jukebox", "lofi", "lo-fi", "chill beats", "remix", "mashup", "status video",
  "trailer", "teaser", "standup", "comedy", "vlog", "prank", "gaming",
  "bgmi", "valorant", "podcast", "shorts", "arijit", "shreya ghoshal",
  "coke studio", "bollywood song", "bengali song", "rabindra sangeet"
];

function classifyTab(url, title) {
  const u = (url || "").toLowerCase();
  const t = (title || "").toLowerCase();

  if (u.includes("stream.testuk.org")) {
    return { isStudy: true, reason: "Vedstudy Lecture Platform" };
  }
  if (!u.includes("youtube.com/watch")) {
    return { isStudy: false, reason: "Not a watch page" };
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
    return { isStudy: true, reason: "NEET Study Lecture Detected" };
  }
  if (songScore > 0) {
    return { isStudy: false, reason: "Song / Entertainment Ignored" };
  }
  return { isStudy: false, reason: "Non-Study YouTube Tab" };
}

async function getSyncKey() {
  const res = await chrome.storage.local.get(["raptorSyncKey"]);
  return (res.raptorSyncKey || "").trim();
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

  // Multi-tab rule: if ANY study tab is open, prioritize Study tab even if a song tab is also open!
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
        sendResponse({ ok: true, verdict, multiTab });
        return;
      }

      if (msg.type === "GET_TIMELINE_AND_BANK") {
        const key = await getSyncKey();
        if (!key) {
          sendResponse({ ok: false, error: "Set Sync Key in popup first" });
          return;
        }
        const qs = new URLSearchParams({
          id: msg.timelineId || "",
          title: msg.videoTitle || "",
        });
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

      if (msg.type === "GET_POPUP_STATE") {
        const multiTab = await evaluateMultiTabPriority();
        const stored = await chrome.storage.local.get([
          "raptorSyncKey",
          "mission100LastTimeline",
        ]);
        sendResponse({
          ok: true,
          hasKey: Boolean(stored.raptorSyncKey),
          multiTab,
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
