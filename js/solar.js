/**
 * Solar system: the Sun, the Moon and the planets for the chosen night.
 *
 * Unlike deep-sky targets they move, so positions are worked out for every
 * 10-minute sample. Planets use NASA/JPL's "Keplerian elements for approximate
 * positions of the major planets" (valid 1800–2050, good to a few arcminutes),
 * the Sun and Moon use the formulas already in astro.js.
 *
 * Each body gives a result shaped like a deep-sky one (alts, winStart, rating…)
 * so cards, the detail view, framing and the telescope settings all just work.
 *
 *   NASolar.evaluate(night, lat, lon, fov) -> [result, …]
 *   NASolar.state(id, date)                 -> position, size, phase, brightness
 */
(function () {
  const A = window.Astro;
  const P = window.Planner;
  const RAD = Math.PI / 180;
  const sin = (d) => Math.sin(d * RAD);
  const cos = (d) => Math.cos(d * RAD);
  const asin = (x) => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
  const acos = (x) => Math.acos(Math.max(-1, Math.min(1, x))) / RAD;
  const atan2 = (y, x) => Math.atan2(y, x) / RAD;
  const norm360 = (d) => ((d % 360) + 360) % 360;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /* ---------- Orbits (JPL table 1: value at J2000, change per century) ----------
     a (AU), e, I (°), L mean longitude (°), ϖ longitude of perihelion (°), Ω node (°) */
  const ORBITS = {
    mercury: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.2503235, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
    venus: [0.72333566, 0.0000039, 0.00677672, -0.00004107, 3.39467605, -0.0007889, 181.9790995, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
    earth: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
    mars: [1.52371034, 0.00001847, 0.0933941, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
    jupiter: [5.202887, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
    saturn: [9.53667594, -0.0012506, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
    uranus: [19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939, 313.23810451, 428.48202785, 170.9542763, 0.40805281, 74.01692503, 0.04240589],
    neptune: [30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372, -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664],
  };

  /** Heliocentric ecliptic position (AU, J2000 ecliptic). */
  function helio(id, T) {
    const o = ORBITS[id];
    const a = o[0] + o[1] * T, e = o[2] + o[3] * T, I = o[4] + o[5] * T;
    const L = o[6] + o[7] * T, wbar = o[8] + o[9] * T, node = o[10] + o[11] * T;
    const w = wbar - node;
    let M = norm360(L - wbar);
    if (M > 180) M -= 360;
    // Kepler's equation, in radians
    const Mr = M * RAD;
    let E = Mr + e * Math.sin(Mr);
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - Mr) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e);
    const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    return {
      x: (cos(w) * cos(node) - sin(w) * sin(node) * cos(I)) * xp + (-sin(w) * cos(node) - cos(w) * sin(node) * cos(I)) * yp,
      y: (cos(w) * sin(node) + sin(w) * cos(node) * cos(I)) * xp + (-sin(w) * sin(node) + cos(w) * cos(node) * cos(I)) * yp,
      z: sin(w) * sin(I) * xp + cos(w) * sin(I) * yp,
    };
  }

  const EPS = 23.43928; // obliquity of the ecliptic at J2000
  const T = (date) => (A.julianDate(date) - 2451545) / 36525;

  /* ---------- The bodies ---------- */

  // d1: diameter in arcseconds seen from 1 AU (planets); mag: brightness formula
  const BODIES = [
    { id: "moon", name: "Moon", type: "moon", wiki: "https://en.wikipedia.org/wiki/Moon",
      text: "Our closest neighbour, 384,000 km away. Its face changes every night: the best detail is along the terminator, the line between day and night, where shadows make craters and mountains stand out." },
    { id: "mercury", name: "Mercury", type: "planet", d1: 6.74, wiki: "https://en.wikipedia.org/wiki/Mercury_(planet)",
      mag: (r, D, i) => -0.42 + 5 * Math.log10(r * D) + 0.038 * i - 0.000273 * i * i + 0.000002 * i * i * i,
      text: "The smallest planet and the closest to the Sun. It never strays far from it, so you only catch it low in the twilight, just after sunset or just before sunrise." },
    { id: "venus", name: "Venus", type: "planet", d1: 16.92, wiki: "https://en.wikipedia.org/wiki/Venus",
      mag: (r, D, i) => -4.4 + 5 * Math.log10(r * D) + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i * i * i,
      text: "The brightest thing in the sky after the Sun and the Moon. Thick clouds hide its surface, but a telescope shows its phases, from a thin crescent to an almost full disc." },
    { id: "mars", name: "Mars", type: "planet", d1: 9.36, wiki: "https://en.wikipedia.org/wiki/Mars",
      mag: (r, D, i) => -1.52 + 5 * Math.log10(r * D) + 0.016 * i,
      text: "The red planet. It looks big only around opposition, every 26 months, when Earth passes it. Then dark markings and a white polar cap can show up." },
    { id: "jupiter", name: "Jupiter", type: "planet", d1: 196.94, wiki: "https://en.wikipedia.org/wiki/Jupiter",
      mag: (r, D, i) => -9.4 + 5 * Math.log10(r * D) + 0.005 * i,
      text: "The largest planet. Even a small telescope shows its cloud belts and its four big moons, Io, Europa, Ganymede and Callisto, which change position every night." },
    { id: "saturn", name: "Saturn", type: "planet", d1: 165.6, wiki: "https://en.wikipedia.org/wiki/Saturn",
      mag: (r, D, i, B) => -8.88 + 5 * Math.log10(r * D) + 0.044 * i - 2.6 * Math.abs(sin(B)) + 1.25 * sin(B) * sin(B),
      text: "The ringed planet. How open the rings look changes over its 29-year orbit: they were edge-on in 2025 and are slowly opening again. Its moon Titan shows as a star nearby." },
    { id: "uranus", name: "Uranus", type: "planet", d1: 70.48, wiki: "https://en.wikipedia.org/wiki/Uranus",
      mag: (r, D) => -7.19 + 5 * Math.log10(r * D),
      text: "An ice giant tipped on its side. Through a small telescope it's a tiny pale blue-green dot, just at the edge of what the eye can see on a dark night." },
    { id: "neptune", name: "Neptune", type: "planet", d1: 68.3, wiki: "https://en.wikipedia.org/wiki/Neptune",
      mag: (r, D) => -6.87 + 5 * Math.log10(r * D),
      text: "The farthest planet, 30 times farther from the Sun than Earth. Too faint for the eye: in a telescope it's a small blue dot that slowly moves against the stars." },
    { id: "sun", name: "Sun", type: "sun", wiki: "https://en.wikipedia.org/wiki/Sun",
      text: "Our star. With a proper solar filter you can follow sunspots, darker cooler areas that grow, change and rotate across the disc over about two weeks." },
  ];
  const BY_ID = Object.fromEntries(BODIES.map((b) => [b.id, b]));

  /** Saturn's north ring pole (J2000) */
  const SAT_POLE = { ra: 40.589, dec: 83.537 };

  /** Where a body is and how it looks at one moment. */
  function state(id, date) {
    const b = BY_ID[id];
    const sun = A.sunPosition(date);
    if (id === "sun") {
      const t = T(date);
      const e = helio("earth", t);
      const R = Math.hypot(e.x, e.y, e.z);
      return { ra: sun.ra, dec: sun.dec, diam: 1919.26 / R, mag: -26.7, dist: R, elong: 0 };
    }
    if (id === "moon") {
      const m = A.moonPosition(date);
      const il = A.moonIllumination(date);
      const elong = A.separation(m.ra, m.dec, sun.ra, sun.dec);
      return {
        ra: m.ra, dec: m.dec, diam: 2 * 0.2725 * m.parallax * 3600, illum: il.fraction, waxing: il.waxing,
        mag: -12.7 + 0.026 * Math.abs(180 - elong) + 4e-9 * Math.pow(180 - elong, 4), dist: 6378.14 / Math.sin(m.parallax * RAD), elong,
      };
    }
    const t = T(date);
    const p = helio(id, t);
    const e = helio("earth", t);
    const gx = p.x - e.x, gy = p.y - e.y, gz = p.z - e.z;
    const r = Math.hypot(p.x, p.y, p.z); // Sun–planet
    const D = Math.hypot(gx, gy, gz); // Earth–planet
    const R = Math.hypot(e.x, e.y, e.z); // Earth–Sun
    const xq = gx, yq = gy * cos(EPS) - gz * sin(EPS), zq = gy * sin(EPS) + gz * cos(EPS);
    const ra = norm360(atan2(yq, xq));
    const dec = atan2(zq, Math.hypot(xq, yq));
    const i = acos((r * r + D * D - R * R) / (2 * r * D)); // phase angle
    const elong = acos((R * R + D * D - r * r) / (2 * R * D)); // angle from the Sun
    const eastOfSun = norm360(ra - sun.ra) < 180; // evening sky
    let B = 0;
    if (id === "saturn")
      B = asin(-sin(SAT_POLE.dec) * sin(dec) - cos(SAT_POLE.dec) * cos(dec) * cos(SAT_POLE.ra - ra));
    return {
      ra, dec, dist: D, r, elong, eastOfSun, phase: i, B,
      illum: (1 + cos(i)) / 2,
      diam: b.d1 / D,
      mag: b.mag(r, D, i, B),
    };
  }

  /* ---------- Tonight (or today, for the Sun) ---------- */

  const MIN_ALT = { moon: 15, planet: 20, sun: 20 }; // planets are bright: lower is fine
  const fmtT = (d) => window.NAUI ? window.NAUI.fmtTime(d) : d.toTimeString().slice(0, 5);

  function code(b, st) {
    if (b.id === "sun") return "never without a solar filter";
    if (b.id === "moon") return Math.round(st.illum * 100) + "% lit";
    return "mag " + (st.mag < 0 ? "−" : "") + Math.abs(st.mag).toFixed(1) + " · " + Math.round(st.diam) + "″";
  }

  /** Daytime samples of the chosen date, for the Sun (06:00–22:00). */
  function daySamples(dateStr, lat, lon) {
    const out = [];
    const start = new Date(dateStr + "T04:00:00").getTime();
    for (let k = 0; k <= (20 * 60) / P.STEP_MIN; k++) {
      const t = new Date(start + k * P.STEP_MIN * 60000);
      const s = A.sunPosition(t);
      out.push({ t, sunAlt: A.altAz(s.ra, s.dec, t, lat, lon).alt });
    }
    return out;
  }

  /** Longest unbroken stretch where ok(i) is true → [start, end] (or [-1, -1]). */
  function longestRun(n, ok) {
    let best = [-1, -1], start = -1;
    for (let i = 0; i <= n; i++) {
      if (i < n && ok(i)) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        if (best[0] < 0 || i - 1 - start > best[1] - best[0]) best = [start, i - 1];
        start = -1;
      }
    }
    return best;
  }

  function rate(hours, maxAlt, extra) {
    if (extra === "poor") return "poor";
    if (hours >= 1.5 && maxAlt >= 35) return "good";
    if (hours >= 0.5) return "okay";
    return "poor";
  }

  function evaluate(night, lat, lon, fov, dateStr) {
    const S = night.samples;
    const mid = night.first >= 0 ? S[Math.round((night.first + night.last) / 2)].t : S[Math.round(S.length / 2)].t;
    return BODIES.map((b) => {
      const st = state(b.id, mid);
      const sizeArcmin = Math.max(st.diam / 60, 0.02);
      const target = {
        id: b.id, name: b.name, type: b.type, solar: true, body: b, state: st,
        code: code(b, st), size: [sizeArcmin, sizeArcmin], ra: st.ra / 15, dec: st.dec,
      };

      if (b.id === "sun") {
        // The Sun is a daytime target: its own samples for the chosen date
        const day = daySamples(dateStr, lat, lon);
        const alts = day.map((s) => s.sunAlt);
        let maxAlt = -90, maxIdx = -1;
        alts.forEach((a, i) => {
          if (a > maxAlt) { maxAlt = a; maxIdx = i; }
        });
        const [ws, we] = longestRun(alts.length, (i) => alts[i] >= MIN_ALT.sun);
        const hoursUp = ws < 0 ? 0 : ((we - ws) * P.STEP_MIN) / 60;
        return {
          target, alts, day, maxAlt, maxIdx, hoursUp, winStart: -1, winEnd: -1, daytime: true,
          winFrom: ws >= 0 ? day[ws].t : null, winTo: we >= 0 ? day[we].t : null,
          moonPenalty: 0, minMoonSep: null, fit: P.frameFit(target.size, fov),
          score: hoursUp >= 1 ? 50 : 20, rating: hoursUp >= 1 ? "okay" : "poor",
          whenText: ws >= 0 ? fmtT(day[ws].t) + " – " + fmtT(day[we].t) + " (daytime)" : "Too low today",
          reasonText: ws >= 0 ? "Daytime only, and only with a solar filter" : "Stays too low today",
        };
      }

      // Moon + planets: altitude every 10 minutes, counted once the sky is dark enough (Sun below −6°)
      const pos = S.map((s) => {
        if (b.id === "moon") return A.moonAltAz(s.t, lat, lon);
        const p = state(b.id, s.t);
        return A.altAz(p.ra, p.dec, s.t, lat, lon);
      });
      const alts = pos.map((p) => p.alt);
      const O = window.NAObs;
      const hz = O && O.hasHorizon() ? pos.map((p) => O.horizonAt(p.az)) : null;
      const minAlt = MIN_ALT[b.type];
      const darkHours = (S.filter((s) => s.sunAlt < -6).length * P.STEP_MIN) / 60;
      // The well-placed window is the longest unbroken stretch (a body can set and rise again in one night)
      const [ws, we] = longestRun(S.length, (i) => S[i].sunAlt < -6 && alts[i] >= minAlt && (!hz || alts[i] >= hz[i]));
      let maxAlt = -90, maxIdx = -1;
      S.forEach((s, i) => {
        if (s.sunAlt >= -6) return;
        if (ws >= 0 && (i < ws || i > we)) return; // best moment inside the window
        if (alts[i] > maxAlt) { maxAlt = alts[i]; maxIdx = i; }
      });
      const hoursUp = ws < 0 ? 0 : ((we - ws + 1) * P.STEP_MIN) / 60;
      const tooClose = b.type === "planet" && st.elong < 12;
      const newMoon = b.id === "moon" && st.illum < 0.04;
      const rating = rate(hoursUp, maxAlt, tooClose || newMoon ? "poor" : null);
      const score = clamp(hoursUp / 4, 0, 1) * 60 + clamp((maxAlt - minAlt) / 50, 0, 1) * 40 - (rating === "poor" ? 40 : 0);

      let reasonText;
      if (tooClose) reasonText = "Too close to the Sun to see right now";
      else if (newMoon) reasonText = "New Moon: lost in the Sun's glare";
      else if (ws < 0) reasonText = maxAlt < 0 ? "Below the horizon while it's dark" : "Stays low tonight";
      else {
        const atDusk = ws === 0 || S[ws - 1].sunAlt >= -6; // already up when it gets dark
        const atDawn = we === S.length - 1 || S[we + 1].sunAlt >= -6; // still up when it gets light
        const top = ", highest at " + fmtT(S[maxIdx].t);
        if (hoursUp >= darkHours * 0.85) reasonText = "Up all night" + top;
        else if (hoursUp >= darkHours * 0.6) reasonText = "Up most of the night" + top;
        else if (atDawn && hoursUp < 2) reasonText = "Before dawn only, from " + fmtT(S[ws].t);
        else if (atDusk && hoursUp < 2) reasonText = "After sunset only, until " + fmtT(S[we].t);
        else if (atDawn) reasonText = "Rises late: up from " + fmtT(S[ws].t) + top;
        else if (atDusk) reasonText = "Evening only: up until " + fmtT(S[we].t) + top;
        else reasonText = "Up " + fmtT(S[ws].t) + "–" + fmtT(S[we].t) + top;
      }

      return {
        target, alts, hz, azs: pos.map((p) => p.az), maxAlt, maxIdx, hoursUp, winStart: ws, winEnd: we,
        winFrom: ws >= 0 ? S[ws].t : null, winTo: we >= 0 ? S[we].t : null,
        moonPenalty: 0, minMoonSep: null, fit: P.frameFit(target.size, fov),
        score, rating, reasonText, minAlt,
      };
    });
  }

  Object.assign(P.TYPE_LABELS, { planet: "Planet", moon: "Moon", sun: "Our star" });

  window.NASolar = { BODIES, BY_ID, state, evaluate, has: (id) => !!BY_ID[id] };
})();
