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

  async function lookup(lat, lon) {
    const x = (((lon + 180) % 360) + 360) % 360;
    const y = lat + 65;
    const tx = Math.floor(x / 5) + 1, ty = Math.floor(y / 5) + 1;
    if (ty < 1 || ty > 28) return null; // the atlas covers 65° S to 75° N
    const clamp = (i) => Math.max(1, Math.min(N, i));
    const ix = clamp(Math.round(120 * (x - 5 * (tx - 1) + 1 / 240)));
    const iy = clamp(Math.round(120 * (y - 5 * (ty - 1) + 1 / 240)));
    const ratio = Math.max(0, valueAt(await tile(tx, ty), ix, iy));
    const sqm = 22 - 2.5 * Math.log10(1 + ratio);
    return Object.assign({ sqm, ratio, skyDark: skyDark(sqm) }, classes(sqm));
  }

  function meter(info) {
    if (!info) return "";
    let s = "";
    for (let b = 1; b <= 9; b++) s += '<i class="' + (b >= info.lo && b <= info.hi ? "is-on" : "") + '" style="--b:' + b + '">' + b + "</i>";
    return (
      '<span class="bortle-text"><strong>About ' + info.text + "</strong> <span>Sky overhead " + info.sqm.toFixed(1) + " mag/arcsec²</span></span>" +
      '<span class="bortle-scale" role="img" aria-label="Bortle scale from 1, darkest, to 9, brightest. Here about ' + info.text.replace("Bortle ", "") + '">' + s + "</span>"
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

  window.NASkyglow = { lookup, classes, meter, skyDark, valueAt, YEAR };
})();
