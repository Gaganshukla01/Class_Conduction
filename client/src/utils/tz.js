// ---------------------------------------------------------------------------
// Time zones.
//  * Classes are saved in INSTITUTE time (IST by default): a UTC-midnight date + "HH:mm".
//  * Every person has their own time zone (chosen at sign-up, changeable in the profile).
//  * classStartDate() turns a class into the REAL instant; everything that is shown is formatted
//    in the person's own zone, so 6:00 PM IST appears as 7:30 AM for somebody in New York.
// ---------------------------------------------------------------------------
export const INSTITUTE_TZ = import.meta.env?.VITE_INSTITUTE_TZ || "Asia/Kolkata";
export const INSTITUTE_OFFSET_MIN = Number(import.meta.env?.VITE_INSTITUTE_OFFSET_MIN ?? 330);

export const isValidTimeZone = (tz) => {
  if (!tz || typeof tz !== "string") return false;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
};

export const browserTimeZone = () => {
  try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return isValidTimeZone(z) ? z : INSTITUTE_TZ; } catch { return INSTITUTE_TZ; }
};

let activeTz = null; // the logged-in person's zone (null = just use the browser's)
const listeners = new Set();
export const getActiveTimeZone = () => activeTz || browserTimeZone();
export const setActiveTimeZone = (tz) => {
  const next = isValidTimeZone(tz) ? tz : null;
  if (next === activeTz) return;
  activeTz = next;
  listeners.forEach((fn) => fn(activeTz));
};
export const onTimeZoneChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// Every toLocale*String() call without its own `timeZone` now uses the person's zone. A date-only value that sits exactly
// on UTC midnight (how class / due dates are stored) is shown as that calendar day, never shifted to the day before.
let patched = false;
export function installTimeZonePatch() {
  if (patched || typeof Date === "undefined") return;
  patched = true;
  const isUtcMidnight = (d) => d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  const hasClock = (o) => o && (o.hour || o.minute || o.second || o.timeStyle || o.dateStyle);
  for (const name of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) {
    const original = Date.prototype[name];
    Date.prototype[name] = function (locales, options) {
      if (activeTz && !(options && options.timeZone)) {
        const dateOnlyDay = name === "toLocaleDateString" && !hasClock(options) && isUtcMidnight(this);
        options = { ...(options || {}), timeZone: dateOnlyDay ? "UTC" : activeTz };
      }
      return original.call(this, locales, options);
    };
  }
}

// ---- class instants ----
const parseHM = (classTime = "") => {
  const m = String(classTime).trim().match(/^(\d{1,2}):?(\d{2})?\s*(AM|PM)?$/i);
  if (!m) return { hours: 0, minutes: 0 };
  let hours = parseInt(m[1], 10);
  const minutes = m[2] ? parseInt(m[2], 10) : 0;
  const p = m[3]?.toUpperCase();
  if (p === "PM" && hours < 12) hours += 12;
  if (p === "AM" && hours === 12) hours = 0;
  return { hours, minutes };
};

// the real moment the class starts (classTime is institute time)
export const classInstant = (cls) => {
  const d = new Date(cls.classDate);
  const { hours, minutes } = parseHM(cls.classTime);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hours, minutes) - INSTITUTE_OFFSET_MIN * 60000);
};

// ---- lists for the pickers ----
const COMMON = [
  ["Asia/Kolkata", "India (IST)"],
  ["America/New_York", "US Eastern (EST/EDT)"],
  ["America/Chicago", "US Central (CST/CDT)"],
  ["America/Denver", "US Mountain (MST/MDT)"],
  ["America/Los_Angeles", "US Pacific (PST/PDT)"],
  ["America/Toronto", "Canada - Toronto"],
  ["Europe/London", "UK (GMT/BST)"],
  ["Europe/Paris", "Central Europe (CET/CEST)"],
  ["Asia/Dubai", "UAE / Gulf (GST)"],
  ["Asia/Singapore", "Singapore (SGT)"],
  ["Australia/Sydney", "Australia - Sydney (AEST/AEDT)"],
  ["Pacific/Auckland", "New Zealand (NZST/NZDT)"],
];

export const offsetLabel = (tz, at = new Date()) => {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value || "";
    return part.replace("GMT", "UTC") || "UTC";
  } catch { return ""; }
};

export const timeZoneOptions = () => {
  let all = [];
  try { all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []; } catch { all = []; }
  const common = COMMON.map(([value, label]) => ({ value, label: `${label} - ${offsetLabel(value)}` }));
  const known = new Set(common.map((c) => c.value));
  const rest = all.filter((z) => !known.has(z)).map((z) => ({ value: z, label: `${z.replace(/_/g, " ")} - ${offsetLabel(z)}` }));
  return { common, rest };
};

export const shortZoneName = (tz, at = new Date()) => {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value || tz; } catch { return tz; }
};
