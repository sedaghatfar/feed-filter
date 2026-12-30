(async () => {
  const {
    enabledKey, siteSettingsKey, pauseSettingsKey, activeHoursKey, getSiteKey, getSiteSettings, getRedditBlockReason,
    getPauseSettings, getPauseMs, isActive
  } = FeedFilterSettings;
  const site = getSiteKey(window.location.hostname);
  if (!site) {
    return;
  }

  const stored = await chrome.storage.local.get([enabledKey, siteSettingsKey, pauseSettingsKey, activeHoursKey]);
  if (!isActive(stored)) {
    return;
  }

  const settings = getSiteSettings(site, stored[siteSettingsKey]?.[site]);
  if (settings.block) {
    window.location.replace(chrome.runtime.getURL("blocked.html"));
    return;
  }
  if (site === "reddit" && (settings.filters.blockFeeds || settings.blockedSubreddits.length)) {
    const checkRedditPage = () => {
      const reason = getRedditBlockReason(window.location.pathname, settings);
      if (reason) {
        window.location.replace(chrome.runtime.getURL(`blocked.html#${reason}`));
      }
      return Boolean(reason);
    };
    if (checkRedditPage()) {
      return;
    }
    window.navigation?.addEventListener("currententrychange", checkRedditPage);
    window.addEventListener("pageshow", checkRedditPage);
  }
  if (!settings.pause) {
    return;
  }

  const VISIT_MESSAGE = "feed-filter-record-visit";
  const OPEN_OPTIONS_MESSAGE = "feed-filter-open-options";
  const STYLE_ID = "feed-filter-site-pause-style";
  const OVERLAY_ID = "feed-filter-site-pause-overlay";
  let countdownIntervalId = null;
  let pauseStarted = false;
  let responseTimeoutId = null;

  function getCountdownLabel(millisecondsRemaining) {
    const seconds = Math.max(1, Math.ceil(millisecondsRemaining / 1_000));
    return `Waiting ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      html.feed-filter-site-paused {
        background: #f4f1ea !important;
      }

      html.feed-filter-site-paused body {
        opacity: 0 !important;
        pointer-events: none !important;
      }

      html.feed-filter-site-paused .feed-filter-content-block-overlay {
        display: none !important;
      }

      #${OVERLAY_ID} {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        display: flex;
        align-items: center;
        justify-content: center;
        background:
          radial-gradient(circle at top, rgba(198, 164, 120, 0.18), transparent 42%),
          linear-gradient(180deg, #f7f4ee 0%, #eee5d7 100%);
        color: #2a241d;
        font-family: Georgia, "Times New Roman", serif;
        letter-spacing: 0.02em;
        text-align: center;
      }

      #${OVERLAY_ID}[hidden] {
        display: none !important;
      }

      #${OVERLAY_ID} .feed-filter-site-pause-card {
        padding: 24px 28px;
        border: 1px solid rgba(89, 68, 46, 0.18);
        border-radius: 16px;
        background: rgba(255, 251, 245, 0.88);
        box-shadow: 0 24px 60px rgba(61, 48, 34, 0.14);
      }

      #${OVERLAY_ID} .feed-filter-site-pause-label {
        display: block;
        margin-bottom: 8px;
        font-size: 14px;
        text-transform: uppercase;
      }

      #${OVERLAY_ID} .feed-filter-site-pause-domain {
        display: block;
        font-size: 28px;
      }

      #${OVERLAY_ID} .feed-filter-site-pause-count {
        display: block;
        margin-top: 12px;
        font-family: system-ui, sans-serif;
        font-size: 14px;
        line-height: 1.45;
      }

      #${OVERLAY_ID} .feed-filter-site-pause-setup {
        margin-top: 18px;
        padding: 10px 16px;
        border: 0;
        border-radius: 999px;
        background: #2a241d;
        color: #fff;
        cursor: pointer;
        font: inherit;
      }
    `;

    (document.head || document.documentElement).appendChild(style);
  }

  function buildOverlay() {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay) {
      return overlay;
    }

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Feed Filter pause");

    const card = document.createElement("div");
    card.className = "feed-filter-site-pause-card";

    const label = document.createElement("span");
    label.className = "feed-filter-site-pause-label";
    label.textContent = "Preparing your pause";

    const domain = document.createElement("span");
    domain.className = "feed-filter-site-pause-domain";
    domain.textContent = window.location.hostname;

    const count = document.createElement("span");
    count.className = "feed-filter-site-pause-count";
    count.textContent = "Recording today's visit count…";

    const setupButton = document.createElement("button");
    setupButton.className = "feed-filter-site-pause-setup";
    setupButton.type = "button";
    setupButton.hidden = true;
    setupButton.textContent = "Open settings";
    setupButton.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: OPEN_OPTIONS_MESSAGE });
    });

    card.append(label, domain, count, setupButton);
    overlay.appendChild(card);

    return overlay;
  }

  function attachOverlay() {
    const overlay = buildOverlay();
    if (document.documentElement && !overlay.isConnected) {
      document.documentElement.appendChild(overlay);
    }
    return overlay;
  }

  function releasePage() {
    if (countdownIntervalId !== null) {
      window.clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }

    document.documentElement.classList.remove("feed-filter-site-paused");

    const overlay = document.getElementById(OVERLAY_ID);
    if (overlay) {
      overlay.remove();
    }

    const style = document.getElementById(STYLE_ID);
    if (style) {
      style.remove();
    }
  }

  function updateOverlay({ totalVisits, siteVisits, trackingDisabled }) {
    const overlay = attachOverlay();
    const count = overlay.querySelector(".feed-filter-site-pause-count");
    const setupButton = overlay.querySelector(".feed-filter-site-pause-setup");

    if (setupButton) {
      setupButton.hidden = !trackingDisabled;
    }

    if (count) {
      count.textContent = trackingDisabled
        ? "Daily visit counts are off."
        : `Visit ${siteVisits} to this site today · ${totalVisits} selected-site visits today`;
    }
  }

  function beginPause({ pauseMs, totalVisits, siteVisits, trackingDisabled = false }) {
    updateOverlay({ totalVisits, siteVisits, trackingDisabled });

    const deadline = Date.now() + pauseMs;
    const renderCountdown = () => {
      const overlay = attachOverlay();
      const label = overlay.querySelector(".feed-filter-site-pause-label");
      if (label) {
        label.textContent = getCountdownLabel(deadline - Date.now());
      }
    };

    renderCountdown();
    countdownIntervalId = window.setInterval(renderCountdown, 100);
    window.setTimeout(releasePage, pauseMs);
  }

  function startPauseOnce(response) {
    if (pauseStarted) {
      return;
    }

    pauseStarted = true;
    if (responseTimeoutId !== null) {
      window.clearTimeout(responseTimeoutId);
      responseTimeoutId = null;
    }
    if (response.skip) {
      releasePage();
      return;
    }
    beginPause(response);
  }

  injectStyle();
  document.documentElement.classList.add("feed-filter-site-paused");
  attachOverlay();

  const pauseSettings = getPauseSettings(stored[pauseSettingsKey]);
  const fallback = { pauseMs: getPauseMs(site, settings, pauseSettings), totalVisits: "–", siteVisits: "–" };

  responseTimeoutId = window.setTimeout(() => {
    startPauseOnce(fallback);
  }, 1_000);

  chrome.runtime.sendMessage(
    { type: VISIT_MESSAGE, site },
    (response) => {
      if (chrome.runtime.lastError || !response || response.error) {
        startPauseOnce(fallback);
        return;
      }

      startPauseOnce(response);
    }
  );
})();
