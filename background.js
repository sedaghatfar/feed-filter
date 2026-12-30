importScripts("settings.js", "youtube-thumbnail-url.js");

const VISIT_MESSAGE = "feed-filter-record-visit";
const CLEAR_VISITS_MESSAGE = "feed-filter-clear-visits";
const OPEN_OPTIONS_MESSAGE = "feed-filter-open-options";
const CLASSIFY_THUMBNAIL_MESSAGE = "feed-filter-classify-thumbnail";
const {
  enabledKey, siteSettingsKey, pauseSettingsKey, activeHoursKey, sites, getSiteSettings, getPauseSettings,
  getPauseMs, isActive
} = FeedFilterSettings;
const CONSENT_KEY = "usageConsent";
const DAILY_VISITS_KEY = "dailyVisits";

let visitQueue = Promise.resolve();
let thumbnailDocumentPromise;

async function ensureThumbnailDocument() {
  if (thumbnailDocumentPromise) {
    return thumbnailDocumentPromise;
  }
  const page = "thumbnail-classifier.html";
  const url = chrome.runtime.getURL(page);
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (!contexts.length) {
    thumbnailDocumentPromise ??= chrome.offscreen.createDocument({
      url: page,
      reasons: ["BLOBS"],
      justification: "Decode public YouTube thumbnail images for on-device classification."
    }).finally(() => {
      thumbnailDocumentPromise = null;
    });
    await thumbnailDocumentPromise;
  }
}

async function classifyThumbnail(thumbnailUrl) {
  const url = normalizeYouTubeThumbnailUrl(thumbnailUrl);
  const { blurThumbnails } = await FeedFilterSettings.getEnabledFilters("youtube");
  if (!url || !blurThumbnails) {
    return { error: true };
  }

  await ensureThumbnailDocument();
  return chrome.runtime.sendMessage({ type: "feed-filter-score-thumbnail", url });
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function recordVisit(site) {
  if (!sites.has(site)) {
    return { error: true };
  }

  const stored = await chrome.storage.local.get([
    enabledKey, CONSENT_KEY, siteSettingsKey, pauseSettingsKey, activeHoursKey
  ]);
  const settings = getSiteSettings(site, stored[siteSettingsKey]?.[site]);
  if (!isActive(stored) || settings.block || !settings.pause) {
    return { skip: true };
  }

  const pauseSettings = getPauseSettings(stored[pauseSettingsKey]);
  if (stored[CONSENT_KEY] !== true) {
    return {
      trackingDisabled: true,
      pauseMs: getPauseMs(site, settings, pauseSettings)
    };
  }

  const today = getLocalDateKey();
  const { dailyVisits } = await chrome.storage.local.get(DAILY_VISITS_KEY);
  const current =
    dailyVisits && dailyVisits.date === today ? dailyVisits : { date: today, total: 0, bySite: {} };

  const bySite = { ...current.bySite };
  const siteVisitNumber = (bySite[site] || 0) + 1;
  bySite[site] = siteVisitNumber;

  const nextState = {
    date: today,
    total: (current.total || 0) + 1,
    bySite
  };

  await chrome.storage.local.set({ [DAILY_VISITS_KEY]: nextState });

  return {
    pauseMs: getPauseMs(site, settings, pauseSettings, siteVisitNumber - 1),
    totalVisits: nextState.total,
    siteVisits: siteVisitNumber
  };
}

function openOptionsPage() {
  return chrome.runtime.openOptionsPage();
}

function reportOptionsError(error) {
  console.error("Feed Filter could not open its settings.", error);
}

chrome.action.onClicked.addListener(() => {
  openOptionsPage().catch(reportOptionsError);
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(enabledKey).then((stored) => {
    if (stored[enabledKey] !== true) {
      return openOptionsPage();
    }
  }).catch(reportOptionsError);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || sender.id !== chrome.runtime.id) {
    return;
  }

  if (message.type === CLASSIFY_THUMBNAIL_MESSAGE && sender.tab &&
      ["https://www.youtube.com", "https://youtube.com"].includes(sender.origin)) {
    classifyThumbnail(message.url).then(sendResponse, () => sendResponse({ error: true }));
    return true;
  }

  if (message.type === OPEN_OPTIONS_MESSAGE) {
    openOptionsPage()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        reportOptionsError(error);
        sendResponse({ error: true });
      });
    return true;
  }

  const clearing = message.type === CLEAR_VISITS_MESSAGE;
  if (!clearing && (message.type !== VISIT_MESSAGE || typeof message.site !== "string")) {
    return;
  }

  visitQueue = visitQueue
    .then(async () => {
      if (clearing) {
        await chrome.storage.local.remove(DAILY_VISITS_KEY);
        return { ok: true };
      }
      return recordVisit(message.site);
    })
    .then(sendResponse)
    .catch((error) => {
      console.error("Feed Filter could not update visit counts.", error);
      sendResponse({ error: true });
    });

  return true;
});
