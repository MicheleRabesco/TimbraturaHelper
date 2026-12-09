/**
 * Shared calculation and formatting helpers for WebSTAMP Countdown.
 * Loaded by both the MV3 service worker (importScripts) and content/popup scripts.
 */
(function (globalScope) {
  "use strict";

  const WEBSTAMP_ORIGIN = "https://timbratureweb.gruppoalmaviva.it";
  const TODAY_API_URL = `${WEBSTAMP_ORIGIN}/api/stamp/today`;
  const HRNEXT_ORIGIN = "https://gestionepresenze-timelight.gruppoalmaviva.it";
  const HRNEXT_URL = `${HRNEXT_ORIGIN}/main-rest-api/main-frontend/index.html#/DMTL_Classic?functionName=DMTL_Classic`;

  const DEFAULT_SETTINGS = {
    minStartTime: "08:00",
    durationMinutes: 510, // 8h 30m (e.g. 08:00 -> 16:30)
    notifyOnReady: true
  };

  function pad2(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, "0");
  }

  /**
   * Parses a local ISO datetime string like "2026-12-09T08:10:17" without UTC shift.
   */
  function parseLocalIso(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return null;
    const match = isoStr.match(
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/
    );
    if (!match) return null;
    const [, y, m, d, hh, mm, ss] = match;
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss || 0),
      0
    );
  }

  /**
   * Builds a Date on the same calendar day as refDate using "HH:MM".
   */
  function buildTimeOnDate(hhmm, refDate) {
    const parts = String(hhmm || "08:00").split(":");
    const hh = Number(parts[0]) || 0;
    const mm = Number(parts[1]) || 0;
    return new Date(
      refDate.getFullYear(),
      refDate.getMonth(),
      refDate.getDate(),
      hh,
      mm,
      0,
      0
    );
  }

  function formatTime(date, includeSeconds = true) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "--:--";
    const base = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    return includeSeconds ? `${base}:${pad2(date.getSeconds())}` : base;
  }

  function formatCountdown(ms) {
    const totalSeconds = Math.max(0, Math.floor(Math.abs(ms) / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  }

  function getDateKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  /**
   * Computes exit time and remaining countdown from today's stamps.
   * Rule:
   * - Effective start = max(firstEntrance, minStartTime)
   * - Target exit = effectiveStart + durationMinutes
   * - If the last stamp of the day is already an exit ("U"), state = "exited".
   */
  function computeExitStatus(stamps, rawSettings, now = new Date()) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, rawSettings || {});
    if (!Array.isArray(stamps) || stamps.length === 0) {
      return {
        state: "no_stamps",
        firstEntrance: null,
        effectiveStart: null,
        targetExit: null,
        lastExit: null,
        remainingMs: 0,
        clampedToMinStart: false,
        hasSeconds: true
      };
    }

    const parsed = stamps
      .map((item) => {
        const mode = String(item.mode_validated || item.mode || "").toUpperCase();
        const date =
          item.date instanceof Date
            ? item.date
            : parseLocalIso(item.date_validated || item.date);
        return {
          mode,
          date,
          hasSeconds: item.hasSeconds !== false
        };
      })
      .filter((x) => x.date && !Number.isNaN(x.date.getTime()))
      .sort((a, b) => a.date - b.date);

    if (parsed.length === 0) {
      return {
        state: "no_stamps",
        firstEntrance: null,
        effectiveStart: null,
        targetExit: null,
        lastExit: null,
        remainingMs: 0,
        clampedToMinStart: false,
        hasSeconds: true
      };
    }

    const firstEntranceObj = parsed.find((x) => x.mode === "E");
    const lastStamp = parsed[parsed.length - 1];

    if (!firstEntranceObj) {
      return {
        state: lastStamp.mode === "U" ? "exited" : "no_stamps",
        firstEntrance: null,
        effectiveStart: null,
        targetExit: null,
        lastExit: lastStamp.mode === "U" ? lastStamp.date : null,
        remainingMs: 0,
        clampedToMinStart: false,
        hasSeconds: lastStamp.hasSeconds
      };
    }

    const firstEntrance = firstEntranceObj.date;
    const minStartDate = buildTimeOnDate(settings.minStartTime, firstEntrance);
    const clampedToMinStart = firstEntrance.getTime() < minStartDate.getTime();
    const effectiveStart = clampedToMinStart ? minStartDate : firstEntrance;
    const durationMs = (Number(settings.durationMinutes) || 510) * 60 * 1000;
    const targetExit = new Date(effectiveStart.getTime() + durationMs);
    const remainingMs = targetExit.getTime() - now.getTime();

    if (lastStamp.mode === "U") {
      return {
        state: "exited",
        firstEntrance,
        effectiveStart,
        targetExit,
        lastExit: lastStamp.date,
        remainingMs,
        clampedToMinStart,
        hasSeconds: firstEntranceObj.hasSeconds
      };
    }

    return {
      state: remainingMs <= 0 ? "ready" : "working",
      firstEntrance,
      effectiveStart,
      targetExit,
      lastExit: null,
      remainingMs,
      clampedToMinStart,
      hasSeconds: firstEntranceObj.hasSeconds
    };
  }

  /**
   * Formats a compact <=4 char badge string for the browser toolbar icon.
   */
  function formatBadge(status) {
    if (!status || status.state === "no_stamps") {
      return { text: "", color: "#64748b" };
    }
    if (status.state === "exited") {
      return { text: "OUT", color: "#64748b" };
    }
    if (status.state === "ready" || status.remainingMs <= 0) {
      return { text: "OK", color: "#16a34a" };
    }

    const totalMinutes = Math.ceil(status.remainingMs / 60000);
    if (totalMinutes >= 60) {
      const h = Math.floor(totalMinutes / 60);
      const m = totalMinutes % 60;
      const text = m === 0 ? `${h}h` : `${h}h${pad2(m)}`;
      return { text: text.slice(0, 4), color: "#2563eb" };
    }
    if (totalMinutes <= 1) {
      return { text: "1m", color: "#d97706" };
    }
    return {
      text: `${totalMinutes}m`,
      color: totalMinutes <= 15 ? "#d97706" : "#2563eb"
    };
  }

  /**
   * Parses HR Next ServletTimbrature HTML for clock-in/out times (HH:MM).
   * Returns normalized stamp objects compatible with computeExitStatus().
   */
  function parseHrNextHtml(html, refDate = new Date()) {
    if (!html || typeof html !== "string") return [];
    const stamps = [];
    const datePrefix = getDateKey(refDate);

    const entMatches = html.matchAll(/id=["']timbr_E_ora_\d+["'][^>]*>\s*(\d{2}:\d{2})\s*</gi);
    for (const m of entMatches) {
      stamps.push({
        date: `${datePrefix}T${m[1]}:00`,
        mode: "E",
        hasSeconds: false
      });
    }

    const exitMatches = html.matchAll(/id=["']timbr_U_ora_\d+["'][^>]*>\s*(\d{2}:\d{2})\s*</gi);
    for (const m of exitMatches) {
      stamps.push({
        date: `${datePrefix}T${m[1]}:00`,
        mode: "U",
        hasSeconds: false
      });
    }

    return stamps;
  }

  globalScope.WebStampShared = {
    WEBSTAMP_ORIGIN,
    TODAY_API_URL,
    HRNEXT_ORIGIN,
    HRNEXT_URL,
    DEFAULT_SETTINGS,
    parseLocalIso,
    buildTimeOnDate,
    formatTime,
    formatCountdown,
    getDateKey,
    computeExitStatus,
    formatBadge,
    parseHrNextHtml
  };
})(typeof self !== "undefined" ? self : window);
