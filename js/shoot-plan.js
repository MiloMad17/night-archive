/**
 * "How to shoot" settings for a smart telescope (Seestar first):
 * filter, framing, exposure, stacking time, mode, mount, conditions.
 * Every row = { key, label, value, why } so the detail view can show it
 * as a short list: the setting in bold, the reason in one line.
 */
(function () {
  const P = window.Planner;
  const U = window.NAUI;

  // Bright targets: short total time is enough, and some have cores that burn out
  const BRIGHT = { m42: 1, m8: 1, m17: 1, m16: 1, m20: 1, m45: 1, m27: 1, m57: 1, m31: 1, carina: 1, tarantula: 1, omegacen: 1, "47tuc": 1, m13: 1, doublecluster: 1, m44: 1, m35: 1, m11: 1, m3: 1, m92: 1, jewelbox: 1, ic2602: 1, ngc3532: 1, ngc6397: 1, ngc6752: 1, lmc: 1, smc: 1 };
  const BRIGHT_CORE = { m42: "the Trapezium core", m31: "the galaxy's core", carina: "the bright centre", tarantula: "the bright centre" };
  // Emission objects: they glow in Hα and OIII, exactly what a dual-band filter lets through
  const LINE_EMITTERS = { emission: true, snr: true, planetary: true };
  const SOLAR = { planet: true, moon: true };

  /* ---------- Per-object plan: frame length, total time, best nights ----------
   * Total time levels, for a Seestar S50 (50 mm, f/5, 2.9 µm pixels) under a
   * suburban sky, dual-band filter on for emission nebulae:
   *   A 15–30 min · B 30–60 min · C 1–2 h · D 2–4 h · E 4–8 h · F 8 h or more
   * Galaxies, planetary nebulae and clusters: by surface brightness (their
   * catalogue magnitudes are reliable). Emission/reflection nebulae and
   * remnants: by their known glow (catalogue magnitudes are often the star
   * cluster in front, e.g. the Cone Nebula's "3.9").
   */
  const LEVELS = { A: [0.25, 0.5], B: [0.5, 1], C: [1, 2], D: [2, 4], E: [4, 8], F: [8, 14] };
  const ORDER = "ABCDEF";
  const NEB_LEVEL = {
    m42: "C", m8: "C", m17: "C", m16: "C", m20: "C", carina: "C", tarantula: "C", hubblevariable: "C",
    rosette: "D", northamerica: "D", pelican: "D", ic1805: "D", ic1848: "D", california: "D", crescent: "D", bubble: "D",
    wizard: "D", pacman: "D", elephant: "D", m1: "D", seagull: "D", m78: "D", iris: "D", ngc7129: "D", ngc1491: "D",
    ngc1931: "D", cocoon: "D", tulip: "D", monkeyhead: "D", thorshelmet: "D", flamingstar: "D", tadpoles: "D",
    veileast: "D", veilwest: "D", m45: "D", runningman: "D",
    cave: "E", horsehead: "E", ngc1333: "E", ghostcas: "E", ngc7822: "E", conenebula: "E", ngc6914: "E",
    jellyfish: "E", bluehorsehead: "E", northerntrifid: "E", ngc6820: "E",
    witchhead: "F", rhooph: "F",
    // added 2027-01-01
    catspaw: "D", lobster: "D", spider: "E", fishhead: "D", ngc6559: "D", prawn: "D", ngc6188: "E", ngc3576: "D", runningchicken: "D", ngc2467: "D", ngc1788: "E", ngc2170: "E", coronaaustralis: "E", dolphin: "F", spaghetti: "F", lion: "E", lobsterclaw: "E", flyingbat: "F", barnardsloop: "F", angelfish: "F", shark: "F", boogeyman: "F", ghostnebula: "F", wolfscave: "F", sadr: "D", vela: "F", ngc3324: "D", ngc7538: "D", ngc1624: "D", sh2115: "E", lowers: "E",
  };
  const LEVEL_OVERRIDE = { m31: "D", lmc: "D", smc: "D" }; // the Magellanic Clouds are spread out, but their bars are bright; Andromeda: its bright core shows fast, the dust lanes need hours

  const sbOf = (t) => (t.mag == null ? null : t.mag + 2.5 * Math.log10((Math.PI / 4) * t.size[0] * t.size[1] * 3600)); // mag per arcsec²

  function levelOf(t) {
    if (t.members) {
      // a combined field takes as long as its faintest part
      const ls = t.members.map((id) => P.TARGETS.find((x) => x.id === id)).filter(Boolean).map(levelOf);
      return ls.sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a))[0] || "D";
    }
    if (LEVEL_OVERRIDE[t.id]) return LEVEL_OVERRIDE[t.id];
    const sb = sbOf(t);
    switch (t.type) {
      case "emission":
      case "reflection":
      case "snr":
        return NEB_LEVEL[t.id] || "D";
      case "galaxy":
        return sb === null ? "E" : sb < 21 ? "C" : sb < 22 ? "D" : sb < 23 ? "E" : "F";
      case "planetary":
        return sb === null ? "C" : sb < 18 ? "B" : sb < 20.5 ? "C" : sb < 22 ? "D" : "E";
      case "globular":
        return sb !== null && sb >= 20.5 ? "C" : "B";
      case "open":
        return sb !== null && sb >= 21 ? "B" : "A";
      default:
        return "C";
    }
  }

  /** How fast a telescope gathers light per pixel, relative to the Seestar S50 (1 = same). */
  function speedOf(scope) {
    const f = scope.focal / scope.aperture;
    const px = scope.pixel || 2.9;
    const v = Math.pow(px / 2.9, 2) * Math.pow(4.9 / f, 2);
    // within ±15% of a Seestar S50 counts as the same: real nights vary far more than that
    if (v > 0.85 && v < 1.18) return 1;
    return Math.max(0.25, Math.min(3, v));
  }

  function fmtTime(h) {
    if (h < 1) return Math.max(10, Math.round((h * 60) / 5) * 5) + " min";
    if (h < 4) return (Math.round(h * 2) / 2).toString().replace(".5", "½") + " h";
    return Math.round(h) + " h";
  }
  function fmtRange(lo, hi) {
    if (hi <= 1) return Math.max(10, Math.round((lo * 60) / 5) * 5) + "–" + Math.round((hi * 60) / 5) * 5 + " min";
    return fmtTime(lo).replace(" h", "") + "–" + fmtTime(hi);
  }

  /**
   * The plan for one target with your telescope:
   *   { level, lo, hi (hours, all panels), total ("3–6 h"), exp, expWhy, nights, moon, panels }
   */
  /**
   * How much longer (or shorter) than in a suburban sky a target needs, by how dark your sky is.
   * The times in LEVELS are for a suburban sky (roughly Bortle 5–6). Light pollution adds noise,
   * and noise only shrinks with time, so broadband targets (galaxies, clusters, reflection nebulae)
   * suffer most; the dual-band filter blocks most city light for emission nebulae.
   */
  // From the exposure model (js/exposure.js, the Exposure page): time to a clean result relative to
  // Bortle 5, for Bortle 8 (city), 4 (village) and 2 (dark site). Star clusters are mostly bright
  // stars, so the sky matters less for them than the model's average-brightness numbers suggest.
  const SKY_FACTOR = {
    city:    { broad: 6.4,  line: 3.7,  cluster: 2,   label: "a city sky" },
    suburb:  { broad: 1,    line: 1,    cluster: 1,   label: "a suburban sky" },
    village: { broad: 0.56, line: 0.78, cluster: 0.8, label: "a village sky" },
    dark:    { broad: 0.42, line: 0.72, cluster: 0.7, label: "a dark-site sky" },
  };
  function skyFactor(t) {
    const st = window.NAStore ? window.NAStore.get() : {};
    const f = SKY_FACTOR[st.skyDark] || SKY_FACTOR.suburb;
    const cluster = t.type === "open" || t.type === "globular";
    return { k: cluster ? f.cluster : LINE_EMITTERS[t.type] ? f.line : f.broad, label: f.label, key: st.skyDark || "suburb" };
  }

  function plan(t, scope, res, night, fov) {
    const level = levelOf(t);
    let panels = res && res.fit && res.fit.key === "mosaic" && fov ? mosaic(t.size, fov).panels : 1;
    // Draco: Astro Mosaic covers at most ~2×2 frames (1.8× each way); beyond that you shoot its brightest part
    if (scope.mosaicMax && panels > 1 && P.mosaicReach && !P.mosaicReach(t, scope).fits)
      panels = Math.min(panels, Math.pow(Math.ceil((scope.mosaicMax - 1) / 0.85) + 1, 2));
    const sky = skyFactor(t);
    const k = (panels / speedOf(scope)) * sky.k;
    const [lo0, hi0] = LEVELS[level];
    const lo = lo0 * k, hi = hi0 * k;
    const faint = "DEF".includes(level);
    const cluster = t.type === "open" || t.type === "globular";
    // frame length (smart telescopes; your own setup is handled in forOwnTelescope)
    let exp, expWhy;
    if (scope.derotate) [exp, expWhy] = derotatedExp(t, scope, level, cluster, sky);
    else if (BRIGHT_CORE[t.id]) {
      exp = "10 s";
      expWhy = "Longer frames burn out " + BRIGHT_CORE[t.id] + ".";
    } else if (cluster) {
      exp = "10 s";
      expWhy = "Short frames keep the stars small and coloured.";
    } else if (t.type === "planetary" && "AB".includes(level)) {
      exp = "10 s";
      expWhy = "Longer frames turn its centre white.";
    } else if (LINE_EMITTERS[t.type] && level !== "C") {
      // Dual-band filter on: the sky behind it is very dark, so each frame gathers little
      // light and the camera's own noise matters. Longer frames beat it.
      exp = (level === "D" ? "30 s" : "30–60 s") + " in EQ mode · 10 s in alt-az";
      expWhy = "With the filter, longer frames beat the camera's noise. If stars turn oval, go back to 20 s.";
    } else if (t.type === "galaxy" || "EF".includes(level) || (faint && !LINE_EMITTERS[t.type])) {
      // No filter: light pollution brightens each frame quickly, so beyond ~30 s there's little to gain
      exp = "20–30 s in EQ mode · 10 s in alt-az";
      expWhy = "Past 30 s you gain little: total time matters far more.";
    } else {
      exp = "10 s";
      expWhy = "Short frames keep stars sharp.";
    }
    // which nights
    const broadband = !LINE_EMITTERS[t.type];
    const moon = cluster
      ? { value: "Any night", why: "Bright enough to ignore the Moon." }
      : broadband
      ? { value: "Moonless nights", why: "Moonlight washes it out." }
      : { value: "Any night, with the filter", why: "Keep the Moon at least 60° away." };
    // nights like tonight: usable hours = time well placed, minus ~30 min to set up
    const usable = res && res.hoursUp ? Math.max(0, res.hoursUp - 0.5) : 0;
    const nights = usable >= 0.5 ? Math.max(1, Math.ceil(((lo + hi) / 2) / usable)) : null;
    return { level, lo, hi, total: fmtRange(lo, hi), exp, expWhy, moon, nights, panels, faint, speed: speedOf(scope), sky };
  }

  /**
   * Frame length for a smart telescope that guides and turns its sensor with the sky (DWARF Draco):
   * stars stay round in alt-az up to its maximum (300 s), so the limit is what the target and the
   * sky allow, not the mount.
   */
  function derotatedExp(t, scope, level, cluster, sky) {
    const dark = sky.key === "dark" || sky.key === "village";
    const sho = scope.filters === "sho" && (t.type === "emission" || t.type === "snr");
    if (BRIGHT_CORE[t.id]) return ["15 s", "Longer frames burn out " + BRIGHT_CORE[t.id] + "."];
    if (cluster) return ["10–20 s", "Short frames keep the stars small and coloured."];
    if (t.type === "planetary" && "AB".includes(level)) return ["10–20 s", "Longer frames turn its centre white."];
    if (LINE_EMITTERS[t.type] && level !== "C")
      return sho
        ? ["120–180 s", "Your " + scope.name + " guides and turns its sensor with the sky, so long frames stay sharp in alt-az. S II is faint: it gains most from long frames."]
        : ["60–120 s", "Your " + scope.name + " guides and turns its sensor with the sky, so long frames stay sharp in alt-az. Behind the filter they beat the camera's noise."];
    if (LINE_EMITTERS[t.type]) return ["30 s", "A bright nebula: longer frames burn out its brightest parts."];
    if (t.type === "galaxy" || "DEF".includes(level))
      return dark
        ? ["60–120 s", "Under a dark sky long frames pay off; it guides, so stars stay round."]
        : ["30–60 s", "Light pollution brightens each frame fast: past a minute you gain little. Total time matters far more."];
    return ["15–30 s", "A bright target: short frames keep stars and colours from burning out."];
  }

  /** Mosaic grid for the frame, trying both orientations. */
  function mosaic(size, fov) {
    const k = 0.85; // panels overlap by ~15%
    const land = { cols: Math.ceil(size[0] / (fov.w * k)), rows: Math.ceil(size[1] / (fov.h * k)) };
    const port = { cols: Math.ceil(size[1] / (fov.w * k)), rows: Math.ceil(size[0] / (fov.h * k)) };
    const n = (g) => g.cols * g.rows;
    const best = n(port) < n(land) ? Object.assign(port, { portrait: true }) : Object.assign(land, { portrait: false });
    best.panels = n(best);
    return best;
  }

  function moonNear(res, night) {
    return night.moonFraction > 0.5 && res.minMoonSep !== null && res.minMoonSep < 60;
  }

  function settings(res, sky) {
    const t = res.target;
    const night = sky.night;
    const fov = sky.fov;
    const scope = sky.scope;
    const rows = [];
    const faint = !BRIGHT[t.id];
    const lat = sky.settings.lat;

    /* 1. Mode */
    if (t.type === "sun") {
      rows.push(scope.solarFilter === "built-in"
        ? { key: "solarfilter", label: "Solar filter", value: "Built-in ND filter ON, before anything else", why: "Switch it on in the " + scope.app + " before it turns to the Sun. Never look at the Sun through optics." }
        : scope.solarFilter === "magnetic"
        ? { key: "solarfilter", label: "Solar filter", value: "Magnetic ND filter on, before anything else", why: "Attach the included filter over the lens first: this edition has no built-in one. Never look at the Sun through optics." }
        : { key: "solarfilter", label: "Solar filter", value: "ON, before anything else", why: "Without it the sensor burns in seconds. Never look at the Sun through optics." });
      rows.push({ key: "mode", label: "Mode", value: "Solar system → Sun", why: "The app finds and tracks the Sun once the filter is on. Record short video for sharp sunspots." });
    } else if (t.type === "moon") rows.push({ key: "mode", label: "Mode", value: "Solar system → Moon", why: "Short video clips; the sharpest frames are stacked. Exposure is set automatically." });
    else if (SOLAR[t.type]) rows.push({ key: "mode", label: "Mode", value: "Solar system → Planet", why: "Many short frames freeze the air's shimmer; the best ones are stacked." });
    else if (res.fit.key === "mosaic") {
      const g = mosaic(t.size, fov);
      rows.push({ key: "mode", label: "Mode", value: "Stargazing → Mosaic, " + g.cols + "×" + g.rows + (g.portrait ? " (portrait)" : ""),
        why: "Set " + g.cols + "×" + g.rows + " panels; the app stitches them." });
    } else rows.push({ key: "mode", label: "Mode", value: "Stargazing (deep sky)", why: "Long exposures stacked live, which is what faint objects need." });

    /* 2. Filter */
    const near = moonNear(res, night);
    if (SOLAR[t.type] || t.type === "sun") {
      rows.push({ key: "filter", label: "Dual-band filter", value: "OFF", why: "It would only remove colour." });
    } else if (LINE_EMITTERS[t.type]) {
      rows.push({
        key: "filter", label: "Dual-band filter", value: "ON",
        why: near ? "Keeps the nebula's light, blocks the bright Moon." : "Keeps the nebula's light, blocks light pollution.",
      });
    } else {
      rows.push({
        key: "filter", label: "Dual-band filter", value: "OFF",
        why: near ? "The filter would block it too. A darker night is better." : "It shines in all colours: the filter would block it.",
      });
    }

    /* 3. Framing */
    if (t.type === "planet") {
      // arcseconds per pixel = 206.265 × pixel (µm) / focal length; the Draco reads planets with its native 1.2 µm pixels
      const scale = (206.265 * (scope.pixelPlanet || scope.pixel || 2.9)) / scope.focal;
      const px = Math.max(1, Math.round(t.state.diam / scale));
      rows.push({
        key: "frame", label: "Framing", value: px <= 3 ? "A dot, about " + px + " pixel" + (px > 1 ? "s" : "") + " wide" : "Tiny: about " + px + " pixels wide",
        why: "Crop and enlarge: you'll see the disc and colour, not fine detail.",
      });
    } else if (res.fit.key === "mosaic") {
      const g = mosaic(t.size, fov);
      rows.push({
        key: "frame", label: "Framing", value: "Mosaic needed · " + g.cols + "×" + g.rows + " grid" + (g.portrait ? " (portrait)" : ""),
        why: "Each panel needs its own time: plan " + g.panels + "× longer.",
      });
    } else if (res.fit.key === "tight") {
      rows.push({ key: "frame", label: "Framing", value: "Fits, but only just", why: "If an edge is cut, try portrait or a 1×2 mosaic." });
    } else if (res.fit.key === "small") {
      rows.push({ key: "frame", label: "Framing", value: "Small in the frame", why: "Crop the final image." });
    } else {
      rows.push({ key: "frame", label: "Framing", value: "Fits in one frame", why: "" });
    }

    /* 4–5. Frame length and total time, worked out for this object and telescope */
    const pl = SOLAR[t.type] || t.type === "sun" ? null : plan(t, scope, res, night, fov);
    let totalMin;
    if (!pl) {
      rows.push({ key: "exp", label: "Exposure", value: "Automatic", why: "If the disc looks washed out, lower it in the app." });
      rows.push({ key: "total", label: "Total time", value: "1–3 min of video", why: "Longer blurs as it turns." });
      totalMin = 3;
    } else {
      rows.push({ key: "exp", label: "Exposure", value: pl.exp, why: pl.expWhy });
      rows.push({
        key: "total", label: "Total time", value: pl.total + (pl.panels > 1 ? " (" + pl.panels + " panels)" : ""),
        // one short line (2026-12-05: the long explanation was too much text)
        why: pl.nights ? "About " + pl.nights + " night" + (pl.nights > 1 ? "s" : "") + " like tonight; your progress adds up." : "Your progress adds up across nights.",
      });
      rows.push({ key: "moon", label: "Best nights", value: pl.moon.value, why: pl.moon.why });
      totalMin = ((pl.lo + pl.hi) / 2) * 60;
    }

    /* 6. Mount */
    if (!(SOLAR[t.type] || t.type === "sun")) {
      const long = totalMin >= 60;
      rows.push({
        key: "mount", label: "Mount",
        value: long ? "EQ mode, tilt " + Math.abs(lat).toFixed(1) + "°" : "Alt-az is fine",
        why: long ? "Tilt the head to your latitude, facing " + (lat >= 0 ? "north" : "south") + ", so the edges aren't cropped." : "A short session: rotation won't matter.",
      });
    }

    /* 7. When */
    if (t.solar) {
      rows.unshift(
        res.winFrom
          ? { key: "when", label: "When", value: U.fmtTime(res.winFrom) + " – " + U.fmtTime(res.winTo),
              why: t.type === "sun" ? "At least 20° up." : "At least " + res.minAlt + "° up and dark enough." }
          : { key: "when", label: "When", value: t.type === "sun" ? "Not today" : "Not tonight", why: res.reasonText + "." }
      );
    } else if (res.winStart >= 0)
      rows.unshift({ key: "when", label: "When", value: U.fmtTime(night.samples[res.winStart].t) + " – " + U.fmtTime(night.samples[res.winEnd].t), why: "Above 30°, clear of haze and buildings." });
    else rows.unshift({ key: "when", label: "When", value: "Not tonight", why: "It stays below 30°." });

    if (scope.smart === false) return forOwnTelescope(rows, t, scope);
    if (scope.derotate) return forDerotating(rows, t, scope, res, fov, totalMin);
    if (scope.brand && scope.brand !== "ZWO Seestar") return forOtherSmart(rows, t, scope);
    return rows;
  }

  /**
   * The rows above are written for a Seestar (smart telescope). For your own
   * telescope + camera the advice is different: longer frames on a tracking
   * mount, stacking afterwards, video for planets.
   */
  /** Other smart telescopes: same physics, but their own app and mount. */
  function forOtherSmart(rows, t, scope) {
    const solar = SOLAR[t.type] || t.type === "sun";
    return rows.map((r) => {
      if (r.key === "mode" && !solar) return Object.assign({}, r, { value: "Deep-sky mode in the app", why: "The " + scope.name + " stacks the frames live while it tracks the target." });
      if (r.key === "mode" && solar && t.type !== "sun") return Object.assign({}, r, { value: "Planet or Moon mode, if your model has one", why: "Short video or short frames; the sharpest are stacked." });
      if (r.key === "filter") return Object.assign({}, r, { label: "Light-pollution / dual-band filter", value: r.value === "ON" ? "ON, if your model has one" : r.value });
      if (r.key === "exp" && !solar) return Object.assign({}, r, { value: "The app's default", why: "Smart telescopes choose the exposure for their sensor. Raise the total time rather than the frame length." });
      if (r.key === "mount")
        return scope.eqMode
          ? Object.assign({}, r, { value: r.value.replace(/ ?tilt [\d.]+°/, "").trim() || r.value, why: "Your " + scope.name + " has an equatorial mode: on long sessions it avoids the frame rotating." })
          : Object.assign({}, r, { value: "Alt-az, as it comes", why: "The app removes the rotation of the sky, but over an hour or more the edges get cropped: leave some margin around the target." });
      if (r.key === "frame" && /Mosaic needed/.test(r.value) && !scope.mosaic)
        return Object.assign({}, r, { why: r.why + " Your model doesn't stitch panels itself: shoot them one by one and join them in Siril, or frame the brightest part." });
      return r;
    });
  }

  /**
   * DWARF Draco: its sensor turns with the sky and it guides, so alt-az never crops the frame;
   * its own filters (Astro, Hα+OIII, and on the SHO Edition S II+OIII) and Astro Mosaic.
   */
  function forDerotating(rows, t, scope, res, fov, totalMin) {
    const solar = SOLAR[t.type] || t.type === "sun";
    const sho = scope.filters === "sho";
    return rows.map((r) => {
      if (r.key === "mode" && !solar) {
        const reach = res.fit.key === "mosaic" && P.mosaicReach ? P.mosaicReach(t, scope) : null;
        if (reach && reach.fits) return Object.assign({}, r, { value: "Astro Mosaic", why: "Widens the frame up to " + scope.mosaicMax + "× each way and stitches it in the " + scope.app + "." });
        if (reach) return Object.assign({}, r, { value: "Deep sky, brightest part", why: "Too big even for Astro Mosaic (" + scope.mosaicMax + "× the frame each way)." });
        return Object.assign({}, r, { value: "Deep sky in the " + scope.app, why: "Autofocus, tracking, guiding and live stacking are automatic." });
      }
      if (r.key === "filter") {
        if (solar) return Object.assign({}, r, { label: "Filter", value: "Astro filter", why: "The dual-band filters would only remove colour." });
        if (!LINE_EMITTERS[t.type]) return Object.assign({}, r, { label: "Filter", value: "Astro filter", why: r.why.replace("The filter would block it too.", "A dual-band filter would block it too.").replace("the filter would block it", "a dual-band filter would block it") });
        if (sho && t.type !== "planetary")
          return Object.assign({}, r, { label: "Filter", value: "SHO: both dual-band filters", why: "The app shoots Hα+OIII and S II+OIII in turn and builds a Hubble-palette picture. For natural colours in less time, use Hα+OIII only." });
        return Object.assign({}, r, { label: "Filter", value: "Hα+OIII dual-band", why: r.why + (sho ? " Planetary nebulae show little S II." : "") });
      }
      if (r.key === "frame" && res.fit.key === "tight")
        return Object.assign({}, r, { why: "Rotate the frame in the app (the sensor turns with it) so the long side follows the object." });
      if (r.key === "mount")
        return Object.assign({}, r, { value: "Alt-az is fine", why: "It turns its sensor with the sky, so the frame doesn't rotate or get cropped, even over a whole night." + (totalMin >= 240 ? " EQ mode (the app guides you) adds stability on very long nights." : "") });
      return r;
    });
  }

  function forOwnTelescope(rows, t, scope) {
    const solar = SOLAR[t.type] || t.type === "sun";
    const untracked = Math.max(0.5, Math.round((500 / scope.focal) * 10) / 10); // the "500 rule", seconds
    const mount = scope.mount || "eq";
    return rows.map((r) => {
      if (r.key === "mode")
        return solar
          ? Object.assign({}, r, { value: "Video, then stack", why: "Record 1–3 min of video (SharpCap, FireCapture or the camera's video mode), then stack the sharpest frames (AutoStakkert)." })
          : Object.assign({}, r, { value: "Long-exposure sequence", why: "Many sub-frames with your camera app or an intervalometer, plus a few dark frames. Stack them in Siril." });
      if (r.key === "filter")
        return Object.assign({}, r, { label: "Light-pollution filter", value: r.value === "ON" ? "ON, if you have one" : r.value, why: r.why.replace("dual-band filter", "filter") });
      if (r.key === "exp" && !solar) {
        const core = BRIGHT_CORE[t.id] ? " Add a few 5 s frames so " + BRIGHT_CORE[t.id] + " doesn't burn out." : "";
        if (mount === "none") return Object.assign({}, r, { value: "About " + untracked + " s per frame", why: "Without tracking, longer frames turn stars into lines (the \"500 rule\"). Take hundreds of short frames and stack them." + core });
        if (mount === "altaz") return Object.assign({}, r, { value: "15–30 s per frame", why: "An alt-az mount tracks, but the frame slowly rotates: keep frames short and take many." + core });
        if (mount === "tracker") return Object.assign({}, r, { value: "60–120 s per frame", why: "A polar-aligned star tracker follows the sky; with a long lens, test a few frames first." + core });
        return Object.assign({}, r, { value: BRIGHT_CORE[t.id] ? "30–60 s, plus a few 5 s frames" : "60–180 s per frame", why: "On a polar-aligned equatorial mount. Guiding lets you go longer." + core });
      }
      if (r.key === "mount") {
        const M = { eq: ["Equatorial, polar-aligned", "Align it on the celestial pole (near Polaris in the north); guiding helps beyond a few minutes."],
          altaz: ["Alt-az GoTo", "Fine for short frames. For long sessions an equatorial wedge stops the frame rotating."],
          tracker: ["Star tracker, polar-aligned", "Balance the camera well; a heavy lens needs a counterweight."],
          none: ["Fixed tripod", "No tracking: short frames only. A star tracker is the cheapest big upgrade."] }[mount];
        return Object.assign({}, r, { value: M[0], why: M[1] });
      }
      return r;
    });
  }

  /** Warnings from the forecast (wx may be null) and the Moon. */
  function warnings(res, sky, wx) {
    const out = [];
    if (wx) {
      if (wx.humidity > 85 || wx.spread <= 2)
        out.push({ level: "warn", icon: "drop", text: "<strong>Dew heater on.</strong> " + (wx.spread <= 2 ? "Dew will form on the lens." : "Humidity " + wx.humidity + "%.") });
      if (wx.clouds >= 60) out.push({ level: "warn", icon: "cloudy", text: "<strong>Cloudy</strong> (" + wx.clouds + "%)." });
      if (wx.rain >= 40) out.push({ level: "warn", icon: "umbrella", text: "<strong>Rain possible</strong> (" + wx.rain + "%). Keep the telescope covered." });
      if (wx.wind >= 25) out.push({ level: "warn", icon: "wind", text: "<strong>Windy</strong> (" + wx.wind + " km/h). Shelter the telescope." });
      if (wx.tempMin <= 3) out.push({ level: "info", icon: "temp", text: "Down to " + wx.tempMin + "°C: batteries drain faster." });
    }
    if (moonNear(res, sky.night)) {
      const broad = !LINE_EMITTERS[res.target.type];
      out.push({
        level: broad ? "warn" : "info", icon: "moon",
        text: broad
          ? "<strong>Bright Moon</strong> " + Math.round(res.minMoonSep) + "° away: it washes this out."
          : "Bright Moon " + Math.round(res.minMoonSep) + "° away: the filter handles it.",
      });
    }
    return out;
  }

  window.NAShoot = { settings, warnings, mosaic, plan, levelOf, BRIGHT };
})();
