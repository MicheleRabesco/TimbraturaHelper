(function () {
  "use strict";

  const {
    WEBSTAMP_ORIGIN,
    HRNEXT_URL,
    DEFAULT_SETTINGS,
    computeExitStatus,
    formatTime,
    formatCountdown
  } = window.WebStampShared;

  const WEBSTAMP_URL = `${WEBSTAMP_ORIGIN}/#!/`;

  let currentStamps = [];
  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  let authRequired = false;
  let activeSource = null;
  let tickTimer = null;

  const els = {
    appVersion: document.getElementById("appVersion"),
    sourceSubtitle: document.getElementById("sourceSubtitle"),
    authWarning: document.getElementById("authWarning"),
    statusSection: document.getElementById("statusSection"),
    timerPanel: document.getElementById("timerPanel"),
    statusLabel: document.getElementById("statusLabel"),
    countdownValue: document.getElementById("countdownValue"),
    statusSub: document.getElementById("statusSub"),
    entranceVal: document.getElementById("entranceVal"),
    entranceNote: document.getElementById("entranceNote"),
    exitVal: document.getElementById("exitVal"),
    exitNote: document.getElementById("exitNote"),
    refreshBtn: document.getElementById("refreshBtn"),
    openSiteBtn: document.getElementById("openSiteBtn"),
    openHrNextBtn: document.getElementById("openHrNextBtn"),
    loginBtn: document.getElementById("loginBtn"),
    loginHrBtn: document.getElementById("loginHrBtn"),
    settingsForm: document.getElementById("settingsForm"),
    minStartInput: document.getElementById("minStartInput"),
    hoursInput: document.getElementById("hoursInput"),
    minutesInput: document.getElementById("minutesInput"),
    notifyInput: document.getElementById("notifyInput"),
    saveMsg: document.getElementById("saveMsg"),
    autoPunchToggle: document.getElementById("autoPunchToggle"),
    autoPunchTime: document.getElementById("autoPunchTime"),
    autoPunchStatus: document.getElementById("autoPunchStatus"),
    autoPunchAuthWarn: document.getElementById("autoPunchAuthWarn"),
    autoPunchLast: document.getElementById("autoPunchLast")
  };

  function openWebStamp() {
    chrome.tabs.create({ url: WEBSTAMP_URL });
  }

  function openHrNext() {
    chrome.tabs.create({ url: HRNEXT_URL });
  }

  function populateSettingsForm(settings) {
    els.minStartInput.value = settings.minStartTime || "08:00";
    const totalMin = Number(settings.durationMinutes) || 510;
    els.hoursInput.value = Math.floor(totalMin / 60);
    els.minutesInput.value = totalMin % 60;
    els.notifyInput.checked = Boolean(settings.notifyOnReady);
  }

  function render() {
    if (activeSource === "hrnext") {
      els.sourceSubtitle.textContent = "Fonte: HR Next (Ufficio)";
    } else if (activeSource === "webstamp") {
      els.sourceSubtitle.textContent = "Fonte: WebSTAMP (Smart)";
    } else {
      els.sourceSubtitle.textContent = "Countdown Uscita";
    }

    if (authRequired) {
      els.authWarning.classList.remove("hidden");
      els.statusSection.classList.add("hidden");
      return;
    }

    els.authWarning.classList.add("hidden");
    els.statusSection.classList.remove("hidden");

    const status = computeExitStatus(currentStamps, currentSettings, new Date());
    els.timerPanel.className = "timer-panel";

    const totalMin = Number(currentSettings.durationMinutes) || 510;
    const durationLabel = `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, "0")}m`;

    if (status.state === "no_stamps") {
      els.timerPanel.classList.add("is-neutral");
      els.statusLabel.textContent = "Nessuna timbratura oggi";
      els.countdownValue.textContent = "--:--:--";
      els.statusSub.textContent = "Timbra l'ingresso su WebSTAMP per iniziare.";
      els.entranceVal.textContent = "--:--";
      els.entranceNote.textContent = "";
      els.exitVal.textContent = "--:--";
      els.exitNote.textContent = `Regola: ${durationLabel}`;
      return;
    }

    els.entranceVal.textContent = status.firstEntrance
      ? formatTime(status.firstEntrance, status.hasSeconds)
      : "--:--";
    els.entranceNote.textContent = status.clampedToMinStart
      ? `Conteggio dalle ${currentSettings.minStartTime}`
      : "";

    els.exitVal.textContent = status.targetExit
      ? formatTime(status.targetExit, status.hasSeconds)
      : "--:--";
    els.exitNote.textContent = `Durata: ${durationLabel}`;

    if (status.state === "exited") {
      els.timerPanel.classList.add("is-neutral");
      els.statusLabel.textContent = "Uscita già timbrata";
      els.countdownValue.textContent = formatTime(status.lastExit, status.hasSeconds);
      els.statusSub.textContent = "Ultima timbratura di uscita registrata oggi.";
      return;
    }

    if (status.state === "ready") {
      els.timerPanel.classList.add("is-ready");
      els.statusLabel.textContent = "Puoi timbrare l'uscita!";
      els.countdownValue.textContent = `+${formatCountdown(Math.abs(status.remainingMs))}`;
      els.statusSub.textContent = `Orario minimo raggiunto (${formatTime(status.targetExit, status.hasSeconds)}).`;
      return;
    }

    const isSoon = status.remainingMs <= 15 * 60 * 1000;
    els.timerPanel.classList.add(isSoon ? "is-soon" : "is-working");
    els.statusLabel.textContent = "Tempo rimanente all'uscita";
    els.countdownValue.textContent = formatCountdown(status.remainingMs);
    els.statusSub.textContent = `Uscita dalle ${formatTime(status.targetExit, status.hasSeconds)}`;
  }

  function renderAutoPunch(autoPunch, lastAutoPunch, webAuthOk) {
    const ap = autoPunch || { enabled: false, time: "09:00", targetAt: null };
    els.autoPunchToggle.checked = Boolean(ap.enabled);
    els.autoPunchTime.value = ap.time || "09:00";

    if (ap.enabled && ap.targetAt) {
      const target = new Date(ap.targetAt);
      const now = new Date();
      const isToday =
        target.getFullYear() === now.getFullYear() &&
        target.getMonth() === now.getMonth() &&
        target.getDate() === now.getDate();
      const dayLabel = isToday
        ? "oggi"
        : `domani (${String(target.getDate()).padStart(2, "0")}/${String(target.getMonth() + 1).padStart(2, "0")})`;
      els.autoPunchStatus.textContent = `ARMATO — ${dayLabel} alle ${ap.time} (PC acceso e browser aperto)`;
      els.autoPunchStatus.classList.add("is-armed");
      if (webAuthOk === false) {
        els.autoPunchAuthWarn.classList.remove("hidden");
      } else {
        els.autoPunchAuthWarn.classList.add("hidden");
      }
    } else {
      els.autoPunchStatus.textContent = "Disattivata";
      els.autoPunchStatus.classList.remove("is-armed");
      els.autoPunchAuthWarn.classList.add("hidden");
    }

    if (lastAutoPunch && lastAutoPunch.message) {
      const d = new Date(lastAutoPunch.at || Date.now());
      const when = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${formatTime(d, false)}`;
      els.autoPunchLast.textContent = `Ultimo esito (${when}): ${lastAutoPunch.message}`;
      els.autoPunchLast.classList.remove("hidden");
    } else {
      els.autoPunchLast.classList.add("hidden");
    }
  }

  async function loadCachedState() {
    const [syncData, localData] = await Promise.all([
      chrome.storage.sync.get(DEFAULT_SETTINGS),
      chrome.storage.local.get([
        "stamps",
        "authRequired",
        "activeSource",
        "autoPunch",
        "lastAutoPunch"
      ])
    ]);
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, syncData);
    currentStamps = Array.isArray(localData.stamps) ? localData.stamps : [];
    authRequired = Boolean(localData.authRequired);
    activeSource = localData.activeSource || null;
    populateSettingsForm(currentSettings);
    render();
    renderAutoPunch(localData.autoPunch, localData.lastAutoPunch, !authRequired);
  }

  async function syncAutoPunchFromUi() {
    const res = await chrome.runtime.sendMessage({
      type: "SET_AUTOPUNCH",
      enabled: els.autoPunchToggle.checked,
      time: els.autoPunchTime.value || "09:00"
    });
    const { lastAutoPunch } = await chrome.storage.local.get("lastAutoPunch");
    renderAutoPunch(res, lastAutoPunch, res ? res.webAuthOk : true);
  }

  els.autoPunchToggle.addEventListener("change", syncAutoPunchFromUi);
  els.autoPunchTime.addEventListener("change", () => {
    if (els.autoPunchToggle.checked) {
      syncAutoPunchFromUi();
    } else {
      chrome.runtime.sendMessage({
        type: "SET_AUTOPUNCH",
        enabled: false,
        time: els.autoPunchTime.value || "09:00"
      });
    }
  });

  async function refreshLive() {
    const res = await chrome.runtime.sendMessage({ type: "REFRESH_STAMPS" });
    if (res) {
      authRequired = Boolean(res.authRequired);
      activeSource = res.activeSource || null;
      if (Array.isArray(res.stamps)) {
        currentStamps = res.stamps;
      }
      render();
    }
  }

  els.openSiteBtn.addEventListener("click", openWebStamp);
  els.openHrNextBtn.addEventListener("click", openHrNext);
  els.loginBtn.addEventListener("click", openWebStamp);
  els.loginHrBtn.addEventListener("click", openHrNext);
  els.refreshBtn.addEventListener("click", refreshLive);

  els.settingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const hours = Math.max(1, Math.min(16, Number(els.hoursInput.value) || 8));
    const mins = Math.max(0, Math.min(59, Number(els.minutesInput.value) || 0));
    const nextSettings = {
      minStartTime: els.minStartInput.value || "08:00",
      durationMinutes: hours * 60 + mins,
      notifyOnReady: Boolean(els.notifyInput.checked)
    };
    await chrome.storage.sync.set(nextSettings);
    currentSettings = nextSettings;
    render();
    els.saveMsg.textContent = "Salvato!";
    setTimeout(() => {
      els.saveMsg.textContent = "";
    }, 2000);
  });

  async function init() {
    const manifest = chrome.runtime.getManifest();
    if (els.appVersion && manifest && manifest.version) {
      els.appVersion.textContent = `v${manifest.version}`;
    }
    await loadCachedState();
    refreshLive();
    tickTimer = setInterval(render, 1000);
  }

  init();
})();
