/**
 * The clock of the place you chose. Mexico's night runs from 01:00 to 13:00 on a clock in Madrid,
 * so nights, hours and dates must come from the place's own time zone, never from this device's.
 * Every page uses this file instead of getHours(), getDate() or new Date("…T12:00:00") for real moments.
 *
 *   NAClock.use("America/Mexico_City")   set by js/store.js whenever the place changes ("" = this device's zone)
 *   NAClock.at("2026-12-23", 12)         the moment it is 12:00 there on that date
 *   NAClock.parts(date)                  { y, m, d, h, min } on the clock there
 *   NAClock.text(date, locale, opts)     toLocaleString in that zone
 *   NAClock.guess(lon) / lookup(lat, lon)  the zone of a place: rough at once / exact from Open-Meteo
 */
(function () {
  const HOUR = 3600000, STEP = 900000; // zones only change on a quarter of an hour
  const pad = (n) => String(n).padStart(2, "0");
  let zone = "", fmt = null, cache = new Map();

  function valid(z) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: z });
      return !!z;
    } catch (e) {
      return false;
    }
  }
  function device() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (e) {
      return "";
    }
  }
  function use(z) {
    z = valid(z) ? z : "";
    if (z === zone) return;
    zone = z;
    cache = new Map();
    fmt = z ? new Intl.DateTimeFormat("en-US", { timeZone: z, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }) : null;
  }

  const deviceOffset = (t) => -new Date(t).getTimezoneOffset() * 60000;
  /** Milliseconds to add to UTC to read the clock there. */
  function offset(t) {
    if (!zone) return deviceOffset(t);
    const k = Math.floor(t / STEP);
    let o = cache.get(k);
    if (o === undefined) {
      const p = {};
      fmt.formatToParts(new Date(k * STEP)).forEach((x) => (p[x.type] = +x.value));
      o = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - k * STEP;
      if (cache.size > 20000) cache.clear();
      cache.set(k, o);
    }
    return o;
  }

  function parts(date) {
    const u = new Date(+date + offset(+date));
    return { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate(), h: u.getUTCHours(), min: u.getUTCMinutes() };
  }
  const dateStr = (date) => {
    const p = parts(date);
    return p.y + "-" + pad(p.m) + "-" + pad(p.d);
  };
  /** The moment the clock there shows this time. */
  function at(ds, h, min) {
    const [y, m, d] = ds.split("-").map(Number);
    const wall = Date.UTC(y, m - 1, d, h || 0, min || 0);
    let t = wall - offset(wall);
    t = wall - offset(t); // again, in case the clocks change in between
    return new Date(t);
  }
  /** "2026-12-31" + 1 = "2027-01-01" */
  function addDays(ds, n) {
    const [y, m, d] = ds.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const text = (date, locale, opts) => date.toLocaleString(locale, zone ? Object.assign({}, opts, { timeZone: zone }) : opts);
  /** First whole hour on the clock there, at or after this moment. */
  const nextHour = (t) => Math.ceil((+t + offset(+t)) / HOUR) * HOUR - offset(+t);
  /** Minutes this place is ahead of the device's clock (negative = behind). */
  const ahead = (t) => (offset(t) - deviceOffset(t)) / 60000;

  /** Rough zone until the exact one arrives: the device's own if the place could share it, or by longitude. */
  function guess(lon) {
    const sun = lon / 15;
    if (Math.abs(sun - deviceOffset(Date.now()) / HOUR) <= 3) return "";
    const n = Math.round(sun);
    return n === 0 ? "Etc/GMT" : "Etc/GMT" + (n > 0 ? "-" : "+") + Math.abs(n); // the Etc names have the sign the other way round
  }
  /** Exact zone, from the weather service (place rounded to about 1 km, like the forecast). */
  async function lookup(lat, lon) {
    const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(2) + "&longitude=" + lon.toFixed(2) + "&timezone=auto&forecast_days=1&current=is_day");
    if (!res.ok) throw new Error("Time zone service answered " + res.status);
    const z = (await res.json()).timezone;
    if (!valid(z)) throw new Error("Unknown time zone " + z);
    return z;
  }

  window.NAClock = { use, at, parts, dateStr, addDays, daysBetween, text, nextHour, ahead, guess, lookup, device, valid, id: () => zone };
})();
