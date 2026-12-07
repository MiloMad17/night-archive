/**
 * Routines: ready-made plans for a night, built from tonight's results.
 * Each routine returns ordered steps (target + time window) or explains
 * why it does not work tonight.
 */
(function () {
  const P = window.Planner;

  const BEGINNER = ["m42", "m45", "m31", "m13", "doublecluster", "m44", "m8", "m27", "m57", "m81", "omegacen", "47tuc", "carina", "m35", "m11", "m3", "m92", "m33", "m51", "m1"];

  const byTime = (a, b) => a.maxIdx - b.maxIdx;
  const usable = (r) => r.rating !== "poor" && r.winStart >= 0;

  function steps(list) {
    return list.sort(byTime).map((r) => ({ res: r, start: r.winStart, end: r.winEnd, best: r.maxIdx }));
  }

  function marathon(results, night) {
    const blockLen = 12; // 12 samples × 10 min = 2 hours
    const used = new Set();
    const out = [];
    for (let b = night.first; b < night.last; b += blockLen) {
      const s = b;
      const e = Math.min(night.last, b + blockLen - 1);
      const mid = Math.round((s + e) / 2);
      const pick = results.find((r) => usable(r) && !used.has(r.target.id) && r.alts[mid] >= 35);
      if (pick) {
        used.add(pick.target.id);
        out.push({ res: pick, start: s, end: e, best: mid });
      }
    }
    return out;
  }

  function build(sky) {
    const { results, night } = sky;
    if (!results.length) return [];
    const moonBright = night.moonFraction > 0.5 && night.moonUpFrac > 0.3;

    const list = [
      {
        id: "first-night",
        tag: "Beginner",
        title: "Your first clear night",
        desc: "Bright, famous targets that look great even on a first try.",
        steps: steps(results.filter((r) => usable(r) && BEGINNER.includes(r.target.id)).slice(0, 4)),
      },
      {
        id: "bright-moon",
        tag: "Moon up",
        title: "Bright Moon? Shoot nebulae",
        desc: "Glowing gas clouds that cut through moonlight with the light-pollution filter on.",
        recommended: moonBright,
        steps: steps(results.filter((r) => usable(r) && P.FILTER_FRIENDLY[r.target.type]).slice(0, 5)),
      },
      {
        id: "galaxy-hunt",
        tag: "Dark sky",
        title: "Galaxy hunt",
        desc: moonBright
          ? "Other galaxies, millions of light-years away. Best on a moonless night, so tonight is a challenge."
          : "Other galaxies, millions of light-years away. Tonight the Moon stays out of the way.",
        recommended: !moonBright,
        steps: steps(results.filter((r) => usable(r) && r.target.type === "galaxy").slice(0, 4)),
      },
      {
        id: "mosaic",
        tag: "Challenge",
        title: "Mosaic night",
        desc: "Huge targets that need several panels stitched together.",
        steps: steps(results.filter((r) => usable(r) && r.fit.key === "mosaic").slice(0, 3)),
      },
      {
        id: "marathon",
        tag: "All night",
        title: "Dusk-to-dawn marathon",
        desc: "One great target every two hours, always the best one in the sky at that moment.",
        steps: marathon(results, night),
      },
    ];

    list.forEach((r) => {
      r.ok = r.steps.length >= 2;
      if (r.ok) {
        r.from = night.samples[Math.min(...r.steps.map((s) => s.start))].t;
        r.to = night.samples[Math.max(...r.steps.map((s) => s.end))].t;
      }
    });
    return list;
  }

  window.NARoutines = { build };
})();
