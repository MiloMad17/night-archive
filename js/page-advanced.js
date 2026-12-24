/**
 * Advanced page: things that need exact timing.
 *  - Exoplanets: planets crossing their star, for your place and telescope (js/exo.js)
 *  - Jupiter, Saturn: where the big moons are through the night, and when they (or their shadows)
 *    cross the planet or disappear (js/moons.js)
 * Rule for this page: never show a time without its error, and never promise what the telescope
 * can't do. The checks behind the numbers are in "How accurate is this?" and scripts/test.js.
 */
(function () {
  const S = window.NAStore, U = window.NAUI, P = window.Planner, A = window.Astro;
  const X = window.NAExo, M = window.NAMoons;
  const esc = U.esc;
  const DAY = 86400000, MIN = 60000;
  const tabsEl = document.getElementById("ad-tabs"), view = document.getElementById("ad-view");
  const TABS = [["exoplanets", "Exoplanets"], ["jupiter", "Jupiter"], ["saturn", "Saturn"]];

  let tab = TABS.some((t) => "#" + t[0] === location.hash) ? location.hash.slice(1) : "exoplanets";
  let mine = true; // exoplanets: only what this telescope can try
  let openKey = null;
  let job = 0; // cancels slow lists when something changes

  // Moon and planet names are drawn into sentences and pictures, so they're translated here
  const ES = { Jupiter: "Júpiter", Saturn: "Saturno", Ganymede: "Ganímedes", Callisto: "Calisto", Tethys: "Tetis", Rhea: "Rea", Titan: "Titán" };
  const nm = (x) => (window.NA_LANG === "es" && ES[x.name]) || x.name;
  const loc = () => (window.NA_LANG === "es" ? "es-ES" : "en-GB");
  const t5 = (d) => U.fmtTime(d);
  const C = window.NAClock; // dates and times on the clock of the chosen place
  const mon = (d) => C.text(d, loc(), { month: "short" });
  const dayName = (d) => C.text(d, loc(), { weekday: "short", day: "numeric", month: "short" });
  const dayMonthYear = (d) => C.text(d, loc(), { day: "numeric", month: "long", year: "numeric" });
  // After midnight the event still belongs to the evening before
  const eveningOf = (d) => new Date(+d - 12 * 3600000);
  /** Date column: the night, "23–24 Dec", so a time after midnight can't be read as the wrong day. */
  const nightCell = (d) => {
    const a = eveningOf(d), b = new Date(+a + DAY), pa = C.parts(a), pb = C.parts(b);
    return '<span class="ev-date ad-night"><strong>' + pa.d + "–" + pb.d + "</strong><span>" + esc(mon(a)) + (pa.m === pb.m ? "" : "–" + esc(mon(b))) + "</span></span>";
  };
  const scope = () => P.SCOPES.find((x) => x.id === S.get().scope) || P.SCOPES[0];
  const horizon = () => (window.NAObs && window.NAObs.hasHorizon() ? (az) => window.NAObs.horizonAt(az) : null);
  /** Noon to noon around the chosen night. */
  const nightRange = () => {
    const d = S.get().date;
    return [C.at(d, 12), C.at(C.addDays(d, 1), 12)];
  };
  const isTonight = () => S.get().date === S.todayStr();
  const nightTitle = () => esc(U.fmtNight(S.get().date));
  const mmOf = (inch) => Math.ceil((inch * 25.4) / 10) * 10;
  const num = (v, d) => v.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d });

  /* ======================================================
     Exoplanets
     ====================================================== */

  function exoTag(o) {
    if (o.rate.key === "good") return ["good", "Within reach"];
    if (o.rate.key === "try") return ["okay", "Experimental"];
    return ["poor", "Needs " + mmOf(Math.max(5, o.pl.inch)) + " mm"];
  }

  /** Transits between two dates you could watch from start to end here. */
  function watchable(planets, from, to) {
    const st = S.get(), sc = scope(), hz = horizon(), out = [];
    planets.forEach((pl) =>
      X.transits(pl, from, to).forEach((tr) => {
        const vis = X.visibility(pl, tr, st.lat, st.lon, hz);
        if (vis.kind !== "full" && vis.kind !== "short") return;
        out.push({ pl, tr, vis, rate: X.rate(pl, sc, vis.altMid), key: pl.id + tr.n });
      })
    );
    return out;
  }

  const sigmaText = (s) => (s < 1 ? "±1 min" : "±" + Math.ceil(s) + " min");

  /** Light curve: the dip, and dots showing how your own measurements would scatter. */
  function curve(o) {
    const W = 560, H = 250, L = 52, R = 12, T = 16, B = 34;
    const t0 = +o.vis.shootFrom, t1 = +o.vis.shootTo;
    const depth = o.pl.pct, dur = o.pl.dur * 60;
    // spread of one 5-minute dot, from the signal to noise of the whole dip
    const sig = o.rate.snr > 0 ? depth / o.rate.snr / Math.sqrt(5 / dur + 5 / 120) : 0;
    const lo = Math.max(depth * 1.35, depth + sig * 1.6), hi = Math.max(depth * 0.4, sig * 1.8);
    const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    const y = (drop) => T + ((drop + hi) / (lo + hi)) * (H - T - B);
    const edge = Math.min(0.2, 0.09 + depth / 100) * (+o.tr.end - +o.tr.start); // the planet slides on and off
    const dropAt = (t) => {
      const a = +o.tr.start, b = +o.tr.end;
      if (t <= a || t >= b) return 0;
      const s = Math.min(1, Math.min(t - a, b - t) / edge);
      return depth * s * s * (3 - 2 * s);
    };
    let path = "";
    for (let i = 0; i <= 160; i++) {
      const t = t0 + ((t1 - t0) * i) / 160;
      path += (i ? "L" : "M") + x(t).toFixed(1) + " " + y(dropAt(t)).toFixed(1);
    }
    let seed = 7;
    for (const c of o.key) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) + 0.5) / 4294967296;
    let dots = "";
    for (let t = t0 + 2.5 * MIN; t < t1; t += 5 * MIN) {
      const g = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
      const yy = Math.max(T, Math.min(H - B, y(dropAt(t) + g * sig)));
      dots += '<circle cx="' + x(t).toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="2.6"/>';
    }
    const tick = (d, anchor) => '<text x="' + x(+d).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="' + anchor + '">' + esc(t5(d)) + "</text>";
    const v = (d) => '<line x1="' + x(+d).toFixed(1) + '" x2="' + x(+d).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
    return (
      '<figure class="ad-curve"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="The star\'s brightness: it drops by ' + num(depth, 1) + "% from " + esc(t5(o.tr.start)) + " to " + esc(t5(o.tr.end)) + '" data-no-i18n>' +
      '<g class="ad-grid">' + v(o.tr.start) + v(o.tr.end) +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '" class="is-base"/></g>' +
      '<g class="ad-axis"><text x="' + (L - 8) + '" y="' + (y(0) + 4) + '" text-anchor="end">100%</text><text x="' + (L - 8) + '" y="' + (y(depth) + 4) + '" text-anchor="end">' + num(100 - depth, 1) + "%</text>" +
      tick(o.vis.shootFrom, "start") + tick(o.tr.start, "middle") + tick(o.tr.end, "middle") + tick(o.vis.shootTo, "end") + "</g>" +
      '<g class="ad-dots">' + dots + '</g><path class="ad-line" d="' + path + '"/></svg>' +
      "<figcaption>Line: the brightness you should find. Dots: how your measurements would scatter, one every 5 min (simulated).</figcaption></figure>"
    );
  }

  const raText = (deg) => {
    const m = Math.round((deg / 15) * 3600), h = Math.floor(m / 3600);
    return h + "h " + String(Math.floor((m % 3600) / 60)).padStart(2, "0") + "m " + String(m % 60).padStart(2, "0") + "s";
  };
  const decText = (deg) => {
    const a = Math.round(Math.abs(deg) * 3600);
    return (deg < 0 ? "−" : "+") + Math.floor(a / 3600) + "° " + String(Math.floor((a % 3600) / 60)).padStart(2, "0") + "′ " + String(a % 60).padStart(2, "0") + "″";
  };

  function exoMore(o) {
    const { pl, tr, vis } = o, sc = scope(), mm = Math.round(sc.aperture || 50);
    const fact = (k, v) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>";
    const why =
      o.rate.key === "good" ? "" :
      o.rate.key === "try" ? "<p>On paper your " + mm + " mm lens collects enough light. ExoClock still recommends at least " + mmOf(Math.max(5, pl.inch)) + " mm, so treat this as an experiment.</p>" :
      "<p>With " + mm + " mm the dip drowns in the noise, as the dots show. ExoClock recommends at least " + mmOf(Math.max(5, pl.inch)) + " mm for this one.</p>";
    const tips = [
      "No filter, 10–20 s frames, and switch on saving every single frame: the stacked picture is useless here.",
      "Keep the telescope on the star the whole time, from the first to the last minute.",
      pl.r < 8.5 ? "It's a bright star: check in the first frames that it isn't burnt out." : "",
      'Measure the frames with <a href="https://science.nasa.gov/citizen-science/exoplanet-watch/how-to-contribute/" target="_blank" rel="noopener">EXOTIC</a> (NASA) or <a href="https://www.exoclock.space" target="_blank" rel="noopener">HOPS</a> (ExoClock). Both take amateur results.',
    ].filter(Boolean);
    return (
      '<div class="ev-more ad-more">' + curve(o) +
      '<div class="ev-text">' + why +
      '<dl class="ad-facts">' +
      fact("Shoot from", esc(t5(vis.shootFrom)) + " to " + esc(t5(vis.shootTo))) +
      fact("Dip", esc(t5(tr.start)) + " to " + esc(t5(tr.end)) + " (" + sigmaText(tr.sigma) + ")") +
      fact("Height", Math.round(vis.altStart) + "° → " + Math.round(vis.altMid) + "° → " + Math.round(vis.altEnd) + "°") +
      fact("Star", esc(pl.star) + " · mag " + num(pl.v, 1)) +
      fact("Coordinates", raText(pl.ra) + "<br>" + decText(pl.dec)) +
      "</dl>" +
      (vis.kind === "short" ? "<p>Only " + Math.min(vis.before, vis.after) + " min of normal starlight " + (vis.before < vis.after ? "before" : "after") + " the dip; an hour is better.</p>" : "") +
      (pl.alert ? "<p>ExoClock flags this planet: its times may have drifted.</p>" : "") +
      '<ul class="ev-tips">' + tips.map((t) => "<li>" + t + "</li>").join("") + "</ul></div></div>"
    );
  }

  function exoRow(o, withDate) {
    const tag = exoTag(o), open = openKey === o.key;
    return (
      '<li class="ev-item' + (open ? " is-open" : "") + '"><button type="button" class="ev ev-row" data-key="' + esc(o.key) + '" aria-expanded="' + open + '">' +
      (withDate ? nightCell(o.tr.start)
                : '<span class="ev-date ad-time"><strong>' + esc(t5(o.tr.start)) + "</strong></span>") +
      '<span class="ev-main"><span class="ev-title" data-no-i18n>' + esc(o.pl.name) + '</span><span class="ev-meta">' +
      "Dims by " + num(o.pl.pct, 1) + "% · " + esc(t5(o.tr.start)) + "–" + esc(t5(o.tr.end)) + " · " + Math.round(o.vis.altMid) + "° high" + "</span></span>" +
      '<span class="rating rating-' + tag[0] + '">' + tag[1] + "</span></button>" + (open ? exoMore(o) : "") + "</li>"
    );
  }

  function drawExo() {
    const id = ++job, st = S.get(), sc = scope(), [from, to] = nightRange();
    const night = watchable(X.PLANETS, from, to);
    const rank = { good: 0, try: 1, no: 2 };
    const can = night.filter((o) => o.rate.key !== "no");
    const shown = (mine ? can : night).sort((a, b) => rank[a.rate.key] - rank[b.rate.key] || b.rate.snr - a.rate.snr);
    const name = P.scopeShort(sc);
    view.innerHTML =
      '<p class="ad-lead">When a planet passes in front of its star, the star dims by 1–3% for a few hours. Measure it and you\'ve caught a planet around another sun.</p>' +
      '<section class="ad-section"><div class="ad-head"><h2 class="section-title">' + nightTitle() + '</h2><div class="chip-row" role="group" aria-label="Which telescope">' +
      '<button type="button" class="chip-btn" data-mine="1" aria-pressed="' + mine + '">My telescope</button><button type="button" class="chip-btn" data-mine="0" aria-pressed="' + !mine + '">Any telescope</button></div></div>' +
      (shown.length ? '<ol class="ev-list">' + shown.map((o) => exoRow(o)).join("") + "</ol>"
        : '<div class="state-box"><p>' + (night.length ? (isTonight() ? "None tonight for your " : "None that night for your ") + esc(name) + " (" + Math.round(sc.aperture) + " mm). " + (night.length === 1 ? "One needs" : night.length + " need") + " a bigger telescope." : "No complete transit while it's dark.") + "</p></div>") +
      "</section>" +
      '<section class="ad-section"><h2 class="section-title">' + "Next for your " + esc(name) + '</h2><div data-next><span class="skeleton" style="height:160px"></span></div></section>';
    const box = view.querySelector("[data-next]");
    // The rest of the year, only for planets this telescope can try
    setTimeout(() => {
      if (id !== job) return;
      const cand = X.PLANETS.filter((p) => X.rate(p, sc, 75).key !== "no");
      let list = [];
      for (let d = 0; d < 365 && list.length < 10; d += 30)
        list = list.concat(watchable(cand, new Date(+to + d * DAY), new Date(+to + Math.min(365, d + 30) * DAY)).filter((o) => o.rate.key !== "no").sort((a, b) => a.tr.start - b.tr.start));
      nextList = list.slice(0, 10);
      const paint = () =>
        (box.innerHTML = nextList.length
          ? '<ol class="ev-list">' + withMonths(nextList, (o) => eveningOf(o.tr.start), (o) => exoRow(o, true)) + "</ol>"
          : '<div class="state-box"><p>No exoplanet is within reach of a ' + Math.round(sc.aperture) + " mm lens from here. The brightest ones need about " + (sc.aperture < 50 ? 50 : 130) + " mm.</p></div>");
      paint();
      repaintNext = paint;
    }, 30);
    lists = shown;
  }
  let lists = [], nextList = [], repaintNext = null;

  /** Month headings between rows. */
  function withMonths(items, dateOf, row) {
    let last = "";
    return items
      .map((o) => {
        const m = C.text(dateOf(o), loc(), { month: "long", year: "numeric" });
        const head = m !== last ? '<li class="ev-month" aria-hidden="true">' + esc(m) + "</li>" : "";
        last = m;
        return head + row(o);
      })
      .join("");
  }

  /* ======================================================
     Jupiter and Saturn
     ====================================================== */

  const MIN_ALT = 15;
  function planetAlt(id, date) {
    const st = S.get(), s = M.state(id, date);
    const e = X.altAz({ id: id + Math.round(+date / DAY), vec: vecOf(s.ra * 15, s.dec) }, date, st.lat, st.lon);
    return e;
  }
  const vecOf = (ra, dec) => {
    const k = Math.PI / 180, c = Math.cos(dec * k);
    return { x: c * Math.cos(ra * k), y: c * Math.sin(ra * k), z: Math.sin(dec * k) };
  };
  /** Is the planet up in a dark enough sky (Sun 6° down) at this moment? */
  function seen(id, date) {
    const st = S.get(), hz = horizon();
    if (X.sunAlt(date, st.lat, st.lon) > -6) return null;
    const p = planetAlt(id, date);
    return p.alt >= Math.max(MIN_ALT, hz ? hz(p.az) : 0) ? p.alt : null;
  }

  /** The part of the chosen night when the planet can be seen: [from, to] or null. */
  function upWindow(id) {
    const [a, b] = nightRange();
    let s = null, e = null;
    for (let t = +a; t <= +b; t += 10 * MIN) {
      if (seen(id, new Date(t)) !== null) {
        if (s === null) s = t;
        e = t;
      }
    }
    return s === null || e - s < 20 * MIN ? null : [new Date(s), new Date(e)];
  }

  /** Behind the planet and inside its shadow run into each other: one disappearance. */
  function merge(list) {
    const out = list.filter((e) => e.kind === "transit" || e.kind === "shadow");
    const hid = list.filter((e) => e.kind === "occultation" || e.kind === "eclipse").sort((a, b) => a.moon.id.localeCompare(b.moon.id) || a.start - b.start);
    let cur = null;
    hid.forEach((e) => {
      if (cur && cur.moon.id === e.moon.id && +e.start <= +cur.end + MIN) {
        if (+e.end > +cur.end) {
          cur.end = e.end;
          cur.outBy = e.kind;
        }
      } else {
        cur = { moon: e.moon, kind: "hidden", start: e.start, end: e.end, inBy: e.kind, outBy: e.kind };
        out.push(cur);
      }
    });
    return out;
  }

  /** What size of telescope it takes (sources in "How accurate is this?"). */
  function moonTag(id, e) {
    const mm = scope().aperture || 50;
    const need = id === "saturn" ? (e.kind === "hidden" ? [150, 100] : [300, 250]) : e.kind === "shadow" ? [90, 60] : e.kind === "transit" ? [150, 125] : [0, 0];
    if (mm >= need[0]) return ["good", need[0] ? "Within reach" : "Any telescope"];
    if (mm >= need[1]) return ["okay", "Difficult"];
    return ["poor", "Needs " + need[0] + " mm"];
  }

  function moonEvent(id, e) {
    const planet = nm(M.PLANETS[id]), m = nm(e.moon);
    const a = e.start ? seen(id, e.start) : null, b = e.end ? seen(id, e.end) : null;
    if (e.kind === "hidden") {
      // you only notice the moments it goes and comes back
      if (a === null && b === null) return null;
      const goes = e.inBy === "eclipse" ? m + " fades into " + planet + "'s shadow" : m + " goes behind " + planet;
      const back = e.outBy === "eclipse" ? m + " comes out of " + planet + "'s shadow" : m + " comes out from behind " + planet;
      return a !== null
        ? { at: e.start, title: goes, meta: (b !== null ? "Back at " + t5(e.end) : "Back after it sets or by day") + " · " + Math.round(a) + "° high", e }
        : { at: e.end, title: back, meta: Math.round(b) + "° high", e };
    }
    let first = a !== null ? e.start : null;
    // already crossing when the planet rises or it gets dark
    if (first === null) for (let t = +e.start; t <= +e.end; t += 5 * MIN) if (seen(id, new Date(t)) !== null) { first = new Date(t); break; }
    if (first === null) return null;
    const what = e.kind === "shadow" ? m + "'s shadow crosses " + planet : m + " crosses " + planet;
    return { at: first, title: what, meta: (a === null ? "already crossing · until " : t5(e.start) + "–") + t5(e.end) + " · " + Math.round(seen(id, first)) + "° high", timed: a !== null, e };
  }

  const evCache = {};
  /** Events that can be seen from here during the night starting at `noon`. */
  function nightEvents(id, noon) {
    const st = S.get(), key = [id, +noon, st.lat, st.lon, window.NAObs ? window.NAObs.sig() : ""].join("|");
    if (!evCache[key]) {
      // a bit more than the night, so crossings that began before dusk keep their real start
      const raw = M.events(id, new Date(+noon - 8 * 3600000), new Date(+noon + 32 * 3600000)).filter((e) => e.start && e.end);
      evCache[key] = merge(raw).map((e) => moonEvent(id, e)).filter((v) => v && +v.at >= +noon && +v.at < +noon + DAY).sort((a, b) => a.at - b.at);
    }
    return evCache[key];
  }

  function moonRow(id, v, withDate) {
    const tag = moonTag(id, v.e);
    return (
      '<li class="ev-item"><button type="button" class="ev ev-row" data-at="' + +v.at + '" title="Show it in the drawing">' +
      (withDate ? nightCell(v.at) : '<span class="ev-date ad-time"><strong>' + esc(t5(v.at)) + "</strong></span>") +
      '<span class="ev-main"><span class="ev-title">' + esc(v.title) + '</span><span class="ev-meta">' + (withDate && !v.timed ? esc(t5(v.at)) + " · " : "") + esc(v.meta) + "</span></span>" +
      '<span class="rating rating-' + tag[0] + '">' + tag[1] + "</span></button></li>"
    );
  }

  let when = null, range = null;

  /** Saturn drawn to scale: rings behind, the ball, rings in front. */
  function saturnArt(s, k, cx, cy) {
    const sinB = Math.abs(Math.sin((s.tilt * Math.PI) / 180));
    const ring = (half) =>
      s.rings.map((r, i) => {
        const [a, b] = r.map((v) => v * k), sweep = half === "back" ? 1 : 0;
        const arc = (q, dir) => "A" + q.toFixed(2) + " " + (q * sinB).toFixed(2) + " 0 0 " + dir;
        return '<path class="ad-ring is-' + i + '" d="M' + (cx - b) + " " + cy + arc(b, sweep) + " " + (cx + b) + " " + cy + " L" + (cx + a) + " " + cy + arc(a, 1 - sweep) + " " + (cx - a) + " " + cy + 'Z"/>';
      }).join("");
    // North side towards us: the far half of the rings is the upper one. South side towards us (until 2038): the lower one
    const back = s.tilt >= 0 ? "back" : "front", front = back === "back" ? "front" : "back";
    return ring(back) + '<ellipse class="ad-ball" cx="' + cx + '" cy="' + cy + '" rx="' + s.rx * k + '" ry="' + s.ry * k + '"/>' + ring(front);
  }
  function planetArt(s, k, cx, cy, uid) {
    if (s.id === "saturn") return saturnArt(s, k, cx, cy);
    const z = (s.rx * k) / 369; // the photo's disc is 369 px wide from its centre (js/solar-view.js)
    return (
      '<clipPath id="' + uid + '"><ellipse cx="' + cx + '" cy="' + cy + '" rx="' + s.rx * k + '" ry="' + s.ry * k + '"/></clipPath>' +
      '<image href="images/solar/jupiter.jpg" x="' + (cx - 403 * z) + '" y="' + (cy - 399 * z) + '" width="' + 800 * z + '" height="' + 800 * z + '" clip-path="url(#' + uid + ')"/>'
    );
  }

  function drawScene(id) {
    const s = M.state(id, when), narrow = view.clientWidth < 620;
    const wideEl = view.querySelector("[data-wide]"), closeEl = view.querySelector("[data-close]");
    // Wide: every moon, to scale
    const W = narrow ? 480 : 1000, H = narrow ? 150 : 170, cx = W / 2, cy = H / 2;
    const reach = id === "jupiter" ? 27.4 : 21.5; // how far the outermost moon gets, in planet radii
    const k = (W / 2 - 12) / (s.rx * reach);
    const seenMoons = s.moons.filter((m) => !m.hidden).sort((a, b) => a.x - b.x);
    const fs = narrow ? 13 : 15;
    // Names: the first free spot of below the dot, above it, below the planet, above the planet
    const px = s.rx * k * (s.rings ? 2.35 : 1), py = s.ry * k;
    const taken = [[cx - px, cy - (s.rings ? py * 0.5 : py), cx + px, cy + (s.rings ? py * 0.5 : py)], [cx - s.rx * k, cy - py, cx + s.rx * k, cy + py]];
    seenMoons.forEach((m) => taken.push([cx + m.x * k - 4, cy - m.y * k - 4, cx + m.x * k + 4, cy - m.y * k + 4]));
    const over = (q) => taken.reduce((sum, t) => sum + Math.max(0, Math.min(q[2], t[2]) - Math.max(q[0], t[0])) * Math.max(0, Math.min(q[3], t[3]) - Math.max(q[1], t[1])), 0);
    const dots = seenMoons.map((m) => {
      const x = cx + m.x * k, y = cy - m.y * k, wide = nm(m).length * fs * 0.56;
      const anchor = x < 40 ? "start" : x > W - 40 ? "end" : "middle";
      const left = anchor === "start" ? x : anchor === "end" ? x - wide : x - wide / 2;
      let best = null;
      [y + fs + 9, y - 10, cy + py + fs + 6, cy - py - 6].forEach((ty) => {
        const q = [left, ty - fs * 0.8, left + wide, ty + fs * 0.25], cost = over(q);
        if (!best || cost < best.cost - 0.5) best = { ty, q, cost };
      });
      taken.push(best.q);
      return '<circle class="ad-moon" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (m.id === "titan" || id === "jupiter" ? 3.4 : 2.4) + '"/><text x="' + x.toFixed(1) + '" y="' + best.ty.toFixed(1) + '" text-anchor="' + anchor + '" font-size="' + fs + '">' + nm(m) + "</text>";
    }).join("");
    wideEl.innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + nm(s) + " and its moons at " + esc(t5(when)) + '" data-no-i18n>' + planetArt(s, k, cx, cy, "ad-c1") + dots +
      '<text class="ad-dir" x="4" y="' + (H - 6) + '" font-size="' + (fs - 2) + '">E</text><text class="ad-dir" x="' + (W - 4) + '" y="' + (H - 6) + '" text-anchor="end" font-size="' + (fs - 2) + '">' + (window.NA_LANG === "es" ? "O" : "W") + "</text></svg>";
    // Close-up: the planet with moons and shadows at their true size
    const w = 360, h = id === "jupiter" ? 250 : 200, q = id === "jupiter" ? 96 / s.rx : 66 / s.rx, x0 = w / 2, y0 = h / 2;
    const inFrame = (p, r) => Math.abs(p.x * q) < w / 2 + r && Math.abs(p.y * q) < h / 2 + r;
    closeEl.innerHTML =
      '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + nm(s) + ' close up" data-no-i18n>' + planetArt(s, q, x0, y0, "ad-c2") +
      s.moons.filter((m) => m.shadowAt).map((m) => '<circle class="ad-shadow" cx="' + (x0 + m.shadowAt.x * q).toFixed(1) + '" cy="' + (y0 - m.shadowAt.y * q).toFixed(1) + '" r="' + Math.max(1.4, m.r * q).toFixed(1) + '"/>').join("") +
      s.moons.filter((m) => !m.hidden && inFrame(m, 4)).map((m) => '<circle class="ad-moon' + (m.transit ? " is-on" : "") + '" cx="' + (x0 + m.x * q).toFixed(1) + '" cy="' + (y0 - m.y * q).toFixed(1) + '" r="' + Math.max(1.4, m.r * q).toFixed(1) + '"/>').join("") + "</svg>";
    // In words
    const planet = nm(s), say = [];
    s.moons.forEach((m) => {
      if (m.transit) say.push(nm(m) + " is in front of " + planet);
      if (m.shadow) say.push(nm(m) + "'s shadow is on " + planet);
      if (m.occultation) say.push(nm(m) + " is behind " + planet);
      else if (m.eclipse) say.push(nm(m) + " is in " + planet + "'s shadow");
    });
    view.querySelector("[data-say]").innerHTML = say.length ? say.map((t) => "<li>" + esc(t) + "</li>").join("") : "<li>All four moons are visible, none in front.</li>";
    const p = planetAlt(id, when);
    view.querySelector("[data-clock]").textContent = dayName(when) + ", " + t5(when);
    view.querySelector("[data-alt]").textContent = p.alt > 0 ? Math.round(p.alt) + "° high" : "Below the horizon";
  }

  function drawMoons(id) {
    const run = ++job, [noon] = nightRange(), name = nm(M.PLANETS[id]);
    if (id === "saturn" && (+noon < +M.saturnRange[0] + 2 * DAY || +noon > +M.saturnRange[1] - 3 * DAY)) {
      view.innerHTML = '<div class="state-box"><p>Saturn\'s moons are only worked out from ' + esc(dayMonthYear(new Date(+M.saturnRange[0] + 3 * DAY))) + " to " + esc(dayMonthYear(new Date(+M.saturnRange[1] - 3 * DAY))) + ". Pick another night.</p></div>";
      return;
    }
    const up = upWindow(id);
    range = up || [new Date(+noon + 6 * 3600000), new Date(+noon + 18 * 3600000)];
    const now = new Date();
    if (!when || +when < +range[0] || +when > +range[1]) when = +now >= +range[0] && +now <= +range[1] ? now : range[0];
    const tonight = nightEvents(id, noon);
    const live = +now >= +range[0] && +now <= +range[1];
    view.innerHTML =
      '<div class="ad-scene"><div class="ad-wide" data-wide></div>' +
      '<div class="ad-row"><div class="ad-close" data-close></div>' +
      '<div class="ad-panel"><p class="ad-clock"><strong data-clock></strong> <span data-alt></span></p>' +
      '<input type="range" class="ad-slider" min="0" max="' + Math.round((+range[1] - +range[0]) / MIN) + '" step="1" value="' + Math.round((+when - +range[0]) / MIN) + '" aria-label="Time of the night" />' +
      '<div class="ad-ends"><span>' + esc(t5(range[0])) + "</span>" + (live ? '<button type="button" class="link-btn" data-now>Now</button>' : "") + "<span>" + esc(t5(range[1])) + "</span></div>" +
      '<ul class="ad-say" data-say aria-live="polite"></ul></div></div>' +
      '<p class="ev-source">Planet, orbits and distances to scale, north up, east left. Your picture may be turned.' + (id === "jupiter" ? " Jupiter is a photo, so the Red Spot isn't in its real place." : "") + "</p></div>" +
      (id === "saturn" ? '<p class="ad-lead">Titan won\'t cross Saturn until 30 August 2038: its orbit is tilted away from our line of sight until then. The smaller moons do cross, but they\'re far too small for most telescopes.</p>' : "") +
      '<section class="ad-section"><h2 class="section-title">' + nightTitle() + "</h2>" +
      (!up ? '<div class="state-box"><p>' + name + " isn't high enough while it's dark.</p></div>"
        : tonight.length ? '<ol class="ev-list">' + tonight.map((v) => moonRow(id, v)).join("") + "</ol>"
        : '<div class="state-box"><p>No moon crosses or disappears while ' + name + " is up.</p></div>") +
      "</section>" +
      '<section class="ad-section"><h2 class="section-title">Next two weeks</h2><div data-next><span class="skeleton" style="height:160px"></span></div></section>';
    drawScene(id);
    // The coming nights one at a time, so the page stays quick
    const box = view.querySelector("[data-next]"), all = [];
    let d = 1;
    const more = () => {
      if (run !== job) return;
      const n = C.at(C.addDays(S.get().date, d), 12);
      all.push(...nightEvents(id, n));
      if (++d <= 14) return setTimeout(more, 0);
      box.innerHTML = all.length ? '<ol class="ev-list">' + withMonths(all, (v) => eveningOf(v.at), (v) => moonRow(id, v, true)) + "</ol>" : '<div class="state-box"><p>Nothing to see from here in the next two weeks.</p></div>';
    };
    setTimeout(more, 30);
  }

  /* ======================================================
     Accuracy and sources
     ====================================================== */

  document.getElementById("ad-how").innerHTML =
    '<div class="ad-method">' +
    "<h3>Exoplanets</h3>" +
    '<p>Times and depths come from <a href="https://www.exoclock.space" target="_blank" rel="noopener">ExoClock</a>, the catalogue behind ESA\'s Ariel mission, updated here every week (last: ' + esc(X.DATA.updated || "") + "). Planets whose time could be off by more than 10 minutes are left out.</p>" +
    '<p>Checked on 22 December 2026: 910 transits against <a href="https://astro.swarthmore.edu/transits/" target="_blank" rel="noopener">Swarthmore\'s Transit Finder</a>, every one within a minute.</p>' +
    '<p>"Within reach" and "Experimental" use <a href="https://arxiv.org/abs/2012.07478" target="_blank" rel="noopener">ExoClock\'s formula</a>, made stricter for colour cameras and small lenses. That part is an estimate: wind, haze or a badly focused star can still hide the dip.</p>' +
    "<h3>Moons</h3>" +
    '<p>Jupiter\'s moons come from <a href="https://github.com/cosinekitty/astronomy" target="_blank" rel="noopener">Astronomy Engine</a>, Saturn\'s from <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noopener">NASA\'s JPL Horizons</a>. Checked against JPL on 22 December 2026: positions within about 1″ for Jupiter and 0.3″ for Saturn over a year, and the middles of 59 Jupiter events within a minute.</p>' +
    "<p>A time is when the middle of the moon or shadow crosses the edge. A moon takes 2 to 10 minutes to cross it completely.</p>" +
    '<p>Telescope sizes for shadows (60 to 90 mm) and moons in front of Jupiter (about 125 mm) follow <a href="https://www.space.com/6705-moon-shadows-jupiter.html" target="_blank" rel="noopener">Space.com</a> and <a href="https://phys.org/news/2016-02-shadow-transit-season-jupiter-moons.pdf" target="_blank" rel="noopener">Universe Today</a>. For Saturn they are our own estimate.</p>' +
    "</div>";

  /* ======================================================
     Page
     ====================================================== */

  function draw() {
    tabsEl.innerHTML = TABS.map(([v, l]) => '<button type="button" class="chip-btn' + (tab === v ? " is-active" : "") + '" role="tab" data-tab="' + v + '" aria-selected="' + (tab === v) + '">' + l + "</button>").join("");
    try {
      if (tab === "exoplanets") drawExo();
      else drawMoons(tab);
    } catch (e) {
      console.error(e);
      view.innerHTML = '<div class="state-box" role="alert"><p>Couldn\'t calculate this. Reload the page to try again.</p></div>';
    }
  }

  tabsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    when = null;
    openKey = null;
    history.replaceState(null, "", "#" + tab);
    draw();
  });
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (TABS.some((t) => t[0] === h) && h !== tab) {
      tab = h;
      when = null;
      draw();
    }
  });

  view.addEventListener("click", (e) => {
    const m = e.target.closest("[data-mine]");
    if (m) {
      mine = m.dataset.mine === "1";
      return drawExo();
    }
    const k = e.target.closest("[data-key]");
    if (k) {
      openKey = openKey === k.dataset.key ? null : k.dataset.key;
      const ol = view.querySelector(".ad-section .ev-list");
      if (lists.length && ol && !ol.closest("[data-next]")) ol.innerHTML = lists.map((o) => exoRow(o)).join("");
      if (repaintNext && nextList.length) repaintNext();
      const again = view.querySelector('[data-key="' + (window.CSS ? CSS.escape(k.dataset.key) : k.dataset.key) + '"]');
      if (again) again.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("[data-now]")) return setTime(new Date());
    const at = e.target.closest("[data-at]");
    if (at) {
      const t = new Date(+at.dataset.at);
      if (+t < +range[0] || +t > +range[1]) {
        // another night: move the whole page there
        when = new Date(+t + 2 * MIN);
        S.set({ date: C.dateStr(eveningOf(t)) });
      } else setTime(new Date(+t + 2 * MIN)); // just after it starts, so it shows
      view.querySelector(".ad-scene").scrollIntoView({ block: "start", behavior: "smooth" });
    }
  });
  function setTime(t) {
    when = new Date(Math.max(+range[0], Math.min(+range[1], +t)));
    const sl = view.querySelector(".ad-slider");
    if (sl) sl.value = Math.round((+when - +range[0]) / MIN);
    drawScene(tab);
  }
  view.addEventListener("input", (e) => {
    if (!e.target.classList.contains("ad-slider")) return;
    when = new Date(+range[0] + +e.target.value * MIN);
    drawScene(tab);
  });
  let wide = view.clientWidth < 620;
  window.addEventListener("resize", () => {
    const n = view.clientWidth < 620;
    if (n !== wide && tab !== "exoplanets") drawScene(tab);
    wide = n;
  });

  U.settingsBar(document.querySelector("[data-settings]"));
  draw();
  document.addEventListener("sky:change", draw);
})();
