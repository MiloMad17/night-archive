/**
 * Night Archive — planner core.
 * Pure maths on top of astro.js: the night (Sun, Moon, darkness),
 * and for each target its altitude, Moon interference, score and framing.
 * No page code here, so every page can use it.
 */
(function () {
  const A = window.Astro;
  const TARGETS = window.NIGHT_ARCHIVE_TARGETS || [];
  const SCOPES = window.NIGHT_ARCHIVE_TELESCOPES || [];
  const TYPE_LABELS = window.NIGHT_ARCHIVE_TYPE_LABELS || {};

  /*
   * Objects from the whole catalogue (js/catalogue.js) that you opened: kept in this browser, so plans,
   * projects and links to them keep working. extra: true keeps them out of the rankings and counts.
   */
  const EXTRA_KEY = "nightArchive.extra";
  const EXTRA_MAX = 200;
  const known = (id) => TARGETS.some((t) => t.id === id);
  const goodExtra = (t) => !!(t && /^[a-z0-9-]{3,24}$/.test(t.id) && typeof t.name === "string" && typeof t.code === "string" && TYPE_LABELS[t.type] &&
    isFinite(t.ra) && isFinite(t.dec) && Array.isArray(t.size) && t.size.length === 2 && t.size.every((x) => isFinite(x) && x >= 0) && (t.mag == null || isFinite(t.mag)));
  function readExtras() {
    try {
      const v = JSON.parse(localStorage.getItem(EXTRA_KEY));
      return Array.isArray(v) ? v.filter(goodExtra) : [];
    } catch (e) {
      return [];
    }
  }
  readExtras().forEach((t) => known(t.id) || TARGETS.push(Object.assign({}, t, { extra: true })));

  /** Use an object from the catalogue like a normal target. True when it was saved for next time too. */
  function addExtra(t) {
    if (!goodExtra(t)) return false;
    if (!known(t.id)) TARGETS.push(Object.assign({}, t, { extra: true }));
    try {
      const list = readExtras().filter((x) => x.id !== t.id && !TARGETS.some((y) => y.id === x.id && !y.extra));
      localStorage.setItem(EXTRA_KEY, JSON.stringify(list.concat(t).slice(-EXTRA_MAX)));
      return readExtras().some((x) => x.id === t.id);
    } catch (e) {
      return false;
    }
  }

  const STEP_MIN = 10; // sample the night every 10 minutes
  const MIN_ALT = 30; // "good altitude" threshold in degrees

  // Moonlight hurts these much less thanks to the light-pollution / dual-band filter
  const FILTER_FRIENDLY = { emission: true, snr: true, planetary: true };
  const TYPE_GROUP = {
    emission: "nebula", reflection: "nebula", snr: "nebula", planetary: "nebula",
    galaxy: "galaxy", open: "cluster", globular: "cluster",
  };

  const CITIES = [
    { name: "Madrid", country: "Spain", lat: 40.42, lon: -3.7, tz: "Europe/Madrid" },
    { name: "Barcelona", country: "Spain", lat: 41.39, lon: 2.17, tz: "Europe/Madrid" },
    { name: "Seville", country: "Spain", lat: 37.39, lon: -5.98, tz: "Europe/Madrid" },
    { name: "Lisbon", country: "Portugal", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon" },
    { name: "London", country: "United Kingdom", lat: 51.51, lon: -0.13, tz: "Europe/London" },
    { name: "Paris", country: "France", lat: 48.86, lon: 2.35, tz: "Europe/Paris" },
    { name: "Berlin", country: "Germany", lat: 52.52, lon: 13.4, tz: "Europe/Berlin" },
    { name: "Munich", country: "Germany", lat: 48.14, lon: 11.58, tz: "Europe/Berlin" },
    { name: "Zürich", country: "Switzerland", lat: 47.37, lon: 8.54, tz: "Europe/Zurich" },
    { name: "Geneva", country: "Switzerland", lat: 46.2, lon: 6.14, tz: "Europe/Zurich" },
    { name: "Rome", country: "Italy", lat: 41.9, lon: 12.5, tz: "Europe/Rome" },
    { name: "Amsterdam", country: "Netherlands", lat: 52.37, lon: 4.9, tz: "Europe/Amsterdam" },
    { name: "Stockholm", country: "Sweden", lat: 59.33, lon: 18.07, tz: "Europe/Stockholm" },
    { name: "New York", country: "United States", lat: 40.71, lon: -74.01, tz: "America/New_York" },
    { name: "Boston", country: "United States", lat: 42.36, lon: -71.06, tz: "America/New_York" },
    { name: "Chicago", country: "United States", lat: 41.88, lon: -87.63, tz: "America/Chicago" },
    { name: "Denver", country: "United States", lat: 39.74, lon: -104.99, tz: "America/Denver" },
    { name: "Los Angeles", country: "United States", lat: 34.05, lon: -118.24, tz: "America/Los_Angeles" },
    { name: "Toronto", country: "Canada", lat: 43.65, lon: -79.38, tz: "America/Toronto" },
    { name: "Mexico City", country: "Mexico", lat: 19.43, lon: -99.13, tz: "America/Mexico_City" },
    { name: "Bogotá", country: "Colombia", lat: 4.71, lon: -74.07, tz: "America/Bogota" },
    { name: "Lima", country: "Peru", lat: -12.05, lon: -77.04, tz: "America/Lima" },
    { name: "Santiago", country: "Chile", lat: -33.45, lon: -70.67, tz: "America/Santiago" },
    { name: "Buenos Aires", country: "Argentina", lat: -34.6, lon: -58.38, tz: "America/Argentina/Buenos_Aires" },
    { name: "São Paulo", country: "Brazil", lat: -23.55, lon: -46.63, tz: "America/Sao_Paulo" },
    { name: "Cape Town", country: "South Africa", lat: -33.92, lon: 18.42, tz: "Africa/Johannesburg" },
    { name: "Cairo", country: "Egypt", lat: 30.04, lon: 31.24, tz: "Africa/Cairo" },
    { name: "Dubai", country: "UAE", lat: 25.2, lon: 55.27, tz: "Asia/Dubai" },
    { name: "Delhi", country: "India", lat: 28.61, lon: 77.21, tz: "Asia/Kolkata" },
    { name: "Singapore", country: "Singapore", lat: 1.35, lon: 103.82, tz: "Asia/Singapore" },
    { name: "Tokyo", country: "Japan", lat: 35.68, lon: 139.69, tz: "Asia/Tokyo" },
    { name: "Sydney", country: "Australia", lat: -33.87, lon: 151.21, tz: "Australia/Sydney" },
  ];

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /* ---------- Telescopes: the Seestars, plus "my own telescope" ---------- */

  // Seestar sensors have 2.9 µm pixels
  SCOPES.forEach((sc) => {
    if (sc.pixel == null) sc.pixel = 2.9;
    if (sc.smart == null) sc.smart = true;
  });

  // Cameras for a custom telescope: sensor size (mm) and pixel size (µm)
  const CAMERAS = [
    { id: "small", name: "Small astro camera (like a Seestar, 1/1.2\")", w: 11.14, h: 6.26, pixel: 2.9 },
    { id: "planetary", name: "Planetary camera (1/2.8\")", w: 5.6, h: 3.2, pixel: 2.9 },
    { id: "m43", name: "Micro Four Thirds", w: 17.3, h: 13, pixel: 3.76 },
    { id: "square", name: "Square astro camera (1\", like ASI533)", w: 11.3, h: 11.3, pixel: 3.76 },
    { id: "apsc", name: "APS-C (most DSLRs, mirrorless, astro cams)", w: 23.5, h: 15.6, pixel: 3.76 },
    { id: "full", name: "Full frame", w: 36, h: 24, pixel: 5.9 },
  ];
  const CUSTOM_KEY = "nightArchive.customScope";

  // Mounts for your own setup: how long one exposure can be
  const MOUNTS = [
    { id: "eq", name: "Equatorial, tracking", note: "Polar-aligned: minutes per frame" },
    { id: "altaz", name: "Alt-az GoTo, tracking", note: "Tracks, but the frame rotates: about 15–30 s per frame" },
    { id: "tracker", name: "Star tracker", note: "For camera lenses: 1–3 min per frame" },
    { id: "none", name: "No tracking (fixed tripod)", note: "Only a few seconds per frame" },
  ];

  // Common setups to start from (typical values; change them to match yours)
  const SETUP_PRESETS = [
    { id: "ref72", kind: "telescope", name: "Small refractor", aperture: 72, focal: 420 },
    { id: "ref80", kind: "telescope", name: "80 mm refractor", aperture: 80, focal: 480 },
    { id: "ref90", kind: "telescope", name: "90 mm refractor", aperture: 90, focal: 500 },
    { id: "ref102", kind: "telescope", name: "102 mm refractor", aperture: 102, focal: 714 },
    { id: "newt130", kind: "telescope", name: "130 mm Newtonian", aperture: 130, focal: 650 },
    { id: "newt150", kind: "telescope", name: "150 mm Newtonian", aperture: 150, focal: 750 },
    { id: "newt200", kind: "telescope", name: "200 mm Newtonian (8\")", aperture: 200, focal: 1000 },
    { id: "sct8", kind: "telescope", name: "8\" Schmidt-Cassegrain", aperture: 203, focal: 2032 },
    { id: "lens135", kind: "lens", name: "135 mm camera lens (f/2.8)", aperture: 48, focal: 135 },
    { id: "lens50", kind: "lens", name: "50 mm camera lens (f/1.8)", aperture: 28, focal: 50 },
  ];

  function customFrom(c) {
    const cam = CAMERAS.find((x) => x.id === c.camera) || CAMERAS[3];
    const kind = c.kind === "lens" ? "lens" : "telescope";
    return {
      id: "custom", custom: true, smart: false, brand: "Your own setup",
      name: kind === "lens" ? "My " + Math.round(c.focal) + " mm lens" : "My " + Math.round(c.aperture) + " mm telescope",
      kind, aperture: +c.aperture, focal: +c.focal, camera: cam.id, mount: c.mount || (kind === "lens" ? "tracker" : "eq"),
      sensorW: cam.w, sensorH: cam.h, pixel: cam.pixel,
    };
  }
  (function loadCustom() {
    try {
      const c = JSON.parse(localStorage.getItem(CUSTOM_KEY));
      if (c && c.aperture > 0 && c.focal > 0) SCOPES.push(customFrom(c));
    } catch (e) {}
  })();

  /** Save "my own telescope" (aperture mm, focal mm, camera id) and return it. */
  function setCustomScope(c) {
    const sc = customFrom(c);
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify({ aperture: sc.aperture, focal: sc.focal, camera: sc.camera, mount: sc.mount, kind: sc.kind }));
    } catch (e) {}
    const i = SCOPES.findIndex((x) => x.id === "custom");
    if (i >= 0) SCOPES[i] = sc;
    else SCOPES.push(sc);
    return sc;
  }

  /**
   * Can this telescope really capture this target?
   *  - size: how many pixels the target covers (tiny planetary nebulae vanish)
   *  - faintness: surface brightness (mag per square arcminute) against what
   *    the lens collects; a bigger aperture reaches fainter objects
   *  - huge targets: how many mosaic panels they need
   * Returns { key: "easy" | "hard" | "no", label, why }.
   */
  /** "S50 Pro" or "90 mm telescope", to say "your …" */
  const scopeShort = (scope) => (scope.custom ? (scope.kind === "lens" ? Math.round(scope.focal) + " mm lens" : Math.round(scope.aperture) + " mm telescope") : scope.name.replace(/^Seestar /, ""));

  /**
   * Telescopes whose app mosaic has a fixed reach (the Draco's Astro Mosaic widens the frame up to
   * 1.8× each way): does the target fit inside that, in either orientation? null if no such limit.
   */
  function mosaicReach(t, scope) {
    if (!scope.mosaicMax || !t.size) return null;
    const fov = scopeFov(scope), k = scope.mosaicMax;
    const [L, S] = t.size;
    const fits = (L <= fov.w * k && S <= fov.h * k) || (L <= fov.h * k && S <= fov.w * k);
    return { fits, w: fov.w * k, h: fov.h * k, name: scope.mosaicName || "Mosaic mode" };
  }

  function capability(t, scope) {
    if (t.solar) return { key: "easy", label: "", why: "" };
    if (!t.size[0]) return { key: "hard", reason: "unknown", label: "Size not known", why: "The catalogue doesn't say how big it is, so I can't tell how it fits your " + scopeShort(scope) + "." };
    const scale = (206.265 * (scope.pixel || 2.9)) / scope.focal; // arcsec per pixel
    const px = Math.round((t.size[0] * 60) / scale);
    const fov = scopeFov(scope);
    // mosaic grid: try the frame both ways round, keep the one with fewer panels
    const g1 = [Math.ceil(t.size[0] / (fov.w * 0.85)), Math.ceil(t.size[1] / (fov.h * 0.85))];
    const g2 = [Math.ceil(t.size[1] / (fov.w * 0.85)), Math.ceil(t.size[0] / (fov.h * 0.85))];
    const grid = g2[0] * g2[1] < g1[0] * g1[1] ? g2 : g1;
    const panels = grid[0] * grid[1];
    const mosaic = panels > 1 ? { cols: grid[0], rows: grid[1], panels } : null;
    let sb = null;
    // only for galaxies and planetary nebulae: for other nebulae the catalogue
    // brightness is usually that of a star or cluster inside, not the glow itself
    if (t.mag != null && (t.type === "galaxy" || t.type === "planetary")) {
      sb = t.mag + 2.5 * Math.log10(Math.max(0.2, (Math.PI / 4) * t.size[0] * t.size[1]));
    }
    const limit = 15.8 + 5 * Math.log10(scope.aperture / 50); // faintest comfortable surface brightness
    const short = scopeShort(scope);
    // How much of the frame it fills, in its better orientation (1 = edge to edge).
    // Size is judged by this share, not by pixels: on a high-resolution sensor a small
    // galaxy can cover many pixels and still be a speck in the picture.
    const [sa, sbb] = t.size;
    const fill = Math.min(Math.max(sa / fov.w, sbb / fov.h), Math.max(sa / fov.h, sbb / fov.w));
    const pct = Math.max(1, Math.round(fill * 100));
    if (px < 60 || fill < 0.03) return { key: "no", reason: "small", label: "Too small for your " + short, why: "It fills only " + pct + "% of the frame: a speck, no real detail. It needs a much longer focal length." };
    if (sb !== null && sb > limit + 1) return { key: "no", reason: "faint", label: "Too faint for your " + short, why: "Its light is spread very thin. A " + Math.round(scope.aperture) + " mm lens can't collect enough of it; it needs a bigger telescope." };
    if (px < 150 || fill < 0.15) return { key: "hard", reason: "small", label: "Small for your " + short, why: "It fills only " + pct + "% of the frame. You'll see its shape after cropping a lot, but little detail." };
    if (sb !== null && sb > limit - 1) return { key: "hard", reason: "faint", label: "Faint for your " + short, why: "Needs a dark sky, no Moon and 3 h or more of stacking." };
    const reach = mosaic ? mosaicReach(t, scope) : null;
    // fits one frame, just with little margin: not a mosaic (the Draco can turn its frame to give it room)
    if (reach && fill <= 1)
      return { key: "easy", label: "Good match for your " + short, why: "It fills " + pct + "% of the frame. Rotate the frame in the app to give it some margin." };
    if (reach && !reach.fits)
      return { key: "hard", reason: "huge", mosaic, label: "Bigger than " + reach.name + " on your " + short, why: reach.name + " widens the frame up to " + scope.mosaicMax + "× each way, still not enough for all of it. Frame the brightest part, or join several mosaics in Siril." };
    if (reach)
      return { key: "easy", mosaic, label: "Needs " + reach.name, why: "It's bigger than one frame of your " + short + ". " + reach.name + " in the " + scope.app + " widens the frame and stitches it; each part needs its own time." };
    if (panels > (scope.mosaic ? 6 : 4)) return { key: "hard", reason: "huge", mosaic, label: "Huge: " + mosaic.cols + "×" + mosaic.rows + " mosaic on your " + short, why: "About " + panels + " frames to cover it all" + (scope.mosaic ? " with Mosaic mode" : "") + ", or shoot just the brightest part." };
    if (mosaic)
      return { key: "easy", mosaic, label: (scope.mosaic ? "Needs Mosaic mode, " : "Needs a mosaic, ") + mosaic.cols + "×" + mosaic.rows,
        why: "It's bigger than one frame of your " + short + ". " + (scope.mosaic ? "In the app choose Mosaic with " + mosaic.cols + "×" + mosaic.rows + " panels; " : "Shoot " + panels + " overlapping frames and join them in Siril; ") + "each panel needs its own time." };
    return { key: "easy", label: "Good match for your " + short, why: "It fills " + pct + "% of the frame" + (sb !== null ? " and is bright enough for a " + Math.round(scope.aperture) + " mm lens" : "") + "." };
  }

  function scopeFov(scope) {
    return {
      w: A.fieldOfView(scope.sensorW, scope.focal) * 60, // arcmin, long side
      h: A.fieldOfView(scope.sensorH, scope.focal) * 60, // arcmin, short side
    };
  }

  /* ---------- The night ---------- */

  function computeNight(dateStr, lat, lon) {
    const start = window.NAClock.at(dateStr, 12); // noon → next noon on the clock of the place (js/clock.js)
    const count = (24 * 60) / STEP_MIN + 1;
    const samples = [];
    for (let i = 0; i < count; i++) {
      const t = new Date(start.getTime() + i * STEP_MIN * 60000);
      const sun = A.sunPosition(t);
      const moon = A.moonAltAz(t, lat, lon);
      samples.push({ t, sunAlt: A.altAz(sun.ra, sun.dec, t, lat, lon).alt, moonAlt: moon.alt, moonRa: moon.ra, moonDec: moon.dec });
    }

    // Astronomical darkness, or nautical as a fallback for summer at high latitude
    let level = "astronomical";
    let dark = samples.map((s) => s.sunAlt < -18);
    if (!dark.some(Boolean)) {
      level = "nautical";
      dark = samples.map((s) => s.sunAlt < -12);
    }
    const first = dark.indexOf(true);
    const last = dark.lastIndexOf(true);
    samples.forEach((s, i) => (s.dark = dark[i]));
    if (first === -1) return { samples, level: "none", first: -1, last: -1 };

    const illum = A.moonIllumination(samples[Math.round((first + last) / 2)].t);
    const darkSamples = samples.filter((s) => s.dark);
    return {
      samples,
      level,
      first,
      last,
      darkStart: samples[first].t,
      darkEnd: samples[last].t,
      darkHours: ((last - first) * STEP_MIN) / 60,
      moonFraction: illum.fraction,
      moonWaxing: illum.waxing,
      moonUpFrac: darkSamples.filter((s) => s.moonAlt > 0).length / darkSamples.length,
    };
  }

  /* ---------- One target ---------- */

  function frameFit(size, fov) {
    const L = size[0];
    const S = size[1];
    if (!L) return { key: "small", label: "Size not known", detail: "", fits: true };
    if (L > fov.w || S > fov.h) {
      const panels = Math.ceil(L / (fov.w * 0.85)) * Math.ceil(S / (fov.h * 0.85));
      return { key: "mosaic", label: "Needs a mosaic", detail: "about " + panels + " panels", panels, fits: false };
    }
    if (L > fov.w * 0.85 || S > fov.h * 0.85) return { key: "tight", label: "Tight fit", detail: "fills the frame", fits: true };
    if (L < fov.w * 0.1) return { key: "small", label: "Small in frame", detail: "crop afterwards", fits: true };
    return { key: "fits", label: "Fits the frame", detail: "well framed", fits: true };
  }

  function evaluateTarget(target, night, lat, lon, fov) {
    const ra = target.ra * 15;
    const dec = target.dec;
    const pos = night.samples.map((s) => A.altAz(ra, dec, s.t, lat, lon));
    const alts = pos.map((p) => p.alt);
    // Your own horizon (observatory.js): walls, trees, hills in each direction
    const O = window.NAObs;
    const hz = O && O.hasHorizon() ? pos.map((p) => O.horizonAt(p.az)) : null;

    let maxAlt = -90, maxIdx = -1, goodCount = 0, winStart = -1, winEnd = -1, moonPenaltySum = 0, minMoonSep = 180, blocked = 0, blockedAz = null;

    night.samples.forEach((s, i) => {
      if (!s.dark) return;
      if (alts[i] > maxAlt) {
        maxAlt = alts[i];
        maxIdx = i;
      }
      if (hz && alts[i] >= MIN_ALT && alts[i] < hz[i]) {
        blocked++;
        if (blockedAz === null) blockedAz = pos[i].az;
        return;
      }
      if (alts[i] >= MIN_ALT) {
        goodCount++;
        if (winStart === -1) winStart = i;
        winEnd = i;
        if (s.moonAlt > 0) {
          const sep = A.separation(ra, dec, s.moonRa, s.moonDec);
          minMoonSep = Math.min(minMoonSep, sep);
          const sepFactor = sep <= 30 ? 1 : sep >= 100 ? 0.15 : 1 - ((sep - 30) / 70) * 0.85;
          moonPenaltySum += night.moonFraction * sepFactor;
        }
      }
    });

    const hoursUp = (goodCount * STEP_MIN) / 60;
    let moonPenalty = goodCount ? moonPenaltySum / goodCount : 0;
    if (FILTER_FRIENDLY[target.type]) moonPenalty *= 0.5;

    const hoursScore = clamp(hoursUp / 4, 0, 1) * 60;
    const altScore = clamp((maxAlt - MIN_ALT) / 50, 0, 1) * 40;
    const moonFactor = 1 - moonPenalty * 0.7;
    const sizeRatio = target.size[0] / fov.w;
    const sizePenalty = sizeRatio < 0.05 ? 20 : sizeRatio < 0.1 ? 10 : 0;
    const raw = (hoursScore + altScore) * moonFactor - sizePenalty;
    const score = hoursUp < 0.5 ? Math.min(30, raw) : raw;
    const rating = score >= 70 ? "good" : score >= 45 ? "okay" : "poor";

    return {
      target,
      alts,
      azs: pos.map((p) => p.az),
      hz,
      blockedHours: (blocked * STEP_MIN) / 60,
      blockedDir: blockedAz === null ? null : O.dirName(blockedAz),
      maxAlt,
      maxIdx,
      hoursUp,
      winStart,
      winEnd,
      moonPenalty,
      minMoonSep: minMoonSep < 180 ? minMoonSep : null,
      score,
      rating,
      fit: frameFit(target.size, fov),
    };
  }

  /** One short sentence saying why a target is (not) a good idea tonight. */
  function reason(res, night) {
    if (res.hoursUp < 0.5 && res.blockedHours >= 0.5) return "Hidden behind your horizon (" + res.blockedDir + ") tonight";
    if (res.hoursUp < 0.5) return res.maxAlt < 0 ? "Below the horizon tonight" : "Stays too low tonight";
    const parts = [];
    if (res.hoursUp >= 6) parts.push("Up almost all night");
    else parts.push("Well placed for " + Math.round(res.hoursUp) + " h");
    if (res.minMoonSep === null || night.moonFraction < 0.15) parts.push("Moon not in the way");
    else if (FILTER_FRIENDLY[res.target.type] && res.moonPenalty < 0.3) parts.push("filter beats the Moon");
    else if (res.minMoonSep > 70) parts.push("Moon far away");
    else parts.push("bright Moon nearby");
    if (res.blockedHours >= 0.5) parts.push(Math.round(res.blockedHours * 10) / 10 + " h behind your horizon");
    return parts.join(", ");
  }

  window.Planner = {
    addExtra,
    STEP_MIN,
    MIN_ALT,
    FILTER_FRIENDLY,
    TYPE_GROUP,
    CITIES,
    TARGETS,
    SCOPES,
    TYPE_LABELS,
    scopeFov,
    CAMERAS,
    MOUNTS,
    SETUP_PRESETS,
    setCustomScope,
    capability,
    mosaicReach,
    scopeShort,
    computeNight,
    evaluateTarget,
    frameFit,
    reason,
  };
})();
