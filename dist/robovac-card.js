/*
 * robovac-card — a Lovelace card for robot vacuums: current state, your own
 * routine buttons, start/pause/dock, last cleaning, mop drying and (optional)
 * cleaning history. Works with any vacuum entity; finds the extra sensors of
 * integrations like Roborock by itself. No helpers, templates or other cards
 * needed.
 * No build step: plain custom elements, single file.
 */
(() => {
// Everything lives in this function's scope, so the card can't clash with other
// cards on the page even when it is loaded as a plain script, not a module.
const CARD_VERSION = "1.0.1";

const DEFAULTS = {
  theme: "auto",
  shape: "rounded",
  accent: "#4FC3F7",
  show_title: true,
  show_fan_speed: true,
  show_last_clean: true,
  show_drying: true,
  show_history: false,
  // icons: grey surfaces, accent colour on icons. minimal: grey everywhere.
  // full: accent colour on the panel and pills too (the 1.0.0 look).
  colors: "icons",
  show_alerts: false,
  smart_controls: true,
  hours_to_show: 168,
  max_items: 10,
};

const DEFAULT_CONTROLS = [
  { name: "Resume", icon: "mdi:play-circle-outline", action: "vacuum.start" },
  { name: "Pause", icon: "mdi:pause-circle-outline", action: "vacuum.pause" },
  { name: "Dock", icon: "mdi:home-import-outline", action: "vacuum.return_to_base" },
];

// Sensor states that mean "nothing wrong".
const OK_STATES = new Set(["", "ok", "none", "no_error", "unknown", "unavailable", "0"]);

// Consumables: hours left at which they show as an alert.
const WEAR = [
  ["main_brush", "Main brush", 10],
  ["side_brush", "Side brush", 10],
  ["filter", "Filter", 10],
  ["sensors", "Sensors", 3],
];

// Vacuum states in which a cleaning run is under way.
const RUNNING = new Set(["cleaning", "paused", "returning", "error"]);
const AT_REST = new Set(["docked", "idle"]);
const DAY_MS = 86400000;
// A routine button pressed this long before a run started counts as its mode.
const PRESS_BEFORE_MS = 15 * 60e3;
const PRESS_AFTER_MS = 2 * 60e3;
const RESUME_GAP_MS = 20 * 60e3;

/* ---------- themes (shared with door-history-card) ---------- */

const THEMES = {
  auto: {
    bg: "var(--ha-card-background, var(--card-background-color, #fff))",
    text: "var(--primary-text-color, #212121)",
    muted: "var(--secondary-text-color, #727272)",
    soft: "color-mix(in srgb, var(--primary-text-color, #212121) 7%, transparent)",
    line: "var(--divider-color, rgba(127, 127, 127, 0.2))",
  },
  // Bubble Card's background: its own variable, else the theme's secondary
  // background (Bubble Card's default), so the card sits flush with them.
  bubble: {
    bg: "var(--bubble-main-background-color, var(--secondary-background-color, var(--ha-card-background, var(--card-background-color, #fff))))",
    text: "var(--primary-text-color, #212121)",
    muted: "var(--secondary-text-color, #727272)",
    soft: "color-mix(in srgb, var(--primary-text-color, #212121) 7%, transparent)",
    line: "var(--divider-color, rgba(127, 127, 127, 0.2))",
  },
  black: { bg: "#000000", text: "#f2f2f2", muted: "#8e8e93", soft: "rgba(255,255,255,0.09)", line: "#2c2c2e", dark: true },
  white: { bg: "#ffffff", text: "#1c1c1e", muted: "#6e6e73", soft: "rgba(0,0,0,0.045)", line: "#e5e5ea", dark: false },
};

const SHAPES = {
  rounded: { card: null, panel: "14px", button: "12px" },
  pill: { card: "28px", panel: "22px", button: "999px" },
};

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// Is the theme dark? Read it from the text color the theme really uses (light
// text = dark theme): HA's darkMode flag is false for many custom dark themes.
function isDarkTheme(el, hass) {
  const v = el ? getComputedStyle(el).getPropertyValue("--primary-text-color").trim() : "";
  let rgb = hexToRgb(v);
  if (!rgb) {
    const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
    if (m) rgb = [m[1], m[2], m[3]].map(Number);
  }
  if (rgb) return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 128;
  return !!hass?.themes?.darkMode;
}

function rgbToHex(rgb) {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/* ---------- formatting helpers ---------- */

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function makeFormatters(hass) {
  const lang = hass?.locale?.language || hass?.language || navigator.language || "en";
  const timeZone = hass?.locale?.time_zone === "local" ? undefined : hass?.config?.time_zone || undefined;
  const timeOpts = { hour: "2-digit", minute: "2-digit", timeZone };
  if (hass?.locale?.time_format === "12") timeOpts.hour12 = true;
  else timeOpts.hourCycle = "h23";
  const safe = (opts) => {
    try {
      return new Intl.DateTimeFormat(lang, opts);
    } catch (_) {
      return new Intl.DateTimeFormat("en", opts);
    }
  };
  return {
    lang,
    time: safe(timeOpts),
    weekday: safe({ weekday: "short", timeZone }),
    weekdayLong: safe({ weekday: "long", timeZone }),
    dayHeader: safe({ weekday: "long", day: "numeric", month: "short", timeZone }),
    dayKey: safe({ year: "numeric", month: "2-digit", day: "2-digit", timeZone }),
  };
}

function relativeDay(offset, lang) {
  try {
    const txt = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(offset, "day");
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  } catch (_) {
    return offset === 0 ? "Today" : "Yesterday";
  }
}

// "Today", "Yesterday", or the weekday within a week, else the date.
function dayName(date, f, now, long = true) {
  const key = f.dayKey.format(date);
  if (key === f.dayKey.format(now)) return relativeDay(0, f.lang);
  if (key === f.dayKey.format(new Date(now - DAY_MS))) return relativeDay(-1, f.lang);
  if (now - date < 6 * DAY_MS) return (long ? f.weekdayLong : f.weekday).format(date);
  return f.dayHeader.format(date);
}

// "today", "yesterday", "on Saturday", "on Saturday, 5 Dec" (follows "Cleaned").
function whenPhrase(date, f, now) {
  const key = f.dayKey.format(date);
  const rel = (n) => {
    try {
      return new Intl.RelativeTimeFormat(f.lang, { numeric: "auto" }).format(n, "day");
    } catch (_) {
      return n === 0 ? "today" : "yesterday";
    }
  };
  if (key === f.dayKey.format(now)) return rel(0);
  if (key === f.dayKey.format(new Date(now - DAY_MS))) return rel(-1);
  return "on " + (now - date < 6 * DAY_MS ? f.weekdayLong : f.dayHeader).format(date);
}

// "42 min", "1 hr 7 min", "2 days".
function formatShort(seconds, lang) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const fmt = (value, unit) => {
    try {
      return new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "short" }).format(value);
    } catch (_) {
      return `${value} ${unit}`;
    }
  };
  if (s < 60) return fmt(s, "second");
  const m = Math.floor(s / 60);
  if (m < 60) return fmt(m, "minute");
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${fmt(h, "hour")} ${fmt(m % 60, "minute")}` : fmt(h, "hour");
  return fmt(Math.floor(h / 24), "day");
}

// A duration sensor's value in seconds, whatever unit it reports in.
function durationSeconds(stateObj) {
  const v = Number(stateObj?.state);
  if (!Number.isFinite(v)) return null;
  const unit = stateObj.attributes?.unit_of_measurement;
  if (unit === "min") return v * 60;
  if (unit === "h") return v * 3600;
  if (unit === "d") return v * 86400;
  if (unit === "ms") return v / 1000;
  return v;
}

function stateText(hass, stateObj) {
  if (!stateObj) return "";
  try {
    if (hass?.formatEntityState) return hass.formatEntityState(stateObj);
  } catch (_) {
    /* fall through */
  }
  const s = String(stateObj.state).replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fanText(hass, vac) {
  try {
    if (hass?.formatEntityAttributeValue) return hass.formatEntityAttributeValue(vac, "fan_speed");
  } catch (_) {
    /* fall through */
  }
  const s = String(vac.attributes.fan_speed).replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function pressTime(st) {
  // A button entity's state is the time it was last pressed.
  const t = Date.parse(st?.s ?? st?.state);
  if (Number.isFinite(t)) return t;
  const ts = st?.lc ?? st?.lu;
  return ts != null ? ts * 1000 : Date.parse(st?.last_changed);
}

/* ---------- finding the vacuum's other sensors ---------- */

/*
 * Integrations like Roborock put battery, status, last clean and mop drying
 * in separate sensors. Look for them on the vacuum's own device first (by
 * translation key), then by entity id next to the vacuum's, then anywhere
 * (the dock is often a device of its own). Each can be set in the config.
 */
function findRelated(hass, vacuumId) {
  const states = hass?.states || {};
  const reg = hass?.entities || {};
  const device = reg[vacuumId]?.device_id;
  const base = vacuumId.split(".")[1] || "";
  const byDomain = {};
  const ids = (domain) => (byDomain[domain] ??= Object.keys(states).filter((id) => id.startsWith(domain + ".")));
  const find = (keys, anywhere = false, test = null, domain = "sensor") => {
    const sensors = ids(domain);
    const match = (id) => keys.includes(reg[id]?.translation_key) || (test && test(states[id]));
    let hit = device && sensors.find((id) => reg[id]?.device_id === device && match(id));
    if (hit) return hit;
    hit = keys.map((k) => `${domain}.${base}_${k}`).find((id) => states[id]);
    if (hit) return hit;
    if (!anywhere) return undefined;
    const all = sensors.filter((id) => match(id) || keys.some((k) => id.endsWith("_" + k)));
    return all.find((id) => id.includes(base)) || all[0];
  };
  return {
    battery: find(["battery"], false, (s) => s?.attributes?.device_class === "battery"),
    status: find(["status"]),
    last_clean_start: find(["last_clean_start", "last_clean_begin"]),
    last_clean_end: find(["last_clean_end"]),
    cleaning_time: find(["cleaning_time"]),
    cleaning_area: find(["cleaning_area"]),
    drying: find(["mop_drying_remaining_time", "dock_mop_drying_remaining_time"], true),
    vacuum_error: find(["vacuum_error"]),
    // Maintenance and dock alerts (shown with show_alerts)
    main_brush: find(["main_brush_time_left"]),
    side_brush: find(["side_brush_time_left"]),
    filter: find(["filter_time_left"]),
    sensors: find(["sensor_time_left"]),
    dock_error: find(["dock_error"], true),
    water_shortage: find(["water_shortage"], false, null, "binary_sensor"),
  };
}

/*
 * Cleaning runs from the vacuum's history (oldest first): a run starts when
 * the vacuum goes from docked/idle to cleaning and ends when it is back at
 * rest. A run already going when the window starts has no known start, so it
 * is dropped. Returns runs newest first, plus the start of a run still going.
 */
function analyzeRuns(states) {
  const runs = [];
  let prev = null;
  let start = null;
  for (const st of states || []) {
    const s = st.s ?? st.state;
    const ts = st.lc ?? st.lu;
    const t = ts != null ? ts * 1000 : Date.parse(st.last_changed);
    if (!Number.isFinite(t) || s === "unavailable" || s === "unknown" || s === prev) continue;
    if (s === "cleaning" && start === null && prev !== null && !RUNNING.has(prev)) start = t;
    else if (AT_REST.has(s)) {
      if (start !== null) runs.push({ start, end: t, seconds: (t - start) / 1000 });
      start = null;
    }
    prev = s;
  }
  // Mopping robots go back to the dock mid-run to wash the mop (and some to
  // recharge): a run that starts again within RESUME_GAP_MS is the same run.
  const merged = [];
  for (const r of runs) {
    const p = merged[merged.length - 1];
    if (p && r.start - p.end <= RESUME_GAP_MS) {
      p.end = r.end;
      p.seconds = (p.end - p.start) / 1000;
    } else merged.push({ ...r });
  }
  let runningSince = RUNNING.has(prev) ? start : null;
  const tail = merged[merged.length - 1];
  if (runningSince !== null && tail && runningSince - tail.end <= RESUME_GAP_MS) {
    runningSince = tail.start;
    merged.pop();
  }
  return { runs: merged.reverse(), runningSince };
}

// The routine whose button was pressed just before `start`.
function modeAt(presses, start) {
  let best = null;
  for (const p of presses) {
    if (p.t >= start - PRESS_BEFORE_MS && p.t <= start + PRESS_AFTER_MS && (!best || p.t > best.t)) best = p;
  }
  return best?.name || "";
}

/* ---------- the card ---------- */

class RobovacCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("robovac-card-editor");
  }

  static getStubConfig(hass) {
    const entity = Object.keys(hass?.states || {}).find((id) => id.startsWith("vacuum.")) || "";
    return { entity };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._runs = [];
    this._presses = [];
    this._runningSince = null;
    this._loaded = false;
  }

  connectedCallback() {
    // Keep running durations ticking.
    this._timer = setInterval(() => this._render(), 30000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error("Please choose a vacuum entity.");
    const routines = Array.isArray(config.routines) ? config.routines : [];
    const controls = Array.isArray(config.controls) ? config.controls : DEFAULT_CONTROLS;
    this._config = { ...DEFAULTS, ...config, routines, controls };
    this._fetchedFor = null;
    this._lastKey = null;
    this._related = null;
    if (this._hass) this.hass = this._hass;
    else this._render();
  }

  set hass(hass) {
    const prevEntities = this._hass?.entities;
    this._hass = hass;
    if (!this._config) return;
    if (!this._related || prevEntities !== hass.entities) this._related = this._findAll();
    const c = this._config;
    const vac = hass.states?.[c.entity];
    const watched = [c.entity, ...this._routineIds(), ...Object.values(this._related)].filter(Boolean);
    const fetchKey = [c.entity, c.hours_to_show, vac?.last_changed, ...this._routineIds().map((id) => hass.states?.[id]?.state)].join("|");
    if (vac && fetchKey !== this._fetchedFor) {
      this._fetchedFor = fetchKey;
      this._fetch();
    }
    const key = [
      ...watched.map((id) => {
        const s = hass.states?.[id];
        return `${s?.state}|${s?.attributes?.fan_speed}|${s?.attributes?.battery_level}`;
      }),
      hass.themes?.darkMode,
      hass.themes?.theme,
      isDarkTheme(this, hass),
      hass.locale?.language,
      hass.locale?.time_format,
      hass.locale?.time_zone,
      new Date().toDateString(),
    ].join("|");
    if (key === this._lastKey) return;
    this._lastKey = key;
    this._render();
  }

  _findAll() {
    const c = this._config;
    const found = findRelated(this._hass, c.entity);
    for (const k of Object.keys(found)) {
      if (c[`${k}_entity`]) found[k] = c[`${k}_entity`];
    }
    return found;
  }

  _routineIds() {
    return this._config.routines.map((r) => r.entity).filter((id) => id && /^(input_)?button\./.test(id));
  }

  async _fetch() {
    const c = this._config;
    const hours = Math.max(1, Number(c.hours_to_show) || DEFAULTS.hours_to_show);
    const now = Date.now();
    const ids = [c.entity, ...this._routineIds()];
    const token = (this._fetchToken = (this._fetchToken || 0) + 1);
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(now - hours * 3600e3).toISOString(),
        end_time: new Date(now + 60e3).toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      if (token !== this._fetchToken) return;
      const { runs, runningSince } = analyzeRuns(res?.[c.entity]);
      const presses = [];
      for (const r of c.routines) {
        if (!r.entity || !res?.[r.entity]) continue;
        for (const st of res[r.entity]) {
          const t = pressTime(st);
          if (Number.isFinite(t)) presses.push({ name: r.name || "", t });
        }
      }
      for (const run of runs) run.mode = modeAt(presses, run.start);
      this._runs = runs;
      this._presses = presses;
      this._runningSince = runningSince;
    } catch (err) {
      if (token !== this._fetchToken) return;
      // History is a nice-to-have: the card still works from live states.
      this._runs = [];
      this._runningSince = null;
    }
    this._loaded = true;
    this._render();
  }

  // Presses known from live states too, so a fresh press shows at once.
  _allPresses() {
    const live = this._config.routines
      .filter((r) => r.entity && this._hass?.states?.[r.entity])
      .map((r) => ({ name: r.name || "", t: pressTime(this._hass.states[r.entity]) }))
      .filter((p) => Number.isFinite(p.t));
    return [...this._presses, ...live];
  }

  getCardSize() {
    return 5 + (this._config?.show_history ? 3 : 0);
  }

  getGridOptions() {
    return { columns: 6, min_columns: 4, rows: "auto" };
  }

  /*
   * Optical centering: many icons (a water drop, say) have empty space on
   * their sides inside the 24×24 box, which pushes icon + label off centre.
   * Measure each button icon's drawn shape and cancel that space with
   * negative margins. Icons load asynchronously, so retry a few times.
   */
  _trimButtonIcons() {
    const token = (this._trimToken = (this._trimToken || 0) + 1);
    let tries = 0;
    const run = () => {
      if (token !== this._trimToken) return;
      let pending = false;
      for (const hi of this.shadowRoot.querySelectorAll(".btn ha-icon")) {
        if (hi.dataset.trimmed) continue;
        const svgIcon = hi.shadowRoot?.querySelector("ha-svg-icon");
        const path = svgIcon?.shadowRoot?.querySelector("path") || hi.shadowRoot?.querySelector("path") || hi.querySelector("path");
        const svg = path?.ownerSVGElement;
        let box = null;
        try {
          box = path?.getBBox();
        } catch (_) {
          box = null;
        }
        if (!svg || !box || !box.width) {
          pending = true;
          continue;
        }
        const vb = svg.viewBox?.baseVal;
        const vbX = vb?.width ? vb.x : 0;
        const vbW = vb?.width || 24;
        const k = hi.getBoundingClientRect().width / vbW;
        if (!k) {
          pending = true;
          continue;
        }
        const left = Math.max(0, box.x - vbX);
        const right = Math.max(0, vbX + vbW - (box.x + box.width));
        hi.style.marginLeft = `${(-left * k).toFixed(2)}px`;
        hi.style.marginRight = `${(-right * k).toFixed(2)}px`;
        hi.dataset.trimmed = "1";
      }
      if (pending && ++tries < 30) setTimeout(run, 100);
    };
    requestAnimationFrame(run);
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  _press(btn) {
    const hass = this._hass;
    const vac = this._config.entity;
    let action = btn.action;
    let target = btn.target;
    if (!action && btn.entity) {
      const domain = btn.entity.split(".")[0];
      action = {
        button: "button.press",
        input_button: "input_button.press",
        script: "script.turn_on",
        scene: "scene.turn_on",
        automation: "automation.trigger",
      }[domain] || `${domain}.toggle`;
    }
    if (!action || !action.includes(".")) return;
    if (!target) {
      if (btn.entity) target = { entity_id: btn.entity };
      else if (action.startsWith("vacuum.")) target = { entity_id: vac };
    }
    const [domain, service] = action.split(".");
    hass.callService(domain, service, btn.data || {}, target).catch((err) => {
      this.dispatchEvent(new CustomEvent("hass-notification", {
        detail: { message: `${btn.name || action}: ${err?.message || err}` }, bubbles: true, composed: true,
      }));
    });
  }

  _render() {
    if (!this._config) return;
    const c = this._config;
    const hass = this._hass;
    const vac = hass?.states?.[c.entity];
    const rel = this._related || {};
    const S = (k) => (rel[k] ? hass?.states?.[rel[k]] : undefined);
    const f = makeFormatters(hass);
    const now = new Date();

    const theme = THEMES[c.theme] || THEMES.auto;
    const dark = theme.dark ?? isDarkTheme(this, hass);
    const shape = SHAPES[c.shape] || SHAPES.rounded;
    const accent = escapeHtml(c.accent || DEFAULTS.accent);
    const rgb = hexToRgb(c.accent || DEFAULTS.accent);
    const onAccent = rgb && 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 150 ? "#ffffff" : "#1c1d21";
    const colors = ["icons", "minimal", "full"].includes(c.colors) ? c.colors : DEFAULTS.colors;
    // The panel is grey unless asked for (`panel: accent`) or in the full colour style.
    const neutralPanel = c.panel ? c.panel === "neutral" : colors !== "full";
    const icon = (name) => `<ha-icon icon="${escapeHtml(name)}"></ha-icon>`;
    const title = c.title ?? vac?.attributes?.friendly_name ?? c.entity;

    let main;
    // `show_title: false` drops the header; the card gets top padding instead.
    const noTitle = c.show_title === false;
    if (!vac) {
      main = `<div class="empty warn">Entity not found: ${escapeHtml(c.entity)}</div>`;
    } else {
      const state = vac.state;
      const running = RUNNING.has(state);
      const presses = this._allPresses();

      // Battery
      const batSt = S("battery");
      let battery = batSt ? Number(batSt.state) : Number(vac.attributes?.battery_level);
      if (!Number.isFinite(battery)) battery = null;

      // Current run: its mode, start and length
      const runStart = this._runningSince ?? (running ? Date.parse(vac.last_changed) : null);
      const mode = running && runStart ? modeAt(presses, runStart) : "";
      const timeSt = S("cleaning_time");
      const elapsed = running ? durationSeconds(timeSt) ?? (runStart ? (now - runStart) / 1000 : null) : null;
      const areaSt = S("cleaning_area");
      const area = running && areaSt && Number.isFinite(Number(areaSt.state))
        ? `${Math.round(Number(areaSt.state))} ${areaSt.attributes?.unit_of_measurement || "m²"}`
        : "";

      // Last finished run: from history, else the integration's last clean sensors
      let last = this._runs[0] || null;
      const endT = Date.parse(S("last_clean_end")?.state);
      const startT0 = Date.parse(S("last_clean_start")?.state);
      const sensorsWhole = Number.isFinite(endT) && Number.isFinite(startT0) && startT0 < endT;
      if (Number.isFinite(endT) && (sensorsWhole || !last || endT - last.end > 5 * 60e3)) {
        const startT = Date.parse(S("last_clean_start")?.state);
        const ok = Number.isFinite(startT) && startT < endT;
        last = { start: ok ? startT : null, end: endT, seconds: ok ? (endT - startT) / 1000 : null };
        last.mode = ok ? modeAt(presses, startT) : "";
      }

      // Fan speed sits in the header's corner, or in the panel label
      // ("Cleaning · Kitchen · Turbo") when `show_title: false` drops the header.
      const fan = c.show_fan_speed !== false && running && vac.attributes?.fan_speed
        ? fanText(hass, vac) : "";

      // Panel
      const status = S("status");
      const statusTxt = status ? stateText(hass, status) : stateText(hass, vac);
      const battTxt = battery != null ? `${Math.round(battery)}%` : "";
      let label;
      let big;
      let sub;
      if (state === "error") {
        // What the robot reports, e.g. "Main brush jammed", else "Error".
        const errSt = S("vacuum_error");
        const errTxt = errSt && !OK_STATES.has(String(errSt.state).toLowerCase()) ? stateText(hass, errSt) : "";
        label = "Error";
        big = errTxt || (statusTxt && statusTxt !== "Error" ? statusTxt : "Error");
        sub = battTxt ? `Battery ${battTxt}` : "";
      } else if (running) {
        const what = { cleaning: "Cleaning", paused: "Paused", returning: "Returning to dock" }[state];
        label = [what, state !== "returning" && mode, noTitle && fan].filter(Boolean).join(" · ");
        big = elapsed != null ? formatShort(elapsed, f.lang) : statusTxt;
        sub = [area && (state === "returning" ? `${area} cleaned` : `${area} so far`), battTxt && `battery ${battTxt}`]
          .filter(Boolean).join(" · ");
      } else {
        label = statusTxt;
        big = battTxt || statusTxt;
        // "Last clean yesterday · Mop · 1 hr 9 min"
        if (c.show_last_clean !== false && last) {
          sub = [`Last clean ${whenPhrase(new Date(last.end), f, now)}`, last.mode,
            last.seconds != null ? formatShort(last.seconds, f.lang) : ""].filter(Boolean).join(" · ");
        } else {
          const dockedTxt = stateText(hass, vac);
          sub = label !== dockedTxt ? dockedTxt : "";
        }
      }
      // Mop drying: a chip in the panel, only while the dock is drying.
      const dry = durationSeconds(S("drying"));
      const chips = [];
      if (c.show_drying !== false && dry > 0 && !running) {
        chips.push(`<span class="chip" data-more="${escapeHtml(rel.drying)}">${icon("mdi:heat-wave")}Mop drying · ${escapeHtml(formatShort(dry, f.lang))} left</span>`);
      }
      // Alerts (opt-in): worn consumables, dock problems, empty water tank.
      if (c.show_alerts) {
        const warn = (id, ic, text) => chips.push(`<span class="chip warn" data-more="${escapeHtml(id)}">${icon(ic)}${escapeHtml(text)}</span>`);
        for (const [key, name, hours] of WEAR) {
          const left = durationSeconds(S(key));
          if (left == null || left > hours * 3600) continue;
          warn(rel[key], "mdi:wrench-outline", left <= 0 ? `${name} · replace` : `${name} · ${formatShort(left, f.lang)} left`);
        }
        const dockErr = S("dock_error");
        if (dockErr && !OK_STATES.has(String(dockErr.state).toLowerCase())) {
          warn(rel.dock_error, "mdi:alert-circle-outline", `Dock · ${stateText(hass, dockErr)}`);
        }
        if (S("water_shortage")?.state === "on") warn(rel.water_shortage, "mdi:water-off-outline", "Water tank empty");
      }
      const chip = chips.length ? `<div class="chips">${chips.join("")}</div>` : "";
      const batColor = battery != null && battery <= 20 ? "var(--error-color, #db4437)" : "#37cf8d";
      const panel = `
        <div class="panel ${neutralPanel ? "neutral" : ""} ${state === "error" ? "is-error" : ""}" data-more="${escapeHtml(c.entity)}">
          <div class="panel-text">
            <div class="label">${escapeHtml(label)}</div>
            <div class="big ${String(big).length > 10 ? "long" : ""}">${escapeHtml(big)}</div>
            ${sub ? `<div class="sub">${escapeHtml(sub)}</div>` : ""}
            ${chip}
          </div>
          <div class="panel-icon">${icon(vac.attributes?.icon || "mdi:robot-vacuum")}</div>
          ${battery != null ? `<div class="bar"><span style="width:${Math.max(0, Math.min(100, battery))}%;background:${batColor}"></span></div>` : ""}
        </div>`;

      // Buttons: routines on one row, controls on the next
      const active = {
        "vacuum.start": state === "cleaning",
        "vacuum.pause": state === "paused",
        "vacuum.return_to_base": state === "returning",
        "vacuum.stop": false,
      };
      const button = (b, group, i) => {
        const on = group === "r" ? running && mode && b.name === mode : !!active[b.action];
        const ic = b.icon || (group === "r" ? "mdi:robot-vacuum" : "");
        // The default "Resume" reads "Start" when there is nothing to resume.
        const name = b.action === "vacuum.start" && b.name === "Resume" && (state === "docked" || state === "idle") ? "Start" : b.name;
        return `<button type="button" class="btn ${on ? "on" : ""}" data-btn="${group}${i}">${ic ? icon(ic) : ""}<span>${escapeHtml(name || "")}</span></button>`;
      };
      const row = (list, group, show = () => true) => {
        const items = list.map((b, i) => ({ b, i })).filter(({ b }) => show(b));
        if (!items.length) return "";
        const cols = items.length === 4 ? 2 : Math.min(items.length, 3);
        return `<div class="buttons" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${items.map(({ b, i }) => button(b, group, i)).join("")}</div>`;
      };
      // Smart controls: only the vacuum actions that make sense right now
      // (docked: none if there are routines; cleaning: pause, dock; paused:
      // resume, dock). Buttons with any other action always show.
      const WHEN = {
        "vacuum.start": ["paused", "idle", "error", "returning", ...(c.routines.length ? [] : ["docked"])],
        "vacuum.pause": ["cleaning", "returning"],
        "vacuum.return_to_base": ["cleaning", "paused", "idle", "error"],
        "vacuum.stop": ["cleaning", "paused", "returning"],
        "vacuum.locate": ["cleaning", "paused", "idle", "error", "returning", "docked"],
      };
      const showControl = (b) => c.smart_controls === false || !WHEN[b.action] || b.entity || WHEN[b.action].includes(state);

      // History
      let history = "";
      if (c.show_history) {
        const runs = this._runs.slice(0, Math.max(1, Number(c.max_items) || DEFAULTS.max_items));
        if (!this._loaded) history = `<div class="empty">Loading…</div>`;
        else if (!runs.length) history = `<div class="empty">No cleanings in the last ${escapeHtml(Math.round((Number(c.hours_to_show) || 168) / 24))} days</div>`;
        else {
          const groups = [];
          for (const r of runs) {
            const key = f.dayKey.format(r.end);
            let g = groups[groups.length - 1];
            if (!g || g.key !== key) groups.push((g = { key, title: dayName(new Date(r.end), f, now), rows: [] }));
            g.rows.push(r);
          }
          history = groups.map((g) => `<div class="day">${escapeHtml(g.title)}</div>` + g.rows.map((r) => {
            const start = new Date(r.start);
            const startTxt = (f.dayKey.format(start) !== g.key ? f.weekday.format(start) + " " : "") + f.time.format(start);
            return `<div class="row"><span class="row-icon">${icon("mdi:robot-vacuum")}</span><span class="range">${escapeHtml(startTxt)}<span class="arrow">→</span>${escapeHtml(f.time.format(r.end))}${r.mode ? `<span class="mode">${escapeHtml(r.mode)}</span>` : ""}</span><span class="pill">${escapeHtml(formatShort(r.seconds, f.lang))}</span></div>`;
          }).join("")).join("");
        }
        history = `<div class="history">${history}</div>`;
      }

      main = `
        ${noTitle ? "" : `<div class="header" data-more="${escapeHtml(c.entity)}"><div class="title">${escapeHtml(title)}</div>${fan ? `<div class="corner">${escapeHtml(fan)}</div>` : ""}</div>`}
        ${panel}
        ${row(c.routines, "r")}
        ${row(c.controls, "c", showControl)}
        ${history}`;
    }

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          --bg: ${theme.bg};
          background: var(--bg);
          color: ${theme.text};
          overflow: hidden;
          padding-bottom: 8px;
          ${shape.card ? `border-radius: ${shape.card};` : ""}
          --accent: ${accent};
          --accent-text: color-mix(in srgb, var(--accent) ${dark ? "85%, white" : "60%, black"});
          --tint: color-mix(in srgb, var(--accent) ${dark ? 14 : 13}%, transparent);
          --muted: ${theme.muted};
          --soft: ${theme.soft};
        }
        [data-more] { cursor: pointer; }
        .header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 18px 20px 12px; }
        .title { font-size: 22px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .corner { font-size: 13px; color: var(--muted); white-space: nowrap; }
        .no-title { padding-top: 14px; }
        .panel {
          margin: 0 14px 12px; padding: 16px 18px; border-radius: ${shape.panel};
          background: var(--tint); display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
        }
        .panel-text { flex: 1; min-width: 0; }
        .label { font-size: 13px; font-weight: 500; color: var(--accent-text); }
        .panel.neutral { background: var(--soft); }
        .neutral .label { color: var(--muted); }
        .neutral .panel-icon { background: color-mix(in srgb, currentColor 12%, transparent); color: inherit; }
        .is-error .label { color: var(--error-color, #db4437); }
        .big { font-size: 36px; font-weight: 500; line-height: 42px; font-variant-numeric: tabular-nums; }
        .big.long { font-size: 24px; line-height: 30px; margin: 4px 0 2px; }
        .sub { font-size: 13px; color: var(--muted); }
        .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .chip {
          display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px; border-radius: 999px;
          font-size: 12px; font-weight: 500; background: color-mix(in srgb, currentColor 9%, transparent); --mdc-icon-size: 16px;
        }
        .chip.warn { color: var(--warning-color, #ffa600); background: color-mix(in srgb, var(--warning-color, #ffa600) 14%, transparent); }
        /* battery bar: full panel width, under the icon too; the empty part is a visible track */
        .bar { flex: 1 0 100%; margin-top: 2px; height: 4px; border-radius: 2px; background: color-mix(in srgb, currentColor 14%, transparent); overflow: hidden; }
        .bar span { display: block; height: 100%; }
        .panel-icon {
          flex: 0 0 52px; height: 52px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
          color: ${onAccent}; background: var(--accent); --mdc-icon-size: 28px;
        }
        .buttons { display: grid; gap: 8px; padding: 0 14px 8px; }
        .btn {
          min-width: 0; height: 48px; border: 0; border-radius: ${shape.button}; padding: 0 8px;
          display: flex; align-items: center; justify-content: center; gap: 10px;
          background: var(--soft); color: inherit; font: inherit; font-size: 14px; font-weight: 500;
          cursor: pointer; --mdc-icon-size: 20px; transition: filter 0.15s, transform 0.1s;
          -webkit-tap-highlight-color: transparent;
        }
        .btn span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .btn:hover { filter: brightness(${dark ? 1.25 : 0.96}); }
        .btn:active { transform: scale(0.97); }
        .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        .btn.on { background: var(--tint); color: var(--accent-text); }
        .row { display: flex; align-items: center; gap: 16px; height: 48px; padding: 0 20px; }
        .row-icon { display: flex; color: var(--muted); --mdc-icon-size: 24px; }
        .history .row-icon { color: var(--accent); }
        .pill {
          flex: 0 0 auto; font-size: 13px; font-weight: 500; padding: 4px 10px; border-radius: 999px;
          color: var(--accent-text); background: var(--tint);
        }
        .history { margin-top: 4px; border-top: 1px solid ${theme.line}; }
        .day { padding: 14px 20px 4px; font-size: 13px; font-weight: 500; color: var(--accent-text); }
        .range { flex: 1; min-width: 0; font-size: 15px; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .arrow { margin: 0 6px; color: var(--muted); }
        .mode { margin-left: 8px; font-size: 13px; color: var(--muted); }
        .empty { padding: 20px 0 12px; color: var(--muted); text-align: center; }
        .empty.warn { color: var(--error-color, #db4437); }
        /* colour styles */
        .c-icons .neutral .panel-icon, .c-icons .btn:not(.on) ha-icon, .c-icons .chip:not(.warn) ha-icon { color: var(--accent); }
        .c-icons .day, .c-minimal .day { color: var(--muted); }
        .c-icons .pill, .c-minimal .pill { color: inherit; background: var(--soft); }
        .c-minimal .history .row-icon { color: var(--muted); }
      </style>
      <ha-card class="${noTitle ? "no-title " : ""}c-${colors}">${main}</ha-card>`;

    this._trimButtonIcons();
    for (const el of this.shadowRoot.querySelectorAll("[data-btn]")) {
      const id = el.dataset.btn;
      const list = id[0] === "r" ? c.routines : c.controls;
      const btn = list[Number(id.slice(1))];
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (btn) this._press(btn);
      });
    }
    for (const el of this.shadowRoot.querySelectorAll("[data-more]")) {
      el.addEventListener("click", () => el.dataset.more && this._moreInfo(el.dataset.more));
    }
  }
}

