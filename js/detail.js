/**
 * Target detail view. Any element with data-target="<id>" opens it.
 * Three tabs so it never shows too much at once:
 *   Overview · Tonight · How to shoot
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const U = window.NAUI;
  if (!P || !S || !U) return;

  const CREDITS = window.NIGHT_ARCHIVE_PHOTO_CREDITS || {};
  // Descriptions (data/target-info.js, 117 KB) load only when a detail opens the first time
  let infoLoading = null;
  function loadInfo() {
    if (window.NIGHT_ARCHIVE_TARGET_INFO) return Promise.resolve();
    if (!infoLoading) {
      infoLoading = new Promise((resolve) => {
        const el = document.createElement("script");
        el.src = "data/target-info.js"; // pages inside folders use <base>, so this is always from the site root
        el.onload = el.onerror = resolve;
        document.head.appendChild(el);
      });
    }
    return infoLoading;
  }
  const esc = U.esc;
  const pad = (n) => String(n).padStart(2, "0");

  const fmtRA = (h) => Math.floor(h) + "h " + ((h - Math.floor(h)) * 60).toFixed(1) + "m";
  const fmtDec = (d) => (d < 0 ? "−" : "+") + Math.floor(Math.abs(d)) + "° " + Math.round((Math.abs(d) % 1) * 60) + "′";

  /* ---------- Tab contents ---------- */

  /** Best time of year: 12 bars (hours well placed each month) + peak date + dark nights. */
  function yearBlock(t) {
    const Y = window.NAYear;
    if (!Y) return "";
    const st = S.get();
    const p = Y.profile(t, st.lat, st.lon);
    const top = Math.max(1, p.top);
    const fmtD = (d) => d.toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { day: "numeric", month: "short" });
    const bars = p.months
      .map((m, i) =>
        // a static picture: no hover colour, no tooltip (2026-12-06); the hours are in the aria-label
        '<div class="yr-col' + (p.best.includes(i) ? " is-best" : "") + '">' +
        '<span class="yr-bar" style="height:' + Math.round((m.hours / top) * 100) + '%"></span><span class="yr-label">' + m.label.slice(0, 1) + "</span></div>"
      )
      .join("");
    const summary = p.best.length
      ? "Best: <strong>" + esc(Y.range(p)) + "</strong>, up to " + U.fmtHours(p.top) + " a night. Highest at midnight around <strong>" + fmtD(p.peak) + "</strong>."
      : "It never gets well placed from here. Try a location further " + (t.dec > 0 ? "north" : "south") + ".";
    const moons = p.newMoons.length ? '<p class="d-muted">Darkest nights in those months (new Moon): ' + p.newMoons.slice(0, 4).map(fmtD).join(" · ") + ".</p>" : "";
    return (
      '<h4 class="d-sub">Best time of year</h4>' +
      '<div class="yr" role="img" aria-label="' + esc("Hours well placed each month: " + p.months.map((m) => m.label + " " + (m.hours ? U.fmtHours(m.hours) : "none")).join(", ")) + '">' + bars + "</div>" +
      '<p class="d-year-text">' + summary + "</p>" + moons
    );
  }

  /** A combined field: what's in it, and whether it fits one frame. */
  function membersBlock(t) {
    const sky = S.sky();
    const ms = t.members.map((id) => P.TARGETS.find((x) => x.id === id)).filter(Boolean);
    const fits = t.size[0] <= sky.fov.w && t.size[1] <= sky.fov.h;
    return (
      '<p class="d-text">' + esc(ms.map((m) => m.name).join(" and ").replace(/ and (?=[^,]* and )/g, ", ")) +
      " sit close together in the sky, so you can shoot them as one field: about " + U.fmtAngle(t.size[0]) + " × " + U.fmtAngle(t.size[1]) + ". " +
      (fits ? "That fits in one frame of your " + esc(sky.scope.name) + "." : "That's bigger than one frame of your " + esc(sky.scope.name) + " (" + U.fmtAngle(sky.fov.w) + " × " + U.fmtAngle(sky.fov.h) + "), so it needs a mosaic; see How to shoot.") +
      "</p>" +
      '<h4 class="d-sub">In this field</h4><ul class="d-members">' +
      ms.map((m) => '<li><button type="button" class="d-member" data-member="' + m.id + '">' + U.photo(m, "", "64px") + "<span><strong>" + esc(m.name) + "</strong><em>" + esc(P.TYPE_LABELS[m.type]) + " · " + esc(m.code) + "</em></span></button></li>").join("") +
      "</ul>"
    );
  }

  /** Who made the picture: the photographer, or the sky survey for an object from the whole catalogue. */
  const creditOf = (t) => (t.extra ? U.surveyCredit(t) : CREDITS[t.id]);

  /** An object from the whole catalogue: one sentence from its facts. */
  function extraText(t) {
    const an = { emission: "an emission nebula", reflection: "a reflection nebula", snr: "a supernova remnant", planetary: "a planetary nebula", galaxy: "a galaxy", open: "an open star cluster", globular: "a globular star cluster" }[t.type];
    return '<p class="d-extra">' + esc(t.name) + " is " + an + (t.con ? " in the constellation " + esc(t.con) : "") + ". The picture comes from a sky survey: it shows where it is, not what your telescope will get.</p>";
  }

  function overview(t) {
    const info = (window.NIGHT_ARCHIVE_TARGET_INFO || {})[t.id];
    const c = creditOf(t);
    return (
      (t.members ? membersBlock(t) : "") +
      (t.extra ? extraText(t) : info && info.extract ? '<p class="d-text">' + esc(info.extract) + "</p>" : "") +
      yearBlock(t) +
      '<dl class="d-facts">' +
      "<div><dt>Type</dt><dd>" + esc(P.TYPE_LABELS[t.type]) + "</dd></div>" +
      "<div><dt>Apparent size</dt><dd>" + (t.size[0] ? U.fmtAngle(t.size[0]) + " × " + U.fmtAngle(t.size[1]) : "Not known") + "</dd></div>" +
      "<div><dt>Right ascension</dt><dd>" + fmtRA(t.ra) + "</dd></div>" +
      "<div><dt>Declination</dt><dd>" + fmtDec(t.dec) + "</dd></div>" +
      (t.mag != null ? "<div><dt>Brightness</dt><dd>" + (t.magEst ? "about " : "") + "mag " + t.mag.toFixed(1) + (t.mag <= 6 ? " · visible to the eye" : t.mag <= 9 ? " · binoculars" : " · telescope only") + "</dd></div>" : "") +
      "</dl>" +
      '<p class="d-links">' +
      (info && info.wiki ? '<a href="' + esc(info.wiki) + '" target="_blank" rel="noopener">Read more on Wikipedia</a>' : "") +
      (c ? '<a href="' + esc(c.source) + '" target="_blank" rel="noopener">' + (t.extra ? "Sky survey: " : "Photo: ") + esc(c.author) + (c.license ? " · " + esc(c.license) : "") + "</a>" : "") +
      "</p>"
    );
  }

  function chart(res, night, opt) {
    opt = opt || {};
    const step = 6;
    const samples = opt.samples || night.samples;
    const first = opt.first != null ? opt.first : night.first;
    const last = opt.last != null ? opt.last : night.last;
    const limit = opt.limit || 30;
    const i0 = opt.i0 != null ? opt.i0 : Math.max(0, first - step);
    const i1 = opt.i1 != null ? opt.i1 : Math.min(samples.length - 1, last + step);
    const W = 560, H = 150;
    const x = (i) => ((i - i0) / (i1 - i0)) * W;
    const y = (a) => H - (Math.max(0, Math.min(90, a)) / 90) * H;
    let line = "", moon = "", area = "M" + x(i0) + "," + H;
    let hzPath = "";
    if (res.hz && !opt.samples) {
      hzPath = "M" + x(i0) + "," + H;
      for (let i = i0; i <= i1; i++) hzPath += "L" + x(i).toFixed(1) + "," + y(res.hz[i]).toFixed(1);
      hzPath += "L" + x(i1) + "," + H + "Z";
    }
    for (let i = i0; i <= i1; i++) {
      const X = x(i).toFixed(1);
      line += (i === i0 ? "M" : "L") + X + "," + y(res.alts[i]).toFixed(1);
      area += "L" + X + "," + y(res.alts[i]).toFixed(1);
      if (!opt.noMoon) moon += (i === i0 ? "M" : "L") + X + "," + y(samples[i].moonAlt).toFixed(1);
    }
    area += "L" + x(i1) + "," + H + "Z";
    let ticks = "";
    for (let i = i0; i <= i1; i++) {
      const c = window.NAClock.parts(samples[i].t);
      if (c.min === 0 && c.h % 2 === 0)
        ticks += '<text x="' + x(i) + '" y="' + (H + 18) + '" class="c-tick">' + pad(c.h) + ":00</text>";
    }
    const now = Date.now();
    const t0 = samples[i0].t.getTime();
    const t1 = samples[i1].t.getTime();
    const nowMark = now > t0 && now < t1
      ? '<line x1="' + ((now - t0) / (t1 - t0)) * W + '" x2="' + ((now - t0) / (t1 - t0)) * W + '" y1="0" y2="' + H + '" class="c-now"/>'
      : "";
    const best = res.maxIdx >= 0 ? '<circle cx="' + x(res.maxIdx) + '" cy="' + y(res.alts[res.maxIdx]) + '" r="4.5" class="c-best"/>' : "";
    return (
      '<svg class="d-chart" viewBox="0 -8 ' + W + " " + (H + 30) + '" role="img" aria-label="Height above the horizon through the night">' +
      (first >= 0 ? '<rect x="' + x(first) + '" y="0" width="' + (x(last) - x(first)) + '" height="' + H + '" class="' + (opt.dayShade ? "c-day" : "c-dark") + '"/>' : "") +
      '<line x1="0" x2="' + W + '" y1="' + y(limit) + '" y2="' + y(limit) + '" class="c-30"/>' +
      '<text x="4" y="' + (y(limit) - 5) + '" class="c-axis">' + limit + "°</text>" +
      (opt.noMoon ? "" : '<path d="' + moon + '" class="c-moon"/>') + '<path d="' + area + '" class="c-area"/><path d="' + line + '" class="c-line"/>' +
      (hzPath ? '<path d="' + hzPath + '" class="c-hz"/>' : "") +
      best + nowMark +
      '<line x1="0" x2="' + W + '" y1="' + H + '" y2="' + H + '" class="c-horizon"/>' + ticks +
      "</svg>" +
      '<p class="d-legend"><span class="lg lg-line"></span>Height of ' + esc(res.target.name) +
      (opt.noMoon ? "" : '<span class="lg lg-moon"></span>Moon') + (hzPath ? '<span class="lg lg-hz"></span>Your horizon' : "") + '<span class="lg lg-dark"></span>' + (opt.dayShade ? "Daylight" : "Dark sky") + "</p>"
    );
  }

  function tonight(res, sky) {
    const night = sky.night;
    const n = (i) => U.fmtTime(night.samples[i].t);
    const moon =
      res.minMoonSep === null ? "Below the horizon" : Math.round(res.minMoonSep) + "° away";
    return (
      '<div class="d-stats">' +
      '<div class="d-stat"><span>Best moment</span><strong>' + (res.maxIdx >= 0 ? n(res.maxIdx) : "—") + "</strong></div>" +
      '<div class="d-stat"><span>Highest point</span><strong>' + Math.max(0, Math.round(res.maxAlt)) + "°</strong></div>" +
      '<div class="d-stat"><span>Well placed</span><strong>' + (res.winStart >= 0 ? n(res.winStart) + "–" + n(res.winEnd) : "Not tonight") + "</strong></div>" +
      '<div class="d-stat"><span>Moon</span><strong>' + moon + "</strong><em>" + Math.round(night.moonFraction * 100) + "% lit</em></div>" +
      "</div>" +
      chart(res, night)
    );
  }

  function tips(res, sky) {
    const t = res.target;
    const night = sky.night;
    const out = [];
    const friendly = P.FILTER_FRIENDLY[t.type];
    if (res.winStart >= 0)
      out.push("Start after <strong>" + U.fmtTime(night.samples[res.winStart].t) + "</strong>, finish before <strong>" + U.fmtTime(night.samples[res.winEnd].t) + "</strong>.");
    else out.push("It stays below 30° tonight. Pick another night, or observe from further " + (t.dec > 0 ? "north" : "south") + ".");
    out.push(friendly
      ? "Light-pollution filter <strong>on</strong>: it keeps the nebula's glow and blocks moonlight."
      : "Light-pollution filter <strong>off</strong>: this target shines in all colours, and the filter would dim it.");
    const time = { emission: "2–4 h", snr: "3 h or more", planetary: "1–2 h", galaxy: "2–3 h, ideally without Moon", reflection: "3 h or more, under a dark sky", open: "20–40 min", globular: "30–60 min" }[t.type];
    out.push("Total exposure: <strong>" + time + "</strong>.");
    if (!friendly && res.moonPenalty > 0.3) out.push("The Moon is bright tonight. This one will look better on a darker night.");
    return '<ul class="d-tips">' + out.map((s) => "<li>" + s + "</li>").join("") + "</ul>";
  }

  function shoot(res, sky, portrait) {
    const t = res.target;
    const fit = res.fit;
    return (
      '<div class="d-frame">' +
      '<div class="d-frame-figure">' + U.framing(t, sky.fov, portrait) +
      '<div class="seg" role="group" aria-label="Frame orientation">' +
      '<button type="button" data-orient="landscape" aria-pressed="' + !portrait + '">Landscape</button>' +
      '<button type="button" data-orient="portrait" aria-pressed="' + portrait + '">Portrait</button>' +
      "</div></div>" +
      '<div class="d-frame-text">' +
      '<p class="d-fit d-fit-' + fit.key + '">' + fit.label + "</p>" +
      '<p class="d-muted">' +
      (fit.key === "mosaic" ? mosaicTip(t, sky.scope, fit) :
        !t.size[0] ? "The catalogue doesn't say how big it is." :
        fit.key === "small" ? "It fills a small part of the frame. Plan to crop the final image." :
        fit.key === "tight" ? "It only just fits. Centre it carefully." : "It sits nicely inside one frame.") +
      "</p>" +
      '<p class="d-legend"><span class="lg lg-frame"></span>' + esc(sky.scope.name) + " frame · " + U.fmtAngle(sky.fov.w) + " × " + U.fmtAngle(sky.fov.h) +
      '<span class="lg lg-target"></span>' + esc(t.name) + "</p>" +
      "</div></div>" +
      (t.solar ? "" : realSkyBlock(t, res, sky)) +
      (t.id === "sun" ? sunWarning() : "") +
      setup(res, sky) +
      (t.solar ? solarTips(res, sky) : "")
    );
  }


  /** What to do when it's bigger than one frame, in the words of your telescope's app. */
  function mosaicTip(t, scope, fit) {
    if (scope.smart === false) return "Shoot it as a mosaic of overlapping frames, " + fit.detail + ". Or frame the brightest part.";
    const reach = P.mosaicReach && P.mosaicReach(t, scope);
    if (reach)
      return reach.fits
        ? "Use " + reach.name + " in the " + scope.app + ": it widens the frame up to " + scope.mosaicMax + "× each way. Or frame the brightest part."
        : "Even " + reach.name + " (" + scope.mosaicMax + "× the frame each way) can't cover all of it: frame the brightest part.";
    if (scope.brand === "ZWO Seestar") return "Use the Seestar's Mosaic mode, " + fit.detail + ". Or frame the brightest part.";
    return (scope.mosaic ? "Use your telescope's mosaic mode, " : "Shoot it as a mosaic of overlapping frames, ") + fit.detail + ". Or frame the brightest part.";
  }

  /* ---------- Real sky: the frame on a real survey (Aladin Lite, CDS Strasbourg) ---------- */

  const ALADIN_JS = "https://aladin.cds.unistra.fr/AladinLite/api/v3/latest/aladin.js";
  let aladinReady = null;
  function loadAladin() {
    if (!aladinReady) {
      aladinReady = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = ALADIN_JS;
        el.charset = "utf-8";
        el.onload = () => window.A.init.then(resolve, reject);
        el.onerror = () => {
          aladinReady = null;
          reject(new Error("offline"));
        };
        document.head.appendChild(el);
      });
    }
    return aladinReady;
  }

  /*
   * Which sky survey to show (2026-12-06: DSS2 looked soft and has orange plate scratches).
   * Pan-STARRS is sharp with natural colours (i, r, g bands), but it covers only the sky north
   * of −30° and its processing removes faint, wide nebulosity: big nebulae keep DSS2.
   */
  const WIDE_NEBULA = { emission: true, reflection: true, snr: true, dark: true };
  function surveyFor(t) {
    const types = [t.type].concat((t.members || []).map((id) => (P.TARGETS.find((x) => x.id === id) || {}).type));
    const span = Math.max(4, ((t.size && t.size[0]) || 0) / 60 * 1.6);
    return t.dec - span / 2 > -29.5 && !types.some((k) => WIDE_NEBULA[k])
      ? { id: "CDS/P/PanSTARRS/DR1/color-i-r-g", name: "Pan-STARRS colour survey" }
      : { id: "P/DSS2/color", name: "DSS2 colour survey" };
  }

  function realSkyBlock(t, res, sky) {
    if (!realSky) {
      return '<div class="d-real"><button type="button" class="btn btn-ghost btn-sm" data-real-sky>Show the frame on the real sky</button></div>';
    }
    const ang = angleNow(t, res, sky);
    const smart = sky.scope.smart !== false;
    const best = res && res.maxIdx >= 0 ? U.fmtTime(sky.night.samples[res.maxIdx].t) : "";
    return (
      '<div class="d-real is-on">' +
      '<div class="d-aladin" id="d-aladin" aria-label="Real sky survey around ' + esc(t.name) + ' with your frame"><p class="d-muted">Loading the sky survey…</p></div>' +
      '<div class="d-real-tools"><label class="d-rot"><span>Frame angle</span><input type="range" min="0" max="179" step="1" value="' + ang + '" data-frame-angle aria-label="Frame angle in degrees" /><output>' + ang + "°</output></label>" +
      (frameAngle !== null && smart ? '<button type="button" class="link-btn" data-frame-auto>' + (sky.scope.derotate ? "North up" : "As the telescope holds it") + "</button>" : "") +
      '<button type="button" class="link-btn" data-real-sky>Hide</button></div>' +
      '<p class="d-legend">' +
      (smart && sky.scope.derotate
        ? "Your " + esc(P.scopeShort(sky.scope)) + " turns its sensor with the sky, so the frame keeps the angle you choose all night. Set it here, then rotate the frame the same way in the " + esc(sky.scope.app) + ". "
        : smart && frameAngle === null
        ? "Turned the way your " + esc(P.scopeShort(sky.scope)) + " holds it" + (best ? " at " + best : "") + ": in alt-az mode the tall side points up to the sky, so the frame slowly turns during the night. In EQ mode it stays north-up. "
        : "") +
      surveyFor(t).name + ", north up, east left. Sky images: CDS Strasbourg.</p>" +
      "</div>"
    );
  }

  /**
   * Smart telescopes (Seestar and the like) save tall pictures: the camera sits in portrait,
   * so that is the default until you pick Landscape yourself.
   */
  const isPortrait = (sky) => (portrait === null ? sky.scope.smart !== false && !sky.scope.derotate : portrait);

  /**
   * On an alt-az mount (how a Seestar normally runs) the frame stays upright to the horizon:
   * its long side points up toward the zenith. Seen on a north-up sky map that means it's turned
   * by the parallactic angle, which changes through the night. Worked out for the best moment.
   */
  function autoAngle(t, res, sky) {
    if (sky.scope.smart === false || sky.scope.derotate) return 0; // the Draco holds whatever angle you set: north up to start
    const n = sky.night.samples;
    const when = res && res.maxIdx >= 0 ? n[res.maxIdx].t : new Date();
    const st = S.get();
    const rad = Math.PI / 180;
    const H = (window.Astro.localSiderealTime(when, st.lon) - t.ra * 15) * rad;
    const lat = st.lat * rad, dec = t.dec * rad;
    const q = Math.atan2(Math.sin(H), Math.tan(lat) * Math.cos(dec) - Math.sin(dec) * Math.cos(H)) / rad;
    return Math.round(((q % 180) + 180) % 180);
  }
  const angleNow = (t, res, sky) => (frameAngle === null ? autoAngle(t, res, sky) : frameAngle);

  /** Corners of a w × h (degrees) frame turned by `angle` (position angle: from north through east), small-field approximation. */
  function frameCorners(ra, dec, w, h, angle) {
    const a = (angle * Math.PI) / 180;
    const cosD = Math.cos((dec * Math.PI) / 180);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const x = (sx * w) / 2, y = (sy * h) / 2; // x east, y north
      const e = x * Math.cos(a) + y * Math.sin(a);
      const n = -x * Math.sin(a) + y * Math.cos(a);
      return [ra + e / cosD, dec + n];
    });
  }

  let aladin = null, frameLayer = null;
  async function mountAladin(t, sky) {
    const host = document.getElementById("d-aladin");
    if (!host) return;
    try {
      await loadAladin();
    } catch (e) {
      host.innerHTML = '<p class="d-muted">The sky survey needs an internet connection.</p>';
      return;
    }
    if (!document.getElementById("d-aladin")) return; // closed meanwhile
    host.innerHTML = "";
    const ra = t.ra * 15, dec = t.dec;
    const fw = (isPortrait(sky) ? sky.fov.h : sky.fov.w) / 60, fh = (isPortrait(sky) ? sky.fov.w : sky.fov.h) / 60;
    const span = Math.max(fw, fh, t.size[0] / 60) * 1.6;
    aladin = window.A.aladin("#d-aladin", {
      survey: surveyFor(t).id, fov: span, projection: "TAN",
      showReticle: false, showZoomControl: true, showFullscreenControl: false, showLayersControl: false,
      showGotoControl: false, showFrame: false, showCooGrid: false, showProjectionControl: false, showSimbadPointerControl: false,
      showCooLocation: false, showFov: false, showShareControl: false, showContextMenu: false, showStatusBar: false, showSettingsControl: false,
    });
    aladin.gotoRaDec(ra, dec);
    aladin.setFoV(span);
    // Aladin resets the zoom once its view has measured itself: set it again when that settles
    const me = aladin;
    [400, 1200].forEach((ms) => setTimeout(() => { if (aladin === me) me.setFoV(span); }, ms));
    host._aladin = aladin; // for debugging in the console
    frameLayer = window.A.graphicOverlay({ color: "#ffffff", lineWidth: 2 });
    aladin.addOverlay(frameLayer);
    drawFrame(t, sky);
  }
  function drawFrame(t, sky) {
    if (!aladin || !frameLayer) return;
    frameLayer.removeAll();
    const ra = t.ra * 15, dec = t.dec;
    const fw = (isPortrait(sky) ? sky.fov.h : sky.fov.w) / 60, fh = (isPortrait(sky) ? sky.fov.w : sky.fov.h) / 60;
    const fit = window.NAShoot && t.size && (t.size[0] / 60 > fw || t.size[1] / 60 > fh) ? window.NAShoot.mosaic(t.size, sky.fov) : null;
    const cols = fit && fit.cols > 1 ? fit.cols : 1, rows = fit && fit.rows > 1 ? fit.rows : 1;
    // one frame, or the mosaic grid of overlapping panels
    const k = 0.85;
    const W = fw * (1 + (cols - 1) * k), H = fh * (1 + (rows - 1) * k);
    const ang = angleNow(t, sky.byId[t.id], sky);
    frameLayer.add(window.A.polygon(frameCorners(ra, dec, W, H, ang)));
    if (cols * rows > 1) {
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) {
          const ox = (c - (cols - 1) / 2) * fw * k, oy = (r - (rows - 1) / 2) * fh * k;
          const a = (ang * Math.PI) / 180;
          const e = ox * Math.cos(a) + oy * Math.sin(a), n = -ox * Math.sin(a) + oy * Math.cos(a);
          frameLayer.add(window.A.polygon(frameCorners(ra + e / Math.cos((dec * Math.PI) / 180), dec + n, fw, fh, ang), { color: "rgba(255,255,255,0.5)", lineWidth: 1 }));
        }
    }
  }

  /** Telescope settings list + live weather warnings. */
  function setup(res, sky) {
    const SH = window.NAShoot;
    if (!SH) return '<h4 class="d-sub">Tips</h4>' + tips(res, sky);
    // The frame picture above already shows the fit, and every smart-telescope user knows its
    // deep-sky mode: those rows only added text (2026-12-05). Your own telescope keeps its mode row.
    const rows = SH.settings(res, sky).filter((r) => r.key !== "frame" && (r.key !== "mode" || sky.scope.smart === false));
    return (
      '<h4 class="d-sub">' + esc(sky.scope.name) + " settings</h4>" +
      '<dl class="d-setup">' +
      rows
        .map(
          (r) =>
            '<div class="d-setup-row d-setup-' + r.key + (r.value === "ON" ? " is-on" : r.value === "OFF" ? " is-off" : "") + '">' +
            "<dt>" + esc(r.label) + "</dt><dd><strong>" + esc(r.value).split(" · ").map((x) => '<span class="nw">' + x + "</span>").join(" · ") + "</strong>" + (r.why ? "<span>" + esc(r.why) + "</span>" : "") + "</dd></div>"
        )
        .join("") +
      "</dl>" +
      '<h4 class="d-sub">Conditions</h4>' +
      '<div class="d-warnings" data-warnings>' + warningList(SH.warnings(res, sky, null), true) + "</div>" +
      (sky.scope.smart !== false ? '<p class="d-guide-link"><a href="observatory.html#guide">New to smart telescopes? Beginner\'s guide</a></p>' : "")
    );
  }

  function warningList(list, loading) {
    const I = window.NAWxIcon;
    const icon = (name) => (name === "moon" ? U.moonIcon(S.sky().night.moonFraction, S.sky().night.moonWaxing, 16) : I ? I.svg(name, 18) : "");
    const items = list.map((w) => '<li class="d-warn d-warn-' + w.level + '">' + icon(w.icon) + "<span>" + w.text + "</span></li>");
    if (loading) items.push('<li class="d-warn d-warn-loading"><span class="wx-spinner"></span><span>Checking the forecast…</span></li>');
    else if (!list.length) items.push('<li class="d-warn d-warn-ok">' + (I ? I.svg("clear", 18) : "") + "<span>No weather problems expected for this window.</span></li>");
    return '<ul class="d-warn-list">' + items.join("") + "</ul>";
  }

  /** Fetch the forecast for the target's window and fill in the warnings. */
  let wxToken = 0;
  function loadWarnings(res, sky) {
    const box = modal.querySelector("[data-warnings]");
    if (!box || !window.NAShoot) return;
    const SH = window.NAShoot;
    const W = window.NAWeather;
    const token = ++wxToken;
    const night = sky.night;
    const base = SH.warnings(res, sky, null);
    if (!W || !W.conditions) return (box.innerHTML = warningList(base, false));
    const a = res.winFrom || night.samples[res.winStart >= 0 ? res.winStart : Math.max(0, night.first)].t;
    const b = res.winTo || night.samples[res.winEnd >= 0 ? res.winEnd : Math.max(0, night.last)].t;
    W.conditions(sky.settings.lat, sky.settings.lon, a, b)
      .then((wx) => {
        if (token !== wxToken || !modal.contains(box)) return;
        box.innerHTML = warningList(SH.warnings(res, sky, wx), false) +
          (wx ? "" : '<p class="d-note">No forecast for this night yet; only the Moon is checked.</p>');
      })
      .catch(() => {
        if (token !== wxToken || !modal.contains(box)) return;
        box.innerHTML = warningList(base, false) + '<p class="d-note">Couldn\'t load the weather forecast right now.</p>';
      });
  }

  /* ---------- Sun, Moon and planets (solar.js) ---------- */

  const fmtNum = (n, d) => n.toLocaleString("en-GB", { maximumFractionDigits: d || 0 });
  const magTxt = (m) => (m < 0 ? "−" : "") + Math.abs(m).toFixed(1);

  function moonPhaseName(st) {
    const k = st.illum;
    if (k < 0.04) return "New Moon";
    if (k > 0.96) return "Full Moon";
    if (Math.abs(k - 0.5) < 0.06) return st.waxing ? "First quarter" : "Last quarter";
    return (st.waxing ? "Waxing " : "Waning ") + (k < 0.5 ? "crescent" : "gibbous");
  }

  function skySide(st, sky) {
    const south = sky.settings.lat < 0;
    if (st.elong < 12) return "Lost in the Sun's glare";
    if (st.elong > 165) return "Opposite the Sun: up all night";
    return (st.eastOfSun ? "Evening sky, " + (south ? "south-" : "") + "west after sunset" : "Morning sky, east before sunrise") + " · " + Math.round(st.elong) + "° from the Sun";
  }

  function solarOverview(t, res, sky) {
    const st = t.state;
    const b = t.body;
    const facts = [];
    if (t.id === "moon") {
      facts.push(["Phase", moonPhaseName(st) + ", " + Math.round(st.illum * 100) + "% lit"]);
      facts.push(["Apparent size", U.fmtAngle(st.diam / 60)]);
      facts.push(["Distance", fmtNum(Math.round(st.dist / 1000) * 1000) + " km"]);
      facts.push(["Brightness", "mag " + magTxt(st.mag)]);
    } else if (t.id === "sun") {
      facts.push(["Apparent size", U.fmtAngle(st.diam / 60)]);
      facts.push(["Distance", fmtNum(st.dist * 149.6, 1) + " million km"]);
      facts.push(["Light takes", Math.round((st.dist * 499) / 60) + " min to reach us"]);
      facts.push(["Brightness", "mag −26.7"]);
    } else {
      facts.push(["Where", skySide(st, sky)]);
      facts.push(["Apparent size", st.diam.toFixed(1) + "″"]);
      facts.push(["Distance", fmtNum(st.dist, 2) + " AU · " + fmtNum(st.dist * 149.6) + " million km"]);
      facts.push(["Brightness", "mag " + magTxt(st.mag)]);
      if (t.id === "mercury" || t.id === "venus" || t.id === "mars") facts.push(["Phase", Math.round(st.illum * 100) + "% lit"]);
      if (t.id === "saturn") facts.push(["Rings open", Math.abs(st.B).toFixed(1) + "° (edge-on is 0°, widest is 27°)"]);
    }
    return (
      (t.id === "sun" ? sunWarning() : "") +
      '<p class="d-text">' + esc(b.text) + "</p>" +
      '<dl class="d-facts">' + facts.map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + esc(v) + "</dd></div>").join("") + "</dl>" +
      '<p class="d-links"><a href="' + esc(b.wiki) + '" target="_blank" rel="noopener">Read more on Wikipedia</a>' +
      (function () {
        const sc = window.NASolarDraw && window.NASolarDraw.CREDITS[t.id];
        if (!sc) return "</p>";
        const phase = t.id === "moon" || t.id === "mercury" || t.id === "venus";
        return '<a href="' + esc(sc.source) + '" target="_blank" rel="noopener">Photo: ' + esc(sc.mission) + " · " + esc(sc.author) + " · " + esc(sc.license) + "</a>" +
          '<span class="d-muted">' + (phase ? "Shaded to show its real phase " + esc(U.fmtNight(sky.settings.date).toLowerCase()) + ". " : "") +
          (t.id === "saturn" ? "From Earth the rings are open " + Math.abs(st.B).toFixed(1) + "° right now, flatter than in this photo. " : "") +
          (t.id !== "sun" && t.id !== "moon" ? "Through your " + esc(P.scopeShort(sky.scope)) + " it looks much smaller: see How to shoot." : "") + "</span></p>";
      })()
    );
  }

  function sunWarning() {
    return (
      '<div class="d-danger" role="note"><strong>Never point a telescope, binoculars or camera at the Sun without a proper solar filter</strong>' +
      " covering the whole front lens, and never look at it through any optics. It can blind you instantly and destroys camera sensors.</div>"
    );
  }

  function solarTonight(res, sky) {
    const t = res.target;
    const st = t.state;
    if (res.daytime) {
      const day = res.day;
      const up = day.filter((s) => s.sunAlt > 0);
      const first = day.indexOf(up[0]);
      const last = day.indexOf(up[up.length - 1]);
      return (
        sunWarning() +
        '<div class="d-stats">' +
        '<div class="d-stat"><span>Sunrise</span><strong>' + (up.length ? U.fmtTime(up[0].t) : "—") + "</strong></div>" +
        '<div class="d-stat"><span>Highest</span><strong>' + Math.round(res.maxAlt) + "°</strong><em>" + U.fmtTime(day[res.maxIdx].t) + "</em></div>" +
        '<div class="d-stat"><span>Good height</span><strong>' + (res.winFrom ? U.fmtTime(res.winFrom) + "–" + U.fmtTime(res.winTo) : "Too low") + "</strong></div>" +
        '<div class="d-stat"><span>Sunset</span><strong>' + (up.length ? U.fmtTime(up[up.length - 1].t) : "—") + "</strong></div>" +
        "</div>" +
        chart(res, sky.night, { samples: day, first, last, i0: 0, i1: day.length - 1, limit: 20, noMoon: true, dayShade: true })
      );
    }
    const n = (i) => U.fmtTime(sky.night.samples[i].t);
    const fourth = t.id === "moon"
      ? '<div class="d-stat"><span>Phase</span><strong>' + Math.round(st.illum * 100) + "%</strong><em>" + esc(moonPhaseName(st)) + "</em></div>"
      : '<div class="d-stat"><span>From the Sun</span><strong>' + Math.round(st.elong) + "°</strong><em>" + (st.eastOfSun ? "evening sky" : "morning sky") + "</em></div>";
    return (
      '<div class="d-stats">' +
      '<div class="d-stat"><span>Best moment</span><strong>' + (res.maxIdx >= 0 ? n(res.maxIdx) : "—") + "</strong></div>" +
      '<div class="d-stat"><span>Highest point</span><strong>' + Math.max(0, Math.round(res.maxAlt)) + "°</strong></div>" +
      '<div class="d-stat"><span>Well placed</span><strong>' + (res.winStart >= 0 ? n(res.winStart) + "–" + n(res.winEnd) : "Not tonight") + "</strong></div>" +
      fourth +
      "</div>" +
      chart(res, sky.night, { limit: res.minAlt, noMoon: t.id === "moon" })
    );
  }

  function solarTips(res, sky) {
    const t = res.target;
    const st = t.state;
    const out = [];
    switch (t.id) {
      case "moon":
        out.push("The most detail is along the <strong>terminator</strong>, the line between day and night, where shadows are long.");
        if (st.illum > 0.9) out.push("Near full Moon everything looks flat and very bright. A few days before or after shows much more relief.");
        out.push("It fits in one frame, so no mosaic is needed.");
        out.push("A bright Moon washes out faint galaxies and nebulae; on Moon nights, shoot the Moon itself or emission nebulae with the dual-band filter.");
        break;
      case "mercury":
        out.push("Look " + (st.eastOfSun ? "low in the west just after sunset" : "low in the east just before sunrise") + ", and start as soon as you can find it: it sets or fades fast.");
        out.push("Being low, the air makes it shimmer. Expect a small blurry disc, which is normal.");
        break;
      case "venus":
        out.push("Shoot it in twilight rather than full darkness: a brighter sky behind it cuts the glare.");
        out.push("You'll see its phase, " + Math.round(st.illum * 100) + "% lit right now, but no surface detail: it's covered in cloud.");
        break;
      case "mars":
        out.push(st.diam < 10 ? "Mars is small right now (" + st.diam.toFixed(1) + "″): a tiny orange disc. It looks biggest around opposition, every 26 months." : "Mars is near its biggest. On a steady night look for dark markings and the white polar cap.");
        break;
      case "jupiter":
        out.push("Its four big moons show as small dots in a line. Shoot again an hour later and they'll have moved.");
        out.push("On a steady night the two dark cloud belts show up.");
        break;
      case "saturn":
        out.push("The rings are open " + Math.abs(st.B).toFixed(1) + "° right now" + (Math.abs(st.B) < 6 ? ", so they look like a thin line through the planet" : "") + ".");
        out.push("Titan, its largest moon, shows as a faint star close by.");
        break;
      case "uranus":
      case "neptune":
        out.push("A small coloured dot with no detail, but finding it is the fun part. Shoot it on two nights and compare: it moves against the stars.");
        break;
      case "sun":
        out.push("Look for <strong>sunspots</strong>; they grow, change and rotate across the disc over about two weeks.");
        out.push("Morning is often steadier than the afternoon, when the ground has heated up.");
        out.push("Keep the telescope in the shade between shots if you can, and never leave it pointed at the Sun without the filter.");
        break;
    }
    if (t.type === "planet" || t.type === "moon") out.push("Higher is sharper: the best moment tonight is around <strong>" + (res.maxIdx >= 0 ? U.fmtTime(sky.night.samples[res.maxIdx].t) : "—") + "</strong>.");
    return '<h4 class="d-sub">Tips</h4><ul class="d-tips">' + out.map((x) => "<li>" + x + "</li>").join("") + "</ul>";
  }

  /* ---------- Progress (observatory.js log) ---------- */

  let lastLogged = null; // { k, id, minutes } for the Undo link

  function progressBlock(t) {
    const O = window.NAObs;
    if (!O) return "";
    const done = O.total(t.id);
    const goal = O.goal(t);
    const pct = Math.min(100, Math.round((done / goal) * 100));
    const undo = lastLogged && lastLogged.id === t.id
      ? '<span class="d-progress-last">Logged +' + U.fmtHours(lastLogged.minutes / 60) + ' <button type="button" class="link-btn" data-log-undo>Undo</button></span>'
      : "";
    return (
      '<div class="d-progress">' +
      '<div class="d-progress-head"><span>Your progress</span><strong>' +
      (done ? U.fmtHours(done / 60) + " of " + U.fmtHours(goal / 60) : "Nothing yet · goal " + U.fmtHours(goal / 60)) + "</strong></div>" +
      '<div class="pbar' + (pct >= 100 ? " is-done" : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
      (O.isProject && !O.isProject(t.id)
        ? '<div class="d-progress-actions"><button type="button" class="chip-btn" data-proj-start>+ Make it a project</button><span class="d-progress-label">or log time straight away:</span>'
        : '<div class="d-progress-actions"><span class="d-progress-label">Log time shot</span>') +
      [15, 30, 60, 120].map((m) => '<button type="button" class="chip-btn" data-log="' + m + '">+' + (m < 60 ? m + " min" : m / 60 + " h") + "</button>").join("") +
      undo + "</div></div>"
    );
  }

  /** Log date: the chosen night, unless that's in the future (then today). */
  function logDate() {
    const chosen = S.get().date;
    const today = S.todayStr();
    return chosen > today ? today : chosen;
  }

  /* ---------- Modal ---------- */

  let modal, order = [], current = null, tab = "overview", portrait = null, lastFocus = null, zoom = null;
  let realSky = false, frameAngle = null; // null: turned the way the telescope holds it (see autoAngle)

  function build() {
    modal = document.createElement("div");
    modal.className = "detail";
    modal.hidden = true;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "d-title");
    modal.innerHTML =
      '<div class="detail-backdrop" data-close></div>' +
      '<div class="detail-panel">' +
      '<div class="detail-media"></div>' +
      '<div class="detail-side">' +
      '<div class="detail-bar">' +
      '<button type="button" class="icon-btn" data-step="-1" aria-label="Previous target">' + U.ICON.left + "</button>" +
      '<button type="button" class="icon-btn" data-step="1" aria-label="Next target">' + U.ICON.right + "</button>" +
      '<button type="button" class="icon-btn" data-close aria-label="Close">' + U.ICON.close + "</button>" +
      "</div>" +
      '<div class="detail-content"></div>' +
      "</div></div>";
    document.body.appendChild(modal);

    modal.addEventListener("input", (e) => {
      const r = e.target.closest("[data-frame-angle]");
      if (!r) return;
      frameAngle = +r.value;
      const out = r.parentElement.querySelector("output");
      if (out) out.textContent = frameAngle + "°";
      const t = P.TARGETS.find((x) => x.id === current);
      if (t) drawFrame(t, S.sky());
    });
    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return close();
      const st = e.target.closest("[data-step]");
      if (st) return step(+st.dataset.step);
      const tb = e.target.closest("[data-tab]");
      if (tb) {
        tab = tb.dataset.tab;
        return render();
      }
      if (e.target.closest("[data-proj-start]") && window.NAObs) {
        window.NAObs.addProject(current);
        U.toast("Added to your projects (Observatory page)");
        return;
      }
      const mb = e.target.closest("[data-member]");
      if (mb) {
        current = mb.dataset.member;
        tab = "overview";
        lastLogged = null;
        render();
        try {
          history.replaceState(null, "", "#t=" + current);
        } catch (err) {}
        return;
      }
      const lg = e.target.closest("[data-log]");
      if (lg && window.NAObs) {
        const entry = window.NAObs.addLog(current, +lg.dataset.log, logDate());
        if (entry) lastLogged = entry;
        const keep = modal.querySelector(".detail-content").scrollTop;
        render();
        modal.querySelector(".detail-content").scrollTop = keep;
        U.toast("Logged " + U.fmtHours(+lg.dataset.log / 60) + ". See all your projects on the Observatory page");
        return;
      }
      if (e.target.closest("[data-log-undo]") && lastLogged && window.NAObs) {
        window.NAObs.removeLog(lastLogged.k);
        lastLogged = null;
        const keep = modal.querySelector(".detail-content").scrollTop;
        render();
        modal.querySelector(".detail-content").scrollTop = keep;
        U.toast("Removed");
        return;
      }
      const sb = e.target.closest("[data-session-toggle]");
      if (sb && window.NASession) {
        const SS = window.NASession;
        if (SS.has(current)) {
          SS.remove(current);
          U.toast("Removed from tonight's plan");
        } else {
          if (!SS.add(current, S.sky())) {
            U.toast("Tonight's plan already has 2 targets. One or two a night gives the best result: remove one first.");
            return;
          }
          U.toast(document.getElementById("session") ? "Added to tonight's plan" : "Added to tonight's plan (see it on the Tonight page)");
        }
        const keep = modal.querySelector(".detail-content").scrollTop;
        render();
        modal.querySelector(".detail-content").scrollTop = keep;
        return;
      }
      const or = e.target.closest("[data-orient]");
      if (or) {
        portrait = or.dataset.orient === "portrait";
        return render();
      }
      if (e.target.closest("[data-frame-auto]")) {
        frameAngle = null;
        const keep = modal.querySelector(".detail-content").scrollTop;
        render();
        modal.querySelector(".detail-content").scrollTop = keep;
        return;
      }
      if (e.target.closest("[data-real-sky]")) {
        realSky = !realSky;
        const keep = modal.querySelector(".detail-content").scrollTop;
        render();
        modal.querySelector(".detail-content").scrollTop = keep;
        return;
      }
      const zc = e.target.closest("[data-zoom]");
      if (zc && zoom) {
        const a = zc.dataset.zoom;
        if (a === "in") zoom.zoomIn();
        if (a === "out") zoom.zoomOut();
        if (a === "reset") zoom.reset();
        if (a === "full") {
          modal.classList.toggle("is-zoomed");
          zc.setAttribute("aria-pressed", String(modal.classList.contains("is-zoomed")));
          requestAnimationFrame(() => zoom.reset());
        }
      }
    });

    document.addEventListener("keydown", (e) => {
      if (modal.hidden) return;
      if (e.key === "Escape") {
        if (zoom && zoom.scale() > 1.01) return zoom.reset();
        if (modal.classList.contains("is-zoomed")) {
          modal.classList.remove("is-zoomed");
          const fb = modal.querySelector(".zoom-full");
          if (fb) fb.setAttribute("aria-pressed", "false");
          return zoom && zoom.reset();
        }
        return close();
      }
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    });

    document.addEventListener("sky:change", () => {
      if (!modal.hidden) render();
    });
    document.addEventListener("log:change", () => {
      if (modal.hidden) return;
      const keep = modal.querySelector(".detail-content").scrollTop;
      render();
      modal.querySelector(".detail-content").scrollTop = keep;
    });
  }

  function render() {
    const sky = S.sky();
    const solarRes = (sky.solarById || {})[current];
    const res = sky.byId[current] || solarRes;
    const t = P.TARGETS.find((x) => x.id === current) || (solarRes && solarRes.target);
    if (!t) return;
    const c = creditOf(t);
    const media = modal.querySelector(".detail-media");
    if (t.solar || t.nophoto || (t.members && !CREDITS[t.id])) {
      const key = t.id + "|" + sky.settings.date + "|" + sky.settings.lat;
      if (media.dataset.target !== key) {
        media.dataset.target = key;
        zoom = null;
        const sc = window.NASolarDraw && window.NASolarDraw.CREDITS[t.id];
        media.innerHTML = '<div class="solar-stage">' + U.photo(t, "detail-photo") + "</div>" +
          (sc ? '<a class="photo-credit" href="' + esc(sc.source) + '" target="_blank" rel="noopener">© ' + esc(sc.author.split("/")[0].split(",")[0]) + " · " + esc(sc.mission) + "</a>" : "");
      }
    } else if (media.dataset.target !== t.id) {
      media.dataset.target = t.id;
      media.innerHTML =
        '<div class="zoom-stage">' + U.photo(t, "detail-photo") + "</div>" +
        '<div class="zoom-controls" role="group" aria-label="Zoom">' +
        '<button type="button" data-zoom="out" aria-label="Zoom out">−</button>' +
        '<span class="zoom-level" aria-live="polite">100%</span>' +
        '<button type="button" data-zoom="in" aria-label="Zoom in">+</button>' +
        '<button type="button" data-zoom="reset" class="zoom-reset" hidden>Reset</button>' +
        '<button type="button" data-zoom="full" class="zoom-full" aria-label="Full screen" aria-pressed="' + modal.classList.contains("is-zoomed") + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>' +
        "</div>" +
        (c ? '<a class="photo-credit" href="' + esc(c.source) + '" target="_blank" rel="noopener">' + (t.extra ? "Sky survey: " : "© ") + esc(c.author) + "</a>" : "") +
        "";
      const level = media.querySelector(".zoom-level");
      const resetBtn = media.querySelector(".zoom-reset");
      zoom = window.NAZoom
        ? window.NAZoom.attach(media.querySelector(".zoom-stage"), media.querySelector(".detail-photo"), {
            onChange(sc) {
              level.textContent = Math.round(sc * 100) + "%";
              resetBtn.hidden = sc < 1.01;
              media.classList.toggle("is-zoomed-in", sc > 1.01);
            },
          })
        : null;
    }

    const content = modal.querySelector(".detail-content");
    if (!res) {
      content.innerHTML = '<h2 id="d-title" class="d-title">' + esc(t.name) + '</h2><p class="d-muted">The sky does not get dark tonight at this location.</p>';
      return;
    }
    const tabs = [["overview", "Overview"], ["tonight", res.daytime ? "Today" : "Tonight"], ["shoot", "How to shoot"]];
    // Header: name, tonight's verdict, telescope fit, then the tabs straight away (2026-12-05:
    // the tabs used to sit under the summary and progress, so every switch meant scrolling)
    const planBtn = window.NASession && !t.solar
      ? '<button type="button" class="d-session-btn' + (window.NASession.has(t.id) ? " is-in" : "") + '" data-session-toggle aria-pressed="' + window.NASession.has(t.id) + '">' +
        (window.NASession.has(t.id) ? "✓ In tonight's plan" : "+ Add to tonight's plan") + "</button>"
      : "";
    content.innerHTML =
      '<p class="eyebrow">' + esc(P.TYPE_LABELS[t.type]) + " · " + esc(t.code) + "</p>" +
      '<h2 id="d-title" class="d-title">' + esc(t.name) + "</h2>" +
      '<div class="d-verdict">' + U.ratingChip(res.rating, res.daytime) + '<span class="d-reason">' + esc(res.reasonText || P.reason(res, sky.night)) + "</span></div>" +
      capLine(res) +
      '<div class="tabs d-tabs" role="tablist">' +
      tabs.map(([id, label]) => '<button type="button" role="tab" data-tab="' + id + '" aria-selected="' + (tab === id) + '">' + label + "</button>").join("") +
      "</div>" +
      '<div class="tab-panel" role="tabpanel">' +
      (tab === "overview"
        ? bestBlock(t, res, sky) + (planBtn ? '<div class="d-actions">' + planBtn + exposureLink(t) + "</div>" : "") + progressBlock(t) + distLine(t) +
          (t.solar ? solarOverview(t, res, sky) : overview(t))
        : tab === "tonight"
          ? (planBtn ? '<div class="d-actions d-actions-top">' + planBtn + "</div>" : "") + (t.solar ? solarTonight(res, sky) : tonight(res, sky))
          : shoot(res, sky, isPortrait(sky))) +
      "</div>";
    content.scrollTop = 0;
    if (tab === "shoot") loadWarnings(res, sky);
    if (tab === "shoot" && realSky && !t.solar) mountAladin(t, sky);
    const i = order.indexOf(current);
    modal.querySelectorAll("[data-step]").forEach((b) => (b.disabled = order.length < 2 || i === -1));
  }

  /** For the best result: frame length, total time, best moment tonight. Details in How to shoot. */
  function bestBlock(t, res, sky) {
    const SH = window.NAShoot;
    if (!SH || !SH.plan || t.solar) return "";
    const pl = SH.plan(t, sky.scope, res, sky.night, sky.fov);
    const smart = sky.scope.smart !== false;
    // with your own telescope the frame length depends on the mount: How to shoot has it
    // "30 s in EQ mode · 10 s in alt-az": the alt-az value is the default, EQ goes underneath
    const two = smart && pl.exp.match(/^(.+?) in EQ mode · (.+?) in alt-az$/);
    const exp = !smart ? "See How to shoot" : two ? two[2] : pl.exp;
    const expSub = two ? two[1] + " in EQ mode" : "";
    let when = "—", whenSub = "";
    if (res.maxIdx >= 0 && res.winStart >= 0) {
      const n = sky.night.samples;
      when = U.fmtTime(n[res.maxIdx].t);
      whenSub = Math.round(res.maxAlt) + "° high";
      if (res.maxIdx <= res.winStart + 1) whenSub = "as soon as it's dark";
      else if (res.maxIdx >= res.winEnd - 1) whenSub = "before dawn, still rising";
    } else whenSub = "not well placed tonight";
    return (
      '<div class="d-best" aria-label="For the best result">' +
      '<div><span>Frames</span><strong>' + nb(esc(exp)) + "</strong>" + (expSub ? "<em>" + nb(esc(expSub)) + "</em>" : "") + "</div>" +
      '<div><span>Total time</span><strong>' + nb(esc(pl.total)) + "</strong>" + (pl.nights ? "<em>about " + pl.nights + " night" + (pl.nights > 1 ? "s" : "") + " like tonight</em>" : "") + "</div>" +
      '<div><span>Best moment</span><strong>' + esc(when) + "</strong><em>" + esc(whenSub) + "</em></div>" +
      "</div>"
    );
  }

  /** Numbers stay on the same line as their unit ("10 s", "2–4 h", "86°"). */
  const nb = (s) => String(s).replace(/(\d) (?=(s|h|min|m)\b)/g, "$1\u00a0");

  function exposureLink(t) {
    return t.solar ? "" : '<a class="d-exposure-link" href="exposure.html#t=' + t.id + '">How the picture improves with time</a>';
  }

  /** Telescope fit in one short line; the full explanation lives in How to shoot. */
  function capLine(res) {
    const c = res.cap;
    if (!c || !c.label) return "";
    return '<p class="d-cap is-' + c.key + '"><strong>' + esc(c.label) + "</strong>" + (c.key === "easy" ? "" : " · " + esc(c.why)) + "</p>";
  }

  /** "1,490 light-years away. Its light left around the year 540 AD." (links to the Universe map) */
  function distLine(t) {
    const D = window.NADistance;
    const d = D && D.of(t);
    if (!d) return "";
    const far = d.range
      ? D.fmtLy(d.range[0]).replace(" light-years", "") + " to " + D.fmtLy(d.range[1]) + " away (the parts aren\'t at the same distance)"
      : (d.approx ? "About " : "") + D.fmtLy(d.ly) + " away. Its light left " + D.lightLeft(d.ly) + ".";
    return '<p class="d-dist"><a href="universe.html">' + far + "</a></p>";
  }

  /** A link or a search result from the whole catalogue: look it up, keep it, then open it. */
  function openFromCatalogue(id, startTab) {
    if (!window.NASearch || !window.NASearch.catalogue) return;
    window.NASearch.catalogue().then((C) => {
      const t = C && C.get(id);
      if (!t) return;
      P.addExtra(t);
      open(id, startTab);
    });
  }

  function open(id, startTab) {
    if (!P.TARGETS.some((t) => t.id === id) && !(window.NASolar && window.NASolar.BODIES.some((b) => b.id === id))) return openFromCatalogue(id, startTab);
    if (!modal) build();
    order = [...new Set([...document.querySelectorAll("[data-target]")].filter((el) => !modal.contains(el)).map((el) => el.dataset.target))];
    lastFocus = document.activeElement;
    current = id;
    lastLogged = null;
    tab = startTab || "overview";
    modal.classList.remove("is-zoomed");
    render();
    if (!window.NIGHT_ARCHIVE_TARGET_INFO) loadInfo().then(() => { if (!modal.hidden && current === id) render(); });
    modal.hidden = false;
    if (zoom) requestAnimationFrame(() => zoom.reset());
    const fb = modal.querySelector(".zoom-full");
    if (fb) fb.setAttribute("aria-pressed", "false");
    document.body.classList.add("detail-open");
    requestAnimationFrame(() => modal.classList.add("is-open"));
    modal.querySelector("[data-close].icon-btn").focus({ preventScroll: true });
    try {
      history.replaceState(null, "", "#t=" + id);
    } catch (e) {}
  }

  function close() {
    modal.classList.remove("is-open");
    document.body.classList.remove("detail-open");
    setTimeout(() => (modal.hidden = true), 180);
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {}
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function step(dir) {
    lastLogged = null;
    const i = order.indexOf(current);
    if (i === -1 || order.length < 2) return;
    current = order[(i + dir + order.length) % order.length];
    render();
    try {
      history.replaceState(null, "", "#t=" + current);
    } catch (e) {}
  }

  document.addEventListener("click", (e) => {
    if (modal && modal.contains(e.target)) return;
    if (e.target.closest("a, button:not([data-target]), input, label, .popover")) return;
    const el = e.target.closest("[data-target]");
    if (el) open(el.dataset.target, el.dataset.tab);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-target]")) {
      e.preventDefault();
      open(e.target.dataset.target, e.target.dataset.tab);
    }
  });

  const m = location.hash.match(/^#t=([\w-]+)$/);
  if (m) setTimeout(() => open(m[1]), 50);

  window.NADetail = { open };
})();
