/**
 * Exoplanet transits: when a planet crosses in front of its star, seen from your place.
 * Pure maths, no page code (page: js/page-advanced.js, checks: scripts/test.js).
 *
 * Times. The ExoClock catalogue gives, for each planet, one very precise transit time T0 and the
 * period P, in BJD(TDB): the time a clock at the solar system's centre of mass would show. So
 *   middle = T0 + n·P
 * and to turn it into your clock's time we take away the time light needs between Earth and that
 * centre (up to ±8.3 min) and 69.184 s (TDB to UTC). The error grows with every orbit since T0:
 *   error = √( error(T0)² + (n · error(P))² )
 *
 * Can your telescope see it? ExoClock's own formula (Kokori et al. 2022, arXiv:2012.07478, Eq. 2):
 *   SNR = 0.0125 · D · √(10^((12−R)/2.5)) · depth / √(1/duration + 1/120)      observable: SNR > 15
 * (D inches, R star magnitude, depth in millimagnitudes, duration in minutes.) It was measured with
 * a cooled mono camera on an 11-inch telescope. We lower it for one-shot-colour cameras (× 0.7) and
 * add the twinkling of the air, which hurts small lenses most (Young's formula, Osborn et al. 2015).
 * ExoClock recommends at least 5 inches for every planet, so below that we only say "Experimental".
 *
 *   NAExo.transits(planet, from, to)              -> [{ n, mid, start, end, sigma }]
 *   NAExo.visibility(planet, tr, lat, lon, hzAt)  -> altitudes, darkness, how much of it you can see
 *   NAExo.rate(planet, scope, alt)                -> { key: "good" | "try" | "no", snr }
 *   NAExo.place(planet, tr, date)                 -> { x, y, covered }: the planet in front of its star
 */
