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

  /**
   * Minimal pure-JS MD5 (UTF-8) for WebSTAMP jsonChecksum().
   */
  function md5(str) {
    function cmn(q, a, b, x, s, t) {
      a = (((a + q) | 0) + ((x + t) | 0)) | 0;
      return (((a << s) | (a >>> (32 - s))) + b) | 0;
    }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }

    const bytes = new TextEncoder().encode(String(str));
    const n = bytes.length;
    const words = [];
    for (let i = 0; i < n; i += 1) {
      words[i >> 2] |= bytes[i] << ((i % 4) * 8);
    }
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    const totalWords = (((n + 8) >> 6) + 1) * 16;
    while (words.length < totalWords) words.push(0);
    words[totalWords - 2] = (n * 8) >>> 0;
    words[totalWords - 1] = Math.floor((n * 8) / 0x100000000);

    let a = 1732584193;
    let b = -271733879;
    let c = -1732584194;
    let d = 271733878;

    for (let i = 0; i < totalWords; i += 16) {
      const oa = a, ob = b, oc = c, od = d;
      a = ff(a, b, c, d, words[i + 0], 7, -680876936);
      d = ff(d, a, b, c, words[i + 1], 12, -389564586);
      c = ff(c, d, a, b, words[i + 2], 17, 606105819);
      b = ff(b, c, d, a, words[i + 3], 22, -1044525330);
      a = ff(a, b, c, d, words[i + 4], 7, -176418897);
      d = ff(d, a, b, c, words[i + 5], 12, 1200080426);
      c = ff(c, d, a, b, words[i + 6], 17, -1473231341);
      b = ff(b, c, d, a, words[i + 7], 22, -45705983);
      a = ff(a, b, c, d, words[i + 8], 7, 1770035416);
      d = ff(d, a, b, c, words[i + 9], 12, -1958414417);
      c = ff(c, d, a, b, words[i + 10], 17, -42063);
      b = ff(b, c, d, a, words[i + 11], 22, -1990404162);
      a = ff(a, b, c, d, words[i + 12], 7, 1804603682);
      d = ff(d, a, b, c, words[i + 13], 12, -40341101);
      c = ff(c, d, a, b, words[i + 14], 17, -1502002290);
      b = ff(b, c, d, a, words[i + 15], 22, 1236535329);

      a = gg(a, b, c, d, words[i + 1], 5, -165796510);
      d = gg(d, a, b, c, words[i + 6], 9, -1069501632);
      c = gg(c, d, a, b, words[i + 11], 14, 643717713);
      b = gg(b, c, d, a, words[i + 0], 20, -373897302);
      a = gg(a, b, c, d, words[i + 5], 5, -701558691);
      d = gg(d, a, b, c, words[i + 10], 9, 38016083);
      c = gg(c, d, a, b, words[i + 15], 14, -660478335);
      b = gg(b, c, d, a, words[i + 4], 20, -405537848);
      a = gg(a, b, c, d, words[i + 9], 5, 568446438);
      d = gg(d, a, b, c, words[i + 14], 9, -1019803690);
      c = gg(c, d, a, b, words[i + 3], 14, -187363961);
      b = gg(b, c, d, a, words[i + 8], 20, 1163531501);
      a = gg(a, b, c, d, words[i + 13], 5, -1444681467);
      d = gg(d, a, b, c, words[i + 2], 9, -51403784);
      c = gg(c, d, a, b, words[i + 7], 14, 1735328473);
      b = gg(b, c, d, a, words[i + 12], 20, -1926607734);

      a = hh(a, b, c, d, words[i + 5], 4, -378558);
      d = hh(d, a, b, c, words[i + 8], 11, -2022574463);
      c = hh(c, d, a, b, words[i + 11], 16, 1839030562);
      b = hh(b, c, d, a, words[i + 14], 23, -35309556);
      a = hh(a, b, c, d, words[i + 1], 4, -1530992060);
      d = hh(d, a, b, c, words[i + 4], 11, 1272893353);
      c = hh(c, d, a, b, words[i + 7], 16, -155497632);
      b = hh(b, c, d, a, words[i + 10], 23, -1094730640);
      a = hh(a, b, c, d, words[i + 13], 4, 681279174);
      d = hh(d, a, b, c, words[i + 0], 11, -358537222);
      c = hh(c, d, a, b, words[i + 3], 16, -722521979);
      b = hh(b, c, d, a, words[i + 6], 23, 76029189);
      a = hh(a, b, c, d, words[i + 9], 4, -640364487);
      d = hh(d, a, b, c, words[i + 12], 11, -421815835);
      c = hh(c, d, a, b, words[i + 15], 16, 530742520);
      b = hh(b, c, d, a, words[i + 2], 23, -995338651);

      a = ii(a, b, c, d, words[i + 0], 6, -198630844);
      d = ii(d, a, b, c, words[i + 7], 10, 1126891415);
      c = ii(c, d, a, b, words[i + 14], 15, -1416354905);
      b = ii(b, c, d, a, words[i + 5], 21, -57434055);
      a = ii(a, b, c, d, words[i + 12], 6, 1700485571);
      d = ii(d, a, b, c, words[i + 3], 10, -1894986606);
      c = ii(c, d, a, b, words[i + 10], 15, -1051523);
      b = ii(b, c, d, a, words[i + 1], 21, -2054922799);
      a = ii(a, b, c, d, words[i + 8], 6, 1873313359);
      d = ii(d, a, b, c, words[i + 15], 10, -30611744);
      c = ii(c, d, a, b, words[i + 6], 15, -1560198380);
      b = ii(b, c, d, a, words[i + 13], 21, 1309151649);
      a = ii(a, b, c, d, words[i + 4], 6, -145523070);
      d = ii(d, a, b, c, words[i + 11], 10, -1120210379);
      c = ii(c, d, a, b, words[i + 2], 15, 718787259);
      b = ii(b, c, d, a, words[i + 9], 21, -343485551);

      a = (a + oa) | 0;
      b = (b + ob) | 0;
      c = (c + oc) | 0;
      d = (d + od) | 0;
    }

    return [a, b, c, d]
      .map((val) =>
        [0, 8, 16, 24]
          .map((shift) => ((val >>> shift) & 0xff).toString(16).padStart(2, "0"))
          .join("")
      )
      .join("");
  }

  /**
   * Computes the next occurrence (Date) for an "HH:MM" time string.
   */
  function computeNextTargetTime(hhmm, now = new Date()) {
    const candidate = buildTimeOnDate(hhmm || "09:00", now);
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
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
    parseHrNextHtml,
    md5,
    computeNextTargetTime
  };
})(typeof self !== "undefined" ? self : window);
