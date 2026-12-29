// Several content script groups can load these settings in the same document.
globalThis.FeedFilterSettings ??= (() => {
  const enabledKey = "feedFilterEnabled";
  const siteSettingsKey = "siteSettings";
  const pauseSettingsKey = "pauseSettings";
  const maxStartingDelaySeconds = 180;
  const maxDelaySeconds = 26;
  const defaultIncrementSeconds = 3;
  const sites = new Map([
    ["reddit", {
      name: "Reddit", host: "reddit.com", seconds: 4,
      filters: {
        blockFeeds: "Block Reddit feeds",
        fanart: "Hide fan art posts", cosplay: "Hide cosplay posts", images: "Hide images until clicked"
      },
      filtersOffByDefault: ["blockFeeds"]
    }],
    ["instagram", {
      name: "Instagram", host: "instagram.com", seconds: 3,
      filters: { reels: "Block the Reels feed" }
    }],
    ["facebook", {
      name: "Facebook", host: "facebook.com", seconds: 3,
      filters: { reels: "Hide Reels" }
    }],
    ["tiktok", { name: "TikTok", host: "tiktok.com", seconds: 3, filters: {} }],
    ["x", {
      name: "X", host: "x.com", seconds: 3,
      filters: { images: "Hide images until clicked" }
    }],
    ["youtube", {
      name: "YouTube", host: "youtube.com", seconds: 3, pauseByDefault: false,
      filters: {
        blockShorts: "Block Shorts pages",
        hideShorts: "Hide Shorts links and shelves",
        blurThumbnails: "Blur thumbnails with revealing clothing"
      },
      filtersOffByDefault: ["blurThumbnails"]
    }]
  ]);

  function getSiteKey(hostname) {
    for (const [key, { host }] of sites) {
      if (hostname === host || hostname.endsWith(`.${host}`)) {
        return key;
      }
    }
  }

  function normalizeSubreddit(entry) {
    if (typeof entry !== "string") {
      return null;
    }

    const match = /^(?:(?:https?:\/\/)?(?:[\w-]+\.)*reddit\.com\/|\/)?r\/(\w+)(?:[/?#].*)?$/i.exec(entry);
    const name = match?.[1] ?? entry;
    return /^\w+$/.test(name) ? name.toLowerCase() : null;
  }

  function getSubredditList(entries) {
    return Array.isArray(entries) ? [...new Set(entries.map(normalizeSubreddit).filter(Boolean))] : [];
  }

  function getRedditBlockReason(pathname, { filters, allowedSubreddits, blockedSubreddits }) {
    const parts = pathname.split("/").filter(Boolean).map((part) => {
      try {
        return decodeURIComponent(part).toLowerCase();
      } catch {
        return part.toLowerCase();
      }
    });
    const [section, name, page, id] = parts;
    const subreddits = section === "r" && name ? name.split("+") : [];

    if (subreddits.some((subreddit) => blockedSubreddits.includes(subreddit))) {
      return "reddit-community";
    }
    if (!filters.blockFeeds) {
      return null;
    }

    const customFeed = (["user", "u"].includes(section) && page === "m") || (section === "me" && name === "m");
    const mainFeed = ["home", "best", "hot", "new", "top", "rising", "controversial", "popular", "all", "feed"];
    if (!section || mainFeed.includes(section) || customFeed) {
      return "reddit-feed";
    }
    const discussionOrShare = (page === "comments" || page === "s") && Boolean(id);
    if (!subreddits.length || discussionOrShare || ["search", "wiki", "about", "submit"].includes(page)) {
      return null;
    }

    const aggregateFeeds = ["all", "popular", "friends", "myrandom", "randnsfw", "random"];
    const allowed = subreddits.every((subreddit) =>
      !aggregateFeeds.includes(subreddit) && allowedSubreddits.includes(subreddit)
    );
    return allowed ? null : "reddit-feed";
  }

  function getSiteSettings(site, saved) {
    const defaults = sites.get(site);
    const mode = saved?.mode;
    const delay = saved?.delaySeconds;
    const legacyMode = ["off", "pause", "block", "filter"].includes(mode);
    const filtersByDefault = !legacyMode || mode === "pause" || mode === "filter";
    const filters = Object.fromEntries(
      Object.keys(defaults.filters).map((filter) => [
        filter,
        saved?.filters?.[filter] ?? (filtersByDefault && !defaults.filtersOffByDefault?.includes(filter))
      ])
    );

    return {
      pause: saved?.pause ?? (legacyMode ? mode === "pause" : defaults.pauseByDefault !== false),
      block: saved?.block ?? (mode === "block"),
      delaySeconds: Number.isInteger(delay) && delay >= 1 && delay <= maxStartingDelaySeconds ? delay : null,
      filters,
      ...(site === "reddit" && {
        allowedSubreddits: getSubredditList(saved?.allowedSubreddits),
        blockedSubreddits: getSubredditList(saved?.blockedSubreddits)
      })
    };
  }

  function getPauseSettings(saved) {
    const cap = saved?.maxDelaySeconds;
    const increment = saved?.incrementSeconds;
    return {
      maxDelaySeconds: Number.isInteger(cap) && cap >= 1 && cap <= maxDelaySeconds ? cap : maxDelaySeconds,
      incrementSeconds: Number.isSafeInteger(increment) && increment >= 0 ? increment : defaultIncrementSeconds
    };
  }

  function getPauseMs(site, settings, pauseSettings, previousVisits = 0) {
    const { seconds } = sites.get(site);
    const baseDelay = settings.delaySeconds ?? seconds;
    const delay = baseDelay + pauseSettings.incrementSeconds * previousVisits;
    return Math.min(delay, pauseSettings.maxDelaySeconds) * 1_000;
  }

  async function getEnabledFilters(site) {
    const stored = await chrome.storage.local.get([enabledKey, siteSettingsKey]);
    if (stored[enabledKey] !== true || !sites.has(site)) {
      return {};
    }

    const { block, filters } = getSiteSettings(site, stored[siteSettingsKey]?.[site]);
    return block ? {} : filters;
  }

  return {
    enabledKey, siteSettingsKey, pauseSettingsKey, maxStartingDelaySeconds, maxDelaySeconds,
    sites, getSiteKey, getSiteSettings, normalizeSubreddit, getRedditBlockReason,
    getPauseSettings, getPauseMs, getEnabledFilters
  };
})();