(function () {
  const AE = window.Astronomy;
  const A = window.Astro;
  const DAY = 86400000;
  const RAD = Math.PI / 180;
  const LIGHT = 173.1446326846693; // AU per day
  const TDB_UTC = 69.184 / 86400; // days: 32.184 s + 37 leap seconds (none added since 2017)

  const MIN_ALT = 30; // below this the thick air spoils the measurement
  const MAX_SUN = -12; // dark enough to measure a star
  const BASE = 60; // minutes of normal starlight wanted before and after the dip (ExoClock's protocol)
  const BASE_MIN = 30; // the least that still works

  // data/exoplanets.js keeps rows as plain lists to stay small
  const F = ["name", "star", "ra", "dec", "v", "r", "depth", "dur", "t0", "t0e", "p", "pe", "inch", "alert", "size", "cross", "teff"];
  const DATA = window.NIGHT_ARCHIVE_EXOPLANETS || { planets: [] };
  const PLANETS = DATA.planets.map((row) => {
    const o = {};
    F.forEach((k, i) => (o[k] = row[i]));
    o.id = o.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const c = Math.cos(o.dec * RAD);
    o.vec = { x: c * Math.cos(o.ra * RAD), y: c * Math.sin(o.ra * RAD), z: Math.sin(o.dec * RAD) };
    o.pct = 100 * (1 - Math.pow(10, -0.4 * o.depth * 0.001)); // depth as a share of the star's light
    return o;
  });

  const jdOf = (date) => +date / DAY + 2440587.5;
  const dateOf = (jd) => new Date((jd - 2440587.5) * DAY);

  /** How much earlier (days) light from this star reaches Earth than the solar system's centre. */
  const earthCache = new Map();
  function lightShift(vec, date) {
    const k = Math.round(+date / 3600000); // Earth's position once an hour: good to 0.02 s
    let e = earthCache.get(k);
    if (!e) {
      e = AE.BaryState(AE.Body.Earth, new Date(k * 3600000));
      if (earthCache.size > 20000) earthCache.clear();
      earthCache.set(k, e);
    }
    return (e.x * vec.x + e.y * vec.y + e.z * vec.z) / LIGHT;
  }
  /** BJD(TDB) → the moment on your clock. */
  function bjdToDate(bjd, vec) {
    const guess = dateOf(bjd - TDB_UTC);
    return dateOf(bjd - lightShift(vec, guess) - TDB_UTC);
  }

  function transits(pl, from, to) {
    const out = [];
    const half = pl.dur / 48; // days
    let n = Math.ceil((jdOf(from) - 0.01 - half - pl.t0) / pl.p);
    for (; ; n++) {
      const bjd = pl.t0 + n * pl.p;
      if (bjd - half - 0.01 > jdOf(to)) break;
      const mid = bjdToDate(bjd, pl.vec);
      const start = new Date(+mid - half * DAY), end = new Date(+mid + half * DAY);
      if (+end < +from || +start > +to) continue;
      out.push({ n, mid, start, end, sigma: Math.sqrt(pl.t0e * pl.t0e + n * pl.pe * (n * pl.pe)) * 1440 });
    }
    return out;
  }

  /** J2000 position → today's (precession moves stars about 0.35° in 27 years). */
  const ofDateCache = new Map();
  function ofDate(pl, date) {
    const k = pl.id + Math.round(+date / (30 * DAY));
    let e = ofDateCache.get(k);
    if (!e) {
      const r = AE.RotateVector(AE.Rotation_EQJ_EQD(date), new AE.Vector(pl.vec.x, pl.vec.y, pl.vec.z, AE.MakeTime(date)));
      e = { ra: ((Math.atan2(r.y, r.x) / RAD) + 360) % 360, dec: Math.asin(Math.max(-1, Math.min(1, r.z))) / RAD };
      ofDateCache.set(k, e);
    }
    return e;
  }
  function altAz(pl, date, lat, lon) {
    const e = ofDate(pl, date);
    return A.altAz(e.ra, e.dec, date, lat, lon);
  }
  function sunAlt(date, lat, lon) {
    const s = A.sunPosition(date);
    return A.altAz(s.ra, s.dec, date, lat, lon).alt;
  }

  /**
   * What you'd see from (lat, lon). hzAt(az) = your own horizon in degrees (optional).
   * kind: "full" (the whole dip plus an hour each side), "short" (the whole dip, at least 30 min
   * each side), "part" (only some of the dip) or "none".
   */
  function visibility(pl, tr, lat, lon, hzAt) {
    const ok = (t) => {
      if (sunAlt(t, lat, lon) > MAX_SUN) return false;
      const p = altAz(pl, t, lat, lon);
      return p.alt >= Math.max(MIN_ALT, hzAt ? hzAt(p.az) : 0);
    };
    const step = 5 * 60000;
    let good = 0, all = 0;
    for (let t = +tr.start; t <= +tr.end + 1; t += Math.min(step, (+tr.end - +tr.start) / 8)) {
      all++;
      if (ok(new Date(t))) good++;
    }
    const inside = good / all;
    // minutes of clear run before the start and after the end
    const run = (from, dir) => {
      let m = 0;
      while (m < BASE && ok(new Date(+from + dir * (m + 5) * 60000))) m += 5;
      return m;
    };
    const before = inside === 1 ? run(tr.start, -1) : 0, after = inside === 1 ? run(tr.end, 1) : 0;
    const kind = inside === 0 ? "none" : inside < 1 || Math.min(before, after) < BASE_MIN ? "part" : before >= BASE && after >= BASE ? "full" : "short";
    return {
      kind, before, after, inside,
      shootFrom: new Date(+tr.start - before * 60000), shootTo: new Date(+tr.end + after * 60000),
      altStart: altAz(pl, tr.start, lat, lon).alt, altMid: altAz(pl, tr.mid, lat, lon).alt, altEnd: altAz(pl, tr.end, lat, lon).alt,
    };
  }

  /** Signal to noise of the dip with this telescope, at this height in the sky. */
  function snr(pl, scope, alt) {
    const mm = scope.aperture || 50, inch = mm / 25.4, min = pl.dur * 60;
    const time = Math.sqrt(1 / min + 1 / 120);
    const colour = scope.mono ? 1 : 0.7;
    const light = (0.0125 * colour * inch * Math.sqrt(Math.pow(10, (12 - pl.r) / 2.5)) * pl.depth) / time;
    const X = 1 / Math.max(0.35, Math.sin((alt == null ? 50 : alt) * RAD)); // airmass
    // twinkling per minute of shooting (40 s of light in it), in millimagnitudes
    const tw = 1085.7 * Math.sqrt((1e-5 * 1.56 * 1.56 * Math.pow(mm / 1000, -4 / 3) * X * X * X) / 40);
    const twinkle = pl.depth / (tw * time);
    return 1 / Math.sqrt(1 / (light * light) + 1 / (twinkle * twinkle));
  }
  const NEED = 15;
  function rate(pl, scope, alt) {
    const v = snr(pl, scope, alt), inch = (scope.aperture || 50) / 25.4;
    const big = inch >= Math.max(5, pl.inch) - 0.05; // as big as ExoClock recommends
    return { key: big && v >= NEED ? "good" : big || v >= NEED ? "try" : "no", snr: v };
  }

  /**
   * Where the planet is at this moment, in star radii from the star's centre (y: how far above the
   * middle it crosses), and how much of its biggest dip has happened (0 to 1). From the planet's
   * size, its path and the transit's length in ExoClock. Which way it moves on the sky isn't known.
   */
  function covers(z, k) {
    if (z >= 1 + k) return 0;
    if (z <= 1 - k) return k * k;
    const acos = (v) => Math.acos(Math.min(1, v)); // rounding at first touch can land a hair above 1
    const a = acos((z * z + k * k - 1) / (2 * z * k)), b = acos((z * z + 1 - k * k) / (2 * z));
    return (k * k * a + b - 0.5 * Math.sqrt(Math.max(0, (k + 1 - z) * (z + k - 1) * (z - k + 1) * (z + k + 1)))) / Math.PI;
  }
  const halfPath = (pl) => Math.sqrt(Math.pow(1 + pl.size, 2) - pl.cross * pl.cross); // centre to first touch
  function place(pl, tr, date) {
    const x = ((+date - +tr.mid) / ((+tr.end - +tr.start) / 2)) * halfPath(pl);
    return { x, y: pl.cross, covered: covers(Math.hypot(x, pl.cross), pl.size) / covers(pl.cross, pl.size) };
  }

  window.NAExo = { PLANETS, DATA, transits, visibility, rate, snr, place, halfPath, altAz, sunAlt, bjdToDate, lightShift, MIN_ALT, MAX_SUN, BASE, BASE_MIN, NEED };
})();
