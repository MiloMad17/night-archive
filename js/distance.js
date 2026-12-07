/**
 * Distances: how far each target is, and when the light we capture left it.
 *   NADistance.of(target)     -> { ly, approx, range? } (groups: their members' range) or null
 *   NADistance.fmtLy(ly)      -> "1,490 light-years" / "2.5 million light-years"
 *   NADistance.lightLeft(ly)  -> "around the year 540 AD" / "55 million years ago, after the dinosaurs had died out"
 *   NADistance.galactic(raDeg, decDeg) -> { l, b } galactic longitude/latitude (J2000)
 * Data: data/distances.js (Wikidata + Wikipedia).
 */
(function () {
  const RAD = Math.PI / 180;
  const DIST = window.NIGHT_ARCHIVE_DISTANCES || {};
  const APPROX = new Set(window.NIGHT_ARCHIVE_DISTANCE_APPROX || []);

  /* ---------- Sky position -> galactic longitude/latitude (J2000) ---------- */
  function galactic(raDeg, decDeg) {
    const raGP = 192.85948 * RAD, decGP = 27.12825 * RAD, lNCP = 122.93192 * RAD;
    const ra = raDeg * RAD, dec = decDeg * RAD;
    const sinb = Math.sin(dec) * Math.sin(decGP) + Math.cos(dec) * Math.cos(decGP) * Math.cos(ra - raGP);
    const y = Math.cos(dec) * Math.sin(ra - raGP);
    const x = Math.sin(dec) * Math.cos(decGP) - Math.cos(dec) * Math.sin(decGP) * Math.cos(ra - raGP);
    const l = lNCP - Math.atan2(y, x);
    return { l: (((l / RAD) % 360) + 360) % 360, b: Math.asin(sinb) / RAD };
  }

  /* ---------- Words ---------- */
  function fmtLy(ly) {
    if (ly >= 1e6) {
      const m = ly / 1e6;
      return (m >= 10 ? Math.round(m) : m.toFixed(1)) + " million light-years";
    }
    return Math.round(ly).toLocaleString("en-GB") + " light-years";
  }

  const roundTo = (x, step) => Math.round(x / step) * step;
  function ago(years) {
    if (years >= 1e6) return (years >= 1e7 ? Math.round(years / 1e6) : (years / 1e6).toFixed(1)) + " million years ago";
    return (years >= 1e4 ? roundTo(years, 1000) : roundTo(years, 100)).toLocaleString("en-GB") + " years ago";
  }

  /** When the light we capture tonight set off, in words. */
  function lightLeft(ly) {
    const year = new Date().getFullYear() - ly;
    if (year > 0) return "around the year " + roundTo(year, 10) + " AD";
    if (ly < 5200) {
      const bc = roundTo(-year, 100);
      return "around " + bc.toLocaleString("en-GB") + " BC" + (ly >= 4400 && ly <= 4800 ? ", while the Great Pyramid was being built" : "");
    }
    if (ly < 11700) return ago(ly) + ", before writing was invented";
    if (ly < 40000) return ago(ly) + ", during the last Ice Age";
    if (ly < 300000) return ago(ly) + ", when Neanderthals still lived in Europe";
    if (ly < 2e6) return ago(ly) + ", before our species existed";
    if (ly < 7e6) return ago(ly) + ", when our earliest human ancestors lived in Africa";
    if (ly < 66e6) return ago(ly) + ", after the dinosaurs had died out";
    if (ly < 230e6) return ago(ly) + ", when dinosaurs were alive";
    return ago(ly) + ", before the first dinosaurs";
  }

  function of(t) {
    if (!t) return null;
    if (DIST[t.id]) return { ly: DIST[t.id], approx: APPROX.has(t.id) };
    if (t.members) {
      const ds = t.members.map((id) => DIST[id]).filter(Boolean).sort((a, b) => a - b);
      if (!ds.length) return null;
      return { ly: ds[0], approx: true, range: ds[ds.length - 1] / ds[0] > 1.3 ? [ds[0], ds[ds.length - 1]] : null };
    }
    return null;
  }

  window.NADistance = { of, fmtLy, lightLeft, galactic };
})();
