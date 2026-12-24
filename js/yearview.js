/**
 * Best time of year for a deep-sky target, from your location (and horizon).
 *
 *   NAYear.profile(target, lat, lon) -> {
 *     months: [{ date, label, hours, maxAlt }] × 12 (the next 12 months, sampled on the 15th),
 *     best:   [indexes of the best months],
 *     peak:   Date it's highest at midnight,
 *     newMoons: [Date] new Moons inside the best months
 *   }
 * Nights are computed once per location and reused for every target.
 */
(function () {
  const A = window.Astro;
  const P = window.Planner;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

  let cache = { key: "", nights: null, newMoons: null };

  function nights(lat, lon) {
    const now = new Date();
    const key = lat.toFixed(2) + "," + lon.toFixed(2) + "," + now.getFullYear() + "-" + now.getMonth() + "," + window.NAClock.id();
    if (cache.key === key) return cache;
    const list = [];
    for (let k = 0; k < 12; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 15);
      list.push({ date: d, label: MONTHS[d.getMonth()], night: P.computeNight(ymd(d), lat, lon) });
    }
    // New Moons in the next year: the days the lit fraction bottoms out
    const moons = [];
    let prev = null, prev2 = null;
    for (let k = 0; k < 380; k++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, 0, 0);
      const f = A.moonIllumination(d).fraction;
      if (prev !== null && prev2 !== null && prev < prev2 && prev <= f && prev < 0.05) moons.push(new Date(d.getTime() - 86400000));
      prev2 = prev;
      prev = f;
    }
    cache = { key, nights: list, newMoons: moons };
    return cache;
  }

  /** The date this target is highest at midnight (opposite the Sun). */
  function peakDate(target) {
    const now = new Date();
    const want = (target.ra * 15 + 180) % 360;
    let best = null, bestDiff = 999;
    for (let k = 0; k < 366; k++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, 0, 0);
      let diff = Math.abs(A.sunPosition(d).ra - want);
      diff = Math.min(diff, 360 - diff);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = d;
      }
    }
    return best;
  }

  function profile(target, lat, lon) {
    const c = nights(lat, lon);
    const fov = { w: 999, h: 999 };
    const months = c.nights.map((n) => {
      if (n.night.level === "none") return { date: n.date, label: n.label, hours: 0, maxAlt: 0 };
      const r = P.evaluateTarget(target, n.night, lat, lon, fov);
      return { date: n.date, label: n.label, hours: r.hoursUp, maxAlt: r.maxAlt };
    });
    const top = Math.max(...months.map((m) => m.hours));
    const best = top < 0.5 ? [] : months.map((m, i) => (m.hours >= top * 0.75 ? i : -1)).filter((i) => i >= 0);
    const inBest = (d) => best.some((i) => months[i].date.getMonth() === d.getMonth() && months[i].date.getFullYear() === d.getFullYear());
    return {
      months,
      best,
      top,
      peak: peakDate(target),
      newMoons: c.newMoons.filter(inBest),
    };
  }

  /** "Jun – Aug", "Oct", or "Nov – Feb": the best months as calendar seasons. */
  function range(p) {
    if (!p.best.length) return "";
    // Work in calendar months (0 = Jan) so a season can run over New Year
    const cal = [...new Set(p.best.map((i) => p.months[i].date.getMonth()))].sort((a, b) => a - b);
    const groups = [];
    cal.forEach((m) => {
      const g = groups[groups.length - 1];
      if (g && m === g[g.length - 1] + 1) g.push(m);
      else groups.push([m]);
    });
    // December and January are neighbours: join the last group onto the first
    if (groups.length > 1 && groups[0][0] === 0 && groups[groups.length - 1].slice(-1)[0] === 11) groups[0] = groups.pop().concat(groups[0]);
    // start with the season that comes next from today
    const now = new Date().getMonth();
    groups.sort((a, b) => ((a[0] - now + 12) % 12) - ((b[0] - now + 12) % 12));
    return groups.map((g) => (g.length === 1 ? MONTHS[g[0]] : MONTHS[g[0]] + " – " + MONTHS[g[g.length - 1]])).join(", ");
  }

  window.NAYear = { profile, range, MONTHS };
})();
