(function () {
  "use strict";

  const {
    TODAY_API_URL,
    DEFAULT_SETTINGS,
    computeExitStatus,
    formatTime,
    formatCountdown
  } = window.WebStampShared;

  const BOX_ID = "webstamp-countdown-box";
  let currentStamps = [];
  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  let tickTimer = null;
  let lastTableSignature = "";
  let refreshDebounce = null;

  function isLoginPage() {
    return window.location.pathname.startsWith("/account/");
  }

  async function loadSettings() {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, stored);
  }

  /**
   * Fallback parser if /api/stamp/today is temporarily unavailable:
   * reads rows from "Timbrature Odierne WebStamp" table (minute precision).
   */
  function parseStampsFromDom() {
    const rows = document.querySelectorAll(
      'table.table.table-striped tbody tr[ng-repeat="item in vm.stampList"]'
    );
    const list = [];
    rows.forEach((row) => {
      const cells = row.querySelectorAll("td");
      if (cells.length < 3) return;
      const dateText = (cells[1].textContent || "").trim(); // "dd/MM/yyyy HH:mm"
      const dirText = (cells[2].textContent || "").trim().toLowerCase();
      const match = dateText.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);
      if (!match) return;
      const [, dd, mm, yyyy, hh, min] = match;
      const date = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(min),
        0,
        0
      );
      const mode = dirText.includes("entrata")
        ? "E"
        : dirText.includes("uscita")
          ? "U"
          : "";
      if (mode) {
        list.push({ date, mode, hasSeconds: false });
      }
    });
    return list;
  }

  async function fetchStamps() {
    try {
      const resp = await fetch(TODAY_API_URL, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const contentType = resp.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("Non-JSON response");
      }
      const data = await resp.json();
      if (Array.isArray(data)) {
        currentStamps = data;
        chrome.runtime
          .sendMessage({ type: "STAMPS_UPDATED_FROM_PAGE", stamps: data })
          .catch(() => {});
        return;
      }
    } catch (_err) {
      currentStamps = parseStampsFromDom();
    }
  }

  function findTargetColumn() {
    const cols = document.querySelectorAll("section.content > div.row > div.col-md-6");
    if (cols.length >= 2) return cols[1];
    return document.querySelector("section.content");
  }

  function ensureWidgetBox() {
    if (isLoginPage()) return null;
    const container = findTargetColumn();
    if (!container) return null;

    let box = document.getElementById(BOX_ID);
    if (!box) {
      box = document.createElement("div");
      box.id = BOX_ID;
      box.className = "box box-primary";
      box.innerHTML = `
        <div class="box-header with-border">
          <i class="fa fa-clock-o"></i>
          <h3 class="box-title">Countdown Uscita</h3>
          <div class="wsc-header-actions">
            <button type="button" class="wsc-refresh-btn" title="Aggiorna timbrature">
              Aggiorna
            </button>
          </div>
        </div>
        <div class="box-body wsc-body">
          <div class="wsc-timer-panel is-neutral">
            <div class="wsc-status-label">Caricamento...</div>
            <div class="wsc-countdown-value">--:--:--</div>
            <div class="wsc-subtext"></div>
          </div>
          <div class="wsc-metrics">
            <div class="wsc-metric">
              <div class="wsc-metric-label">Ingresso</div>
              <div class="wsc-metric-value" data-wsc="entrance">--:--</div>
              <div class="wsc-metric-note" data-wsc="entrance-note"></div>
            </div>
            <div class="wsc-metric">
              <div class="wsc-metric-label">Uscita consentita</div>
              <div class="wsc-metric-value" data-wsc="exit">--:--</div>
              <div class="wsc-metric-note" data-wsc="exit-note"></div>
            </div>
          </div>
        </div>
      `;

      box.querySelector(".wsc-refresh-btn").addEventListener("click", async () => {
        await fetchStamps();
        render();
      });

      container.appendChild(box);
    }
    return box;
  }

  function render() {
    const box = ensureWidgetBox();
    if (!box) return;

    const status = computeExitStatus(currentStamps, currentSettings, new Date());
    const panel = box.querySelector(".wsc-timer-panel");
    const labelEl = box.querySelector(".wsc-status-label");
    const valueEl = box.querySelector(".wsc-countdown-value");
    const subEl = box.querySelector(".wsc-subtext");
    const entranceEl = box.querySelector('[data-wsc="entrance"]');
    const entranceNoteEl = box.querySelector('[data-wsc="entrance-note"]');
    const exitEl = box.querySelector('[data-wsc="exit"]');
    const exitNoteEl = box.querySelector('[data-wsc="exit-note"]');

    panel.className = "wsc-timer-panel";

    const durationH = Math.floor(currentSettings.durationMinutes / 60);
    const durationM = currentSettings.durationMinutes % 60;
    const durationLabel = `${durationH}h ${String(durationM).padStart(2, "0")}m`;

    if (status.state === "no_stamps") {
      panel.classList.add("is-neutral");
      labelEl.textContent = "Nessuna timbratura oggi";
      valueEl.textContent = "--:--:--";
      subEl.textContent = "Timbra l'ingresso per avviare il conteggio.";
      entranceEl.textContent = "--:--";
      entranceNoteEl.textContent = "";
      exitEl.textContent = "--:--";
      exitNoteEl.textContent = `Regola: ${durationLabel} (min ${currentSettings.minStartTime})`;
      return;
    }

    entranceEl.textContent = status.firstEntrance
      ? formatTime(status.firstEntrance, status.hasSeconds)
      : "--:--";
    entranceNoteEl.textContent = status.clampedToMinStart
      ? `Conteggio dalle ${currentSettings.minStartTime}`
      : "";

    exitEl.textContent = status.targetExit
      ? formatTime(status.targetExit, status.hasSeconds)
      : "--:--";
    exitNoteEl.textContent = `Durata impostata: ${durationLabel}`;

    if (status.state === "exited") {
      panel.classList.add("is-neutral");
      labelEl.textContent = "Uscita già timbrata";
      valueEl.textContent = formatTime(status.lastExit, status.hasSeconds);
      subEl.textContent = "Ultima timbratura di uscita registrata oggi.";
      return;
    }

    if (status.state === "ready") {
      panel.classList.add("is-ready");
      labelEl.textContent = "Puoi timbrare l'uscita!";
      valueEl.textContent = `+${formatCountdown(Math.abs(status.remainingMs))}`;
      subEl.textContent = `Orario minimo raggiunto (${formatTime(status.targetExit, status.hasSeconds)}).`;
      return;
    }

    // Working
    const isSoon = status.remainingMs <= 15 * 60 * 1000;
    panel.classList.add(isSoon ? "is-soon" : "is-working");
    labelEl.textContent = "Tempo rimanente all'uscita";
    valueEl.textContent = formatCountdown(status.remainingMs);
    subEl.textContent = `Potrai timbrare alle ${formatTime(status.targetExit, status.hasSeconds)}`;
  }

  function getTableSignature() {
    const rows = document.querySelectorAll(
      'table.table.table-striped tbody tr[ng-repeat="item in vm.stampList"]'
    );
    return Array.from(rows)
      .map((r) => r.textContent.replace(/\s+/g, " ").trim())
      .join("|");
  }

  function startObserver() {
    const observer = new MutationObserver(() => {
      if (isLoginPage()) return;

      // Re-inject widget if AngularJS re-rendered the ng-view
      if (findTargetColumn() && !document.getElementById(BOX_ID)) {
        render();
      }

      const sig = getTableSignature();
      if (sig !== lastTableSignature) {
        lastTableSignature = sig;
        clearTimeout(refreshDebounce);
        refreshDebounce = setTimeout(async () => {
          await fetchStamps();
          render();
        }, 400);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  async function init() {
    if (isLoginPage()) return;
    await loadSettings();
    await fetchStamps();
    lastTableSignature = getTableSignature();
    render();
    startObserver();

    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(render, 1000);

    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName === "sync") {
        await loadSettings();
        render();
      }
    });
  }

  init();
})();
