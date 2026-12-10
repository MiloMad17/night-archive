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
["js/vendor/astronomy.browser.min.js", "js/astro.js", "data/targets.js", "js/planner.js", "js/observatory.js", "js/store.js", "js/session.js", "js/shoot-plan.js", "js/exposure.js"].forEach(load);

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

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
