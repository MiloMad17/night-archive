/**
 * Exposure page: how a picture improves with total time, sky darkness (Bortle) and target
 * brightness (surface brightness, mag/arcsec²). The model is js/exposure.js.
 *
 *  - a simulated stack: the target's photo with the noise your setup would leave
 *  - a chart: quality (signal to noise) against hours, for your sky and two others
 *  - the surface-brightness scale with your sky and your target on it
 *  - a table: time to a good, clean and excellent result under every Bortle class
 *
 * State is kept in localStorage "nightArchive.exposure"; exposure.html#t=m42 opens a target.
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const U = window.NAUI;
  const E = window.NAExposure;
  const esc = U.esc;
  const KEY = "nightArchive.exposure";

  U.settingsBar(document.querySelector("[data-settings]"));

  /* ---------- State ---------- */

  const st = Object.assign(
    { id: "m42", bortle: S.get().sqm != null ? E.nearestBortle(S.get().sqm) : E.FROM_SETTING[S.get().skyDark] || 5, hours: 2, filter: "auto" },
    (() => {
      try {
        return JSON.parse(localStorage.getItem(KEY)) || {};
      } catch (e) {
        return {};
      }
    })()
  );
  const fromHash = /^#t=([\w-]+)/.exec(location.hash);
  if (fromHash && P.TARGETS.some((t) => t.id === fromHash[1])) st.id = fromHash[1];
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch (e) {}
  };

  const target = () => P.TARGETS.find((t) => t.id === st.id && !t.solar) || P.TARGETS.find((t) => t.id === "m42");
  const scope = () => {
    const sc = P.SCOPES.find((x) => x.id === S.get().scope) || P.SCOPES[0];
    return { aperture: sc.aperture || 50, focal: sc.focal || 250, pixel: sc.pixel || 3.76, name: P.scopeShort(sc), cooled: !!sc.cooled, maxExp: sc.maxExp || 0 };
  };
  function params(over) {
    const t = target();
    const q = E.targetSb(t);
    const filter = st.filter === "auto" ? (q.lineEmitter ? "dual" : "none") : st.filter;
    const sc = scope();
    // Frame length: 10 s for a Seestar in alt-az; a guiding, derotating Draco takes long frames (as in its How to shoot)
    const f = (over && over.filter) || filter;
    const sub = sc.maxExp ? (f === "dual" ? 120 : 45) : 10;
    return Object.assign({ sb: q.sb, sqm: E.BORTLE[st.bortle].sqm, hours: st.hours, scope: sc, sub, filter, lineEmitter: q.lineEmitter }, over || {});
  }

  /* ---------- Time slider: log scale, 15 min to 32 h ---------- */

  const H_MIN = 0.25, H_MAX = 32, STEPS = 140;
  const toHours = (v) => H_MIN * Math.pow(H_MAX / H_MIN, v / STEPS);
  const toSlider = (h) => Math.round((Math.log(h / H_MIN) / Math.log(H_MAX / H_MIN)) * STEPS);
  const snapHours = (h) => (h < 1 ? Math.max(0.25, Math.round(h * 4) / 4) : h < 4 ? Math.round(h * 2) / 2 : Math.round(h));
  // estimates, so no false precision: minutes under 1 h, 5-minute steps under 10 h, whole hours above
  // (non-breaking spaces: "9 h 40" never splits over two lines)
  const fmtH = (h) =>
    h === null ? "Over 200 h" : (h < 1 ? Math.max(1, Math.round(h * 12) * 5) + " min" : h < 10 ? U.fmtHours(Math.round(h * 12) / 12) : Math.round(h) + " h").replace(/ /g, "\u00a0");

  // Nobody shoots one target for 200 h. Past about 30 h (five or six long nights) the page says
  // "30 h+" instead of printing a number (2026-12-05)
  const LIMIT = 30;
  const fmtNeed = (h) => (h === null || h > LIMIT ? "30\u00a0h+" : fmtH(h));

  const elHours = document.getElementById("ex-hours");
  const elBortle = document.getElementById("ex-bortle");
  const paint = (el) => el.style.setProperty("--p", ((el.value - el.min) / (el.max - el.min)) * 100 + "%");

  /* ---------- Simulated picture ---------- */

  const canvas = document.getElementById("ex-canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let base = null, noise = null, loadedId = "";

  function photoId(t) {
    const C = window.NIGHT_ARCHIVE_PHOTO_CREDITS || {};
    if (C[t.id] || !t.members) return t.id;
    return t.members.find((m) => C[m]) || t.id;
  }
  function loadPhoto() {
    const t = target();
    const id = photoId(t);
    if (id === loadedId) return draw();
    loadedId = id;
    const img = new Image();
    img.onload = () => {
      // Work at the size it's shown (CSS pixels): shrinking a noisy picture averages its grain
      // away, which made it look cleaner than its quality label
      const shown = Math.round(canvas.parentElement.getBoundingClientRect().width) || 480;
      const w = Math.max(240, Math.min(640, shown)), h = Math.round((w * img.naturalHeight) / img.naturalWidth);
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      base = ctx.getImageData(0, 0, w, h);
      // one fixed pattern of random noise, so the grain only grows or shrinks as you move a slider
      noise = new Float32Array(w * h * 3);
      for (let i = 0; i < noise.length; i += 2) {
        const u = Math.random() || 1e-9, v = Math.random();
        const r = Math.sqrt(-2 * Math.log(u));
        noise[i] = r * Math.cos(2 * Math.PI * v);
        if (i + 1 < noise.length) noise[i + 1] = r * Math.sin(2 * Math.PI * v);
      }
      draw();
      cur = null; // new height: redraw without gliding
      drawChart();
    };
    if (t.extra) img.crossOrigin = "anonymous"; // the sky survey allows it, and the canvas has to read the pixels
    img.src = t.extra ? window.NAUI.surveyUrl(t, 640) : "images/cards/" + id + "-640.jpg";
  }

  /**
   * The photo stands in for a perfect, noise-free picture. Real stacks are stretched before you
   * see them (faint light is brightened a lot), and the noise is brightened with it. So: un-stretch
   * the photo back to linear light, add the noise the stack would have there, stretch it again.
   * Each pixel's noise = √(its own light + sky + camera), in electrons over the whole time.
   */
  const A = 15; // strength of the stretch, like an asinh / "auto-stretch" in Siril
  const stretch = (x) => Math.asinh(A * x) / Math.asinh(A);
  const LIN = new Float32Array(256);
  for (let v = 0; v < 256; v++) LIN[v] = Math.sinh((v / 255) * Math.asinh(A)) / A;
  const REF = Math.sinh(0.3 * Math.asinh(A)) / A; // the target's average brightness, in linear light
  let raf = 0;
  function paintSim() {
    if (!base) return;
    const b = E.budget(params());
    const out = ctx.createImageData(base.width, base.height);
    const src = base.data, dst = out.data;
    const k = REF / Math.max(b.S, 1e-6); // linear units per electron
    for (let i = 0, j = 0; i < src.length; i += 4, j += 3) {
      for (let c = 0; c < 3; c++) {
        const x = LIN[src[i + c]];
        const e = (x / REF) * b.S; // electrons from the target in this pixel
        const v = stretch(x + Math.sqrt(e + b.noiseFloor) * k * noise[j + c]);
        dst[i + c] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
      }
      dst[i + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
  }

  /* ---------- Chart: quality against time ---------- */

  // The chart is drawn at the width it's shown (so its text stays 11 px on a phone too)
  let W = 640;
  // Plain (linear) axes, so the lines are the real curves: quality climbs fast at first, then
  // flattens, because it grows with the square root of the time (2026-12-05; on log axes the
  // same curves were straight lines, which hid the diminishing returns)
  // Size: drawn 1:1 at the width it's shown, and as tall as the picture beside it (2026-12-05:
  // it was a small fixed box with empty space under it). The quality axis stretches to your
  // sky's curve, so the curves fill the chart instead of lying along the bottom.
  let Hh = 360, Y_MAX = 64;
  const M = { l: 32, r: 92, t: 12, b: 32 };
  const Y_MIN = 0, X_MAX = H_MAX;
  const Y_STEPS = [8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256];
  const xOf = (h) => M.l + (Math.max(0, h) / X_MAX) * (W - M.l - M.r);
  const yRaw = (s) => Hh - M.b - (Math.max(0, s) / Y_MAX) * (Hh - M.t - M.b); // may go above the top (clipped)
  const yOf = (s) => yRaw(Math.min(Y_MAX, s));
  const hOfX = (x) => Math.max(H_MIN, ((x - M.l) / (W - M.l - M.r)) * X_MAX);
  /*
   * Every Bortle class is drawn (thin grey), Bortle 1 dashed as the reference, your sky on top in
   * white. When a setting changes the lines glide to their new place, so you see what it did.
   * (2026-12-05: before, the chart only drew your sky plus Bortle 2 and 8, so going from 5 to 8
   * just swapped which of the same three lines was white and nothing seemed to move.)
   * The dashed connector shows the Bortle 1 comparison: the quality 1 h gives under Bortle 1,
   * and how long your sky needs for the same.
   */
  const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  // grey lines drawn: every other class is enough to read the trend (2026-12-06: nine lines
  // packed into a corner looked exaggerated); your own sky is always drawn in white
  const SHOWN = [1, 3, 5, 7, 9];
  const NPTS = 80;
  const hAt = (i) => X_MAX * Math.pow(i / NPTS, 2); // more points near 0, where the curves bend most
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Hours under your sky that give the same quality as 1 h under Bortle 1 (null: over 200 h). */
  function vsBortle1(b) {
    const ref = E.snr(params({ sqm: E.BORTLE[1].sqm, hours: 1 }));
    return { ref, h: (b || st.bortle) === 1 ? 1 : E.hoursFor(ref, params({ sqm: E.BORTLE[b || st.bortle].sqm, hours: 1 })) };
  }
  function geom() {
    const lines = {};
    ALL.forEach((b) => {
      const ys = [];
      for (let i = 0; i <= NPTS; i++) ys.push(i ? yRaw(E.snr(params({ sqm: E.BORTLE[b].sqm, hours: hAt(i) }))) : yRaw(0));
      lines[b] = ys;
    });
    const v = vsBortle1();
    return {
      W, lines, mine: lines[st.bortle].slice(),
      dot: [xOf(st.hours), yOf(E.snr(params()))],
      eq: [yRaw(v.ref), xOf(1), v.h === null ? W - M.r : Math.min(W - M.r, xOf(v.h))],
    };
  }
  const toD = (ys) => ys.map((y, i) => (i ? "L" : "M") + xOf(hAt(i)).toFixed(1) + " " + y.toFixed(1)).join("");
  let cur = null, anim = 0;
  function apply(g) {
    const svg = document.querySelector("#ex-chart svg");
    if (!svg) return;
    SHOWN.forEach((b) => {
      const p = svg.querySelector('[data-b="' + b + '"]');
      if (p) p.setAttribute("d", toD(g.lines[b]));
    });
    svg.querySelector(".ex-line.is-mine").setAttribute("d", toD(g.mine));
    const dot = svg.querySelector(".ex-dot");
    dot.setAttribute("cx", g.dot[0].toFixed(1));
    dot.setAttribute("cy", g.dot[1].toFixed(1));
    const eq = svg.querySelector(".ex-eq");
    if (eq) eq.style.visibility = g.eq[0] < M.t ? "hidden" : "";
    if (eq) {
      const [y, x1, x2] = g.eq;
      eq.querySelector("line").setAttribute("x1", x1.toFixed(1));
      eq.querySelector("line").setAttribute("x2", x2.toFixed(1));
      eq.querySelector("line").setAttribute("y1", y.toFixed(1));
      eq.querySelector("line").setAttribute("y2", y.toFixed(1));
      eq.querySelector(".ex-eq-a").setAttribute("cx", x1.toFixed(1));
      eq.querySelector(".ex-eq-a").setAttribute("cy", y.toFixed(1));
      eq.querySelector(".ex-eq-b").setAttribute("cx", x2.toFixed(1));
      eq.querySelector(".ex-eq-b").setAttribute("cy", y.toFixed(1));
      // the label sits just past the end of the dotted line (clear of your curve and the dot);
      // if there's no room on the right, above its start
      const label = eq.querySelector("text");
      const lw = label.getComputedTextLength ? label.getComputedTextLength() : 180;
      const right = x2 + 10 + lw < W - M.r;
      label.setAttribute("x", (right ? x2 + 10 : x1 + 8).toFixed(1));
      label.setAttribute("y", (right ? y + 4 : y - 9).toFixed(1));
    }
  }
  function tween(from, to) {
    cancelAnimationFrame(anim);
    clearTimeout(tween.done);
    if (!from || from.W !== to.W || reduceMotion) {
      cur = to;
      return apply(to);
    }
    const t0 = performance.now(), D = 320;
    const mix = (a, b, k) => a + (b - a) * k;
    // the new chart is empty until the first frame: show the old shapes straight away, and finish
    // on a timer too in case frames are paused (a background tab)
    apply(from);
    cur = from;
    clearTimeout(tween.done);
    tween.done = setTimeout(() => {
      cancelAnimationFrame(anim);
      cur = to;
      apply(to);
    }, D + 120);
    const step = (now) => {
      const k0 = Math.min(1, (now - t0) / D), k = 1 - Math.pow(1 - k0, 3); // ease out
      const g = { W: to.W, lines: {}, mine: to.mine.map((y, i) => mix(from.mine[i], y, k)),
        dot: to.dot.map((v, i) => mix(from.dot[i], v, k)), eq: to.eq.map((v, i) => mix(from.eq[i], v, k)) };
      ALL.forEach((b) => (g.lines[b] = to.lines[b].map((y, i) => mix(from.lines[b][i], y, k))));
      cur = g;
      apply(g);
      if (k0 < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  function drawChart() {
    const host = document.getElementById("ex-chart");
    W = Math.max(320, Math.min(1000, Math.round(host.clientWidth) || 640));
    const side = window.matchMedia("(min-width: 900px)").matches; // picture and chart side by side
    const pic = document.querySelector(".ex-canvas-wrap");
    const picH = pic ? Math.round(pic.getBoundingClientRect().height) : 0;
    Hh = side && picH > 200 ? Math.max(340, Math.min(720, picH - 40)) : Math.max(300, Math.min(440, Math.round(W * 0.85)));
    // The quality axis. Fitted to your sky alone, the darker skies shot almost straight up out of
    // the chart (2026-12-06: "don't exaggerate it, it needs to be understandable"). Now it also
    // leaves room for Bortle 1 to bend over the first ~30% of the time axis, while your own
    // curve still reaches past the middle.
    const yourEnd = E.snr(params({ hours: X_MAX }));
    const darkest = E.snr(params({ sqm: E.BORTLE[1].sqm, hours: X_MAX * 0.3 }));
    const want = Math.min(yourEnd * 1.8, Math.max(yourEnd * 1.12, darkest));
    Y_MAX = Y_STEPS.find((v) => v >= want) || Y_STEPS[Y_STEPS.length - 1];
    const xt = W < 480 ? [0, 8, 16, 24, 32] : [0, 4, 8, 12, 16, 20, 24, 28, 32]; // fewer marks on a phone
    const v = vsBortle1();
    let g = "";
    // quality bands (one axis: signal to noise, named by how the picture looks)
    E.BANDS.forEach((bd, i) => {
      if (bd.min >= Y_MAX) return;
      const top = Math.min(Y_MAX, i + 1 < E.BANDS.length ? E.BANDS[i + 1].min : Y_MAX);
      const y1 = yOf(Math.max(bd.min, Y_MIN)), y2 = yOf(top);
      g += '<rect x="' + M.l + '" y="' + y2.toFixed(1) + '" width="' + (W - M.l - M.r) + '" height="' + (y1 - y2).toFixed(1) + '" class="ex-band' + (i % 2 ? " is-alt" : "") + '"/>';
      // the band's name sits in the right margin, outside the lines
      g += '<text x="' + (W - M.r + 8) + '" y="' + ((y1 + y2) / 2 + 4).toFixed(1) + '" class="ex-band-label">' + esc(bd.label) + "</text>";
    });
    xt.forEach((h) => {
      g += '<line x1="' + xOf(h).toFixed(1) + '" x2="' + xOf(h).toFixed(1) + '" y1="' + M.t + '" y2="' + (Hh - M.b) + '" class="ex-gridline"/>';
      g += '<text x="' + xOf(h).toFixed(1) + '" y="' + (Hh - 10) + '" class="ex-tick" text-anchor="middle">' + h + " h</text>";
    });
    [0, 4, 8, 16, 32, 64, 128, 256].filter((v) => v <= Y_MAX && !(v === 4 && Y_MAX > 32)).forEach((v) => (g += '<text x="' + (M.l - 6) + '" y="' + (yOf(v) + 4).toFixed(1) + '" class="ex-tick" text-anchor="end">' + v + "</text>"));
    // every sky (grey), Bortle 1 dashed, then yours on top; curves leave through the top edge
    g += '<clipPath id="ex-clip"><rect x="' + M.l + '" y="' + M.t + '" width="' + (W - M.l - M.r) + '" height="' + (Hh - M.t - M.b) + '"/></clipPath><g clip-path="url(#ex-clip)">';
    SHOWN.slice().reverse().filter((b) => b !== st.bortle).forEach((b) => (g += '<path data-b="' + b + '" class="ex-line is-other' + (b === 1 ? " is-ref" : "") + '"/>'));
    g += '<path class="ex-line is-mine"/></g>';
    // 1 h under Bortle 1 = how long under yours
    // (only when it says something: under Bortle 2–3 the difference is a few minutes)
    if (st.bortle > 1 && (v.h === null || v.h >= 1.25))
      g += '<g class="ex-eq"><line/><circle class="ex-eq-a" r="3.5"/><circle class="ex-eq-b" r="3.5"/>' +
        '<text class="ex-eq-label">1 h at Bortle 1 = ' + esc(fmtNeed(v.h)) + " here" + (v.h === null || v.h > X_MAX ? " →" : "") + "</text></g>";
    g += '<circle r="6" class="ex-dot"/>';
    const legend =
      '<ul class="ex-legend">' +
      '<li class="is-mine"><i aria-hidden="true"></i>Your sky · Bortle ' + st.bortle + " <span>" + esc(E.BORTLE[st.bortle].name) + "</span></li>" +
      (st.bortle > 1 ? '<li class="is-ref"><i aria-hidden="true"></i>Bortle 1 <span>darkest</span></li>' : "") +
      '<li class="is-other"><i aria-hidden="true"></i>Other skies</li>' +
      '<li class="ex-legend-axis">Up: signal to noise</li></ul>';
    const now = E.snr(params());
    host.innerHTML =
      legend +
      '<svg viewBox="0 0 ' + W + " " + Hh + '" class="ex-svg" role="img" aria-label="Picture quality against total time under every Bortle class. Now: ' + esc(E.band(now).label) + " after " + esc(fmtH(st.hours)) + '.">' +
      g +
      '<g class="ex-hover" hidden><line class="ex-cross" y1="' + M.t + '" y2="' + (Hh - M.b) + '"/></g>' +
      "</svg>" +
      '<div class="ex-tip" hidden></div>';
    tween(cur, geom());
    const svg = host.querySelector("svg");
    const tip = host.querySelector(".ex-tip");
    const hover = svg.querySelector(".ex-hover");
    const cross = svg.querySelector(".ex-cross");
    const pos = (e) => {
      const r = svg.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * W;
    };
    svg.addEventListener("pointermove", (e) => {
      const x = Math.max(M.l, Math.min(W - M.r, pos(e)));
      const h = hOfX(x);
      cross.setAttribute("x1", x);
      cross.setAttribute("x2", x);
      hover.hidden = false;
      tip.hidden = false;
      const line = (b, who) => "<span>" + who + ": " + esc(E.band(E.snr(params({ sqm: E.BORTLE[b].sqm, hours: h }))).label) + "</span>";
      tip.innerHTML = "<strong>" + esc(fmtH(h)) + "</strong>" + line(st.bortle, "Your sky (Bortle " + st.bortle + ")") + (st.bortle > 1 ? line(1, "Bortle 1") : "");
      const r = svg.getBoundingClientRect();
      tip.style.left = Math.min(r.width - 180, Math.max(0, ((x / W) * r.width) + 12)) + "px";
      tip.style.top = svg.offsetTop + 8 + "px"; // inside the chart, never over the legend
    });
    svg.addEventListener("pointerleave", () => {
      hover.hidden = true;
      tip.hidden = true;
    });
    // click or drag on the chart to choose the time
    svg.addEventListener("pointerdown", (e) => {
      const set1 = (ev) => {
        st.hours = snapHours(hOfX(Math.max(M.l, Math.min(W - M.r, pos(ev)))));
        elHours.value = toSlider(st.hours);
        update(false);
      };
      set1(e);
      svg.setPointerCapture(e.pointerId);
      const move = (ev) => set1(ev);
      svg.addEventListener("pointermove", move);
      svg.addEventListener("pointerup", () => svg.removeEventListener("pointermove", move), { once: true });
    });
  }

  function moveDot() {
    const dot = document.querySelector("#ex-chart .ex-dot");
    if (!dot || !cur) return drawChart();
    cancelAnimationFrame(anim);
    clearTimeout(tween.done);
    cur = geom(); // also finishes a glide that was still running
    apply(cur);
  }

  /* ---------- Compared with the darkest sky (Bortle 1) ---------- */

  function drawCompare() {
    const t = target();
    const p = params();
    const rows = ALL.map((b) => ({ b, h: vsBortle1(b).h }));
    const capped = (h) => (h === null ? LIMIT : Math.min(LIMIT, h));
    const max = rows.reduce((m, r) => Math.max(m, capped(r.h)), 1);
    const mine = rows[st.bortle - 1];
    document.getElementById("ex-eq").innerHTML =
      st.bortle === 1
        ? "<span>You're under the darkest sky there is: every other sky needs more time for the same picture.</span>"
        : "<span>1 hour under a Bortle 1 sky gives the same picture as </span><strong>" + esc(fmtNeed(mine.h)) + "</strong><span> under your Bortle " + st.bortle + " sky.</span>";
    document.getElementById("ex-compare").innerHTML =
      '<div class="ex-cmp" role="list">' +
      rows.map((r) =>
        '<button type="button" role="listitem" class="ex-cmp-row' + (r.b === st.bortle ? " is-mine" : "") + (r.h === null || r.h > LIMIT ? " is-out" : "") + '" data-bortle="' + r.b + '">' +
        '<span class="ex-cmp-name">Bortle ' + r.b + "</span>" +
        '<span class="ex-cmp-bar"><i style="width:' + Math.max(0.6, (capped(r.h) / max) * 100).toFixed(1) + '%"></i></span>' +
        '<span class="ex-cmp-val">' + esc(fmtNeed(r.h)) + "</span></button>"
      ).join("") +
      "</div>" +
      '<p class="ex-cmp-note">' + esc(t.name) + (p.filter === "dual" ? " with the dual-band filter" : " without a filter") + " on a " + esc(p.scope.name) +
      (p.filter === "dual" ? ". The filter blocks most light pollution, so the gap is small." : ". Without a filter light pollution costs the most time.") + "</p>";
  }

  /* ---------- Surface-brightness scale ---------- */

  function drawScale() {
    const p = params();
    const t = target();
    const lo = 16.5, hi = 23.5;
    const at = (m) => ((Math.min(hi, Math.max(lo, m)) - lo) / (hi - lo)) * 100;
    // labels near either end line up inward so they never run off the page
    const edge = (x) => (x > 72 ? " is-end" : x < 18 ? " is-start" : "");
    // reference points (below the bar, so they never cover your sky or the target above it)
    const marks = [
      { m: 17, label: "Orion Nebula core" },
      { m: 21.3, label: "Orion's faint outer loop" },
    ];
    document.getElementById("ex-scale").innerHTML =
      '<div class="ex-sb">' +
      '<div class="ex-sb-bar" aria-hidden="true">' +
      Object.keys(E.BORTLE).map((b) => '<span class="ex-sb-sky" style="left:' + at(E.BORTLE[b].sqm) + '%" title="Bortle ' + b + '">' + b + "</span>").join("") +
      marks.map((x) => '<span class="ex-sb-ref" style="left:' + at(x.m) + '%"><i></i><em>' + esc(x.label) + "</em></span>").join("") +
      '<span class="ex-sb-mark is-sky' + (Math.abs(at(p.sqm) - at(p.sb)) < 22 ? " is-high" : "") + edge(at(p.sqm)) + '" style="left:' + at(p.sqm) + '%"><i></i><em>Your sky · Bortle ' + st.bortle + "</em></span>" +
      '<span class="ex-sb-mark is-target' + edge(at(p.sb)) + '" style="left:' + at(p.sb) + '%"><i></i><em>' + esc(t.name) + "</em></span>" +
      "</div>" +
      '<div class="ex-sb-ends"><span>Brighter · 17</span><span>Fainter · 23 mag/arcsec²</span></div>' +
      "</div>" +
      '<p class="ex-note">' +
      (p.sb > p.sqm
        ? esc(t.name) + " (≈" + p.sb.toFixed(1) + ") is fainter than your sky (" + p.sqm.toFixed(1) + "): the sky's own noise buries it, so it needs time" + (p.lineEmitter ? ", and the dual-band filter helps a lot." : ". A filter can't help: it shines in all colours, like the sky.")
        : esc(t.name) + " (≈" + p.sb.toFixed(1) + ") is brighter than your sky (" + p.sqm.toFixed(1) + "), so it shows up quickly.") +
      "</p>";
  }

  /* ---------- Table: every Bortle class ---------- */

  /*
   * What you get under each sky after realistic times: one night (about 3 h is a typical Seestar
   * session), a few nights (10 h) and a quick hour. 2026-12-05: it used to show the time needed
   * for Good / Clean / Excellent, which for faint targets was "30 h+" in every cell.
   */
  const TABLE_HOURS = [[1, "1 h"], [3, "3 h", "one night"], [10, "10 h", "a few nights"]];
  function drawTable() {
    const rows = Object.keys(E.BORTLE).map(Number);
    document.getElementById("ex-table").innerHTML =
      '<table class="ex-table ex-table-q"><thead><tr><th scope="col">Sky</th>' +
      TABLE_HOURS.map(([, h, sub]) => '<th scope="col">' + h + (sub ? "<span>" + sub + "</span>" : "") + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows.map((b) =>
        '<tr class="' + (b === st.bortle ? "is-mine" : "") + '"><th scope="row"><button type="button" class="link-btn" data-bortle="' + b + '">Bortle ' + b + "</button><span>" + esc(E.BORTLE[b].name) + "</span></th>" +
        TABLE_HOURS.map(([h]) => {
          const bd = E.band(E.snr(params({ sqm: E.BORTLE[b].sqm, hours: h })));
          return '<td class="q-' + bd.key + '"><i aria-hidden="true"></i>' + esc(bd.label) + "</td>";
        }).join("") + "</tr>"
      ).join("") +
      "</tbody></table>";
  }

  /* ---------- Everything together ---------- */

  function drawControls() {
    const t = target();
    const q = E.targetSb(t);
    document.getElementById("ex-target").innerHTML = "<strong>" + esc(t.name) + "</strong><span>Change</span>";
    document.getElementById("ex-hours-out").textContent = fmtH(st.hours);
    document.getElementById("ex-bortle-out").textContent = "Bortle " + st.bortle + " · " + E.BORTLE[st.bortle].name;
    const auto = q.lineEmitter ? "dual" : "none";
    document.getElementById("ex-filter").innerHTML = [["auto", "Automatic"], ["none", "No filter"], ["dual", "Dual-band"]]
      // short labels so none breaks over two lines on a phone; Automatic says what it picked on hover
      .map(([v, l]) => '<button type="button" data-filter="' + v + '" aria-pressed="' + (st.filter === v) + '"' + (v === "auto" ? ' title="For this target: ' + (auto === "dual" ? "dual-band" : "no filter") + '"' : "") + ">" + l + "</button>")
      .join("");
    paint(elHours);
    paint(elBortle);
  }
  function draw() {
    const p = params();
    const s = E.snr(p);
    const bd = E.band(s);
    const t = target();
    document.getElementById("ex-badge").textContent = bd.label;
    document.getElementById("ex-badge").className = "ex-badge is-" + bd.key;
    document.getElementById("ex-caption").textContent =
      t.name + " after " + fmtH(st.hours) + " with a " + p.scope.name + " under a Bortle " + st.bortle + " sky" + (p.filter === "dual" ? ", dual-band filter" : "") + ". Simulated noise on a reference photo.";
    const clean = E.hoursFor(16, p), good = E.hoursFor(8, p);
    const out = (h) => h === null || h > LIMIT;
    const v = vsBortle1();
    const tip = filterTip(p);
    let next = "";
    if (tip) next = tip;
    else if (out(clean)) {
      // what would make it realistic: the darkest sky you'd need, or a brighter target
      // the brightest sky where it's clean within about two nights (10 h)
      const b = [1, 2, 3, 4, 5, 6, 7, 8, 9].reverse().find((x) => { const h = E.hoursFor(16, params({ sqm: E.BORTLE[x].sqm })); return x < st.bortle && h !== null && h <= 10; });
      next = b ? "Under a Bortle " + b + " sky it's clean in " + fmtH(E.hoursFor(16, params({ sqm: E.BORTLE[b].sqm }))) + "." : "Pick a brighter target for this telescope.";
    } else if (st.bortle > 1) next = "1 h under Bortle 1 = " + fmtNeed(v.h) + " under your sky.";
    document.getElementById("ex-note").innerHTML =
      "<span>" + esc(out(good) ? "Even good would take more than 30 h here." : out(clean) ? "Good after " + fmtH(good) + "; clean would take more than 30 h." : "Good after " + fmtH(good) + ", clean after " + fmtH(clean) + ".") + "</span> " +
      (next ? "<span>" + esc(next) + "</span>" : "");
    const warn = document.getElementById("ex-filter-warn");
    if (warn) {
      warn.textContent = tip || "";
      warn.hidden = !tip;
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(paintSim);
  }
  /** A filter that's wrong for this target, and what it costs. */
  function filterTip(p) {
    if (p.filter === "dual" && !p.lineEmitter) return "The dual-band filter blocks most of this target's light: set the filter to Automatic.";
    if (p.filter === "none" && p.lineEmitter) {
      const h = E.hoursFor(16, params({ filter: "dual" }));
      return h !== null && h <= LIMIT ? "With the dual-band filter it would be clean in " + fmtH(h) + "." : "";
    }
    return "";
  }
  function update(full) {
    drawControls();
    draw();
    if (full !== false) {
      drawChart();
      drawCompare();
      drawScale();
      drawTable();
    } else moveDot(); // only the time changed: the lines stay, the dot moves
    save();
  }

  /* ---------- Events ---------- */

  elHours.value = toSlider(st.hours);
  elBortle.value = st.bortle;
  elHours.addEventListener("input", () => {
    st.hours = snapHours(toHours(+elHours.value));
    update(false);
  });
  elBortle.addEventListener("input", () => {
    st.bortle = +elBortle.value;
    update();
  });
  document.getElementById("ex-filter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    st.filter = b.dataset.filter;
    update();
  });
  document.getElementById("ex-compare").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bortle]");
    if (!b) return;
    st.bortle = +b.dataset.bortle;
    elBortle.value = st.bortle;
    update();
  });
  document.getElementById("ex-table").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bortle]");
    if (!b) return;
    st.bortle = +b.dataset.bortle;
    elBortle.value = st.bortle;
    update();
  });
  document.getElementById("ex-target").addEventListener("click", () => {
    if (!window.NASearch) return;
    window.NASearch.pick((id) => {
      const t = P.TARGETS.find((x) => x.id === id);
      if (!t || t.solar) {
        U.toast("Planets and the Moon are filmed as short videos: total time works differently for them.");
        return;
      }
      st.id = id;
      st.filter = "auto"; // a filter picked for the last target is usually wrong for the next one
      update();
      loadPhoto();
    }, "Which target?");
  });
  document.addEventListener("sky:change", () => update()); // telescope changed
  let rz = 0;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      cur = null; // new width: redraw without gliding
      drawChart();
    }, 150);
  });

  document.getElementById("ex-how").innerHTML =
    "<p>Every frame holds light from the target and from the sky, plus a little noise from the camera. Stacking adds the light up faster than the noise, so the picture gets cleaner with the square root of the time: four times the hours, half the noise.</p>" +
    "<p>Light pollution adds sky light everywhere, and its noise hides faint parts. That's why a dark site saves so many hours, and why a dual-band filter (which only lets through the hydrogen and oxygen light of emission nebulae) works so well for nebulae but not for galaxies.</p>" +
    "<p>Each magnitude of brighter sky needs about 2.5 times the time for the same quality, once the sky's glow is the main noise. Bortle 1 to 7 is about 3.6 magnitudes, so for the faintest parts of a galaxy that's around 28 times. A Seestar's gap is smaller for the main body of a target: at a dark site its short 10-second frames and the target's own light add noise too, so the dark sky can't help as much.</p>" +
    "<p>Brightness here is surface brightness, in magnitudes per square arcsecond: how bright each small patch of the target is, not the whole object. Bigger numbers are fainter. The Bortle classes use the same unit for the sky.</p>" +
    '<p class="ex-sources">Sources: <a href="https://en.wikipedia.org/wiki/Bortle_scale" target="_blank" rel="noopener">Bortle scale (Wikipedia)</a> · <a href="https://en.wikipedia.org/wiki/Surface_brightness" target="_blank" rel="noopener">Surface brightness (Wikipedia)</a> · <a href="https://www.eso.org/~ohainaut/ccd/sn.html" target="_blank" rel="noopener">Signal, noise and detection (ESO)</a> · <a href="https://clarkvision.com/articles/astro/surface-brightness-profiles/introduction.html" target="_blank" rel="noopener">Surface brightness profiles (Clark Vision)</a> · <a href="https://skyandtelescope.org/astronomy-blogs/astrophotography-benefits-dark-skies/" target="_blank" rel="noopener">Astrophotography benefits from dark skies (Sky &amp; Telescope)</a>. Each target\'s brightness comes from its difficulty level in this site\'s shoot plans, calibrated on a Seestar S50.</p>';

  update();
  loadPhoto();
})();
