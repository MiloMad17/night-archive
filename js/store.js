/**
 * Shared settings (location, date, telescope) and tonight's results.
 * Saved only in this browser. Every page reads from here, and listens for
 * the "sky:change" event to redraw when a setting changes.
 */
(function () {
  const P = window.Planner;
  const C = window.NAClock;
  const KEY = "nightArchive.settings";
  const DATE_KEY = "nightArchive.date"; // per tab, so a new visit starts at "tonight"

  const pad = (n) => String(n).padStart(2, "0");
  const toDateStr = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

  function todayStr() {
    // Before 6 am you are still in "last night" (on the clock of the place you chose)
    const now = new Date();
    return C.addDays(C.dateStr(now), C.parts(now).h < 6 ? -1 : 0);
  }

  const cityZone = (s) => (P.CITIES.find((c) => Math.abs(c.lat - s.lat) < 0.05 && Math.abs(c.lon - s.lon) < 0.05) || {}).tz || null;

  function load() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(KEY));
    } catch (e) {}
    if (!s) {
      // Move over settings saved by the first version of the planner
      try {
        const old = JSON.parse(localStorage.getItem("nightArchive.tonight")) || {};
        if (isFinite(parseFloat(old.lat))) {
          const lat = parseFloat(old.lat);
          const lon = parseFloat(old.lon);
          const near = P.CITIES.find((c) => Math.abs(c.lat - lat) < 0.05 && Math.abs(c.lon - lon) < 0.05);
          s = { lat, lon, place: near ? near.name : lat.toFixed(2) + "°, " + lon.toFixed(2) + "°", scope: old.scope };
        }
      } catch (e) {}
    }
    s = s || {};
    const city = P.CITIES[0];
    return {
      lat: isFinite(s.lat) ? s.lat : city.lat,
      lon: isFinite(s.lon) ? s.lon : city.lon,
      place: s.place || city.name,
      scope: P.SCOPES.some((x) => x.id === s.scope) ? s.scope : P.SCOPES[0].id,
      // How dark the sky is where you shoot: changes the total time a target needs (shoot-plan.js)
      skyDark: ["city", "suburb", "village", "dark"].includes(s.skyDark) ? s.skyDark : "suburb",
      // Sky brightness overhead at this place, from the light pollution atlas (js/skyglow.js); null = not looked up
      sqm: typeof s.sqm === "number" && isFinite(s.sqm) ? s.sqm : null,
      // Time zone of the place, such as "America/Mexico_City" (js/clock.js); null = not known yet
      tz: C.valid(s.tz) ? s.tz : cityZone({ lat: isFinite(s.lat) ? s.lat : city.lat, lon: isFinite(s.lon) ? s.lon : city.lon }),
      // Clock: "auto" follows the browser (24-hour in Europe), or "24" / "12"
      clock: ["auto", "24", "12"].includes(s.clock) ? s.clock : "auto",
      // Interface language
      lang: ["en", "es"].includes(s.lang) ? s.lang : (navigator.language || "").toLowerCase().startsWith("es") ? "es" : "en",
    };
  }

  let settings = load();
  const useZone = () => C.use(settings.tz || C.guess(settings.lon));
  useZone();
  let date = null;
  try {
    date = sessionStorage.getItem(DATE_KEY);
  } catch (e) {}
  if (!date || date < todayStr()) date = todayStr();

  let cache = { key: "", value: null };

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch (e) {}
    try {
      sessionStorage.setItem(DATE_KEY, date);
    } catch (e) {}
  }

  function get() {
    return Object.assign({}, settings, { date });
  }

  function set(patch) {
    const wasTonight = date === todayStr();
    const moved = ("lat" in patch && patch.lat !== settings.lat) || ("lon" in patch && patch.lon !== settings.lon);
    if ("date" in patch) date = patch.date;
    // a different place has a different sky: forget the old value unless the new one comes with it
    if (moved) settings.sqm = settings.tz = null;
    ["lat", "lon", "place", "scope", "skyDark", "sqm", "tz", "clock", "lang"].forEach((k) => {
      if (k in patch) settings[k] = patch[k];
    });
    if (moved && !settings.tz) settings.tz = cityZone(settings);
    if (moved || "tz" in patch) {
      useZone();
      if (wasTonight && !("date" in patch)) date = todayStr(); // "tonight" there can be another date
    }
    save();
    document.dispatchEvent(new CustomEvent("sky:change", { detail: get() }));
    if (moved) findZone();
  }

  let zoneUnsure = false;
  /** A place without a known time zone: ask for it, and redraw only if it changes something. */
  function findZone() {
    zoneUnsure = false;
    if (settings.tz || typeof fetch !== "function") return;
    const redraw = () => document.dispatchEvent(new CustomEvent("sky:change", { detail: get() }));
    const rough = C.id() !== ""; // guessed from the longitude, not this device's own zone
    const { lat, lon } = settings;
    C.lookup(lat, lon).then(
      (tz) => {
        if (settings.lat !== lat || settings.lon !== lon || settings.tz) return;
        const now = Date.now(), clock = () => [now, now + 182 * 86400000].map((t) => C.ahead(t)).join();
        const wasTonight = date === todayStr(), before = clock();
        settings.tz = tz;
        useZone();
        if (wasTonight) date = todayStr();
        save();
        if (rough || clock() !== before) redraw();
      },
      () => {
        // offline: the rough zone stays, and the line under the title says so (js/ui.js)
        if (settings.lat !== lat || settings.lon !== lon || settings.tz || !rough) return;
        zoneUnsure = true;
        redraw();
      }
    );
  }

  function evaluate(t, night, scope, fov) {
    const r = P.evaluateTarget(t, night, settings.lat, settings.lon, fov);
    // what this telescope can really capture: the impossible ones sink in the ranking
    r.cap = P.capability ? P.capability(t, scope) : { key: "easy" };
    if (r.cap.key === "hard") r.score *= r.cap.reason === "small" ? 0.55 : 0.8; // a speck in the frame ranks well below a good fit
    if (r.cap.key === "no") r.score *= 0.35;
    if (t.lesser) r.score *= 0.9; // equally high up, the famous one goes first (the rating stays as it is)
    return r;
  }

  /** Tonight's result for an object of the whole catalogue (js/catalogue.js), which isn't in the list. */
  function rate(t) {
    const s = sky();
    if (s.night.level === "none") return null;
    return s.byId[t.id] || (s.byId[t.id] = evaluate(t, s.night, s.scope, s.fov));
  }

  /** Objects from the catalogue that you opened: found by id (plans, projects, links), never ranked. */
  function withExtras(v) {
    if (v.night.level !== "none") P.TARGETS.forEach((t) => t.extra && !v.byId[t.id] && (v.byId[t.id] = evaluate(t, v.night, v.scope, v.fov)));
    return v;
  }

  /** Everything a page needs for tonight, computed once per setting change. */
  function sky() {
    const scope = P.SCOPES.find((x) => x.id === settings.scope) || P.SCOPES[0];
    const key = [date, settings.lat, settings.lon, settings.scope, settings.skyDark, scope.aperture, scope.focal, scope.sensorW, window.NAObs ? window.NAObs.sig() : "", C.id()].join("|");
    if (cache.key === key) return withExtras(cache.value);
    const fov = P.scopeFov(scope);
    const night = P.computeNight(date, settings.lat, settings.lon);
    const results =
      night.level === "none"
        ? []
        : P.TARGETS.filter((t) => !t.extra).map((t) => evaluate(t, night, scope, fov)).sort((a, b) => b.score - a.score);
    // Sun, Moon and planets (solar.js): kept apart from the deep-sky list
    const solar = window.NASolar ? window.NASolar.evaluate(night, settings.lat, settings.lon, fov, date).sort((a, b) => b.score - a.score) : [];
    const value = {
      settings: get(), scope, fov, night, results,
      byId: Object.fromEntries(results.map((r) => [r.target.id, r])),
      solar,
      solarById: Object.fromEntries(solar.map((r) => [r.target.id, r])),
    };
    cache = { key, value };
    return withExtras(value);
  }

  findZone();
  window.NAStore = { get, set, sky, rate, todayStr, toDateStr, zoneUnsure: () => zoneUnsure };
})();
