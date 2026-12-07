/**
 * Universe: every target on one map, seen from above our galaxy.
 *
 *  - Earth in the middle.
 *  - Direction = galactic longitude (where it lies along the Milky Way);
 *    the centre of our galaxy (towards Sagittarius) is straight up.
 *  - Distance = rings, each one 10 times farther than the last (log scale),
 *    so the Pleiades (440 ly) and Stephan's Quintet (294 million ly) fit together.
 *  - The Milky Way's real outline around us: what's inside it is in our galaxy.
 *  - Each object is a round crop of its own photo. Tap it: the light's path to
 *    Earth, the distance and when that light set off.
 */
(function () {
  const P = window.Planner;
  const U = window.NAUI;
  const esc = U.esc;
  const DIST = window.NIGHT_ARCHIVE_DISTANCES || {};
  const APPROX = new Set(window.NIGHT_ARCHIVE_DISTANCE_APPROX || []);
  const KEY = "nightArchive.universe";

  const RAD = Math.PI / 180;
  const MIN_LY = 300; // the centre of the map
  const R = 440; // outer radius in SVG units (viewBox is 1000 wide)
  const SUN_TO_CENTRE = 26000; // ly
  const GALAXY_RADIUS = 52800; // ly (about 105,000 ly across)

  // "Show up to": the slider runs on a log scale between these distances
  const MAX_MIN = 2000, MAX_MAX = 4e8;

  let st = { max: MAX_MAX, type: "all", sel: "m42" };
  try {
    st = Object.assign(st, JSON.parse(localStorage.getItem(KEY)) || {});
  } catch (e) {}
  st.max = Math.min(MAX_MAX, Math.max(MAX_MIN, +st.max || MAX_MAX));
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch (e) {}
  };

  const D = window.NADistance;
  const galactic = D.galactic, fmtLy = D.fmtLy, lightLeft = D.lightLeft;

  function whereText(t, ly) {
    if (t.type === "galaxy") return "Another galaxy";
    if (ly > 1.5e5) return "In the Large Magellanic Cloud, a small galaxy next to ours";
    return "In our galaxy";
  }

  /* ---------- Data ---------- */
  const OBJECTS = P.TARGETS.filter((t) => !t.members && DIST[t.id]).map((t) => {
    const g = galactic(t.ra * 15, t.dec);
    return { t, ly: DIST[t.id], l: g.l, b: g.b, group: P.TYPE_GROUP[t.type] };
  });
  const byId = Object.fromEntries(OBJECTS.map((o) => [o.t.id, o]));

  /* ---------- Geometry ---------- */
  /**
   * Distance -> radius, log scale out to the slider's distance. When other galaxies
   * are shown, our galaxy (to 100,000 ly) keeps up to 60% of the map so the crowded
   * Milky Way has room. Every ring is labelled, so the scale stays readable.
   */
  function radius(ly) {
    const L = Math.log10(Math.max(ly, MIN_LY)), L0 = Math.log10(MIN_LY), L1 = Math.log10(st.max);
    if (L1 <= 5) return ((L - L0) / (L1 - L0)) * R;
    const inner = 0.6 + 0.4 * Math.min(1, Math.max(0, (7 - L1) / 2)); // 1 at 100,000 ly, 0.6 from 10 million ly
    const k = L <= 5 ? (inner * (L - L0)) / (5 - L0) : inner + ((1 - inner) * (L - 5)) / (L1 - 5);
    return k * R;
  }
  // l = 0 (galactic centre) straight up; seen from the north side of the galaxy, l grows anticlockwise
  const xy = (l, r) => [-r * Math.sin(l * RAD), -r * Math.cos(l * RAD)];

  /** Distance from the Sun to the Milky Way's edge in direction l (a disc 105,000 ly across). */
  function edge(l) {
    const c = Math.cos(l * RAD), s = Math.sin(l * RAD);
    return SUN_TO_CENTRE * c + Math.sqrt(GALAXY_RADIUS * GALAXY_RADIUS - SUN_TO_CENTRE * SUN_TO_CENTRE * s * s);
  }

  const ringLabel = (ly) => (ly >= 1e6 ? ly / 1e6 + " million ly" : ly.toLocaleString("en-GB") + " ly");
  /** Rings inside the shown distance: powers of 10, plus the 3s when few fit. */
  function ringsFor(max) {
    const tens = [1e3, 1e4, 1e5, 1e6, 1e7, 1e8].filter((x) => x <= max * 1.001);
    const all = tens.length >= 4 ? tens : [1e3, 3e3, 1e4, 3e4, 1e5].filter((x) => x <= max * 1.001);
    // on phones only every other label shows (the outer rings sit close together)
    return all.map((ly, i) => ({ ly, major: i === 0 || i === all.length - 1 || (all.length > 3 && ly === 1e5) }));
  }
  /** "26,000 ly" / "4.5 million ly": the slider's value, rounded to 2 figures. */
  function niceMax(ly) {
    const k = Math.pow(10, Math.floor(Math.log10(ly)) - 1);
    return Math.round(ly / k) * k;
  }
  const fmtShort = (ly) => (ly >= 1e6 ? +(ly / 1e6).toPrecision(2) + " million ly" : Math.round(ly).toLocaleString("en-GB") + " ly");
  // a group that keeps its contents the same size on screen at any zoom
  const pin = (x, y, inner, cls) => '<g' + (cls ? ' class="' + cls + '"' : "") + ' transform="translate(' + x.toFixed(1) + " " + y.toFixed(1) + ')"><g class="u-in">' + inner + "</g></g>";

  /* ---------- Drawing ---------- */
  const host = document.getElementById("u-map");
  const panel = document.getElementById("u-panel");
  const list = document.getElementById("u-list");

  function visible(o) {
    return st.type === "all" || o.group === st.type;
  }

  function drawMap() {
    const f = (n) => n.toFixed(1);
    // Milky Way outline (log scale makes the far side, towards the centre, look stretched)
    let path = "";
    for (let l = 0; l <= 360; l += 2) {
      const [x, y] = xy(l, Math.min(R, radius(edge(l))));
      path += (l ? "L" : "M") + f(x) + " " + f(y);
    }
    const rings = ringsFor(st.max)
      .map(({ ly, major }) => {
        const r = radius(ly);
        const a = 0.75 * Math.PI; // labels on the lower-right diagonal, away from the galactic centre
        return '<circle class="u-ring" r="' + f(r) + '"/>' + pin(r * Math.sin(a), -r * Math.cos(a), '<text class="u-ring-label" x="4" y="4">' + ringLabel(ly) + "</text>", major ? "" : "is-minor");
      })
      .join("");
    const dirs = [[0, "Sagittarius"], [90, "Cygnus"], [180, "Auriga"], [270, "Vela"]]
      .map(([l, name]) => {
        const [x, y] = xy(l, l % 180 ? R + 8 : R + 26);
        // side labels grow inwards, so they never run off the map
        const anchor = l === 90 ? "start" : l === 270 ? "end" : "middle";
        return pin(x, y, '<text class="u-dir" y="4" text-anchor="' + anchor + '">' + name + "</text>");
      })
      .join("");
    const shown = OBJECTS.filter((o) => o.ly <= st.max * 1.001);
    const dots = shown
      .slice()
      .sort((a, b) => a.ly - b.ly)
      .map((o) => {
        const [x, y] = xy(o.l, radius(o.ly));
        return (
          '<g class="u-dot' + (visible(o) ? "" : " is-off") + (o.t.id === st.sel ? " is-sel" : "") + '" data-u="' + o.t.id + '" transform="translate(' + f(x) + " " + f(y) + ')">' +
          "<title>" + esc(o.t.name) + " · " + fmtLy(o.ly) + '</title><g class="u-in">' +
          '<circle class="u-hit" r="15"/>' +
          '<image href="images/thumbs/' + o.t.id + '.jpg" x="-9" y="-9" width="18" height="18" clip-path="url(#u-clip)" preserveAspectRatio="xMidYMid slice"/>' +
          '<circle class="u-edge" r="9"/>' +
          "</g></g>"
        );
      })
      .join("");
    const centre = SUN_TO_CENTRE <= st.max ? xy(0, radius(SUN_TO_CENTRE)) : null;
    const mwTop = radius(edge(0));

    host.innerHTML =
      '<svg class="u-svg" viewBox="-500 -500 1000 1000" role="img" aria-label="Map of every target by direction and distance from Earth">' +
      '<defs><clipPath id="u-clip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>' +
      '<path class="u-galaxy" d="' + path + 'Z"/>' +
      rings +
      dirs +
      (centre ? pin(centre[0], centre[1], '<circle r="3.5"/><text x="-8" y="4" text-anchor="end">Centre of the Milky Way</text>', "u-mark") : "") +
      (mwTop < R ? pin(0, -mwTop, '<text class="u-mw" y="-8" text-anchor="middle">Milky Way</text>') : "") +
      '<line class="u-ray" x1="0" y1="0" x2="0" y2="0"/>' +
      pin(0, 0, '<circle r="4.5"/><text y="20" text-anchor="middle">Earth</text>', "u-earth") +
      '<g class="u-dots">' + dots + "</g>" +
      "</svg>" +
      '<div class="u-zoom" role="group" aria-label="Zoom">' +
      '<button type="button" class="icon-btn" data-zoom="in" aria-label="Zoom in">+</button>' +
      '<button type="button" class="icon-btn" data-zoom="out" aria-label="Zoom out">−</button>' +
      '<button type="button" class="icon-btn" data-zoom="reset" aria-label="Show the whole map" hidden>' + U.ICON.close + "</button></div>";
    const count = document.getElementById("u-count");
    if (count) count.textContent = shown.filter(visible).length + " objects";
    zoom.k = 1;
    zoom.x = 0;
    zoom.y = 0;
    applyZoom();
    fixSelection(false);
  }

  /* ---------- Zoom and drag ---------- */
  const zoom = { k: 1, x: 0, y: 0 };
  const MAX_ZOOM = 10;

  function applyZoom() {
    const svg = host.querySelector("svg");
    if (!svg) return;
    const lim = 500 - 500 / zoom.k;
    zoom.x = Math.max(-lim, Math.min(lim, zoom.x));
    zoom.y = Math.max(-lim, Math.min(lim, zoom.y));
    const w = 1000 / zoom.k;
    svg.setAttribute("viewBox", [zoom.x - w / 2, zoom.y - w / 2, w, w].map((n) => n.toFixed(2)).join(" "));
    svg.style.setProperty("--inv", (1 / zoom.k).toFixed(4));
    svg.classList.toggle("is-zoomed", zoom.k > 1.01);
    const reset = host.querySelector('[data-zoom="reset"]');
    if (reset) reset.hidden = zoom.k <= 1.01;
    const out = host.querySelector('[data-zoom="out"]');
    if (out) out.disabled = zoom.k <= 1.01;
    const inn = host.querySelector('[data-zoom="in"]');
    if (inn) inn.disabled = zoom.k >= MAX_ZOOM - 0.01;
  }

  /** Zoom by `factor`, keeping the map point (px, py) under the same spot on screen. */
  function zoomAt(factor, px, py) {
    const k = Math.max(1, Math.min(MAX_ZOOM, zoom.k * factor));
    if (px === undefined) {
      px = zoom.x;
      py = zoom.y;
    }
    const f = zoom.k / k;
    zoom.x = px - (px - zoom.x) * f;
    zoom.y = py - (py - zoom.y) * f;
    zoom.k = k;
    applyZoom();
  }

  /** Screen point -> map coordinates. */
  function toMap(clientX, clientY) {
    const svg = host.querySelector("svg");
    const p = svg.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    const m = p.matrixTransform(svg.getScreenCTM().inverse());
    return [m.x, m.y];
  }

  // pinch on a trackpad arrives as a wheel event with ctrlKey; plain scrolling still scrolls the page
  host.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const [px, py] = toMap(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * 0.01), px, py);
    },
    { passive: false }
  );

  host.addEventListener("dblclick", (e) => {
    if (!e.target.closest("svg")) return;
    const [px, py] = toMap(e.clientX, e.clientY);
    zoomAt(2, px, py);
  });

  // fingers and mouse: one pointer drags (when zoomed in), two pinch
  const pts = new Map();
  let drag = null, pinchStart = null, moved = false;
  host.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("svg")) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    moved = false;
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinchStart = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: zoom.k, mid: toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
      drag = null;
    }
  });
  host.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinchStart) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt((pinchStart.k * d) / pinchStart.d / zoom.k, pinchStart.mid[0], pinchStart.mid[1]);
      moved = true;
      return;
    }
    if (drag && zoom.k > 1.01) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      if (!moved) return;
      const svg = host.querySelector("svg");
      const scale = 1000 / zoom.k / svg.getBoundingClientRect().width; // map units per screen pixel
      zoom.x = drag.zx - dx * scale;
      zoom.y = drag.zy - dy * scale;
      applyZoom();
    }
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinchStart = null;
    if (!pts.size) drag = null;
  };
  host.addEventListener("pointerup", end);
  host.addEventListener("pointercancel", end);

  function drawPanel(o) {
    if (!o) {
      panel.innerHTML = "";
      return;
    }
    const t = o.t;
    const about = APPROX.has(t.id) ? "About " : "";
    panel.innerHTML =
      '<div class="u-card">' +
      '<img class="u-thumb" src="images/thumbs/' + t.id + '.jpg" alt="" width="64" height="64" />' +
      '<div><p class="u-kind">' + esc(P.TYPE_LABELS[t.type]) + " · " + esc(t.code) + "</p>" +
      '<h2 class="u-name">' + esc(t.name) + "</h2></div></div>" +
      '<p class="u-dist">' + about + fmtLy(o.ly) + "</p>" +
      '<p class="u-where">' + whereText(t, o.ly) + "</p>" +
      '<p class="u-light">The light you capture tonight left it ' + lightLeft(o.ly) + ".</p>" +
      '<button type="button" class="btn btn-ghost btn-sm" data-target="' + t.id + '">Open details</button>';
  }

  /** On the map right now: inside the slider's distance and the chosen type. */
  const shownNow = (o) => o.ly <= st.max * 1.001 && visible(o);

  /**
   * Keep the selection on something you can see. If the filters hide it, pick the
   * visible object closest in distance to it (so sliding down from a far galaxy
   * lands on the farthest thing still shown). If nothing matches, say why.
   */
  function fixSelection(animate) {
    const cur = byId[st.sel];
    if (cur && shownNow(cur)) return select(cur.t.id, animate);
    const cands = OBJECTS.filter(shownNow);
    if (!cands.length) return nothingShown();
    const aim = Math.log10(Math.min(cur ? cur.ly : 1500, st.max));
    cands.sort((a, b) => Math.abs(Math.log10(a.ly) - aim) - Math.abs(Math.log10(b.ly) - aim));
    select(cands[0].t.id, animate);
  }

  /** Nothing of this type within the distance: clear the map's selection and offer the nearest one. */
  function nothingShown() {
    const svg = host.querySelector("svg");
    if (svg) {
      svg.querySelectorAll(".u-dot.is-sel").forEach((g) => g.classList.remove("is-sel"));
      svg.querySelector(".u-ray").style.display = "none";
    }
    const nearest = OBJECTS.filter(visible).sort((a, b) => a.ly - b.ly)[0];
    const kind = { nebula: "nebulae", cluster: "star clusters", galaxy: "galaxies" }[st.type] || "objects";
    panel.innerHTML =
      '<p class="u-empty">No ' + kind + " within " + fmtShort(st.max) + ".</p>" +
      (nearest
        ? '<p class="u-where">The nearest is ' + esc(nearest.t.name) + ", " + fmtLy(nearest.ly) + ' away.</p><button type="button" class="btn btn-ghost btn-sm" data-show="' + nearest.t.id + '">Show up to ' + fmtShort(niceMax(nearest.ly * 1.5)) + "</button>"
        : "");
  }

  /** Select a target: highlight it, draw the light's path to Earth, fill the panel. */
  function select(id, animate) {
    const o = byId[id] || byId.m42;
    st.sel = o.t.id;
    const svg = host.querySelector("svg");
    if (svg) {
      svg.querySelectorAll(".u-dot.is-sel").forEach((g) => g.classList.remove("is-sel"));
      const g = svg.querySelector('[data-u="' + o.t.id + '"]');
      const ray = svg.querySelector(".u-ray");
      if (g) {
        g.classList.add("is-sel");
        g.parentNode.appendChild(g); // on top of its neighbours
        const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute("transform"));
        // zoomed in and the object is out of view: move the map to it
        if (zoom.k > 1.01 && (Math.abs(+m[1] - zoom.x) > 450 / zoom.k || Math.abs(+m[2] - zoom.y) > 450 / zoom.k)) {
          zoom.x = +m[1];
          zoom.y = +m[2];
          applyZoom();
        }
        ray.setAttribute("x1", m[1]);
        ray.setAttribute("y1", m[2]);
        ray.style.display = "";
        // the light travels from the object to Earth, once
        const len = Math.hypot(+m[1], +m[2]);
        ray.style.strokeDasharray = len;
        if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          ray.style.transition = "none";
          ray.style.strokeDashoffset = len;
          ray.getBoundingClientRect();
          ray.style.transition = "stroke-dashoffset 0.9s cubic-bezier(0.2, 0.7, 0.2, 1)";
        }
        ray.style.strokeDashoffset = 0;
      } else ray.style.display = "none";
    }
    drawPanel(o);
    list.querySelectorAll(".u-row.is-sel").forEach((r) => r.classList.remove("is-sel"));
    const row = list.querySelector('[data-u="' + o.t.id + '"]');
    if (row) row.classList.add("is-sel");
    save();
  }

  function drawList() {
    const rows = OBJECTS.filter(visible).sort((a, b) => a.ly - b.ly);
    const top = Math.log10(4e8), bottom = Math.log10(MIN_LY);
    list.innerHTML =
      '<details class="u-all"><summary>All ' + rows.length + " distances, nearest first</summary><ol class=\"u-rows\">" +
      rows
        .map((o) => {
          const w = ((Math.log10(o.ly) - bottom) / (top - bottom)) * 100;
          return (
            '<li><button type="button" class="u-row' + (o.t.id === st.sel ? " is-sel" : "") + '" data-u="' + o.t.id + '">' +
            '<span class="u-row-name">' + esc(o.t.name) + "</span>" +
            '<span class="u-row-bar"><span style="width:' + w.toFixed(1) + '%"></span></span>' +
            '<span class="u-row-dist">' + (APPROX.has(o.t.id) ? "~" : "") + fmtLy(o.ly).replace(" light-years", " ly") + "</span></button></li>"
          );
        })
        .join("") +
      "</ol></details>";
  }

  /* ---------- Controls ---------- */
  const chips = document.getElementById("u-types");
  const TYPES = [["all", "All"], ["nebula", "Nebulae"], ["cluster", "Star clusters"], ["galaxy", "Galaxies"]];
  chips.innerHTML = TYPES.map(([v, l]) => '<button type="button" class="chip-btn" data-type="' + v + '" aria-pressed="' + (st.type === v) + '">' + l + "</button>").join("");
  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    st.type = b.dataset.type;
    chips.querySelectorAll("[data-type]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    host.querySelectorAll(".u-dot").forEach((g) => g.classList.toggle("is-off", !visible(byId[g.dataset.u])));
    document.getElementById("u-count").textContent = OBJECTS.filter(shownNow).length + " objects";
    drawList();
    fixSelection(true);
    save();
  });

  /* "Show up to": one slider, log scale from 2,000 ly to 400 million ly */
  const range = document.getElementById("u-range");
  const L0 = Math.log10(MAX_MIN), L1 = Math.log10(MAX_MAX);
  const toSlider = (ly) => Math.round(((Math.log10(ly) - L0) / (L1 - L0)) * 1000);
  const fromSlider = (v) => niceMax(Math.pow(10, L0 + (v / 1000) * (L1 - L0)));
  range.innerHTML =
    '<label class="u-range-row"><span class="u-range-label">Show up to <strong id="u-max">' + fmtShort(st.max) + "</strong></span>" +
    '<input type="range" min="0" max="1000" step="1" value="' + toSlider(st.max) + '" aria-label="Farthest distance shown" /></label>' +
    '<span class="u-count" id="u-count"></span>';
  const slider = range.querySelector("input");
  const paintSlider = () => slider.style.setProperty("--p", slider.value / 10 + "%");
  paintSlider();
  let raf = 0;
  slider.addEventListener("input", () => {
    st.max = +slider.value >= 999 ? MAX_MAX : fromSlider(+slider.value);
    document.getElementById("u-max").textContent = fmtShort(st.max);
    paintSlider();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      drawMap();
      save();
    });
  });

  host.addEventListener("click", (e) => {
    const z = e.target.closest("[data-zoom]");
    if (z) {
      if (z.dataset.zoom === "reset") {
        zoom.k = 1;
        zoom.x = zoom.y = 0;
        applyZoom();
      } else zoomAt(z.dataset.zoom === "in" ? 2 : 0.5);
      return;
    }
    if (moved) return; // that was a drag, not a tap
    const g = e.target.closest(".u-dot");
    if (g && !g.classList.contains("is-off")) select(g.dataset.u, true);
  });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-show]");
    if (!b) return;
    widenTo(byId[b.dataset.show]);
    select(b.dataset.show, true);
  });

  /** Move the slider out far enough to include this object. */
  function widenTo(o) {
    st.max = Math.min(MAX_MAX, niceMax(o.ly * 1.5));
    slider.value = toSlider(st.max);
    document.getElementById("u-max").textContent = fmtShort(st.max);
    paintSlider();
    drawMap();
  }

  list.addEventListener("click", (e) => {
    const b = e.target.closest(".u-row");
    if (!b) return;
    const o = byId[b.dataset.u];
    if (o.ly > st.max) widenTo(o); // farther than the slider shows
    select(b.dataset.u, true);
    host.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  drawList();
  drawMap();

  // universe.html#m42 (from an object page): show and select that object
  const fromHash = decodeURIComponent(location.hash.slice(1));
  if (fromHash && byId[fromHash]) {
    if (byId[fromHash].ly > st.max) widenTo(byId[fromHash]);
    select(fromHash, false);
  }
})();
