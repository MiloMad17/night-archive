/**
 * "My observatory": things about YOUR setup, saved in this browser.
 *
 *  - Horizon: how high the obstacles are (walls, trees, hills) in 16 compass
 *    directions, saved per location, so a balcony doesn't block a dark site.
 *  - Gear: battery hours, power bank, dew heater, for the battery check.
 *  - Log: time you've collected on each target, towards a goal (progress).
 *
 *   NAObs.horizonAt(az)          -> lowest altitude you can see in that direction
 *   NAObs.runtime(opts)          -> { hours, parts } battery estimate
 *   NAObs.total(id) / goal(id)   -> minutes logged / minutes wanted
 */
(function () {
  const KEY_H = "nightArchive.horizons";
  const KEY_G = "nightArchive.gear";
  const KEY_L = "nightArchive.log";
  const KEY_GOALS = "nightArchive.goals";
  const SECTORS = 16; // N, NNE, NE … every 22.5°
  const NAMES = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

  const read = (k, fb) => {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v == null ? fb : v;
    } catch (e) {
      return fb;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  const emit = (name) => document.dispatchEvent(new CustomEvent(name));

  /* ---------- Horizon (per location) ---------- */

  let horizons = read(KEY_H, {});
  const placeKey = () => {
    const s = window.NAStore ? window.NAStore.get() : { lat: 0, lon: 0 };
    return s.lat.toFixed(2) + "," + s.lon.toFixed(2);
  };
  const empty = () => new Array(SECTORS).fill(0);

  function horizon() {
    const h = horizons[placeKey()];
    return Array.isArray(h) && h.length === SECTORS ? h.slice() : empty();
  }
  function setHorizon(list) {
    const clean = list.map((v) => Math.max(0, Math.min(90, Math.round(+v / 5) * 5 || 0)));
    if (clean.every((v) => v === 0)) delete horizons[placeKey()];
    else horizons[placeKey()] = clean;
    write(KEY_H, horizons);
    emit("horizon:change");
    if (window.NAStore) window.NAStore.set({}); // recompute tonight with the new horizon
  }
  /** Lowest visible altitude towards azimuth az (0 = north, 90 = east). */
  function horizonAt(az) {
    const h = horizons[placeKey()];
    if (!h) return 0;
    return h[Math.round((((az % 360) + 360) % 360) / (360 / SECTORS)) % SECTORS] || 0;
  }
  /** Short text for the cache key: changes whenever the horizon does. */
  const sig = () => (horizons[placeKey()] || []).join(".");
  const hasHorizon = () => !!horizons[placeKey()];
  const dirName = (az) => NAMES[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];

  /* ---------- Gear + battery ---------- */

  const GEAR_DEFAULT = { batteryHours: 6, bankMah: 0, dewHeater: true };
  let gear = Object.assign({}, GEAR_DEFAULT, read(KEY_G, {}));
  const getGear = () => Object.assign({}, gear);
  function setGear(patch) {
    gear = Object.assign(gear, patch);
    write(KEY_G, gear);
    emit("gear:change");
  }

  /**
   * Rough runtime in hours. The Seestar's own battery is about 6000 mAh, so a
   * power bank adds its capacity in "Seestar batteries", minus ~25% lost in
   * the conversion. Dew heater and cold both drain it faster.
   * Telescopes with a battery in their data (the Draco: ≈ 20,800 mAh at 3.7 V) use theirs.
   */
  function ownMah() {
    const P = window.Planner, st = window.NAStore ? window.NAStore.get() : {};
    const sc = P && P.SCOPES.find((x) => x.id === st.scope);
    return (sc && sc.battery && sc.battery.mah) || 6000;
  }
  function runtime(opts) {
    opts = opts || {};
    const own = +gear.batteryHours || 0;
    const bank = gear.bankMah > 0 ? (gear.bankMah / ownMah()) * own * 0.75 : 0;
    let factor = 1;
    const parts = [];
    if (gear.dewHeater || opts.dew) {
      factor *= 0.8;
      parts.push("dew heater on");
    }
    if (opts.tempMin != null && opts.tempMin <= 0) {
      factor *= 0.7;
      parts.push("below 0°C");
    } else if (opts.tempMin != null && opts.tempMin <= 5) {
      factor *= 0.85;
      parts.push("cold night");
    }
    return { hours: (own + bank) * factor, own: own * factor, bank: bank * factor, parts };
  }

  /* ---------- Progress log ---------- */

  let log = read(KEY_L, []);
  let goals = read(KEY_GOALS, {});
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function addLog(id, minutes, date, note) {
    const m = Math.round(+minutes);
    if (!id || !(m > 0)) return null;
    const e = { k: uid(), id, minutes: m, date: date || new Date().toISOString().slice(0, 10), note: note || "" };
    log.push(e);
    write(KEY_L, log);
    emit("log:change");
    return e;
  }
  function removeLog(k) {
    const old = log;
    log = log.filter((e) => e.k !== k);
    write(KEY_L, log);
    emit("log:change");
    return () => {
      log = old;
      write(KEY_L, log);
      emit("log:change");
    };
  }
  const entries = (id) => log.filter((e) => !id || e.id === id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const total = (id) => log.reduce((m, e) => m + (e.id === id ? e.minutes : 0), 0);

  /** Goal in minutes: your own, or a sensible default from the target type. */
  function goal(t) {
    if (!t) return 120;
    if (goals[t.id]) return goals[t.id];
    if (t.solar) return 15;
    // the middle of the recommended total time for this object and your telescope
    const SH = window.NAShoot, S = window.NAStore;
    if (SH && SH.plan && S) {
      const sky = S.sky();
      const res = sky.results.find((r) => r.target.id === t.id) || null;
      const pl = SH.plan(t, sky.scope, res, sky.night, sky.fov);
      return Math.max(30, Math.round(((pl.lo + pl.hi) / 2) * 2) * 30);
    }
    const bright = window.NAShoot && window.NAShoot.BRIGHT[t.id];
    if (t.type === "open" || t.type === "globular" || bright) return 60;
    return 180;
  }
  function setGoal(id, minutes) {
    if (minutes > 0) goals[id] = Math.round(minutes);
    else delete goals[id];
    write(KEY_GOALS, goals);
    emit("log:change");
  }
  // Projects: targets you're working on, with or without time logged yet
  const KEY_P = "nightArchive.projects";
  let started = read(KEY_P, []);
  const projects = () => [...new Set(started.concat(log.map((e) => e.id)))];
  const isProject = (id) => projects().includes(id);
  function addProject(id) {
    if (!id || started.includes(id)) return;
    started.push(id);
    write(KEY_P, started);
    emit("log:change");
  }
  /* Planned nights per project: { id: ["2026-12-04", …] } */
  const KEY_PLAN = "nightArchive.plans";
  let plans = read(KEY_PLAN, {});
  const planned = (id) => (plans[id] || []).slice().sort();
  function togglePlan(id, date) {
    const list = new Set(plans[id] || []);
    list.has(date) ? list.delete(date) : list.add(date);
    if (list.size) plans[id] = [...list].sort();
    else delete plans[id];
    write(KEY_PLAN, plans);
    emit("plan:change");
  }
  /** Next planned night from today on (or null). */
  function nextPlanned(id) {
    const today = window.NAStore ? window.NAStore.todayStr() : new Date().toISOString().slice(0, 10);
    return planned(id).find((d) => d >= today) || null;
  }

  /** Move a project (its nights and goal) to another target. */
  function moveProject(from, to) {
    if (!from || !to || from === to) return;
    log.forEach((e) => {
      if (e.id === from) e.id = to;
    });
    if (goals[from] && !goals[to]) goals[to] = goals[from];
    if (plans[from]) {
      plans[to] = [...new Set((plans[to] || []).concat(plans[from]))].sort();
      delete plans[from];
      write(KEY_PLAN, plans);
    }
    delete goals[from];
    started = started.filter((x) => x !== from);
    if (!started.includes(to)) started.push(to);
    write(KEY_L, log);
    write(KEY_GOALS, goals);
    write(KEY_P, started);
    emit("log:change");
  }
  /** Remove a project and its logged nights. Returns an undo function. */
  function removeProject(id) {
    const old = { log: log.slice(), goals: Object.assign({}, goals), started: started.slice() };
    log = log.filter((e) => e.id !== id);
    delete goals[id];
    if (plans[id]) {
      old.plans = plans[id];
      delete plans[id];
      write(KEY_PLAN, plans);
    }
    started = started.filter((x) => x !== id);
    write(KEY_L, log);
    write(KEY_GOALS, goals);
    write(KEY_P, started);
    emit("log:change");
    return () => {
      log = old.log;
      goals = old.goals;
      started = old.started;
      if (old.plans) {
        plans[id] = old.plans;
        write(KEY_PLAN, plans);
      }
      write(KEY_L, log);
      write(KEY_GOALS, goals);
      write(KEY_P, started);
      emit("log:change");
    };
  }

  /** Everything, for a backup file. */
  const backup = () => ({ app: "Night Archive", version: 1, saved: new Date().toISOString(), log, goals, horizons, gear, projects: started, plans });
  function restore(data) {
    if (!data || data.app !== "Night Archive") throw new Error("This isn't a Night Archive backup file.");
    if (Array.isArray(data.log)) log = data.log.filter((e) => e && e.id && e.minutes > 0).map((e) => Object.assign({ k: uid() }, e));
    if (data.goals && typeof data.goals === "object") goals = data.goals;
    if (data.horizons && typeof data.horizons === "object") horizons = data.horizons;
    if (data.gear && typeof data.gear === "object") gear = Object.assign({}, GEAR_DEFAULT, data.gear);
    if (Array.isArray(data.projects)) started = data.projects.filter((x) => typeof x === "string");
    if (data.plans && typeof data.plans === "object") plans = data.plans;
    write(KEY_PLAN, plans);
    write(KEY_P, started);
    write(KEY_L, log);
    write(KEY_GOALS, goals);
    write(KEY_H, horizons);
    write(KEY_G, gear);
    emit("log:change");
    emit("gear:change");
    emit("horizon:change");
    if (window.NAStore) window.NAStore.set({});
  }

  window.NAObs = {
    SECTORS, NAMES, horizon, setHorizon, horizonAt, sig, hasHorizon, dirName,
    getGear, setGear, runtime,
    addLog, removeLog, entries, total, goal, setGoal, projects, isProject, addProject, moveProject, removeProject, planned, togglePlan, nextPlanned, backup, restore,
  };
})();
