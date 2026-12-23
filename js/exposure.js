/**
 * Exposure model: how clean a picture gets with more hours, a darker sky or a brighter target.
 *
 * Signal to noise per pixel, the "CCD equation" (ESO, Sheffield notes in the Exposure page sources):
 *
 *   SNR = S·T / √( (S + B + D)·T + N·R² )
 *
 *   S  electrons per second from the target in one pixel
 *   B  electrons per second from the sky (light pollution, airglow) in one pixel
 *   D  dark current, R read noise, N number of frames, T total time in seconds
 *
 * Brightness of the target and of the sky both use the same scale: surface brightness,
 * magnitudes per square arcsecond (bigger number = fainter). The Bortle classes are turned
 * into sky brightness with Wikipedia's table (SQM values from the Dark Skies Awareness nomogram).
 *
 * The photon numbers are rough (one wide colour band, typical small-sensor efficiency); what the
 * page shows is how the picture changes, and the times match the site's own shoot plans.
 */
(function () {
  // Bortle class -> sky brightness, mag/arcsec² (middle of each range; Wikipedia "Bortle scale")
  const BORTLE = {
    1: { sqm: 21.85, name: "Excellent dark site" },
    2: { sqm: 21.65, name: "Truly dark site" },
    3: { sqm: 21.45, name: "Rural sky" },
    4: { sqm: 21.0, name: "Rural / suburban" },
    5: { sqm: 20.0, name: "Suburban sky" },
    6: { sqm: 18.9, name: "Bright suburban" },
    7: { sqm: 18.25, name: "Suburban / urban" },
    8: { sqm: 17.7, name: "City sky" },
    9: { sqm: 17.2, name: "Inner city" },
  };
  // The site's sky-darkness setting, as a Bortle class
  const FROM_SETTING = { dark: 2, village: 4, suburb: 5, city: 8 };

  /** The Bortle class whose typical brightness is closest to a measured one. */
  const nearestBortle = (sqm) => +Object.keys(BORTLE).reduce((a, b) => (Math.abs(BORTLE[b].sqm - sqm) < Math.abs(BORTLE[a].sqm - sqm) ? b : a));

  // Quality bands on per-pixel SNR
  const BANDS = [
    { min: 0, key: "noise", label: "Mostly noise" },
    { min: 4, key: "grainy", label: "Very grainy" },
    { min: 8, key: "good", label: "Good" },
    { min: 16, key: "clean", label: "Clean" },
    { min: 32, key: "excellent", label: "Excellent" },
  ];
  const band = (snr) => BANDS.slice().reverse().find((b) => snr >= b.min);

  // Photons per second per cm² from a magnitude-0 source across a wide colour band (~400–700 nm)
  const ZERO = 3.0e6;
  // A one-shot-colour camera: each pixel sees one third of the band; ~80% QE, ~90% optics
  const EFF = 0.24;

  /** Average surface brightness of a catalogue target (mag/arcsec²) from its magnitude and size. */
  function sbOf(t) {
    if (!t || t.mag == null || !t.size) return null;
    const area = (Math.PI / 4) * t.size[0] * t.size[1] * 3600; // arcsec²
    return t.mag + 2.5 * Math.log10(Math.max(1, area));
  }

  /** Electrons per second per pixel for a surface brightness `mag` (mag/arcsec²). */
  function rate(mag, scope) {
    const apCm = (scope.aperture || 50) / 10;
    const area = Math.PI * (apCm / 2) * (apCm / 2);
    const pixArc = (206.265 * (scope.pixel || 2.9)) / (scope.focal || 250); // arcsec per pixel
    return ZERO * Math.pow(10, -0.4 * mag) * area * pixArc * pixArc * EFF;
  }

  /**
   * Line emitters (emission nebulae, supernova remnants, planetaries) keep ~80% of their light
   * through a dual-band filter, the sky only ~15% (two narrow bands out of the whole spectrum).
   * Galaxies and clusters shine in all colours: the filter cuts them as much as the sky.
   */
  function filterGain(filter, lineEmitter) {
    if (filter !== "dual") return { s: 1, b: 1 };
    return lineEmitter ? { s: 0.8, b: 0.15 } : { s: 0.15, b: 0.15 };
  }

  /**
   * Per-pixel SNR after `hours` of `sub`-second frames.
   * p = { sb, sqm, hours, scope, sub, filter, lineEmitter }
   */
  function snr(p) {
    const g = filterGain(p.filter, p.lineEmitter);
    const S = rate(p.sb, p.scope) * g.s;
    const B = rate(p.sqm, p.scope) * g.b;
    const D = p.scope && p.scope.cooled ? 0.005 : 0.02; // e-/s: uncooled small sensor; a cooled one (Draco) about 4× less
    const R = 1.0; // read noise, e-
    const T = p.hours * 3600;
    const N = Math.max(1, Math.round(T / (p.sub || 10)));
    return (S * T) / Math.sqrt((S + B + D) * T + N * R * R);
  }

  /** Hours needed to reach a target SNR (null if not reachable within 200 h). */
  function hoursFor(target, p) {
    let lo = 0.01, hi = 200;
    if (snr(Object.assign({}, p, { hours: hi })) < target) return null;
    for (let i = 0; i < 50; i++) {
      const mid = Math.sqrt(lo * hi);
      if (snr(Object.assign({}, p, { hours: mid })) >= target) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  /** Numbers the picture simulation needs: signal and background noise in electrons over the whole time. */
  function budget(p) {
    const g = filterGain(p.filter, p.lineEmitter);
    const T = p.hours * 3600;
    const N = Math.max(1, Math.round(T / (p.sub || 10)));
    const S = rate(p.sb, p.scope) * g.s * T;
    const noiseFloor = (rate(p.sqm, p.scope) * g.b + (p.scope && p.scope.cooled ? 0.005 : 0.02)) * T + N; // sky + dark + read (R = 1)
    return { S, noiseFloor };
  }

  /*
   * Effective brightness of a catalogue target. Catalogue magnitudes of emission nebulae are
   * measured in white light over their faint outer size, so they make bright hydrogen clouds
   * (Heart, Lagoon) look hopelessly faint. Instead each target's difficulty level (A–F, the
   * site's shoot plans: js/shoot-plan.js) is turned into the surface brightness at which a
   * Seestar S50 under a suburban sky (Bortle 5) reaches a clean result in that level's
   * typical time. Other telescopes and skies then follow from the physics.
   */
  const LEVEL_HOURS = { A: 0.354, B: 0.707, C: 1.41, D: 2.83, E: 5.66, F: 10.6 }; // middle of each level's range
  const S50 = { aperture: 50, focal: 250, pixel: 2.9 };
  const LINE = { emission: true, snr: true, planetary: true };
  const calib = {};
  function levelSb(level, lineEmitter) {
    const k = level + (lineEmitter ? "L" : "B");
    if (calib[k]) return calib[k];
    let lo = 12, hi = 30;
    const want = LEVEL_HOURS[level] || LEVEL_HOURS.D;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const h = hoursFor(16, { sb: mid, sqm: BORTLE[5].sqm, scope: S50, sub: 10, filter: lineEmitter ? "dual" : "none", lineEmitter });
      if (h !== null && h < want) lo = mid;
      else hi = mid;
    }
    return (calib[k] = (lo + hi) / 2);
  }
  /** { sb, level, lineEmitter } for a catalogue target. */
  function targetSb(t) {
    const lineEmitter = !!LINE[t.type];
    const level = window.NAShoot && window.NAShoot.levelOf ? window.NAShoot.levelOf(t) : "D";
    return { sb: levelSb(level, lineEmitter), level, lineEmitter };
  }

  window.NAExposure = { targetSb, levelSb, LINE, LEVEL_HOURS, BORTLE, FROM_SETTING, nearestBortle, BANDS, band, sbOf, rate, snr, hoursFor, budget, filterGain };
})();