/* ---------- visual editor ---------- */

const EDITOR_SCHEMA = [
  { name: "entity", required: true, selector: { entity: { domain: "vacuum" } } },
  { name: "title", selector: { text: {} } },
  {
    type: "grid",
    name: "",
    schema: [
      {
        name: "theme",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: "Follow Home Assistant theme" },
              { value: "bubble", label: "Match Bubble Card" },
              { value: "black", label: "Black" },
              { value: "white", label: "White" },
            ],
          },
        },
      },
      {
        name: "shape",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "rounded", label: "Rounded" },
              { value: "pill", label: "Pill" },
            ],
          },
        },
      },
      { name: "accent", selector: { color_rgb: {} } },
      {
        name: "colors",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "icons", label: "Accent on icons" },
              { value: "minimal", label: "Minimal (grey)" },
              { value: "full", label: "Full accent" },
            ],
          },
        },
      },
    ],
  },
  {
    type: "grid",
    name: "",
    schema: [
      { name: "show_title", selector: { boolean: {} } },
      { name: "show_last_clean", selector: { boolean: {} } },
      { name: "show_drying", selector: { boolean: {} } },
      { name: "show_fan_speed", selector: { boolean: {} } },
      { name: "show_history", selector: { boolean: {} } },
      { name: "smart_controls", selector: { boolean: {} } },
      { name: "show_alerts", selector: { boolean: {} } },
    ],
  },
  {
    type: "expandable",
    name: "",
    title: "History and sensors",
    schema: [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "hours_to_show", selector: { number: { min: 1, max: 2160, mode: "box", unit_of_measurement: "h" } } },
          { name: "max_items", selector: { number: { min: 1, max: 50, mode: "box" } } },
        ],
      },
      { name: "battery_entity", selector: { entity: { domain: "sensor" } } },
      { name: "status_entity", selector: { entity: { domain: "sensor" } } },
      { name: "drying_entity", selector: { entity: { domain: "sensor" } } },
      { name: "last_clean_end_entity", selector: { entity: { domain: "sensor" } } },
      { name: "cleaning_time_entity", selector: { entity: { domain: "sensor" } } },
      { name: "cleaning_area_entity", selector: { entity: { domain: "sensor" } } },
    ],
  },
];

