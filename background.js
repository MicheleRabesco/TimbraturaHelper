importScripts("shared.js");

const {
  TODAY_API_URL,
  DEFAULT_SETTINGS,
  computeExitStatus,
  formatBadge,
  formatTime,
  formatCountdown,
  getDateKey
} = self.WebStampShared;

const REFRESH_ALARM = "webstamp-refresh";
const READY_ALARM = "webstamp-ready";

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return Object.assign({}, DEFAULT_SETTINGS, stored);
}

async function setBadgeState(text, color, title) {
  await Promise.all([
    chrome.action.setBadgeText({ text: text || "" }),
    chrome.action.setBadgeBackgroundColor({ color: color || "#64748b" }),
    chrome.action.setTitle({ title: title || "WebSTAMP Countdown" })
  ]);
}

async function maybeNotifyReady(status, settings, now) {
  if (!settings.notifyOnReady || status.state !== "ready") return;
  const todayKey = getDateKey(now);
  const { lastNotifiedDate } = await chrome.storage.local.get("lastNotifiedDate");
  if (lastNotifiedDate === todayKey) return;

  await chrome.storage.local.set({ lastNotifiedDate: todayKey });
  chrome.notifications.create(`webstamp-ready-${todayKey}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "WebSTAMP: Puoi timbrare l'uscita!",
    message: `Ingresso: ${formatTime(status.firstEntrance, status.hasSeconds)} — Uscita consentita dalle ${formatTime(status.targetExit, status.hasSeconds)}.`,
    priority: 2
  });
}

async function updateBadgeFromStamps(stamps, settings) {
  const now = new Date();
  const status = computeExitStatus(stamps, settings, now);
  const badge = formatBadge(status);

  let title = "WebSTAMP Countdown";
  if (status.state === "no_stamps") {
    title = "WebSTAMP: Nessuna timbratura oggi";
  } else if (status.state === "exited") {
    title = `WebSTAMP: Uscita effettuata alle ${formatTime(status.lastExit, status.hasSeconds)}`;
  } else if (status.state === "ready") {
    title = `WebSTAMP: Puoi timbrare l'uscita (dalle ${formatTime(status.targetExit, status.hasSeconds)})`;
  } else if (status.state === "working") {
    title = `WebSTAMP: Uscita alle ${formatTime(status.targetExit, status.hasSeconds)} (mancano ${formatCountdown(status.remainingMs)})`;
  }

  await setBadgeState(badge.text, badge.color, title);

  // Schedule an exact one-shot alarm for the target exit time if still waiting
  await chrome.alarms.clear(READY_ALARM);
  if (status.state === "working" && status.targetExit) {
    const triggerAt = status.targetExit.getTime();
    if (triggerAt > Date.now()) {
      chrome.alarms.create(READY_ALARM, { when: triggerAt + 500 });
    }
  }

  await maybeNotifyReady(status, settings, now);
  return status;
}

async function refreshFromApi() {
  const settings = await getSettings();

  try {
    const response = await fetch(TODAY_API_URL, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: {
        Accept: "application/json"
      }
    });

    if (response.redirected && response.url.includes("/account/login")) {
      await chrome.storage.local.set({
        authRequired: true,
        stamps: [],
        fetchedAt: Date.now(),
        error: null
      });
      await setBadgeState("!", "#dc2626", "WebSTAMP: Effettua il login");
      return { authRequired: true, stamps: [] };
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        await chrome.storage.local.set({
          authRequired: true,
          stamps: [],
          fetchedAt: Date.now(),
          error: null
        });
        await setBadgeState("!", "#dc2626", "WebSTAMP: Effettua il login");
        return { authRequired: true, stamps: [] };
      }
      throw new Error(`HTTP ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      await chrome.storage.local.set({
        authRequired: true,
        stamps: [],
        fetchedAt: Date.now(),
        error: null
      });
      await setBadgeState("!", "#dc2626", "WebSTAMP: Effettua il login");
      return { authRequired: true, stamps: [] };
    }

    const stamps = await response.json();
    await chrome.storage.local.set({
      authRequired: false,
      stamps: Array.isArray(stamps) ? stamps : [],
      fetchedAt: Date.now(),
      error: null
    });

    await updateBadgeFromStamps(stamps, settings);
    return { authRequired: false, stamps };
  } catch (err) {
    await chrome.storage.local.set({
      error: err.message || "Errore di rete",
      fetchedAt: Date.now()
    });
    return { error: err.message };
  }
}

async function ensureAlarms() {
  const existing = await chrome.alarms.get(REFRESH_ALARM);
  if (!existing) {
    chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: 1 });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarms();
  await refreshFromApi();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarms();
  await refreshFromApi();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    await refreshFromApi();
  } else if (alarm.name === READY_ALARM) {
    const { stamps, authRequired } = await chrome.storage.local.get([
      "stamps",
      "authRequired"
    ]);
    if (!authRequired) {
      const settings = await getSettings();
      await updateBadgeFromStamps(stamps || [], settings);
    }
  }
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === "sync") {
    const { stamps, authRequired } = await chrome.storage.local.get([
      "stamps",
      "authRequired"
    ]);
    if (!authRequired) {
      const settings = await getSettings();
      await updateBadgeFromStamps(stamps || [], settings);
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "REFRESH_STAMPS") {
    refreshFromApi().then(sendResponse);
    return true;
  }

  if (message.type === "STAMPS_UPDATED_FROM_PAGE") {
    (async () => {
      const settings = await getSettings();
      const stamps = Array.isArray(message.stamps) ? message.stamps : [];
      await chrome.storage.local.set({
        authRequired: false,
        stamps,
        fetchedAt: Date.now(),
        error: null
      });
      await updateBadgeFromStamps(stamps, settings);
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
