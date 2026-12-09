(function () {
  "use strict";

  const {
    DEFAULT_SETTINGS,
    computeExitStatus,
    formatTime,
    formatCountdown,
    getDateKey
  } = window.WebStampShared;

  const PILL_ID = "wsc-hrnext-pill";
  let currentStamps = [];
  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  let lastSentSignature = "";
  let hookedXbody = null;
  let hookedTimbr = null;

  async function loadSettings() {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, stored);
  }

  function isViewedDateToday(xdoc) {
    if (!xdoc) return false;
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = String(now.getFullYear());
    const todaySlash = `${yyyy}/${mm}/${dd}`;
    const todayIt = `${dd}/${mm}/${yyyy}`;

    const input = xdoc.getElementById("txtDataVis");
    if (input && input.value) {
      const val = input.value.trim();
      return val === todaySlash || val === todayIt;
    }

    const titleEl = xdoc.querySelector("div.TitoliForm");
    if (titleEl && titleEl.textContent) {
      return titleEl.textContent.includes(todayIt);
    }

    return true;
  }

  function readStampsFromTimbrDoc(timbrDoc, refDate) {
    if (!timbrDoc) return [];
    const datePrefix = getDateKey(refDate);
    const list = [];

    const entEls = timbrDoc.querySelectorAll('[id^="timbr_E_ora_"]');
    entEls.forEach((el) => {
      const txt = (el.textContent || "").trim();
      if (/^\d{2}:\d{2}$/.test(txt)) {
        list.push({ date: `${datePrefix}T${txt}:00`, mode: "E", hasSeconds: false });
      }
    });

    const exitEls = timbrDoc.querySelectorAll('[id^="timbr_U_ora_"]');
    exitEls.forEach((el) => {
      const txt = (el.textContent || "").trim();
      if (/^\d{2}:\d{2}$/.test(txt)) {
        list.push({ date: `${datePrefix}T${txt}:00`, mode: "U", hasSeconds: false });
      }
    });

    return list;
  }

  function buildTodayTimbratureUrl(rawSrc) {
    if (!rawSrc) return null;
    try {
      const url = new URL(rawSrc, window.location.origin);
      const now = new Date();
      const todayParam = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;
      if (url.searchParams.has("txtDataVis")) {
        url.searchParams.set("txtDataVis", todayParam);
      }
      return url.toString();
    } catch (_err) {
      return null;
    }
  }

  function scanIframes() {
    const xbody = document.getElementById("xbody");
    if (!xbody) return;

    if (hookedXbody !== xbody) {
      hookedXbody = xbody;
      xbody.addEventListener("load", scanIframes);
    }

    let xdoc = null;
    try {
      xdoc = xbody.contentDocument;
    } catch (_e) {
      return;
    }
    if (!xdoc) return;

    const timbrIframe = xdoc.getElementById("timbrature");
    if (!timbrIframe) return;

    if (hookedTimbr !== timbrIframe) {
      hookedTimbr = timbrIframe;
      timbrIframe.addEventListener("load", scanIframes);
    }

    let timbrDoc = null;
    try {
      timbrDoc = timbrIframe.contentDocument;
    } catch (_e) {
      return;
    }
    if (!timbrDoc || !timbrDoc.getElementById("tabellaTimbratureSAVFR")) return;

    if (!isViewedDateToday(xdoc)) return;

    const now = new Date();
    const stamps = readStampsFromTimbrDoc(timbrDoc, now);
    currentStamps = stamps;

    const todayKey = getDateKey(now);
    const timbrUrl = buildTodayTimbratureUrl(timbrIframe.src);
    const sig = `${todayKey}|${JSON.stringify(stamps)}|${timbrUrl || ""}`;

    if (sig !== lastSentSignature) {
      lastSentSignature = sig;
      chrome.runtime
        .sendMessage({
          type: "HRNEXT_STAMPS_UPDATED",
          stamps,
          timbratureUrl: timbrUrl,
          dateKey: todayKey
        })
        .catch(() => {});
    }
  }

  function ensureTopbarPill() {
    const topbar = document.querySelector("div.layout-topbar");
    if (!topbar) return null;

    let pill = document.getElementById(PILL_ID);
    if (!pill) {
      pill = document.createElement("div");
      pill.id = PILL_ID;
      pill.className = "is-neutral";

      const searchAnchor = topbar.querySelector("span.p-input-icon-right.ml-auto");
      if (searchAnchor) {
        topbar.insertBefore(pill, searchAnchor);
      } else {
        topbar.appendChild(pill);
      }
    }
    return pill;
  }

  function renderPill() {
    const pill = ensureTopbarPill();
    if (!pill) return;

    const status = computeExitStatus(currentStamps, currentSettings, new Date());
    pill.className = "";

    if (status.state === "no_stamps") {
      pill.classList.add("is-neutral");
      pill.textContent = "Nessuna timbratura oggi";
      return;
    }

    const entStr = formatTime(status.firstEntrance, false);
    const exitStr = formatTime(status.targetExit, false);

    if (status.state === "exited") {
      pill.classList.add("is-neutral");
      pill.innerHTML = `<span>Ingresso ${entStr}</span><span class="wsc-pill-sep">·</span><span>Uscito alle ${formatTime(status.lastExit, false)}</span>`;
      return;
    }

    if (status.state === "ready") {
      pill.classList.add("is-ready");
      pill.innerHTML = `<span>Puoi uscire!</span><span class="wsc-pill-sep">·</span><span class="wsc-pill-countdown">+${formatCountdown(Math.abs(status.remainingMs))}</span><span class="wsc-pill-sep">·</span><span>(${entStr} → ${exitStr})</span>`;
      return;
    }

    const isSoon = status.remainingMs <= 15 * 60 * 1000;
    pill.classList.add(isSoon ? "is-soon" : "is-working");
    pill.innerHTML = `<span>Uscita ${exitStr}</span><span class="wsc-pill-sep">·</span><span class="wsc-pill-countdown">-${formatCountdown(status.remainingMs)}</span><span class="wsc-pill-sep">·</span><span>(Ingresso ${entStr})</span>`;
  }

  async function init() {
    await loadSettings();
    scanIframes();
    renderPill();

    // Poll lightly for iframe load/reload (e.g. Angular route switches or date changes)
    setInterval(() => {
      scanIframes();
      renderPill();
    }, 1000);

    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName === "sync") {
        await loadSettings();
        renderPill();
      }
    });
  }

  init();
})();
