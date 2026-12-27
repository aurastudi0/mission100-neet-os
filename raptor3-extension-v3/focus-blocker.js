(() => {
  if (!window.location.hostname.toLowerCase().includes("youtube.com")) return;

  const STYLE_ID = "m100-yt-focus-blocker-style";
  const BANNER_ID = "m100-yt-home-focus-banner";
  const APP_SVG_URL = chrome.runtime.getURL("icons/icon.svg");

  let focusEnabled = true;

  const FOCUS_CSS = `
    /* ===== GLOBAL YOUTUBE DISTRACTION BLOCKER (Mission 100 Focus Mode) ===== */
    html[data-m100-yt-focus="on"] ytd-reel-shelf-renderer,
    html[data-m100-yt-focus="on"] ytd-rich-shelf-renderer[is-shorts],
    html[data-m100-yt-focus="on"] grid-shelf-view-model,
    html[data-m100-yt-focus="on"] ytd-mini-guide-renderer,
    html[data-m100-yt-focus="on"] ytd-guide-renderer,
    html[data-m100-yt-focus="on"] tp-yt-app-drawer#guide,
    html[data-m100-yt-focus="on"] #guide-button,
    html[data-m100-yt-focus="on"] ytd-notification-topbar-button-renderer,
    html[data-m100-yt-focus="on"] ytd-ad-slot-renderer,
    html[data-m100-yt-focus="on"] ytd-promoted-sparkles-web-renderer,
    html[data-m100-yt-focus="on"] ytd-banner-promo-renderer,
    html[data-m100-yt-focus="on"] .ytp-endscreen-content,
    html[data-m100-yt-focus="on"] .ytp-ce-element,
    html[data-m100-yt-focus="on"] .ytp-videowall-still,
    html[data-m100-yt-focus="on"] .ytp-suggestion-set,
    html[data-m100-yt-focus="on"] .ytp-pause-overlay {
      display: none !important;
    }

    html[data-m100-yt-focus="on"] ytd-app {
      --app-drawer-width: 0px !important;
    }
    html[data-m100-yt-focus="on"] #page-manager.ytd-app {
      margin-left: 0 !important;
    }

    /* ===== 1. HOMEPAGE & NON-SEARCH FEEDS: HIDE ALL CONTENT, KEEP SEARCH BAR ONLY ===== */
    html[data-m100-yt-focus="on"][data-m100-yt-page="home"] ytd-browse,
    html[data-m100-yt-focus="on"][data-m100-yt-page="home"] ytd-two-column-browse-results-renderer,
    html[data-m100-yt-focus="on"][data-m100-yt-page="home"] ytd-rich-grid-renderer,
    html[data-m100-yt-focus="on"][data-m100-yt-page="home"] #chips-wrapper {
      display: none !important;
    }

    /* ===== 2. SHORTS PAGE: BLOCK COMPLETELY ===== */
    html[data-m100-yt-focus="on"][data-m100-yt-page="shorts"] ytd-shorts,
    html[data-m100-yt-focus="on"][data-m100-yt-page="shorts"] #shorts-container {
      display: none !important;
    }

    /* ===== 3. SEARCH RESULTS PAGE: SHOW ONLY SEARCHED CONTENT (HIDE SHORTS & FOR-YOU SHELVES) ===== */
    html[data-m100-yt-focus="on"][data-m100-yt-page="search"] ytd-search #secondary,
    html[data-m100-yt-focus="on"][data-m100-yt-page="search"] ytd-shelf-renderer,
    html[data-m100-yt-focus="on"][data-m100-yt-page="search"] ytd-horizontal-card-list-renderer {
      display: none !important;
    }

    /* ===== 4. WATCH PAGE (PLAYING ONE-SHOT / LECTURE): HIDE ALL OTHER YOUTUBE CONTENT ===== */
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #secondary,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #secondary-inner,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #related,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-watch-next-secondary-results-renderer,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #comments,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-comments,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #chat-container,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-live-chat-frame,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #merch-shelf,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-merch-shelf-renderer,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #bottom-row,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #actions,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] #owner #subscribe-button,
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-engagement-panel-section-list-renderer {
      display: none !important;
    }

    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-watch-flexy #columns {
      justify-content: center !important;
      max-width: 1200px !important;
      margin: 0 auto !important;
    }
    html[data-m100-yt-focus="on"][data-m100-yt-page="watch"] ytd-watch-flexy #primary {
      max-width: 1120px !important;
      width: 100% !important;
      margin: 0 auto !important;
      padding-right: 0 !important;
    }
  `;

  function detectPageType() {
    const path = window.location.pathname.toLowerCase();
    if (path === "/" || path === "" || path.startsWith("/feed/explore") || path.startsWith("/feed/subscriptions")) {
      return "home";
    }
    if (path.startsWith("/results")) return "search";
    if (path.startsWith("/watch")) return "watch";
    if (path.startsWith("/shorts")) return "shorts";
    return "other";
  }

  function ensureStyleInjected() {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = FOCUS_CSS;
      (document.head || document.documentElement).appendChild(style);
    }
  }

  function syncBanner(pageType) {
    const existing = document.getElementById(BANNER_ID);
    const shouldShow = focusEnabled && (pageType === "home" || pageType === "shorts");

    if (!shouldShow) {
      if (existing) existing.remove();
      return;
    }
    if (!document.body) return;

    const isShorts = pageType === "shorts";
    if (existing && existing.getAttribute("data-mode") === pageType) return;
    if (existing) existing.remove();

    const box = document.createElement("div");
    box.id = BANNER_ID;
    box.setAttribute("data-mode", pageType);
    Object.assign(box.style, {
      position: "fixed",
      top: "92px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "999",
      width: "min(520px, calc(100vw - 32px))",
      background: "#FAF9F6",
      color: "#18181B",
      border: "1px solid #E6E4DC",
      borderRadius: "22px",
      padding: "28px 24px",
      textAlign: "center",
      boxShadow: "0 18px 45px rgba(0,0,0,0.12)",
      fontFamily: "Inter, system-ui, sans-serif",
    });

    box.innerHTML = `
      <img src="${APP_SVG_URL}" alt="Mission 100" style="width:52px;height:52px;border-radius:14px;margin:0 auto 12px auto;display:block;" />
      <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#CC1D24;margin-bottom:6px;">
        ${isShorts ? "SHORTS BLOCKED · MISSION 100 FOCUS" : "MISSION 100 · STUDY FOCUS MODE ACTIVE"}
      </div>
      <div style="font-size:18px;font-weight:700;color:#18181B;margin-bottom:8px;">
        ${isShorts ? "YouTube Shorts is blocked during study." : "All Unnecessary YouTube Content Hidden"}
      </div>
      <div style="font-size:13px;color:#5A5D54;line-height:1.5;margin-bottom:16px;">
        ${
          isShorts
            ? "Use the search bar above to find your NEET One-Shot or Lecture video."
            : "Search your One-Shot or Lecture in the top search bar. Once your video plays, all sidebars, comments, Shorts & suggestions stay hidden."
        }
      </div>
      <button id="m100-focus-search-btn" type="button" style="background:#4A5D23;color:#FFFFFF;border:none;padding:9px 18px;border-radius:99px;font-size:12px;font-weight:700;cursor:pointer;">
        Focus Search Bar ↑
      </button>
    `;

    document.body.appendChild(box);
    const btn = box.querySelector("#m100-focus-search-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        if (isShorts) {
          window.location.href = "https://www.youtube.com/";
          return;
        }
        const searchInput = document.querySelector('input[name="search_query"], input#search');
        if (searchInput && typeof searchInput.focus === "function") {
          searchInput.focus();
        }
      });
    }
  }

  function applyFocusState() {
    ensureStyleInjected();
    const pageType = detectPageType();
    document.documentElement.setAttribute("data-m100-yt-focus", focusEnabled ? "on" : "off");
    document.documentElement.setAttribute("data-m100-yt-page", pageType);
    syncBanner(pageType);
  }

  // Apply immediately at document_start (default ON = zero distraction flash!)
  applyFocusState();

  // Read saved preference from chrome.storage.local (defaults to true)
  try {
    chrome.storage.local.get(["ytFocusBlocker"], (res) => {
      if (res && typeof res.ytFocusBlocker === "boolean") {
        focusEnabled = res.ytFocusBlocker;
      } else {
        focusEnabled = true;
      }
      applyFocusState();
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes.ytFocusBlocker) return;
      focusEnabled = Boolean(changes.ytFocusBlocker.newValue);
      applyFocusState();
    });
  } catch {
    // Fallback to default ON
  }

  // Re-apply cleanly on DOM ready & YouTube SPA route changes
  document.addEventListener("DOMContentLoaded", applyFocusState);
  window.addEventListener("yt-navigate-finish", applyFocusState);
  window.addEventListener("popstate", applyFocusState);

  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      applyFocusState();
    } else if (focusEnabled && !document.getElementById(BANNER_ID)) {
      const p = detectPageType();
      if (p === "home" || p === "shorts") syncBanner(p);
    }
  }, 600);
})();
