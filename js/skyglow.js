/**
 * How dark the sky is at a place, from the Light Pollution Atlas (David Lorenz, satellite data
 * from 2025: https://djlorenz.github.io/astronomy/lp/).
 *
 * The atlas gives the brightness of the sky straight up (zenith), in magnitudes per square
 * arcsecond (bigger = darker). Its author asks not to mix that up with the Bortle scale, which
 * people judge by eye over the whole sky. So the site always shows the zenith brightness as the
 * atlas value, and the Bortle class next to it as our own estimate, as a range.
 *
 *   NASkyglow.lookup(lat, lon)  -> Promise<{ sqm, ratio, lo, hi, text, skyDark } | null>
 *   NASkyglow.classes(sqm)      -> { lo, hi, text }
 *   NASkyglow.meter(info)       -> HTML: the 9-step scale with this place marked
 *   NASkyglow.layer(L)          -> Leaflet layer: the same numbers as colours on a map (Dark skies page)
 *   NASkyglow.colour(b)         -> its colour for Bortle class b (1 to 9, half steps for "5–6")
 */
(function () {
  const YEAR = 2025;
  const BASE = "https://djlorenz.github.io/astronomy/binary_tiles/" + YEAR + "/binary_tile_";
  const N = 600; // points per tile side; a tile is 5° wide, so one point every 1/120° (about 900 m)

  /*
   * Bortle estimate: two published ways to match the scale with the zenith brightness.
   *  - TABLE: the usual table (Wikipedia, also used by the Exposure page), class limits halfway
   *  - VISUAL: classes noted by eye by the US National Park Service, compared with its measurements
   *    (djlorenz.github.io/astronomy/lp/bortle.html): the same zenith is often one class brighter,
   *    because of light domes near the horizon
   * They rarely agree to the class, so the site shows both ends: "about Bortle 5–6".
   */
  const TABLE = [21.75, 21.55, 21.22, 20.5, 19.45, 18.57, 17.97, 17.45]; // darker than the 1st = class 1, …
  const VISUAL = [21.99, 21.89, 21.69, 21.25, 20.49, 19.5, 18.38, 17.54];
  const classOf = (sqm, limits) => {
    const i = limits.findIndex((x) => sqm >= x);
    return i < 0 ? 9 : i + 1;
  };
  function classes(sqm) {
    let lo = classOf(sqm, TABLE), hi = classOf(sqm, VISUAL);
    if (hi < lo) [lo, hi] = [hi, lo];
    if (hi - lo > 1) lo = hi = Math.round((lo + hi) / 2);
    return { lo, hi, text: lo === hi ? "Bortle " + lo : "Bortle " + lo + "–" + hi };
  }

  // The site's four sky settings (js/shoot-plan.js), split halfway between their typical brightness
  const skyDark = (sqm) => (sqm >= 21.3 ? "dark" : sqm >= 20.5 ? "village" : sqm >= 18.85 ? "suburb" : "city");

  const tiles = new Map();
  async function gunzip(res) {
    const buf = await res.arrayBuffer();
    const b = new Uint8Array(buf);
    if (b[0] !== 0x1f || b[1] !== 0x8b) return new Int8Array(buf); // already unpacked by the browser
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Int8Array(await new Response(stream).arrayBuffer());
  }
  function tile(x, y) {
    const k = x + "_" + y;
    if (!tiles.has(k)) {
      const p = fetch(BASE + k + ".dat.gz").then((r) => {
        if (!r.ok) throw new Error("atlas " + r.status);
        return gunzip(r);
      });
      p.catch(() => tiles.delete(k)); // try again next time
      tiles.set(k, p);
    }
    return tiles.get(k);
  }

  /** Value at one grid point: the corner is stored whole (2 bytes), the rest as steps from the neighbour. */
  function valueAt(d, ix, iy) {
    let v = 128 * d[0] + d[1];
    for (let i = 1; i < iy; i++) v += d[N * i + 1];
    for (let i = 1; i < ix; i++) v += d[N * (iy - 1) + 1 + i];
    return (5 / 195) * (Math.exp(0.0195 * v) - 1); // artificial light ÷ natural sky
  }

  /** A whole atlas tile unpacked (the stored steps, before the formula): row by row from the south-west. */
  const grids = new Map();
  function grid(tx, ty) {
    const k = tx + "_" + ty;
    if (!grids.has(k)) {
      const p = tile(tx, ty).then((d) => {
        const g = new Int16Array(N * N);
        let row = 128 * d[0] + d[1];
        for (let j = 0; j < N; j++) {
          if (j) row += d[N * j + 1];
          let v = row;
          g[N * j] = v;
          for (let i = 1; i < N; i++) g[N * j + i] = v += d[N * j + 1 + i];
        }
        return g;
      });
      p.catch(() => grids.delete(k));
      grids.set(k, p);
    }
    return grids.get(k);
  }
  const ratioOf = (v) => Math.max(0, (5 / 195) * (Math.exp(0.0195 * v) - 1)); // artificial light ÷ natural sky
  const sqmOf = (ratio) => 22 - 2.5 * Math.log10(1 + ratio);

  /* Which tile, and where between its points: the exact spot is worked out from the 4 points around it */
  const lonOf = (lon) => {
    const x = (((lon + 180) % 360) + 360) % 360, t = Math.min(72, Math.floor(x / 5) + 1);
    return { t, f: Math.max(0, Math.min(N - 1.0001, 120 * (x - 5 * (t - 1)) - 0.5)) };
  };
  const latOf = (lat) => {
    const y = lat + 65, t = Math.floor(y / 5) + 1; // the atlas covers 65° S to 75° N
    return { t: t < 1 || t > 28 ? 0 : t, f: Math.max(0, Math.min(N - 1.0001, 120 * (y - 5 * (t - 1)) - 0.5)) };
  };
  function between(g, fx, fy) {
    const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, k = N * j + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + N] * (1 - a) + g[k + N + 1] * a) * b;
  }

  async function lookup(lat, lon) {
    const x = lonOf(lon), y = latOf(lat);
    if (!y.t) return null;
    const ratio = ratioOf(between(await grid(x.t, y.t), x.f, y.f)), sqm = sqmOf(ratio);
    return Object.assign({ sqm, ratio, skyDark: skyDark(sqm) }, classes(sqm));
  }

  /* ---------- The map layer ---------- */

  /*
   * One warm hue from black to white, like a town's glow: brighter colour = brighter sky.
   * 17 steps, one for every answer the page can give ("5", "5–6", "6"…), so a place on the map
   * always has the colour of its own number.
   */
  function rgb(b) {
    const f = (b - 1) / 8, L = 0.08 + 0.92 * f, C = 0.16 * Math.sin(Math.PI * Math.pow(f, 0.85)), h = (68 * Math.PI) / 180;
    const p = C * Math.cos(h), q = C * Math.sin(h);
    const l = Math.pow(L + 0.3963377774 * p + 0.2158037573 * q, 3), m = Math.pow(L - 0.1055613458 * p - 0.0638541728 * q, 3), s = Math.pow(L - 0.0894841775 * p - 1.291485548 * q, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
      .map((c) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055))));
  }
  // The map under the colours shines through, so names and roads can be read. The key uses the mix you see
  const GLOW = 0.66, UNDER = 3; // how strong the colour is; the dark map's own land colour
  const colour = (b) => "rgb(" + rgb(b).map((c) => Math.round(GLOW * c + (1 - GLOW) * UNDER)).join(" ") + ")";
  let paint = null; // stored step (× 4) → colour, so a map tile is only a table look-up per pixel
  function palette() {
    if (paint) return paint;
    paint = new Uint32Array(4 * 700);
    const px = new Uint8ClampedArray(4), one = new Uint32Array(px.buffer);
    for (let i = 0; i < paint.length; i++) {
      const c = classes(sqmOf(ratioOf(i / 4))), k = rgb((c.lo + c.hi) / 2);
      px.set([k[0], k[1], k[2], 255]);
      paint[i] = one[0];
    }
    return paint;
  }

  function layer(L, opts) {
    const Glow = L.GridLayer.extend({
      createTile(coords, done) {
        const el = document.createElement("canvas"), size = this.getTileSize().x;
        const n = (el.width = el.height = size * (window.devicePixelRatio > 1.4 ? 2 : 1));
        const map = this._map, xs = [], ys = [], need = new Set();
        const at = (px, py) => map.unproject([coords.x * size + px, coords.y * size + py], coords.z);
        for (let i = 0; i < n; i++) {
          xs.push(lonOf(at(((i + 0.5) * size) / n, 0).lng));
          ys.push(latOf(at(0, ((i + 0.5) * size) / n).lat));
        }
        const cols = [...new Set(xs.map((x) => x.t))], rows = [...new Set(ys.map((y) => y.t))].filter(Boolean);
        cols.forEach((x) => rows.forEach((y) => need.add([x, y])));
        const got = {};
        Promise.all([...need].map(([x, y]) => grid(x, y).then((g) => (got[x + "_" + y] = g)))).then(
          () => {
            const ctx = el.getContext("2d"), img = ctx.createImageData(n, n), out = new Uint32Array(img.data.buffer), p = palette();
            for (let j = 0; j < n; j++) {
              const y = ys[j];
              if (!y.t) continue;
              let g = null, t = -1;
              for (let i = 0; i < n; i++) {
                const x = xs[i];
                if (x.t !== t) g = got[(t = x.t) + "_" + y.t];
                out[n * j + i] = p[Math.max(0, Math.min(p.length - 1, Math.round(4 * between(g, x.f, y.f))))];
              }
            }
            ctx.putImageData(img, 0, 0);
            done(null, el);
          },
          (err) => done(err, el)
        );
        return el;
      },
    });
    return new Glow(Object.assign({ opacity: GLOW }, opts));
  }

  /** glow: the scale in the map's colours, so it doubles as the map's key. */
  function meter(info, glow) {
    if (!info) return "";
    let s = "";
    for (let b = 1; b <= 9; b++) s += '<i class="' + (b >= info.lo && b <= info.hi ? "is-on" : "") + '" style="--b:' + b + (glow ? ";--glow:" + colour(b) : "") + '">' + b + "</i>";
    return (
      '<span class="bortle-text"><strong>About ' + info.text + "</strong> <span>Sky overhead " + info.sqm.toFixed(1) + " mag/arcsec²</span></span>" +
      '<span class="bortle-scale' + (glow ? " is-glow" : "") + '" role="img" aria-label="Bortle scale from 1, darkest, to 9, brightest. Here about ' + info.text.replace("Bortle ", "") + '">' + s + "</span>"
    );
  }

  /* A new place: look up its sky, and set "How dark is it" (Observatory → My sky) to match.
     Nothing changes for a place you had already chosen: only its value is shown. */
  const S = window.NAStore;
  if (S && document.addEventListener && typeof fetch === "function") {
    const where = (st) => st.lat.toFixed(3) + "," + st.lon.toFixed(3);
    let last = where(S.get());
    document.addEventListener("sky:change", () => {
      const st = S.get();
      const k = where(st);
      if (k === last) return;
      last = k;
      if (st.sqm != null) return; // the map already knew it
      lookup(st.lat, st.lon).then(
        (r) => r && where(S.get()) === k && S.set({ sqm: +r.sqm.toFixed(2), skyDark: r.skyDark }),
        () => {}
      );
    });
  }

  window.NASkyglow = { lookup, classes, meter, skyDark, valueAt, grid, layer, colour, rgb, YEAR };
})();
