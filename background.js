importScripts("shared.js");

const {
  WEBSTAMP_ORIGIN,
  TODAY_API_URL,
  DEFAULT_SETTINGS,
  computeExitStatus,
  formatBadge,
  formatTime,
  formatCountdown,
  getDateKey,
  parseHrNextHtml,
  md5,
  computeNextTargetTime
} = self.WebStampShared;

const REFRESH_ALARM = "webstamp-refresh";
const READY_ALARM = "webstamp-ready";
const AUTOPUNCH_ALARM = "webstamp-autopunch";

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

function formatLocalIsoSeconds(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function extractJsJsonVar(html, varName) {
  const regex = new RegExp(`var\\s+${varName}\\s*=\\s*([\\[{][\\s\\S]*?[\\]}])\\s*;`);
  const match = html.match(regex);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch (_e) {
    return null;
  }
}

async function notifyAutoPunch(title, message) {
  chrome.notifications.create(`webstamp-autopunch-${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title,
    message,
    priority: 2
  });
}

async function disarmAutoPunch(outcome) {
  const { autoPunch } = await chrome.storage.local.get("autoPunch");
  const prevTime = (autoPunch && autoPunch.time) || "09:00";
  await chrome.alarms.clear(AUTOPUNCH_ALARM);
  await chrome.storage.local.set({
    autoPunch: {
      enabled: false,
      time: prevTime,
      targetAt: null
    },
    ...(outcome ? { lastAutoPunch: outcome } : {})
  });
}

async function executeAutoPunch() {
  const { autoPunch } = await chrome.storage.local.get("autoPunch");
  if (!autoPunch || !autoPunch.enabled || !autoPunch.targetAt) return;

  const now = new Date();
  const lateMs = now.getTime() - autoPunch.targetAt;

  // Safety: if more than 1 hour past target time (e.g. PC was off), disarm without punching
  if (lateMs > 60 * 60 * 1000) {
    await disarmAutoPunch({
      status: "expired",
      at: Date.now(),
      message: "Scaduta: il PC era spento oltre 1h dall'orario previsto."
    });
    return;
  }

  // Disarm immediately so it stays strictly one-shot ("a comando")
  await disarmAutoPunch(null);

  // 1. Check if user already punched today on WebSTAMP or HR Next
  const [webRes, hrRes] = await Promise.all([
    fetchWebStampToday(),
    fetchHrNextToday(now)
  ]);

  if (webRes.authRequired) {
    const msg = "Sessione WebSTAMP scaduta: effettua il login prima di armare l'auto-timbratura.";
    await chrome.storage.local.set({
      lastAutoPunch: { status: "error", at: Date.now(), message: msg }
    });
    await notifyAutoPunch("Auto-timbratura fallita", msg);
    return;
  }

  if (webRes.stamps.length > 0 || hrRes.stamps.length > 0) {
    const msg = "Avevi già timbrato oggi: auto-timbratura annullata.";
    await chrome.storage.local.set({
      lastAutoPunch: { status: "skipped", at: Date.now(), message: msg }
    });
    await notifyAutoPunch("Auto-timbratura non necessaria", msg);
    return;
  }

  // 2. Perform WebSTAMP clock-in
  try {
    const csrfCookie = await chrome.cookies.get({
      url: WEBSTAMP_ORIGIN,
      name: "csrftoken"
    });
    const csrfToken = csrfCookie ? csrfCookie.value : "";
    if (!csrfToken) {
      throw new Error("Token CSRF non trovato (sessione non valida).");
    }

    // Fetch main page HTML to read rules_data and badge_data
    const pageResp = await fetch(`${WEBSTAMP_ORIGIN}/`, {
      method: "GET",
      credentials: "include",
      cache: "no-store"
    });
    if (!pageResp.ok || pageResp.url.includes("/account/login")) {
      throw new Error("Sessione WebSTAMP scaduta.");
    }
    const html = await pageResp.text();
    const rulesData = extractJsJsonVar(html, "rules_data") || {};
    const badgeData = extractJsJsonVar(html, "badge_data") || [];

    const cause = rulesData.cause_active ? String(rulesData.cause_id || "") : "";
    const badge = Array.isArray(badgeData) && badgeData.length === 1 ? badgeData[0].code : null;

    // Sync server timestamp via POST /api/stamp/now
    const nowResp = await fetch(`${WEBSTAMP_ORIGIN}/api/stamp/now`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json;charset=utf-8",
        "X-CSRFToken": csrfToken
      },
      body: JSON.stringify({})
    });
    if (!nowResp.ok) {
      throw new Error(`Errore /api/stamp/now (HTTP ${nowResp.status})`);
    }
    const nowJson = await nowResp.json();
    const timestamp = nowJson.now || new Date().toISOString();
    const clientTime = formatLocalIsoSeconds(new Date());
    const geoLat = 0;
    const geoLng = 0;
    const ipLocal = "0.0.0.0";
    const checksum = md5(`${cause}${geoLat}${geoLng}${ipLocal}${timestamp}${clientTime}`);

    const entranceResp = await fetch(`${WEBSTAMP_ORIGIN}/api/stamp/entrance`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json;charset=utf-8",
        "X-CSRFToken": csrfToken
      },
      body: JSON.stringify({
        cause,
        badge,
        geo_lat: geoLat,
        geo_lng: geoLng,
        ip_local: ipLocal,
        timestamp,
        client_time: clientTime,
        checksum
      })
    });

    if (!entranceResp.ok) {
      let detail = `HTTP ${entranceResp.status}`;
      try {
        const errData = await entranceResp.json();
        if (errData && errData.code) detail += ` (codice ${errData.code})`;
      } catch (_e) {}
      throw new Error(`Timbratura rifiutata: ${detail}`);
    }

    await refreshFromApi();
    const msg = `Ingresso timbrato automaticamente alle ${formatTime(new Date(), false)}.`;
    await chrome.storage.local.set({
      lastAutoPunch: { status: "success", at: Date.now(), message: msg }
    });
    await notifyAutoPunch("WebSTAMP: Auto-timbratura eseguita!", msg);
  } catch (err) {
    const msg = err.message || "Errore sconosciuto";
    await chrome.storage.local.set({
      lastAutoPunch: { status: "error", at: Date.now(), message: msg }
    });
    await notifyAutoPunch("Auto-timbratura fallita", msg);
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
    const { autoPunch } = await chrome.storage.local.get("autoPunch");
    if (autoPunch && autoPunch.enabled && autoPunch.targetAt && Date.now() >= autoPunch.targetAt) {
      await executeAutoPunch();
    }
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
  } else if (alarm.name === AUTOPUNCH_ALARM) {
    await executeAutoPunch();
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

  if (message.type === "SET_AUTOPUNCH") {
    (async () => {
      const enabled = Boolean(message.enabled);
      const time = message.time || "09:00";
      await chrome.alarms.clear(AUTOPUNCH_ALARM);

      if (!enabled) {
        await chrome.storage.local.set({
          autoPunch: { enabled: false, time, targetAt: null }
        });
        sendResponse({ enabled: false, time, targetAt: null });
        return;
      }

      const targetDate = computeNextTargetTime(time, new Date());
      const targetAt = targetDate.getTime();
      await chrome.storage.local.set({
        autoPunch: { enabled: true, time, targetAt }
      });
      chrome.alarms.create(AUTOPUNCH_ALARM, { when: targetAt });

      const webRes = await fetchWebStampToday();
      sendResponse({
        enabled: true,
        time,
        targetAt,
        webAuthOk: !webRes.authRequired
      });
    })();
    return true;
  }

  return false;
});
