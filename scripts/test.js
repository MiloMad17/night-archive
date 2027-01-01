#!/usr/bin/env node
/**
 * Night Archive checks. Run from the project folder:  node scripts/test.js
 * (GitHub runs them on every push: .github/workflows/test.yml)
 *
 * 1. Every script is valid JavaScript.
 * 2. The site's own astronomy (js/astro.js) agrees with Astronomy Engine, an independent,
 *    well-tested library (js/vendor), for star altitudes, the Sun and the Moon.
 * 3. The planner gives sane answers: darkness times, M42 well placed in winter from Madrid,
 *    "Plan my night" returns back-to-back blocks inside the dark hours.
 * 4. Every target has its text, photo, credit and distance, and any NGC / IC number gets an answer.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
let failed = 0, passed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else {
    failed++;
    console.log("FAIL", name, detail || "");
  }
}

// 1. Syntax
const jsFiles = ["js", "js/vendor", "data"].flatMap((d) =>
  fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".js")).map((f) => path.join(d, f)));
jsFiles.push("sw.js");
jsFiles.forEach((f) => {
  try {
    execFileSync(process.execPath, ["--check", path.join(ROOT, f)], { stdio: "pipe" });
    check("syntax " + f, true);
  } catch (e) {
    check("syntax " + f, false, String(e.stderr || e).split("\n").slice(0, 3).join(" "));
  }
});

// A tiny browser-like world to load the site's scripts in
const store = {};
const ctx = {
  console, Math, Date, JSON, Intl, setTimeout, clearTimeout,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  navigator: { language: "en-GB" },
  document: { dispatchEvent() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
  CustomEvent: function (n, o) { this.type = n; this.detail = o && o.detail; },
};
ctx.window = ctx;
ctx.self = ctx;
ctx.NAUI = { fmtTime: (d) => new Date(d).toISOString().slice(11, 16), esc: (x) => x }; // the bits of js/ui.js the How-to-shoot rows use
vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
["js/vendor/astronomy.browser.min.js", "js/astro.js", "data/targets.js", "js/clock.js", "js/planner.js", "js/observatory.js", "js/store.js", "js/session.js", "js/shoot-plan.js", "js/exposure.js"].forEach(load);

// 2. Astronomy against Astronomy Engine (all in the same context, so Dates are the same kind)
const res = vm.runInContext(`(() => {
  const AE = window.Astronomy, A = window.Astro;
  const out = [];
  const obs = new AE.Observer(40.42, -3.70, 0);
  const times = [new Date("2026-12-04T22:00:00Z"), new Date("2027-03-20T02:30:00Z"), new Date("2027-07-01T23:00:00Z")];
  // M42, Vega, Polaris, Antares (J2000 RA hours, Dec degrees)
  const stars = [["M42", 5.5881, -5.391], ["Vega", 18.6156, 38.7837], ["Polaris", 2.5303, 89.2641], ["Antares", 16.4901, -26.432]];
  times.forEach((t) => {
    stars.forEach(([n, ra, dec]) => {
      const mine = A.altAz(ra * 15, dec, t, 40.42, -3.70).alt;
      // AE: J2000 → equator of date (precession) → horizon, no refraction
      const ofDate = AE.Rotation_EQJ_EQD ? AE.RotateVector(AE.Rotation_EQJ_EQD(t), AE.VectorFromSphere(new AE.Spherical(dec, ra * 15, 1), t)) : null;
      const sph = ofDate ? AE.EquatorFromVector(ofDate) : { ra, dec };
      const ref = AE.Horizon(t, obs, sph.ra, sph.dec, null).altitude;
      out.push(["star " + n + " " + t.toISOString(), mine, ref, 0.5]);
    });
    const sunMine = A.altAz(A.sunPosition(t).ra, A.sunPosition(t).dec, t, 40.42, -3.70).alt;
    const se = AE.Equator("Sun", t, obs, true, true);
    out.push(["sun " + t.toISOString(), sunMine, AE.Horizon(t, obs, se.ra, se.dec, null).altitude, 1]);
    const mp = A.moonPosition(t);
    const moonMine = A.altAz(mp.ra, mp.dec, t, 40.42, -3.70).alt;
    const me = AE.Equator("Moon", t, obs, true, true);
    out.push(["moon " + t.toISOString(), moonMine, AE.Horizon(t, obs, me.ra, me.dec, null).altitude, 1.5]);
  });
  return out;
})()`, ctx);
if (process.env.VERBOSE) res.forEach(([n, a, b]) => console.log(n, a.toFixed(2), b.toFixed(2)));
res.forEach(([name, mine, ref, tol]) => check(name, Math.abs(mine - ref) <= tol, "site " + mine.toFixed(2) + "°, reference " + ref.toFixed(2) + "° (allowed ±" + tol + "°)"));

// 3. Planner sanity
const plan = vm.runInContext(`(() => {
  const P = window.Planner;
  const night = P.computeNight("2026-12-04", 40.42, -3.70);
  const m42 = P.TARGETS.find((t) => t.id === "m42");
  const fov = P.scopeFov(P.SCOPES[0]);
  const r = P.evaluateTarget(m42, night, 40.42, -3.70, fov);
  window.NAStore.set({ lat: 40.42, lon: -3.70, date: "2026-12-04" });
  const sky = window.NAStore.sky();
  const two = window.NASession.autoPlan(sky, { count: 2 });
  return { level: night.level, darkStart: night.darkStart.toISOString(), darkEnd: night.darkEnd.toISOString(), hoursUp: r.hoursUp, maxAlt: r.maxAlt,
           first: night.first, last: night.last, step: P.STEP_MIN, two };
})()`, ctx);
check("dark night in Madrid in December", plan.level !== "none");
const ds = new Date(plan.darkStart), de = new Date(plan.darkEnd);
check("darkness starts 18:00–19:00 UTC", ds.getUTCHours() >= 18 && ds.getUTCHours() <= 19, plan.darkStart);
check("darkness ends 05:00–06:30 UTC", de.getUTCHours() >= 5 && de.getUTCHours() <= 6, plan.darkEnd);
check("M42 well placed for hours", plan.hoursUp >= 4, plan.hoursUp);
check("M42 gets about 45° high from Madrid", Math.abs(plan.maxAlt - (90 - 40.42 - 5.39)) < 1.5, plan.maxAlt);
check("Plan my night: two targets", plan.two && plan.two.length === 2, JSON.stringify(plan.two));
if (plan.two && plan.two.length === 2) {
  check("Plan my night: back to back", plan.two[0].end === plan.two[1].start, JSON.stringify(plan.two));
  check("Plan my night: inside the dark hours", plan.two[0].start >= plan.first * plan.step && plan.two[1].end <= plan.last * plan.step, JSON.stringify(plan.two));
  check("Plan my night: two different targets", plan.two[0].id !== plan.two[1].id);
}

// 4. Exposure model: the physics it must follow
const ex = vm.runInContext(`(() => {
  const E = window.NAExposure, scope = { aperture: 50, focal: 250, pixel: 2.9 };
  const p = (o) => Object.assign({ sb: 22, sqm: E.BORTLE[5].sqm, hours: 1, scope, sub: 10, filter: "none", lineEmitter: true }, o);
  const s1 = E.snr(p({})), s4 = E.snr(p({ hours: 4 }));
  const dark = E.snr(p({ sqm: E.BORTLE[2].sqm })), city = E.snr(p({ sqm: E.BORTLE[8].sqm }));
  const lineCity = E.snr(p({ sqm: E.BORTLE[8].sqm, filter: "dual" }));
  const galCity = E.snr(p({ sqm: E.BORTLE[8].sqm, filter: "dual", lineEmitter: false }));
  const bright = E.snr(p({ sb: 20 })), faint = E.snr(p({ sb: 24 }));
  const big = E.snr(p({ scope: { aperture: 100, focal: 500, pixel: 2.9 } }));
  const h = E.hoursFor(16, p({}));
  const m42 = E.targetSb(window.NIGHT_ARCHIVE_TARGETS.find((t) => t.id === "m42"));
  const m33 = E.targetSb(window.NIGHT_ARCHIVE_TARGETS.find((t) => t.id === "m33"));
  return { ratio: s4 / s1, dark, city, s1, lineCity, galCity, bright, faint, big, h, hBack: E.snr(p({ hours: h })), m42, m33 };
})()`, ctx);
check("4x the time gives about 2x the signal to noise", ex.ratio > 1.9 && ex.ratio < 2.05, ex.ratio);
check("darker sky gives a cleaner picture", ex.dark > ex.s1 && ex.s1 > ex.city, [ex.dark, ex.s1, ex.city].join(" > "));
check("dual-band filter helps an emission nebula in a city", ex.lineCity > ex.city, ex.lineCity + " vs " + ex.city);
check("dual-band filter does not help a galaxy", ex.galCity <= ex.city, ex.galCity + " vs " + ex.city);
check("brighter target is cleaner", ex.bright > ex.s1 && ex.s1 > ex.faint);
check("same focal ratio, bigger aperture: same per-pixel signal to noise", Math.abs(ex.big / ex.s1 - 1) < 0.01, ex.big / ex.s1);
check("hoursFor finds the time for a given quality", Math.abs(ex.hBack - 16) < 0.2, ex.hBack);
check("Orion Nebula is brighter than the Triangulum Galaxy", ex.m42.sb < ex.m33.sb, ex.m42.sb + " vs " + ex.m33.sb);

// 5. "1 h under Bortle 1 = N h under your sky" (Exposure page comparison)
const cmp = vm.runInContext(`(() => {
  const E = window.NAExposure, scope = { aperture: 50, focal: 250, pixel: 2.9 };
  const eq = (filter, line) => {
    const p = (b, h) => ({ sb: 22, sqm: E.BORTLE[b].sqm, hours: h, scope, sub: 10, filter, lineEmitter: line });
    const ref = E.snr(p(1, 1));
    return [1, 2, 3, 4, 5, 6, 7, 8, 9].map((b) => E.hoursFor(ref, p(b, 1)));
  };
  return { none: eq("none", false), dual: eq("dual", true) };
})()`, ctx);
check("Bortle 1 comparison: 1 h matches itself", Math.abs(cmp.none[0] - 1) < 0.02, cmp.none[0]);
check("Bortle 1 comparison: every brighter sky needs more time", cmp.none.every((h, i) => i === 0 || h > cmp.none[i - 1]), cmp.none.join(" "));
check("Bortle 1 comparison: the filter shrinks the gap for a nebula", cmp.dual[6] < cmp.none[6], cmp.dual[6] + " vs " + cmp.none[6]);

// 6. Tonight's plan: start and end times stay inside the dark hours
const lim = vm.runInContext(`(() => {
  const SS = window.NASession;
  const sky = window.NAStore.sky();
  const b = SS.bounds(sky);
  SS.replace([{ id: "m33", start: 460, end: 730 }]);
  for (let k = 0; k < 200; k++) SS.shift(0, "end", SS.STEP, sky);
  for (let k = 0; k < 200; k++) SS.shift(0, "start", -SS.STEP, sky);
  const whole = SS.get()[0];
  SS.replace([{ id: "m33", start: 1170, end: 1440 }]); // a slot left in daylight (07:30–12:00)
  SS.shift(0, "start", -SS.STEP, sky);
  const pulled = SS.get()[0];
  SS.replace([]);
  return { b, whole, pulled };
})()`, ctx);
check("plan: the end stops at dawn", lim.whole.end === lim.b.hi, JSON.stringify(lim));
check("plan: the start stops at nightfall", lim.whole.start === lim.b.lo, JSON.stringify(lim));
check("plan: a slot left in daylight comes back inside the night", lim.pulled.start >= lim.b.lo && lim.pulled.end <= lim.b.hi && lim.pulled.end > lim.pulled.start, JSON.stringify(lim));

// 7. DWARF Draco: its frame matches DWARFLAB's spec, and its advice uses what it can do
//    (sensor turns with the sky, long frames in alt-az, its own filters, Astro Mosaic 1.8× each way)
const dr = vm.runInContext(`(() => {
  const P = window.Planner, S = window.NAStore, SH = window.NAShoot, O = window.NAObs;
  const before = S.get().scope;
  const out = {};
  const sc = P.SCOPES.find((x) => x.id === "draco");
  const fov = P.scopeFov(sc);
  out.fov = [fov.w / 60, fov.h / 60];
  const rowsFor = (scopeId, tid) => {
    S.set({ scope: scopeId });
    const sky = S.sky();
    const r = sky.byId[tid];
    return Object.fromEntries(SH.settings(r, sky).map((x) => [x.key, x.value]));
  };
  out.crescent = rowsFor("draco", "crescent");
  out.crescentSho = rowsFor("dracosho", "crescent");
  out.m33Sho = rowsFor("dracosho", "m33");
  out.heart = P.capability(P.TARGETS.find((t) => t.id === "ic1805"), sc).key;
  out.m42 = P.capability(P.TARGETS.find((t) => t.id === "m42"), sc);
  S.set({ scope: "draco" });
  const g = O.getGear();
  O.setGear({ batteryHours: 5, bankMah: 20800, dewHeater: false });
  out.bankHours = O.runtime({}).hours;
  O.setGear(g);
  S.set({ scope: before });
  return out;
})()`, ctx);
check("Draco: field of view 1.649° × 1.238° (DWARFLAB spec)", Math.abs(dr.fov[0] - 1.649) < 0.01 && Math.abs(dr.fov[1] - 1.238) < 0.01, dr.fov.join(" × "));
check("Draco: long frames for a faint nebula, in alt-az", parseInt(dr.crescent.exp, 10) >= 60 && !/alt-az/.test(dr.crescent.exp), dr.crescent.exp);
check("Draco: alt-az is fine, the sensor turns with the sky", dr.crescent.mount === "Alt-az is fine", dr.crescent.mount);
check("Draco: its Hα+OIII filter for an emission nebula", dr.crescent.filter === "Hα+OIII dual-band", dr.crescent.filter);
check("Draco SHO: both dual-band filters for an emission nebula", /SHO/.test(dr.crescentSho.filter), dr.crescentSho.filter);
check("Draco SHO: the Astro filter for a galaxy", dr.m33Sho.filter === "Astro filter", dr.m33Sho.filter);
check("Draco: the Heart Nebula is bigger than Astro Mosaic (1.8× each way)", dr.heart === "hard", dr.heart);
check("Draco: M42 fits one frame, no mosaic", dr.m42.key === "easy" && !/Mosaic/.test(dr.m42.label), dr.m42.label);
check("Draco: a power bank as big as its battery adds about 3/4 of a charge", Math.abs(dr.bankHours - 5 * 1.75) < 0.6, dr.bankHours);

// 8. Advanced page: transit times, moons and sky brightness against outside references
["data/exoplanets.js", "data/saturn-moons.js", "js/skyglow.js", "js/exo.js", "js/moons.js"].forEach(load);
const adv = vm.runInContext(`(() => {
  const X = window.NAExo, M = window.NAMoons, G = window.NASkyglow, out = { transits: [], jup: [], sat: [] };
  // Swarthmore Transit Finder, asked on 2026-12-22 for Madrid (middle of the transit, UTC)
  [["HAT-P-32 b", "2026-12-22T17:16Z"], ["Qatar-1 b", "2026-12-22T19:27Z"], ["TrES-3 b", "2026-12-22T20:49Z"], ["WASP-52 b", "2026-12-23T17:33Z"]].forEach(([name, iso]) => {
    const pl = X.PLANETS.find((p) => p.name === name), t = +new Date(iso);
    const tr = pl && X.transits(pl, new Date(t - 6 * 36e5), new Date(t + 6 * 36e5))[0];
    out.transits.push([name, tr ? (+tr.mid - t) / 6e4 : 999]);
  });
  const hd = X.PLANETS.find((p) => p.name === "HD 189733 b"), sun = X.PLANETS.find((p) => p.name === "WASP-52 b");
  out.count = X.PLANETS.length;
  // The drawing: the planet touches the star at the start and end times, the dip is full in the middle,
  // and the planet's size explains the dip (the star's darker edge makes the middle up to 1.6 times deeper)
  out.path = X.PLANETS.map((p) => {
    const tr = { mid: new Date(1.8e12), start: new Date(1.8e12 - p.dur * 18e5), end: new Date(1.8e12 + p.dur * 18e5) };
    const a = X.place(p, tr, tr.start), m = X.place(p, tr, tr.mid), b = X.place(p, tr, tr.end), out = X.place(p, tr, new Date(+tr.end + 6e4));
    const touch = (q) => Math.abs(Math.hypot(q.x, q.y) - 1 - p.size) < 1e-6;
    return touch(a) && touch(b) && m.covered === 1 && a.covered < 1e-5 && b.covered < 1e-5 && out.covered === 0;
  }).filter((ok) => !ok).length;
  const sizes = X.PLANETS.filter((p) => p.cross < 0.8).map((p) => p.pct / 100 / (p.size * p.size)).sort((a, b) => a - b);
  out.sizes = [sizes[Math.floor(sizes.length * 0.02)], sizes[Math.floor(sizes.length * 0.98)]];
  out.badSigma = X.PLANETS.filter((p) => !(p.p > 0 && p.t0 > 2.4e6 && p.dur > 0 && p.pct > 0)).length;
  out.rates = [X.rate(hd, { aperture: 50 }, 65).key, X.rate(sun, { aperture: 50 }, 65).key, X.rate(sun, { aperture: 280 }, 65).key];
  // JPL Horizons (quantity 6: arcsec east and north of the planet's centre, seen from the Earth's centre)
  const radec = (id, moon, iso) => {
    const st = M.state(id, new Date(iso)), m = st.moons.find((q) => q.id === moon), a = (st.pa * Math.PI) / 180;
    return [-m.x * Math.cos(a) + m.y * Math.sin(a), m.x * Math.sin(a) + m.y * Math.cos(a)];
  };
  [["titan", "2027-03-21T06:00Z", -160.511, 6.232], ["titan", "2027-06-20T12:00Z", 50.374, 39.29], ["titan", "2027-09-19T18:00Z", 185.013, -22.636], ["titan", "2027-12-20T00:00Z", -93.852, -29.12],
   ["dione", "2027-03-21T06:00Z", -31.999, -4.978], ["dione", "2027-09-19T18:00Z", -18.128, 14.527]].forEach(([moon, iso, x, y]) => {
    const t = new Date(iso);
    if (t <= M.saturnRange[0] || t >= M.saturnRange[1]) return; // the weekly file has moved past this date
    const r = radec("saturn", moon, iso);
    out.sat.push([moon + " " + iso, Math.hypot(r[0] - x, r[1] - y)]);
  });
  out.satDays = (M.saturnRange[1] - Date.now()) / 864e5;
  // Titan comes back to the same side every 15.95 days, whatever the date of the file
  const a = +M.saturnRange[0] + 40 * 864e5;
  let turns = 0, before = null;
  for (let d = 0; d < 159.45; d += 0.5) {
    const x = M.state("saturn", new Date(a + d * 864e5)).moons.find((q) => q.id === "titan").x;
    if (before !== null && before < 0 && x >= 0) turns++;
    before = x;
  }
  out.turns = turns;
  // JPL Horizons, 1-minute steps: the middle of each event
  const ref = [["io", "transit", "2027-01-02T05:05:00Z"], ["io", "occultation", "2027-01-03T02:19:30Z"], ["io", "eclipse", "2027-01-03T01:27:30Z"], ["europa", "transit", "2027-01-02T06:35:00Z"], ["europa", "occultation", "2027-01-04T01:03:30Z"], ["europa", "eclipse", "2027-01-03T23:23:00Z"], ["ganymede", "occultation", "2027-01-04T04:18:30Z"], ["ganymede", "eclipse", "2027-01-04T00:52:00Z"]];
  const ev = M.events("jupiter", new Date("2027-01-02T00:00Z"), new Date("2027-01-06T00:00Z"));
  ref.forEach(([moon, kind, mid]) => {
    const t = +new Date(mid), e = ev.filter((q) => q.moon.id === moon && q.kind === kind && q.start && q.end).map((q) => (+q.start + +q.end) / 2 - t).sort((p, q) => Math.abs(p) - Math.abs(q))[0];
    out.jup.push([moon + " " + kind, e === undefined ? 999 : e / 6e4]);
  });
  // The map's colours: one for every answer, always brighter for a brighter sky
  const lum = [], bs = [];
  for (let q = 22; q > 16; q -= 0.01) { const c = G.classes(q), b = (c.lo + c.hi) / 2; if (b !== bs[bs.length - 1]) { bs.push(b); lum.push(G.rgb(b).reduce((x, v, i) => x + v * [0.21, 0.72, 0.07][i], 0)); } }
  out.steps = bs.join(" ");
  out.brighter = lum.every((v, i) => !i || v > lum[i - 1]);
  out.sky = [17.53, 21.6, 21.85].map((v) => G.classes(v)).map((c) => c.lo + "-" + c.hi);
  return out;
})()`, ctx);
adv.transits.forEach(([n, d]) => check("transit time of " + n + " within 2 min of Swarthmore's", Math.abs(d) < 2, d.toFixed(1) + " min"));
check("exoplanets: a full list with sane numbers", adv.count >= 250 && adv.badSigma === 0, adv.count + " planets, " + adv.badSigma + " broken");
check("exoplanets: the drawing touches at the start and end times and is full in the middle", adv.path === 0, adv.path + " wrong");
check("exoplanets: planet sizes match the dips", adv.sizes[0] > 0.8 && adv.sizes[1] < 1.6, adv.sizes.map((v) => v.toFixed(2)).join(" to "));
check("dark skies: 17 steps in order, each one a brighter colour", adv.steps === "1 1.5 2 2.5 3 3.5 4 4.5 5 5.5 6 6.5 7 7.5 8 8.5 9" && adv.brighter, adv.steps);
check("exoplanets: 50 mm can only try HD 189733 b; WASP-52 b needs a big telescope", adv.rates.join() === "try,no,good", adv.rates.join());
adv.jup.forEach(([n, d]) => check("Jupiter: middle of " + n + " within 1.5 min of JPL", Math.abs(d) < 1.5, d.toFixed(1) + " min"));
adv.sat.forEach(([n, d]) => check("Saturn: " + n + " within 1 arcsec of JPL", d < 1, d.toFixed(2)));
check("Saturn: the moon file still covers the next 6 months", adv.satDays > 180, Math.round(adv.satDays) + " days");
check("Saturn: Titan goes round 10 times in 159.5 days", adv.turns === 10, adv.turns);
check("sky: Bortle estimate for 17.5 (central Madrid), 21.6 (Gredos) and 21.85 (La Palma)", adv.sky.join() === "8-9,3-3,2-2", adv.sky.join());

// 9. Far-away places: the night follows the clock of the place, whatever this device's zone is
//    (2026-12-23: Mexico from a Mac in Madrid showed 12:00 – 12:00)
const far = vm.runInContext(`(() => {
  const C = window.NAClock, P = window.Planner, S = window.NAStore, AE = window.Astronomy, out = [];
  const before = S.get();
  const hm = (d) => { const p = C.parts(d); return p.h + p.min / 60; };
  P.CITIES.forEach((c) => {
    S.set({ lat: c.lat, lon: c.lon, place: c.name, date: "2026-12-23" });
    const n = S.sky().night, noon = n.samples[0].t;
    // the same dusk and dawn from Astronomy Engine: Sun 18° below the horizon
    const obs = new AE.Observer(c.lat, c.lon, 0);
    const alt = n.level === "astronomical" ? -18 : -12;
    const dusk = AE.SearchAltitude("Sun", obs, -1, noon, 1, alt), dawn = AE.SearchAltitude("Sun", obs, +1, dusk.date, 1, alt);
    out.push({ name: c.name, tz: S.get().tz, noon: hm(noon), dusk: hm(n.darkStart), dawn: hm(n.darkEnd),
      err: Math.max(Math.abs(n.darkStart - dusk.date), Math.abs(n.darkEnd - dawn.date)) / 6e4,
      cut: S.sky().results.filter((r) => r.winStart === 0 || r.winEnd === n.samples.length - 1).length });
  });
  // the clock itself
  C.use("America/Mexico_City");
  const mex = C.at("2026-12-23", 12).toISOString();
  C.use("Asia/Kathmandu");
  const ktm = C.at("2026-12-23", 12).toISOString();
  C.use("Europe/Madrid");
  const spring = [C.at("2027-03-28", 12).toISOString(), C.at("2027-03-27", 12).toISOString(), C.dateStr(new Date("2026-12-31T23:30:00Z")), C.addDays("2026-12-31", 1)].join();
  S.set({ lat: before.lat, lon: before.lon, place: before.place, date: before.date });
  return { out, mex, ktm, spring, tz: S.get().tz };
})()`, ctx);
check("far away: all " + far.out.length + " cities know their time zone", far.out.every((c) => c.tz), far.out.filter((c) => !c.tz).map((c) => c.name).join());
check("far away: every night starts at noon there", far.out.every((c) => c.noon === 12), far.out.filter((c) => c.noon !== 12).map((c) => c.name).join());
check("far away: dark in the evening, light in the morning", far.out.every((c) => c.dusk > 17 && c.dusk < 24 && c.dawn > 1 && c.dawn < 8), far.out.filter((c) => !(c.dusk > 17 && c.dusk < 24 && c.dawn > 1 && c.dawn < 8)).map((c) => c.name + " " + c.dusk + "-" + c.dawn).join());
check("far away: dusk and dawn within one 10-minute step of Astronomy Engine", far.out.every((c) => c.err <= 11), far.out.filter((c) => c.err > 11).map((c) => c.name + " " + c.err.toFixed(1)).join());
check("far away: no target's window is cut at 12:00", far.out.every((c) => c.cut === 0), far.out.filter((c) => c.cut).map((c) => c.name + " " + c.cut).join());
check("clock: noon in Mexico City is 18:00 UTC, in Kathmandu 06:15 UTC", far.mex === "2026-12-23T18:00:00.000Z" && far.ktm === "2026-12-23T06:15:00.000Z", far.mex + " " + far.ktm);
check("clock: summer time and New Year in Madrid", far.spring === "2027-03-28T10:00:00.000Z,2027-03-27T11:00:00.000Z,2027-01-01,2027-01-01", far.spring);

// 11. Every target is complete, and the whole catalogue answers (2027-01-01: NGC 2343 gave "No target called…")
["data/target-info.js", "data/photo-credits.js", "data/distances.js", "data/catalogue.js", "js/catalogue.js"].forEach(load);
const cat = vm.runInContext(`(() => {
  const T = window.NIGHT_ARCHIVE_TARGETS, C = window.NACatalogue, P = window.Planner;
  const singles = T.filter((t) => !t.members);
  const answers = (q) => { const r = C.find(q, 6); return r.ids.length || r.exact.length || r.note; };
  const range = (pre, n) => Array.from({ length: n }, (_, i) => pre + (i + 1)).filter((q) => !answers(q));
  const first = (q) => { const r = C.find(q, 6); return r.ids[0] || (r.exact[0] || {}).id || (r.note || {}).kind || ""; };
  const before = window.NAStore.sky().results.length;
  const extra = C.get("ngc2335");
  const saved = P.addExtra(extra);
  const sky = window.NAStore.sky(), rated = window.NAStore.rate(extra);
  return {
    ids: T.map((t) => t.id), singles: singles.map((t) => t.id),
    bad: singles.filter((t) => !(t.ra >= 0 && t.ra < 24 && t.dec >= -90 && t.dec <= 90 && t.size[0] >= t.size[1] && t.size[1] > 0 && t.code && t.name && !t.extra)).map((t) => t.id),
    noInfo: singles.filter((t) => !((window.NIGHT_ARCHIVE_TARGET_INFO[t.id] || {}).extract || "").trim()).map((t) => t.id),
    noCredit: singles.filter((t) => { const c = window.NIGHT_ARCHIVE_PHOTO_CREDITS[t.id]; return !(c && c.author && c.license && /^https:/.test(c.source)); }).map((t) => t.id),
    // the Coathanger, Kemble's Cascade and M73 are stars that only look close together
    noDistance: singles.filter((t) => !(window.NIGHT_ARCHIVE_DISTANCES[t.id] > 0) && !["coathanger", "ngc1502", "m73"].includes(t.id)).map((t) => t.id),
    missing: [range("NGC ", 7840), range("IC ", 5386), range("M ", 110), range("Sh2-", 313)].map((x) => x.slice(0, 5).join()),
    first: ["NGc 2343", "ngc2335", "NGC 1976", "messier 42", "Sharpless 101", "ngc 224", "IC 2343", "M40"].map(first).join(),
    junk: answers("zzzz") || answers("NGC 9999"), count: C.count, extra, saved,
    wrong: (() => { // an object that is on the site must lead there, not to a second copy of it
      const own = new Set(singles.flatMap((t) => (t.code.match(/(NGC|IC) \\d+/g) || [])));
      return [...own].filter((n) => !C.find(n, 1).ids.length);
    })(),
    top: (() => { // equally high up, the famous objects come before the lesser-known ones
      window.NAStore.set({ lat: 19.36, lon: -99.35, date: "2027-01-01" });
      const r = window.NAStore.sky().results.slice(0, 8).map((x) => x.target);
      window.NAStore.set({ lat: 40.42, lon: -3.7, date: "2026-12-04" });
      return [r[0].id, r.filter((t) => t.lesser).map((t) => t.id).join()];
    })(),
    ranked: sky.results.length - before, rated: !!(rated && rated.rating), known: !!sky.byId.ngc2335,
  };
})()`, ctx);
const noFile = (dir, end) => cat.singles.filter((id) => !fs.existsSync(path.join(ROOT, dir, id + end)));
check("targets: every id is used once", new Set(cat.ids).size === cat.ids.length);
check("targets: " + cat.singles.length + " with a position, a size, a name and a number", cat.bad.length === 0, cat.bad.join());
check("targets: every one has a text", cat.noInfo.length === 0, cat.noInfo.join());
check("targets: every photo has its author, licence and source", cat.noCredit.length === 0, cat.noCredit.join());
check("targets: every one has a distance", cat.noDistance.length === 0, cat.noDistance.join());
[["images/photos", ".jpg"], ["images/cards", "-640.jpg"], ["images/cards", "-960.jpg"], ["images/thumbs", ".jpg"], ["objects", ".html"]].forEach(([d, e]) => check("targets: every one has " + d + "/…" + e, noFile(d, e).length === 0, noFile(d, e).join()));
check("targets: the famous ones lead on a January night in Mexico", cat.top[0] === "m45" && !cat.top[1], cat.top.join(" "));
check("catalogue: every NGC, IC, Messier and Sharpless number gets an answer", cat.missing.join("") === "", cat.missing.join(" | "));
check("catalogue: numbers lead to the right object", cat.first === "ngc2343,ngc2335,m42,m42,tulip,m31,s,d", cat.first);
check("catalogue: what is on the site is not listed twice", cat.wrong.length === 0, cat.wrong.join());
check("catalogue: nonsense finds nothing", !cat.junk);
check("catalogue: an extra object is rated but stays out of the rankings", cat.saved && cat.rated && cat.known && cat.ranked === 0, JSON.stringify([cat.saved, cat.rated, cat.known, cat.ranked]));

// 10. Dark skies: the unpacked atlas gives the same value as reading one point at a time
{
  const g = vm.runInContext(`(async () => {
    const N = 600, d = new Int8Array(N * N + 1);
    d[0] = 1; d[1] = 20; // made-up tile: starts at 148, then small steps
    for (let i = 2; i < d.length; i++) d[i] = Math.round(3 * Math.sin(i * 0.7) + 2 * Math.cos(i * 0.013));
    window.fetch = async () => ({ ok: true, arrayBuffer: async () => d.buffer });
    const G = window.NASkyglow, all = await G.grid(1, 1), f = (v) => (5 / 195) * (Math.exp(0.0195 * v) - 1);
    let worst = 0;
    [[1, 1], [600, 1], [1, 600], [600, 600], [77, 431], [432, 78], [300, 301]].forEach(([x, y]) => (worst = Math.max(worst, Math.abs(f(all[N * (y - 1) + x - 1]) - G.valueAt(d, x, y)))));
    // exactly on point (78, 432) of this tile the reading must be that point's own value
    const here = await G.lookup(-65 + (432 - 0.5) / 120, -180 + (78 - 0.5) / 120);
    return [worst, Math.abs(here.ratio - Math.max(0, f(all[N * 431 + 77])))];
  })()`, ctx);
  g.then((r) => check("dark skies: atlas unpacked right, and a place reads its own point", r[0] < 1e-9 && r[1] < 1e-6,  r.join(" ")), (e) => check("dark skies: atlas", false, e.message)).then(() => {
    console.log(passed + " passed, " + failed + " failed");
    process.exit(failed ? 1 : 0);
  });
}