const EDITOR_LABELS = {
  entity: "Vacuum",
  title: "Title (default: the vacuum's name)",
  theme: "Theme",
  shape: "Shape",
  accent: "Accent color",
  colors: "Colour style",
  show_title: "Title",
  show_last_clean: "Last cleaning",
  show_drying: "Mop drying (while drying)",
  show_fan_speed: "Fan speed (while cleaning)",
  show_history: "Cleaning history",
  smart_controls: "Smart controls (only what makes sense now)",
  show_alerts: "Maintenance and dock alerts",
  hours_to_show: "History: look back",
  max_items: "History: max runs",
  battery_entity: "Battery sensor (found automatically)",
  status_entity: "Status sensor (found automatically)",
  drying_entity: "Mop drying time sensor (found automatically)",
  last_clean_end_entity: "Last clean end sensor (found automatically)",
  cleaning_time_entity: "Cleaning time sensor (found automatically)",
  cleaning_area_entity: "Cleaning area sensor (found automatically)",
};

const BUTTON_SCHEMA = [
  {
    type: "grid",
    name: "",
    schema: [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ],
  },
  { name: "entity", selector: { entity: { domain: ["button", "input_button", "script", "scene", "automation", "switch"] } } },
  { name: "action", selector: { text: {} } },
];

const BUTTON_LABELS = {
  name: "Name",
  icon: "Icon",
  entity: "Entity to run (button, script, scene…)",
  action: "Or an action, e.g. vacuum.start",
};

