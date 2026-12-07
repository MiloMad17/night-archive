/**
 * Real photos of the Sun, Moon and planets (NASA / ESA / Wikimedia Commons),
 * centred and sized the same way. The Moon, Mercury and Venus get tonight's
 * real phase: the unlit part is shaded over the photo.
 *
 *   NASolarDraw.svg(target, cls) -> SVG string (100×100 viewBox)
 *   NASolarDraw.CREDITS[id]      -> { author, license, licenseUrl, source, title, mission }
 */
(function () {
  // Where the disc sits in each photo (pixels), measured from the files
  const PHOTO = {
    moon: { w: 800, h: 760, cx: 400, cy: 387, r: 332, phase: true },
    mercury: { w: 800, h: 800, cx: 395, cy: 400, r: 367, phase: true },
    venus: { w: 800, h: 800, cx: 412, cy: 400, r: 374, phase: true },
    mars: { w: 800, h: 800, cx: 402, cy: 399, r: 336 },
    jupiter: { w: 800, h: 800, cx: 403, cy: 399, r: 369 },
    saturn: { w: 800, h: 387, cx: 398, cy: 200, r: 338, wide: true }, // r = half the ring width
    uranus: { w: 800, h: 800, cx: 396, cy: 395, r: 320 },
    neptune: { w: 800, h: 800, cx: 390, cy: 398, r: 342 },
    sun: { w: 800, h: 800, cx: 398, cy: 401, r: 336 },
  };

  const CREDITS = {
    moon: { author: "Gregory H. Revera", license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0", source: "https://commons.wikimedia.org/wiki/File:FullMoon2010.jpg", title: "FullMoon2010.jpg", mission: "Photo from Earth" },
    mercury: { author: "NASA/JHU APL/Arizona State University/Carnegie Institution of Washington", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Mercury_in_true_color.jpg", title: "Mercury in true color.jpg", mission: "MESSENGER spacecraft" },
    venus: { author: "NASA/JPL-Caltech", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Venus_from_Mariner_10.jpg", title: "Venus from Mariner 10.jpg", mission: "Mariner 10 spacecraft" },
    mars: { author: "ESA & MPS for OSIRIS Team MPS/UPD/LAM/IAA/RSSD/INTA/UPM/DASP/IDA", license: "CC BY-SA 3.0 IGO", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/igo/", source: "https://commons.wikimedia.org/wiki/File:OSIRIS_Mars_true_color.jpg", title: "OSIRIS Mars true color.jpg", mission: "Rosetta spacecraft" },
    jupiter: { author: "NASA, ESA and A. Simon (Goddard Space Flight Center)", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Jupiter_and_its_shrunken_Great_Red_Spot.jpg", title: "Jupiter and its shrunken Great Red Spot.jpg", mission: "Hubble Space Telescope" },
    saturn: { author: "NASA/JPL/Space Science Institute", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Saturn_during_Equinox.jpg", title: "Saturn during Equinox.jpg", mission: "Cassini spacecraft" },
    uranus: { author: "NASA/JPL-Caltech", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Uranus2.jpg", title: "Uranus2.jpg", mission: "Voyager 2 spacecraft" },
    neptune: { author: "NASA/JPL/Voyager-ISS/Aster Cowart", license: "Public domain", licenseUrl: "", source: "https://commons.wikimedia.org/wiki/File:Neptune_-_Voyager_2_(29347980845)_flatten_crop.jpg", title: "Neptune - Voyager 2 (flatten crop).jpg", mission: "Voyager 2 spacecraft" },
    sun: { author: "Geoff Elston", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0", source: "https://commons.wikimedia.org/wiki/File:Sun_white.jpg", title: "Sun white.jpg", mission: "Photo from Earth through a white-light solar filter" },
  };

  // Faint background stars, fixed per body so they don't jump around
  function stars(seed) {
    let s = 0;
    for (let i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    let out = "";
    for (let i = 0; i < 18; i++) {
      const x = rnd() * 100, y = rnd() * 100;
      if (Math.hypot(x - 50, y - 50) < 40) continue;
      out += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (0.25 + rnd() * 0.45).toFixed(2) + '" fill="#fff" opacity="' + (0.2 + rnd() * 0.45).toFixed(2) + '"/>';
    }
    return out;
  }

  /** Lit part of a disc for a phase (0..1 lit), lit side right or left. */
  function phasePath(cx, cy, r, k, litRight) {
    const rx = (r * Math.abs(2 * k - 1)).toFixed(2);
    const gibbous = k > 0.5;
    const limb = litRight ? 1 : 0;
    const term = litRight ? (gibbous ? 1 : 0) : gibbous ? 0 : 1;
    return "M" + cx + " " + (cy - r) + " A" + r + " " + r + " 0 0 " + limb + " " + cx + " " + (cy + r) + " A" + rx + " " + r + " 0 0 " + term + " " + cx + " " + (cy - r) + "Z";
  }

  // Seen from the southern hemisphere the sky is upside down, so the lit side flips
  const south = () => {
    try {
      return window.NAStore.get().lat < 0;
    } catch (e) {
      return false;
    }
  };

  function svg(t, cls) {
    const p = PHOTO[t.id];
    if (!p) return "";
    const st = t.state || {};
    const R = p.wide ? 46 : 36; // disc radius in the 100×100 box (Saturn: ring half-width)
    const k = R / p.r;
    const img =
      '<image href="images/solar/' + t.id + '.jpg" x="' + (50 - p.cx * k).toFixed(2) + '" y="' + (50 - p.cy * k).toFixed(2) +
      '" width="' + (p.w * k).toFixed(2) + '" height="' + (p.h * k).toFixed(2) + '" preserveAspectRatio="none"/>';
    let shade = "";
    if (p.phase && st.illum != null && st.illum < 0.995) {
      // The unlit part is a "phase" of 1 − lit, on the other side
      const litRight = t.id === "moon" ? (st.waxing !== false) !== south() : !!st.eastOfSun !== south();
      shade = '<path d="' + phasePath(50, 50, R + 0.4, 1 - st.illum, !litRight) + '" fill="#030304" opacity="0.94"/>';
    }
    const glow = t.id === "sun"
      ? '<defs><radialGradient id="sg-sun"><stop offset="0.6" stop-color="#f2c36b" stop-opacity="0.28"/><stop offset="1" stop-color="#f2c36b" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#sg-sun)"/>'
      : "";
    return (
      '<svg class="solar-art ' + (cls || "") + '" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + t.name + " (photo" + (p.phase ? ", with tonight's phase" : "") + ')">' +
      '<rect width="100" height="100" fill="#000"/>' + stars(t.id) + glow + img + shade + "</svg>"
    );
  }

  window.NASolarDraw = { svg, CREDITS };
})();
