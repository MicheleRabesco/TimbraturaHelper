importScripts("shared.js");

const {
  TODAY_API_URL,
  DEFAULT_SETTINGS,
  computeExitStatus,
  formatBadge,
  formatTime,
  formatCountdown,
  getDateKey,
  parseHrNextHtml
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
    title: "Puoi timbrare l'uscita!",
    message: `Ingresso: ${formatTime(status.firstEntrance, status.hasSeconds)} — Uscita consentita dalle ${formatTime(status.targetExit, status.hasSeconds)}.`,
    priority: 2
  });
}

async function updateBadgeFromStamps(stamps, settings, source) {
  const now = new Date();
  const status = computeExitStatus(stamps, settings, now);
  const badge = formatBadge(status);
  const sourceTag = source === "hrnext" ? "HR Next" : "WebSTAMP";

  let title = "WebSTAMP / HR Next Countdown";
  if (status.state === "no_stamps") {
    title = "Nessuna timbratura rilevata oggi";
  } else if (status.state === "exited") {
    title = `${sourceTag}: Uscita effettuata alle ${formatTime(status.lastExit, status.hasSeconds)}`;
  } else if (status.state === "ready") {
    title = `${sourceTag}: Puoi timbrare l'uscita (dalle ${formatTime(status.targetExit, status.hasSeconds)})`;
  } else if (status.state === "working") {
    title = `${sourceTag}: Uscita alle ${formatTime(status.targetExit, status.hasSeconds)} (mancano ${formatCountdown(status.remainingMs)})`;
  }

  await setBadgeState(badge.text, badge.color, title);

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

async function fetchWebStampToday() {
  try {
    const response = await fetch(TODAY_API_URL, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" }
    });

    if (response.redirected && response.url.includes("/account/login")) {
      return { authRequired: true, stamps: [] };
    }
    if (response.status === 401 || response.status === 403) {
      return { authRequired: true, stamps: [] };
    }
    if (!response.ok) {
      return { authRequired: false, stamps: [], error: `HTTP ${response.status}` };
    }
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return { authRequired: true, stamps: [] };
    }

    const stamps = await response.json();
    return {
      authRequired: false,
      stamps: Array.isArray(stamps) ? stamps : []
    };
  } catch (err) {
    return { authRequired: false, stamps: [], error: err.message };
  }
}

async function fetchHrNextToday(now) {
  const todayKey = getDateKey(now);
  const { hrnextTimbratureUrl, hrnextStamps, hrnextDateKey } =
    await chrome.storage.local.get([
      "hrnextTimbratureUrl",
      "hrnextStamps",
      "hrnextDateKey"
    ]);

  if (hrnextTimbratureUrl) {
    try {
      const url = new URL(hrnextTimbratureUrl);
      const todayParam = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;
      if (url.searchParams.has("txtDataVis")) {
        url.searchParams.set("txtDataVis", todayParam);
      }

      const resp = await fetch(url.toString(), {
        method: "GET",
        credentials: "include",
        cache: "no-store"
      });
      if (resp.ok && !resp.url.includes("login.microsoftonline.com")) {
        const html = await resp.text();
        if (html.includes("tabellaTimbratureSAVFR")) {
          const parsed = parseHrNextHtml(html, now);
          await chrome.storage.local.set({
            hrnextStamps: parsed,
            hrnextDateKey: todayKey
          });
          return { authRequired: false, stamps: parsed };
        }
      }
    } catch (_err) {
      // Fall back to today's cached HR Next stamps if available
    }
  }

  if (hrnextDateKey === todayKey && Array.isArray(hrnextStamps) && hrnextStamps.length > 0) {
    return { authRequired: false, stamps: hrnextStamps };
  }

  return { authRequired: true, stamps: [] };
}

async function refreshFromApi() {
  const settings = await getSettings();
  const now = new Date();

  const webRes = await fetchWebStampToday();
  if (!webRes.authRequired && webRes.stamps.length > 0) {
    await chrome.storage.local.set({
      authRequired: false,
      stamps: webRes.stamps,
      activeSource: "webstamp",
      fetchedAt: Date.now(),
      error: null
    });
    await updateBadgeFromStamps(webRes.stamps, settings, "webstamp");
    return { authRequired: false, stamps: webRes.stamps, activeSource: "webstamp" };
  }

  const hrRes = await fetchHrNextToday(now);
  if (!hrRes.authRequired && hrRes.stamps.length > 0) {
    await chrome.storage.local.set({
      authRequired: false,
      stamps: hrRes.stamps,
      activeSource: "hrnext",
      fetchedAt: Date.now(),
      error: null
    });
    await updateBadgeFromStamps(hrRes.stamps, settings, "hrnext");
    return { authRequired: false, stamps: hrRes.stamps, activeSource: "hrnext" };
  }

  // Neither source has stamps today
  const bothAuthRequired = webRes.authRequired && hrRes.authRequired;
  await chrome.storage.local.set({
    authRequired: bothAuthRequired,
    stamps: [],
    activeSource: !webRes.authRequired ? "webstamp" : !hrRes.authRequired ? "hrnext" : null,
    fetchedAt: Date.now(),
    error: null
  });

  if (bothAuthRequired) {
    await setBadgeState("!", "#dc2626", "Effettua il login su WebSTAMP o HR Next");
    return { authRequired: true, stamps: [], activeSource: null };
  }

  await updateBadgeFromStamps([], settings, null);
  return { authRequired: false, stamps: [], activeSource: null };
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
    const { stamps, authRequired, activeSource } = await chrome.storage.local.get([
      "stamps",
      "authRequired",
      "activeSource"
    ]);
    if (!authRequired) {
      const settings = await getSettings();
      await updateBadgeFromStamps(stamps || [], settings, activeSource);
    }
  }
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === "sync") {
    const { stamps, authRequired, activeSource } = await chrome.storage.local.get([
      "stamps",
      "authRequired",
      "activeSource"
    ]);
    if (!authRequired) {
      const settings = await getSettings();
      await updateBadgeFromStamps(stamps || [], settings, activeSource);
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
      if (stamps.length > 0) {
        await chrome.storage.local.set({
          authRequired: false,
          stamps,
          activeSource: "webstamp",
          fetchedAt: Date.now(),
          error: null
        });
        await updateBadgeFromStamps(stamps, settings, "webstamp");
      } else {
        await refreshFromApi();
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "HRNEXT_STAMPS_UPDATED") {
    (async () => {
      const settings = await getSettings();
      const stamps = Array.isArray(message.stamps) ? message.stamps : [];
      const todayKey = message.dateKey || getDateKey(new Date());

      await chrome.storage.local.set({
        hrnextStamps: stamps,
        hrnextDateKey: todayKey,
        ...(message.timbratureUrl ? { hrnextTimbratureUrl: message.timbratureUrl } : {})
      });

      const { activeSource, stamps: currentStamps } = await chrome.storage.local.get([
        "activeSource",
        "stamps"
      ]);
      // Prefer WebSTAMP if it already has today's stamps (has seconds precision)
      if (!(activeSource === "webstamp" && Array.isArray(currentStamps) && currentStamps.length > 0)) {
        await chrome.storage.local.set({
          authRequired: false,
          stamps,
          activeSource: stamps.length > 0 ? "hrnext" : activeSource,
          fetchedAt: Date.now(),
          error: null
        });
        await updateBadgeFromStamps(stamps, settings, "hrnext");
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
