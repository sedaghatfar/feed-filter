const {
  enabledKey, siteSettingsKey, pauseSettingsKey, maxStartingDelaySeconds, maxDelaySeconds,
  sites, getSiteSettings, normalizeSubreddit, getPauseSettings
} = FeedFilterSettings;
const CONSENT_KEY = "usageConsent";

const form = document.getElementById("settings-form");
const fieldset = document.getElementById("settings");
const enabled = document.getElementById("enabled");
const consent = document.getElementById("consent");
const maxDelay = document.getElementById("max-delay");
const increment = document.getElementById("delay-increment");
const clearButton = document.getElementById("clear");
const status = document.getElementById("status");
const siteRows = document.getElementById("sites");
const template = document.getElementById("site-row");
const subredditTemplate = document.getElementById("subreddit-fields");
const controls = new Map();

function updateSiteControls({ block, pause, delay, filterInputs, subredditInputs }) {
  pause.disabled = block.checked;
  delay.disabled = block.checked || !pause.checked;
  for (const input of filterInputs.values()) {
    input.disabled = block.checked;
  }
  for (const input of Object.values(subredditInputs)) {
    input.disabled = block.checked;
  }
}

function parseSubredditInput(input) {
  return input.value.split(/[\s,]+/).filter(Boolean);
}

for (const [site, { name, filters, seconds }] of sites) {
  const row = template.content.cloneNode(true);
  row.querySelector("h3").textContent = name;

  const block = row.querySelector(".site-block");
  const pause = row.querySelector(".site-pause");
  const delay = row.querySelector(".site-delay");
  block.setAttribute("aria-label", `Block ${name}`);
  pause.setAttribute("aria-label", `Pause ${name}`);
  delay.setAttribute("aria-label", `Starting delay for ${name} in seconds`);
  delay.max = maxStartingDelaySeconds;
  delay.placeholder = seconds;

  const filterGroup = row.querySelector(".site-filters");
  filterGroup.setAttribute("aria-label", `${name} feed filters`);
  const filterInputs = new Map();
  for (const [filter, description] of Object.entries(filters)) {
    const label = document.createElement("label");
    label.className = "checkbox-label";
    const input = document.createElement("input");
    input.type = "checkbox";
    label.append(input, description);
    filterGroup.appendChild(label);
    filterInputs.set(filter, input);
  }

  const subredditInputs = {};
  if (site === "reddit") {
    const fields = subredditTemplate.content.cloneNode(true);
    subredditInputs.allowedSubreddits = fields.querySelector(".allowed-subreddits");
    subredditInputs.blockedSubreddits = fields.querySelector(".blocked-subreddits");
    for (const input of Object.values(subredditInputs)) {
      input.addEventListener("input", () => {
        const invalid = parseSubredditInput(input).find((entry) => !normalizeSubreddit(entry));
        input.setCustomValidity(invalid ? `Enter a subreddit name or Reddit link for “${invalid}”.` : "");
      });
    }
    row.querySelector(".site-row").appendChild(fields);
  }

  const siteControls = { block, pause, delay, filterInputs, subredditInputs };
  block.addEventListener("change", () => updateSiteControls(siteControls));
  pause.addEventListener("change", () => updateSiteControls(siteControls));
  controls.set(site, siteControls);
  siteRows.appendChild(row);
}

maxDelay.max = maxDelaySeconds;

function showPauseSettings(pauseSettings) {
  maxDelay.value = pauseSettings.maxDelaySeconds;
  increment.value = pauseSettings.incrementSeconds;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get([enabledKey, CONSENT_KEY, siteSettingsKey, pauseSettingsKey]);
  enabled.checked = stored[enabledKey] === true;
  consent.checked = stored[CONSENT_KEY] === true;
  showPauseSettings(getPauseSettings(stored[pauseSettingsKey]));

  for (const [site, siteControls] of controls) {
    const { block, pause, delay, filterInputs, subredditInputs } = siteControls;
    const settings = getSiteSettings(site, stored[siteSettingsKey]?.[site]);
    block.checked = settings.block;
    pause.checked = settings.pause;
    delay.value = settings.delaySeconds ?? "";
    for (const [filter, input] of filterInputs) {
      input.checked = settings.filters[filter];
    }
    for (const [key, input] of Object.entries(subredditInputs)) {
      input.value = settings[key].join("\n");
    }
    updateSiteControls(siteControls);
  }
  fieldset.disabled = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  fieldset.disabled = true;
  status.textContent = "";
  const countsEnabled = enabled.checked && consent.checked;

  const siteSettings = {};
  for (const [site, { block, pause, delay, filterInputs, subredditInputs }] of controls) {
    const filters = Object.fromEntries(Array.from(filterInputs, ([filter, input]) => [filter, input.checked]));
    const subreddits = Object.fromEntries(Object.entries(subredditInputs).map(([key, input]) => [
      key, parseSubredditInput(input)
    ]));
    siteSettings[site] = getSiteSettings(site, {
      block: block.checked,
      pause: pause.checked,
      delaySeconds: delay.valueAsNumber,
      filters,
      ...subreddits
    });
  }
  const pauseSettings = getPauseSettings({
    maxDelaySeconds: maxDelay.valueAsNumber,
    incrementSeconds: increment.valueAsNumber
  });

  try {
    await chrome.storage.local.set({
      [enabledKey]: enabled.checked,
      [CONSENT_KEY]: countsEnabled,
      [siteSettingsKey]: siteSettings,
      [pauseSettingsKey]: pauseSettings
    });
    consent.checked = countsEnabled;
    showPauseSettings(pauseSettings);
    status.textContent = enabled.checked ? "Settings saved." : "Settings saved. Feed Filter is off.";
  } catch {
    status.textContent = "Settings could not be saved. Please try again.";
  } finally {
    fieldset.disabled = false;
  }
});

clearButton.addEventListener("click", async () => {
  clearButton.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "feed-filter-clear-visits" });
    if (!response?.ok) {
      throw new Error("Feed Filter could not clear visit counts.");
    }
    status.textContent = "Today's visit counts were cleared.";
  } catch {
    status.textContent = "Visit counts could not be cleared. Please try again.";
  } finally {
    clearButton.disabled = false;
  }
});

loadSettings().catch(() => {
  status.textContent = "Settings could not be loaded. Reload this page to try again.";
});