const clean = (obj) => {
  const out = { ...obj };
  for (const k of Object.keys(out)) {
    if (out[k] === "" || out[k] === undefined || out[k] === null) delete out[k];
  }
  return out;
};

class RobovacCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  _emit(config) {
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  _update() {
    if (!this._config || !this._hass) return;
    if (!this._form) {
      const style = document.createElement("style");
      style.textContent = `
        .rv-section { margin: 24px 0 8px; font-size: 16px; font-weight: 500; }
        .rv-help { margin: 0 0 8px; font-size: 13px; color: var(--secondary-text-color); }
        .rv-item { border: 1px solid var(--divider-color); border-radius: 12px; padding: 4px 12px 12px; margin-bottom: 8px; }
        .rv-tools { display: flex; justify-content: flex-end; gap: 4px; }
        .rv-tools button, .rv-add {
          border: 0; background: none; color: var(--secondary-text-color); cursor: pointer;
          padding: 6px; border-radius: 50%; --mdc-icon-size: 20px; display: inline-flex;
        }
        .rv-tools button:hover { background: var(--secondary-background-color); }
        .rv-tools button:disabled { opacity: 0.3; cursor: default; }
        .rv-add { border-radius: 8px; color: var(--primary-color); gap: 6px; align-items: center; font: inherit; font-weight: 500; padding: 8px 10px; }
        .rv-reset { margin-left: 8px; color: var(--secondary-text-color); }
      `;
      this.appendChild(style);
      this._form = document.createElement("ha-form");
      this._form.schema = EDITOR_SCHEMA;
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] ?? s.name;
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const v = { ...ev.detail.value };
        if (Array.isArray(v.accent)) v.accent = rgbToHex(v.accent);
        else if (v.accent === undefined && this._config.accent && !hexToRgb(this._config.accent)) v.accent = this._config.accent;
        const config = clean(v);
        // Keep YAML tidy: leave out anything at its default.
        for (const k of Object.keys(DEFAULTS)) if (config[k] === DEFAULTS[k]) delete config[k];
        this._emit(config);
      });
      this.appendChild(this._form);
      this._lists = {};
      for (const [key, title, help] of [
        ["routines", "Routine buttons", "Your cleaning routines or rooms, in one row. Each runs a button, script or scene, or calls an action. The last one pressed shows as the current and last mode."],
        ["controls", "Control buttons", "Start, pause and dock by default. Remove them all to hide the row."],
      ]) {
        const head = document.createElement("div");
        head.className = "rv-section";
        head.textContent = title;
        const p = document.createElement("p");
        p.className = "rv-help";
        p.textContent = help;
        const box = document.createElement("div");
        this.append(head, p, box);
        this._lists[key] = { box, shape: null, forms: [] };
      }
    }
    this._form.hass = this._hass;
    this._form.data = {
      ...DEFAULTS,
      ...this._config,
      accent: hexToRgb(this._config.accent || DEFAULTS.accent) || undefined,
    };
    this._renderList("routines", Array.isArray(this._config.routines) ? this._config.routines : []);
    this._renderList("controls", Array.isArray(this._config.controls) ? this._config.controls : DEFAULT_CONTROLS);
  }

  _setList(key, list) {
    const config = { ...this._config };
    if (key === "controls" && JSON.stringify(list) === JSON.stringify(DEFAULT_CONTROLS)) delete config.controls;
    else if (key === "routines" && !list.length) delete config.routines;
    else config[key] = list;
    this._emit(config);
    this._update();
  }

  // Rebuilt only when buttons are added, moved or removed, so typing keeps focus.
  _renderList(key, list) {
    const L = this._lists[key];
    const shape = String(list.length);
    if (L.shape === shape) {
      L.forms.forEach((form, i) => {
        form.hass = this._hass;
        form.data = list[i];
      });
      return;
    }
    L.shape = shape;
    L.box.innerHTML = "";
    L.forms = [];
    list.forEach((item, i) => {
      const wrap = document.createElement("div");
      wrap.className = "rv-item";
      const tools = document.createElement("div");
      tools.className = "rv-tools";
      const tool = (icon, label, disabled, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.title = label;
        b.setAttribute("aria-label", label);
        b.disabled = disabled;
        b.innerHTML = `<ha-icon icon="${icon}"></ha-icon>`;
        b.addEventListener("click", fn);
        tools.appendChild(b);
      };
      const current = () => (key === "controls" && !Array.isArray(this._config.controls) ? DEFAULT_CONTROLS : this._config[key] || []);
      tool("mdi:arrow-up", "Move up", i === 0, () => {
        const l = [...current()];
        [l[i - 1], l[i]] = [l[i], l[i - 1]];
        L.shape = null;
        this._setList(key, l);
      });
      tool("mdi:arrow-down", "Move down", i === list.length - 1, () => {
        const l = [...current()];
        [l[i + 1], l[i]] = [l[i], l[i + 1]];
        L.shape = null;
        this._setList(key, l);
      });
      tool("mdi:delete-outline", "Remove", false, () => {
        const l = current().filter((_, j) => j !== i);
        this._setList(key, l);
      });
      const form = document.createElement("ha-form");
      form.schema = BUTTON_SCHEMA;
      form.computeLabel = (s) => BUTTON_LABELS[s.name] ?? s.name;
      form.hass = this._hass;
      form.data = item;
      form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const l = [...current()];
        l[i] = clean(ev.detail.value);
        this._setList(key, l);
      });
      wrap.append(tools, form);
      L.box.appendChild(wrap);
      L.forms.push(form);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.className = "rv-add";
    add.innerHTML = `<ha-icon icon="mdi:plus"></ha-icon>Add button`;
    add.addEventListener("click", () => {
      const l = [...(key === "controls" && !Array.isArray(this._config.controls) ? DEFAULT_CONTROLS : this._config[key] || [])];
      l.push(key === "routines" ? { name: "", icon: "mdi:robot-vacuum" } : { name: "", icon: "mdi:gesture-tap-button" });
      this._setList(key, l);
    });
    L.box.appendChild(add);
    if (key === "controls") {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "rv-add rv-reset";
      reset.textContent = "Reset to start / pause / dock";
      reset.addEventListener("click", () => {
        L.shape = null;
        this._setList("controls", DEFAULT_CONTROLS);
      });
      L.box.appendChild(reset);
    }
  }
}

if (!customElements.get("robovac-card")) customElements.define("robovac-card", RobovacCard);
if (!customElements.get("robovac-card-editor")) customElements.define("robovac-card-editor", RobovacCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "robovac-card")) {
  window.customCards.push({
    type: "robovac-card",
    name: "Robovac card",
    description: "Robot vacuum: state, your routine buttons, start/pause/dock, last cleaning and mop drying.",
    preview: true,
  });
}

console.info(`%c ROBOVAC-CARD %c v${CARD_VERSION} `, "color:#1c1d21;background:#4FC3F7;font-weight:700", "color:#4FC3F7;background:#1c1d21");
})();
