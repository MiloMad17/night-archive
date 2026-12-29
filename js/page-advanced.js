/**
 * Advanced page: things that need exact timing.
 *  - Jupiter, Saturn: where the big moons are through the night, and when they (or their shadows)
 *    cross the planet or disappear (js/moons.js)
 *  - Exoplanets: the next planet crossing its star that your telescope can try (js/exo.js)
 * Rule for this page: never show a time without its error, and never promise what the telescope
 * can't do. The checks behind the numbers are in "How accurate is this?" and scripts/test.js.
 */
(function () {
  const S = window.NAStore, U = window.NAUI, P = window.Planner, A = window.Astro;
  const X = window.NAExo, M = window.NAMoons;
  const esc = U.esc;
  const DAY = 86400000, MIN = 60000;
  const tabsEl = document.getElementById("ad-tabs"), view = document.getElementById("ad-view");
  const TABS = [["jupiter", "Jupiter"], ["saturn", "Saturn"], ["exoplanets", "Exoplanets"]];

  let tab = TABS.some((t) => "#" + t[0] === location.hash) ? location.hash.slice(1) : "jupiter";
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
  const nightTitle = () => esc(U.fmtNight(S.get().date));
  const mmOf = (inch) => Math.ceil((inch * 25.4) / 10) * 10;
  const num = (v, d) => v.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d });

  /* ======================================================
     Exoplanets (2026-12-28: one drawing with the next chance and its times, so a beginner sees what
     happens and what to do; the numbers for experts are folded)
     ====================================================== */

  let exo = null; // the transit in the drawing
  let exoAt = null; // the moment it shows
  let exoNext = [], exoBig = [];
  let anim = 0;
  const need = (pl) => mmOf(Math.max(5, pl.inch));

  function exoTag(o) {
    if (o.rate.key === "good") return ["good", "Within reach"];
    if (o.rate.key === "try") return ["okay", "Difficult"];
    return ["poor", "Needs " + need(o.pl) + " mm"];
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
    return out.sort((a, b) => a.tr.start - b.tr.start);
  }

  const sigmaText = (s) => (s < 1 ? "±1 min" : "±" + Math.ceil(s) + " min");
  /** "Night of 1–2 June 2027": no doubt about times after midnight. */
  function nightText(o) {
    const a = eveningOf(o.tr.start), b = new Date(+a + DAY), pa = C.parts(a), pb = C.parts(b);
    if (C.dateStr(a) === S.todayStr()) return "Tonight";
    const m = (d) => C.text(d, loc(), { month: "long" });
    return "Night of " + pa.d + (pa.m === pb.m ? "" : " " + m(a)) + "–" + pb.d + " " + m(b) + " " + pb.y;
  }

  /** The star's real tint, from its temperature (approximate). edge: a star looks dimmer and warmer at its rim. */
  function starColour(teff, edge) {
    const T = [[3000, 255, 180, 107], [4000, 255, 209, 163], [5000, 255, 228, 206], [6000, 255, 243, 239], [7000, 245, 243, 255], [8500, 221, 230, 255], [10500, 201, 215, 255]];
    const t = Math.max(3000, Math.min(10500, teff));
    let i = 1;
    while (T[i][0] < t) i++;
    const f = (t - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
    return "rgb(" + [1, 2, 3].map((c) => Math.round((T[i - 1][c] + f * (T[i][c] - T[i - 1][c])) * (edge ? [0.87, 0.81, 0.77][c - 1] : 1))).join(" ") + ")";
  }

  /**
   * The planet crossing its star, and right below it the star's brightness on the same time axis:
   * the planet is always exactly above its point on the curve. Star, planet and path are to scale.
   */
  const AW = 480, APAD = 10, CH = 132;
  let art = null; // what moveExo needs
  function exoArt(o) {
    const { pl, tr, vis } = o, t0 = +vis.shootFrom, t1 = +vis.shootTo;
    const tx = (t) => APAD + ((t - t0) / (t1 - t0)) * (AW - 2 * APAD);
    const R = (tx(+tr.end) - tx(+tr.start)) / 2 / X.halfPath(pl); // star radius on the time axis
    const cx = tx(+tr.mid), top = pl.cross * R; // the planet passes this far above the star's middle
    const AH = Math.round(Math.max(170, Math.min(270, 2 * R + 24))); // very long transits show only part of the star
    const cy = AH / 2 + Math.max(0, top + pl.size * R + 14 - AH / 2);
    // the curve
    const T = AH + 26, B = AH + CH - 26, depth = pl.pct;
    const sig = o.rate.snr > 0 ? depth / o.rate.snr / Math.sqrt(5 / (pl.dur * 60) + 5 / 120) : 0; // spread of one 5-minute dot
    const lo = Math.max(depth * 1.3, depth + sig * 1.4), hi = Math.max(depth * 0.35, sig * 1.5);
    const y = (drop) => T + ((drop + hi) / (lo + hi)) * (B - T);
    const dropAt = (t) => depth * X.place(pl, tr, t).covered;
    let path = "";
    for (let i = 0; i <= 200; i++) {
      const t = t0 + ((t1 - t0) * i) / 200;
      path += (i ? "L" : "M") + tx(t).toFixed(1) + " " + y(dropAt(t)).toFixed(1);
    }
    let seed = 7;
    for (const c of o.key) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) + 0.5) / 4294967296;
    let dots = "";
    for (let t = t0 + 2.5 * MIN; t < t1; t += 5 * MIN) {
      const g = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
      dots += '<circle cx="' + tx(t).toFixed(1) + '" cy="' + Math.max(T - 8, Math.min(B + 8, y(dropAt(t) + g * sig))).toFixed(1) + '" r="2"/>';
    }
    const tick = (d) => '<text x="' + tx(+d).toFixed(1) + '" y="' + (AH + CH - 4) + '" text-anchor="middle">' + esc(t5(d)) + "</text>";
    const v = (d) => '<line x1="' + tx(+d).toFixed(1) + '" x2="' + tx(+d).toFixed(1) + '" y1="' + AH + '" y2="' + (B + 8) + '"/>';
    const r = pl.size * R;
    art = { tx, y, dropAt, R, cx, cy };
    return (
      '<svg viewBox="0 0 ' + AW + " " + (AH + CH) + '" role="img" aria-label="' + esc(pl.name) + " in front of its star, and the star's brightness: it drops by " + num(depth, 1) + "% from " + esc(t5(tr.start)) + " to " + esc(t5(tr.end)) + '" data-no-i18n>' +
      '<defs><radialGradient id="ax-star"><stop offset="0" stop-color="#fff"/><stop offset="0.6" stop-color="' + starColour(pl.teff) + '"/><stop offset="1" stop-color="' + starColour(pl.teff, true) + '"/></radialGradient>' +
      '<clipPath id="ax-sky"><rect width="' + AW + '" height="' + AH + '"/></clipPath></defs>' +
      '<g clip-path="url(#ax-sky)"><circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + R.toFixed(1) + '" fill="url(#ax-star)"/>' +
      '<circle class="ax-planet" data-planet cx="' + cx.toFixed(1) + '" cy="' + (cy - top).toFixed(1) + '" r="' + r.toFixed(1) + '"/></g>' +
      '<g class="ax-grid">' + v(tr.start) + v(tr.end) + "</g>" +
      '<g class="ax-text"><text x="' + APAD + '" y="' + (y(0) - 12).toFixed(1) + '">100%</text><text x="' + (cx).toFixed(1) + '" y="' + (Math.min(y(depth) + 18, B + 6)).toFixed(1) + '" text-anchor="middle">' + num(100 - depth, 1) + "%</text>" + tick(tr.start) + tick(tr.end) + "</g>" +
      '<g class="ax-dots">' + dots + '</g><path class="ax-line" d="' + path + '"/>' +
      '<line class="ax-mark" data-mark y1="' + (cy - top + r).toFixed(1) + '"/><circle class="ax-now" data-now-dot r="5"/></svg>'
    );
  }

  /** Move the planet and the point on the curve to one moment. */
  function moveExo(t) {
    const { pl, tr, vis } = exo;
    exoAt = new Date(Math.max(+vis.shootFrom, Math.min(+vis.shootTo, +t)));
    const x = art.tx(+exoAt).toFixed(1), y = art.y(art.dropAt(exoAt)).toFixed(1);
    view.querySelector("[data-planet]").setAttribute("cx", x);
    const mark = view.querySelector("[data-mark]"), dot = view.querySelector("[data-now-dot]");
    mark.setAttribute("x1", x);
    mark.setAttribute("x2", x);
    mark.setAttribute("y2", y);
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    const p = X.place(pl, tr, exoAt), before = +exoAt < +tr.mid;
    const say =
      p.covered <= 0 ? (before ? "The planet isn't in front yet: normal brightness." : "The planet has passed: normal brightness again.")
      : p.covered < 0.99 ? (before ? "The planet starts to cover the star." : "The planet is leaving the star.")
      : "The planet is in front: the star is " + num(pl.pct, 1) + "% dimmer.";
    view.querySelector("[data-exo-time]").textContent = t5(exoAt);
    view.querySelector("[data-exo-say]").textContent = say;
    const sl = view.querySelector(".ax-slider");
    sl.value = Math.round((+exoAt - +vis.shootFrom) / MIN);
    sl.setAttribute("aria-valuetext", t5(exoAt));
  }

  /** Let the planet slide in once, so it's clear what the drawing shows. */
  function playExo() {
    cancelAnimationFrame(anim);
    const { tr, vis } = exo, now = Date.now();
    if (now >= +vis.shootFrom && now <= +vis.shootTo) return moveExo(new Date(now)); // it's happening
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return moveExo(tr.mid);
    const start = performance.now(), run = exo.key, len = 3200;
    const step = (n) => {
      if (tab !== "exoplanets" || !exo || exo.key !== run || !view.querySelector("[data-planet]")) return;
      const f = Math.min(1, (n - start) / len), e = f * f * (3 - 2 * f);
      moveExo(+vis.shootFrom + e * (+tr.mid - +vis.shootFrom));
      if (f < 1) anim = requestAnimationFrame(step);
    };
    moveExo(vis.shootFrom);
    anim = requestAnimationFrame(step);
  }

  const raText = (deg) => {
    const m = Math.round((deg / 15) * 3600), h = Math.floor(m / 3600);
    return h + "h " + String(Math.floor((m % 3600) / 60)).padStart(2, "0") + "m " + String(m % 60).padStart(2, "0") + "s";
  };
  const decText = (deg) => {
    const a = Math.round(Math.abs(deg) * 3600);
    return (deg < 0 ? "−" : "+") + Math.floor(a / 3600) + "° " + String(Math.floor((a % 3600) / 60)).padStart(2, "0") + "′ " + String(a % 60).padStart(2, "0") + "″";
  };

  function exoSide(o) {
    const { pl, tr, vis } = o, mm = Math.round(scope().aperture || 50), tag = exoTag(o);
    const fact = (k, v) => "<div><dt>" + k + "</dt><dd data-no-i18n>" + v + "</dd></div>";
    const step = (d, title, note) => '<li><strong>' + esc(t5(d)) + "</strong><span>" + title + (note ? "<em>" + note + "</em>" : "") + "</span></li>";
    const why =
      o.rate.key === "good" ? "" :
      o.rate.key === "try" ? "Your lens is " + mm + " mm and experts recommend at least " + need(pl) + " mm. It can work, but don't count on it." :
      "Your " + mm + " mm lens is too small for this one.";
    const tips = [
      "No filter, 10–20 s frames, and switch on saving every single frame: the stacked picture is useless here.",
      pl.r < 8.5 ? "It's a bright star: check in the first frames that it isn't burnt out." : "",
      'Measure the frames with <a href="https://science.nasa.gov/citizen-science/exoplanet-watch/how-to-contribute/" target="_blank" rel="noopener">EXOTIC</a> (NASA) or <a href="https://www.exoclock.space" target="_blank" rel="noopener">HOPS</a> (ExoClock). Both take amateur results.',
      vis.kind === "short" ? "Only " + Math.min(vis.before, vis.after) + " min of normal starlight " + (vis.before < vis.after ? "before" : "after") + " the dip; an hour is better." : "",
      pl.alert ? "ExoClock flags this planet: its times may have drifted." : "",
    ].filter(Boolean);
    const home = window.Astronomy.Constellation(pl.ra / 15, pl.dec).name;
    return (
      '<p class="ax-night">' + esc(nightText(o)) + "</p>" +
      '<h2 class="ax-name"><span data-no-i18n>' + esc(pl.name) + '</span> <span class="rating rating-' + tag[0] + '">' + tag[1] + "</span></h2>" +
      (why ? '<p class="ax-why">' + why + "</p>" : "") +
      '<ol class="ax-steps">' +
      step(vis.shootFrom, "Start shooting", "Stay on this one star until the end") +
      step(tr.start, "The star starts to dim") +
      step(tr.end, "Back to normal") +
      step(vis.shootTo, "Stop") + "</ol>" +
      '<details class="ax-fold"><summary>Star position and settings</summary><dl class="ad-facts">' +
      fact("Star", esc(pl.star) + " · mag " + num(pl.v, 1)) +
      fact("Constellation", esc(home)) +
      fact("Coordinates", raText(pl.ra) + "<br>" + decText(pl.dec)) +
      fact("Height", Math.round(vis.altStart) + "° → " + Math.round(vis.altEnd) + "°") +
      fact("Times can be off by", sigmaText(tr.sigma)) +
      fact("Its year lasts", num(pl.p, 1) + (window.NA_LANG === "es" ? " días" : " days")) +
      '</dl><ul class="ev-tips">' + tips.map((t) => "<li>" + t + "</li>").join("") + "</ul></details>"
    );
  }

  function showExo(o, play) {
    exo = o;
    const { vis } = o, box = view.querySelector("[data-exo]");
    box.innerHTML =
      '<div class="ax-main"><div class="ax-art">' + exoArt(o) + "</div>" +
      '<input type="range" class="ad-slider ax-slider" min="0" max="' + Math.round((+vis.shootTo - +vis.shootFrom) / MIN) + '" step="1" aria-label="Time of the night" />' +
      '<div class="ad-ends"><span>' + esc(t5(vis.shootFrom)) + "</span><span>" + esc(t5(vis.shootTo)) + "</span></div>" +
      '<p class="ax-say"><strong data-exo-time></strong> <span data-exo-say></span></p></div>' +
      '<div class="ax-side">' + exoSide(o) + "</div>";
    if (play) playExo();
    else moveExo(o.tr.mid);
    view.querySelectorAll("[data-key]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.key === o.key)));
  }

  function exoRow(o) {
    const tag = exoTag(o);
    return (
      '<li class="ev-item"><button type="button" class="ev ev-row" data-key="' + esc(o.key) + '" aria-pressed="' + !!(exo && exo.key === o.key) + '" title="Show it in the drawing">' + nightCell(o.tr.start) +
      '<span class="ev-main"><span class="ev-title" data-no-i18n>' + esc(o.pl.name) + '</span><span class="ev-meta">' +
      "Dims by " + num(o.pl.pct, 1) + "% · " + esc(t5(o.tr.start)) + "–" + esc(t5(o.tr.end)) + " · " + Math.round(o.vis.altMid) + "° high" + "</span></span>" +
      '<span class="rating rating-' + tag[0] + '">' + tag[1] + "</span></button></li>"
    );
  }

  /** The next transits with these planets, looking a few days ahead at a time (up to a year). */
  function searchExo(planets, ok, max, done) {
    const id = job, [from] = nightRange(), step = planets.length > 40 ? 4 : 30, out = [];
    let d = 0;
    const more = () => {
      if (id !== job) return;
      watchable(planets, new Date(+from + d * DAY), new Date(+from + Math.min(366, d + step) * DAY)).forEach((o) => {
        if (ok(o) && !out.some((q) => q.key === o.key)) out.push(o);
      });
      d += step;
      if (out.length < max && d < 366) return setTimeout(more, 0);
      done(out.slice(0, max));
    };
    more();
  }

  function drawExo() {
    const id = ++job;
    cancelAnimationFrame(anim);
    exo = null;
    exoNext = [];
    exoBig = [];
    const sc = scope(), name = P.scopeShort(sc);
    view.innerHTML =
      '<p class="ad-lead">These planets are too far away to see. But when one passes in front of its star, the star gets a little dimmer for a few hours, and you can measure that.</p>' +
      '<div class="ad-scene ax" data-exo><span class="skeleton" style="height:360px"></span></div>' +
      '<p class="ev-source">Star and planet to scale. In your telescope the star is only a dot: you see it dim, not the planet. Small dots: what your measurements could look like (simulated).</p>' +
      '<section class="ad-section"><h2 class="section-title" data-exo-title>' + "Next for your " + esc(name) + "</h2><div data-exo-next></div></section>" +
      '<details class="obs-fold ax-big" data-exo-big><summary><span class="obs-fold-title">With a bigger telescope</span><span class="obs-fold-value">' + nightTitle() + '</span>' + CHEV + '</summary><div class="obs-fold-body"></div></details>';
    // What this telescope manages best: planets within reach, or else the difficult ones
    const by = (key) => X.PLANETS.filter((p) => X.rate(p, sc, 75).key === key);
    const show = (list, easiest) => {
      const box = view.querySelector("[data-exo-next]");
      if (!list.length) {
        view.querySelector("[data-exo]").innerHTML = '<div class="state-box"><p>No planet can be followed from here this year.</p></div>';
        view.querySelector(".ad-section").hidden = true;
        return;
      }
      exoNext = list;
      if (easiest) view.querySelector("[data-exo-title]").textContent = "The easiest one from here";
      showExo(list[0], true);
      box.innerHTML = '<ol class="ev-list">' + withMonths(list, (o) => eveningOf(o.tr.start), exoRow) + "</ol>";
    };
    const good = by("good"), hard = by("try");
    const tryHard = () => searchExo(hard, (o) => o.rate.key !== "no", 8, (l) => (l.length ? show(l) : easiest()));
    // Nothing for this lens: still show how it works with the easiest planet there is
    const climbs = (p) => 90 - Math.abs(S.get().lat - p.dec) >= X.MIN_ALT + 10; // gets high enough from this latitude
    const easiest = () => searchExo(X.PLANETS.filter(climbs).sort((a, b) => X.snr(b, sc, 60) - X.snr(a, sc, 60)).slice(0, 5), () => true, 3, (l) => show(l, true));
    setTimeout(() => id === job && (good.length ? searchExo(good, (o) => o.rate.key === "good", 8, (l) => (l.length ? show(l) : tryHard())) : tryHard()), 30);
  }

  function drawBig() {
    const box = view.querySelector("[data-exo-big] .obs-fold-body"), [from, to] = nightRange();
    exoBig = watchable(X.PLANETS, from, to).filter((o) => o.rate.key === "no").sort((a, b) => a.pl.inch - b.pl.inch || a.tr.start - b.tr.start).slice(0, 12);
    box.innerHTML = exoBig.length ? '<ol class="ev-list">' + exoBig.map(exoRow).join("") + "</ol>" : '<div class="state-box"><p>No complete transit while it\'s dark.</p></div>';
  }
  const CHEV = '<svg class="obs-fold-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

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
    '<p>"Within reach" and "Difficult" use <a href="https://arxiv.org/abs/2012.07478" target="_blank" rel="noopener">ExoClock\'s formula</a>, made stricter for colour cameras and small lenses. That part is an estimate: wind, haze or a badly focused star can still hide the dip.</p>' +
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
    const k = e.target.closest("[data-key]");
    if (k) {
      showExo(exoNext.concat(exoBig).find((o) => o.key === k.dataset.key), true);
      view.querySelector(".ad-scene").scrollIntoView({ block: "start", behavior: "smooth" });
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
  view.addEventListener("toggle", (e) => { if (e.target.matches("[data-exo-big]") && e.target.open && !exoBig.length) drawBig(); }, true);
  function setTime(t) {
    when = new Date(Math.max(+range[0], Math.min(+range[1], +t)));
    const sl = view.querySelector(".ad-slider");
    if (sl) sl.value = Math.round((+when - +range[0]) / MIN);
    drawScene(tab);
  }
  view.addEventListener("input", (e) => {
    if (!e.target.classList.contains("ad-slider")) return;
    if (tab === "exoplanets") {
      cancelAnimationFrame(anim);
      return moveExo(+exo.vis.shootFrom + +e.target.value * MIN);
    }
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
