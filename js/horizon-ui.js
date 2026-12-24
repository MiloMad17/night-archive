/**
 * "My horizon", made simple:
 *
 *  1. A panorama of your skyline: the full 360° around you, south in the
 *     middle (where most targets are, seen from the north). Draw the tops of
 *     walls and trees with your finger or mouse; tonight's targets cross it as
 *     lines with times on them, so you see when they go behind something.
 *  2. "Scan with your phone": the camera opens with a line across it; aim the
 *     line at the top of an obstacle and tap. The compass gives the direction,
 *     the tilt gives the height.
 *
 *   NAHorizonUI.mount(hostElement)
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const O = window.NAObs;
  const esc = U.esc;

  const W = 720, H = 220, TOP = 70; // the panorama shows 0–70° up (above that, nothing blocks)
  const xOf = (az) => (((az % 360) + 360) % 360) / 360 * W;
  const yOf = (alt) => H - (Math.max(0, Math.min(TOP, alt)) / TOP) * H;
  const DIRS = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315], ["N", 360]];

  const PRESETS = [
    ["Open sky", () => new Array(16).fill(0)],
    ["Trees all round", () => new Array(16).fill(15)],
    ["City rooftops", () => new Array(16).fill(25)],
    ["Balcony facing south", () => [70, 70, 70, 60, 30, 10, 0, 0, 0, 0, 0, 10, 30, 60, 70, 70]],
  ];

  let host, hz;

  /* ---------- Panorama ---------- */

  function skyline(list) {
    // flat top for each 22.5° sector, so it reads like real walls and trees
    let d = "M0 " + H;
    for (let i = 0; i <= 16; i++) {
      const v = list[i % 16];
      const a0 = Math.max(0, i * 22.5 - 11.25), a1 = Math.min(360, i * 22.5 + 11.25);
      d += "L" + xOf(a0).toFixed(1) + " " + yOf(v).toFixed(1) + "L" + (a1 === 360 ? W : xOf(a1)).toFixed(1) + " " + yOf(v).toFixed(1);
    }
    return d + "L" + W + " " + H + "Z";
  }

  function tracks(sky) {
    if (!sky.results.length) return "";
    const top = sky.results.slice(0, 5);
    const used = [];
    return top
      .map((r, k) => {
        let d = "", dots = "", label = null, labelAlt = -1, lastX = null;
        sky.night.samples.forEach((s, i) => {
          if (!s.dark || r.alts[i] < 0 || r.alts[i] > TOP + 15) {
            lastX = null;
            return;
          }
          const x = xOf(r.azs[i]), y = yOf(r.alts[i]);
          d += (lastX === null || Math.abs(x - lastX) > W / 2 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1); // break at the N edge
          lastX = x;
          const c = window.NAClock.parts(s.t);
          if (c.min === 0 && c.h % 2 === 0) {
            dots += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.4" class="pano-dot"/>' +
              '<text x="' + x.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" class="pano-time">' + String(c.h).padStart(2, "0") + "h</text>";
          }
          // name at the highest point that's still inside the picture
          if (r.alts[i] <= TOP - 8 && r.alts[i] > labelAlt) {
            labelAlt = r.alts[i];
            label = [x, y];
          }
        });
        if (!d) return "";
        const free = label && !used.some((u) => Math.abs(u[0] - label[0]) < 110 && Math.abs(u[1] - label[1]) < 16);
        if (free) used.push(label);
        return (
          '<path d="' + d + '" class="pano-track"/>' + dots +
          (free ? '<text x="' + label[0].toFixed(1) + '" y="' + (label[1] + 15).toFixed(1) + '" class="pano-name">' + esc(r.target.name) + "</text>" : "")
        );
      })
      .join("");
  }

  function hiddenText(sky) {
    if (!O.hasHorizon()) return "No obstacles set: the planner treats every direction as open sky.";
    const hidden = sky.results.filter((r) => r.blockedHours >= 0.5).sort((a, b) => b.blockedHours - a.blockedHours);
    if (!hidden.length) return "Your horizon doesn't hide any of tonight's well-placed targets.";
    return (
      "Tonight it hides part of <strong>" + hidden.length + " target" + (hidden.length > 1 ? "s" : "") + "</strong>: " +
      hidden.slice(0, 4).map((r) => '<button type="button" class="link-btn" data-target="' + r.target.id + '" data-tab="tonight">' + esc(r.target.name) + "</button>").join(", ") +
      (hidden.length > 4 ? " and " + (hidden.length - 4) + " more" : "") + "."
    );
  }

  function draw() {
    const sky = S.sky();
    hz = O.horizon();
    const canScan = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && "DeviceOrientationEvent" in window;
    const phone = window.matchMedia("(pointer: coarse)").matches;
    const grid = [10, 30, 50].map((a) => '<line x1="0" x2="' + W + '" y1="' + yOf(a) + '" y2="' + yOf(a) + '" class="pano-grid' + (a === 30 ? " is-30" : "") + '"/>' +
      '<text x="4" y="' + (yOf(a) - 4) + '" class="pano-alt">' + a + "°</text>").join("");
    const ticks = DIRS.map(([n, az]) => '<line x1="' + xOf(az === 360 ? 359.99 : az) + '" x2="' + xOf(az === 360 ? 359.99 : az) + '" y1="0" y2="' + H + '" class="pano-vline"/>' +
      '<text x="' + (az === 360 ? W - 2 : az === 0 ? 2 : xOf(az)) + '" y="' + (H + 18) + '" class="pano-dir' + (n === "S" ? " is-s" : "") + '" text-anchor="' + (az === 0 ? "start" : az === 360 ? "end" : "middle") + '">' + n + "</text>").join("");

    const spot = getSpot();
    const opt = (q, v, title, note, on) =>
      '<button type="button" class="hzq-opt" data-q="' + q + '" data-v="' + v + '" aria-pressed="' + !!on + '"><strong>' + title + "</strong>" + (note ? "<span>" + note + "</span>" : "") + "</button>";
    const needsFace = spot && (spot.type === "balcony" || spot.type === "window");
    const needsHeight = spot && spot.type !== "open";
    const ROSE = [["NW", 315], ["N", 0], ["NE", 45], ["W", 270], null, ["E", 90], ["SW", 225], ["S", 180], ["SE", 135]];

    host.innerHTML =
      '<div class="hzq">' +
      '<div class="hzq-block"><p class="hzq-q"><span class="hz-num">1</span>Where do you observe from?</p><div class="hzq-opts">' +
      opt("type", "open", "Open field", "Countryside, beach, mountain: nothing around you", spot && spot.type === "open") +
      opt("type", "garden", "Garden or park", "Trees or houses all round, open above", spot && spot.type === "garden") +
      opt("type", "balcony", "Balcony or terrace", "A wall behind you, sky in front", spot && spot.type === "balcony") +
      opt("type", "window", "Window", "Only the sky in front of you", spot && spot.type === "window") +
      "</div></div>" +
      (needsFace
        ? '<div class="hzq-block"><p class="hzq-q"><span class="hz-num">2</span>Which way does it face?</p><div class="hzq-rose">' +
          ROSE.map((r) => r
            ? '<button type="button" class="hzq-dir" data-q="face" data-v="' + r[1] + '" aria-pressed="' + (spot.face === r[1]) + '">' + r[0] + "</button>"
            : (phone && "DeviceOrientationEvent" in window
              ? '<button type="button" class="hzq-dir hzq-compass" data-face-compass>Use my phone\'s compass</button>'
              : '<span class="hzq-dir hzq-you" aria-hidden="true">You</span>')).join("") +
          "</div>" +  "</div>"
        : "") +
      (needsHeight && (!needsFace || spot.face != null)
        ? '<div class="hzq-block"><p class="hzq-q"><span class="hz-num">' + (needsFace ? 3 : 2) + "</span>How tall are the buildings or trees you see?</p><div class=\"hzq-opts\">" +
          opt("height", "low", "Low", "Bushes, low walls, far-away houses", spot.height === "low") +
          opt("height", "medium", "Medium", "Houses and trees nearby", spot.height === "medium") +
          opt("height", "high", "High", "Tall buildings or big trees close by", spot.height === "high") +
          "</div></div>"
        : "") +
      "</div>" +
      (spot ? '<p class="hz-hidden">' + resultText(sky, spot) + "</p>" : "") +
      '<details class="hz-fine"' + (fineOpen ? " open" : "") + "><summary>Fine-tune: draw it, or scan with your phone's camera</summary>" +
      '<div class="hz-fine-body">' +
      (canScan && phone
        ? '<p><button type="button" class="btn btn-ghost btn-sm" data-scan>Scan with the camera</button> Point the line at the top of each obstacle and tap.</p>'
        : "") +
      '<p class="hz-note">Drag along the tops of your obstacles.</p>' +
      '<figure class="pano">' +
      '<svg viewBox="0 -6 ' + W + " " + (H + 30) + '" class="pano-svg" role="img" aria-label="Your horizon all the way round, south in the middle. Drag to draw obstacles.">' +
      '<defs><linearGradient id="pano-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="pano-sky-top"/><stop offset="1" class="pano-sky-bottom"/></linearGradient></defs>' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#pano-sky)"/>' +
      grid + ticks + tracks(sky) +
      '<path d="' + skyline(hz) + '" class="pano-ground"/>' +
      '<line x1="0" x2="' + W + '" y1="' + H + '" y2="' + H + '" class="pano-horizon"/>' +
      "</svg>" +
      '<figcaption class="d-legend"><span class="lg lg-hzblock"></span>Your obstacles<span class="lg lg-hzpath"></span>Tonight\'s best targets<span class="lg lg-hz30"></span>30°</figcaption>' +
      "</figure></div></details>";
  }

  /* ---------- The three questions → a horizon ---------- */

  const KEY_SPOT = "nightArchive.spots";
  const HEIGHT = { low: 10, medium: 20, high: 40 };
  let fineOpen = false;
  const placeKey = () => S.get().lat.toFixed(2) + "," + S.get().lon.toFixed(2);
  function spots() {
    try {
      return JSON.parse(localStorage.getItem(KEY_SPOT)) || {};
    } catch (e) {
      return {};
    }
  }
  const getSpot = () => spots()[placeKey()] || null;
  function setSpot(spot) {
    const all = spots();
    if (spot) all[placeKey()] = spot;
    else delete all[placeKey()];
    try {
      localStorage.setItem(KEY_SPOT, JSON.stringify(all));
    } catch (e) {}
  }

  /** Turn the answers into 16 obstacle heights. */
  function horizonFor(spot) {
    if (!spot || spot.type === "open") return new Array(16).fill(0);
    const h = HEIGHT[spot.height || "medium"];
    return Array.from({ length: 16 }, (_, i) => {
      const az = i * 22.5;
      if (spot.type === "garden" || spot.face == null) return h;
      let d = Math.abs(az - spot.face) % 360;
      if (d > 180) d = 360 - d; // angle away from the way it faces
      if (spot.type === "balcony") return d <= 67.5 ? h : d <= 90 ? Math.max(h, 45) : 90;
      return d <= 45 ? h : d <= 67.5 ? 60 : 90; // window
    });
  }

  function answer(q, v) {
    const spot = Object.assign({}, getSpot() || {});
    if (q === "type") {
      spot.type = v;
      if (v === "open") delete spot.height;
      if (v === "garden" || v === "open") delete spot.face;
    } else if (q === "face") spot.face = +v;
    else if (q === "height") spot.height = v;
    // sensible default so the result appears straight away
    if (spot.type !== "open" && !spot.height) spot.height = "medium";
    setSpot(spot);
    O.setHorizon(horizonFor(spot));
  }

  function resultText(sky, spot) {
    if (!spot) return "";
    if ((spot.type === "balcony" || spot.type === "window") && spot.face == null) return "Now pick which way it faces.";
    const good = sky.results.filter((r) => r.rating !== "poor");
    const hidden = sky.results.filter((r) => r.blockedHours >= 0.5).sort((a, b) => b.blockedHours - a.blockedHours);
    return (
      "<strong>Done.</strong> From here " + good.length + " target" + (good.length === 1 ? " is" : "s are") + " worth shooting tonight" +
      (hidden.length
        ? "; your " + (spot.type === "open" ? "horizon" : spot.type) + " hides " + hidden.length + ", like " +
          hidden.slice(0, 3).map((r) => '<button type="button" class="link-btn" data-target="' + r.target.id + '" data-tab="tonight">' + esc(r.target.name) + "</button>").join(", ") + "."
        : ", and nothing good is hidden.") +
      " Every page now uses this."
    );
  }

  /** Which way is the phone pointing? One compass reading → nearest of 8 directions. */
  async function faceFromCompass() {
    try {
      if (typeof DeviceOrientationEvent.requestPermission === "function" && (await DeviceOrientationEvent.requestPermission()) !== "granted") throw 0;
    } catch (e) {
      return U.toast("No access to the compass. Pick the direction by hand.");
    }
    U.toast("Point the top of your phone at the open sky…");
    const got = await new Promise((resolve) => {
      const on = (e) => {
        const h = headingFrom(e);
        if (h === null) return;
        window.removeEventListener("deviceorientationabsolute", on);
        window.removeEventListener("deviceorientation", on);
        resolve(h);
      };
      window.addEventListener("deviceorientationabsolute", on);
      window.addEventListener("deviceorientation", on);
      setTimeout(() => resolve(null), 6000);
    });
    if (got === null) return U.toast("The compass didn't answer. Pick the direction by hand.");
    const face = (Math.round(got / 45) % 8) * 45;
    answer("face", face);
    U.toast("Facing " + O.dirName(face));
  }

  // Drawing on the panorama
  let painting = false;
  function at(e) {
    const svg = host.querySelector(".pano-svg");
    const b = svg.getBoundingClientRect();
    const sx = W / b.width;
    const x = (e.clientX - b.left) * sx;
    const y = (e.clientY - b.top) * sx - 6;
    const az = Math.max(0, Math.min(359.9, (x / W) * 360));
    const alt = y >= H ? 0 : Math.max(0, Math.min(90, Math.round((((H - y) / H) * TOP) / 5) * 5));
    return { i: Math.round(az / 22.5) % 16, alt: alt >= TOP ? 90 : alt };
  }
  function paint(e) {
    const { i, alt } = at(e);
    hz[i] = alt;
    host.querySelector(".pano-ground").setAttribute("d", skyline(hz));
  }

  /* ---------- Camera + compass scan ---------- */

  let scan = null; // { el, stream, heading, alt, values, onOrient }

  function headingFrom(e) {
    if (typeof e.webkitCompassHeading === "number") return e.webkitCompassHeading; // iPhone: true compass
    if (e.absolute && typeof e.alpha === "number") return (360 - e.alpha) % 360; // Android: alpha counts the other way
    return null;
  }

  async function startScan() {
    // iPhone asks permission for the motion sensors, and only after a tap
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        const ok = await DeviceOrientationEvent.requestPermission();
        if (ok !== "granted") return U.toast("The scan needs the motion sensors. You can still draw your horizon.");
      }
    } catch (e) {}

    const el = document.createElement("div");
    el.className = "scan";
    el.innerHTML =
      '<video class="scan-video" playsinline muted autoplay></video>' +
      '<div class="scan-line" aria-hidden="true"></div>' +
      '<div class="scan-top"><span class="scan-dir">Waiting for the compass…</span><span class="scan-alt"></span>' +
      '<button type="button" class="scan-close" data-scan-done aria-label="Finish scan">Done</button></div>' +
      '<div class="scan-ring" aria-hidden="true"></div>' +
      '<div class="scan-bottom"><p class="scan-help">Put the line on the top of the wall, tree or hill in front of you, then tap. Turn and repeat all the way round.</p>' +
      '<div class="scan-actions"><button type="button" class="btn btn-ghost btn-sm" data-scan-clear>Nothing here (clear sky)</button>' +
      '<button type="button" class="btn btn-primary" data-scan-mark>Mark this top</button></div></div>';
    document.body.appendChild(el);
    document.body.classList.add("scan-open");
    scan = { el, stream: null, heading: null, alt: 0, values: O.horizon(), marked: new Set() };

    try {
      scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      el.querySelector("video").srcObject = scan.stream;
    } catch (e) {
      el.classList.add("no-camera");
      el.querySelector(".scan-help").textContent = "No camera access, but you can still aim the top edge of the phone at each obstacle and tap.";
    }

    scan.onOrient = (e) => {
      const h = headingFrom(e);
      if (h !== null) scan.heading = h;
      if (typeof e.beta === "number") scan.alt = Math.max(0, Math.min(90, e.beta - 90)); // phone upright = 0°, tilt back to look up
      drawScan();
    };
    window.addEventListener("deviceorientationabsolute", scan.onOrient);
    window.addEventListener("deviceorientation", scan.onOrient);
    drawScan();
  }

  function drawScan() {
    if (!scan) return;
    const el = scan.el;
    const dir = scan.heading === null ? null : O.dirName(scan.heading);
    el.querySelector(".scan-dir").textContent = dir === null ? "Waiting for the compass… (move the phone in a figure 8)" : "Facing " + dir + " · " + Math.round(scan.heading) + "°";
    el.querySelector(".scan-alt").textContent = Math.round(scan.alt) + "° up";
    el.querySelector("[data-scan-mark]").disabled = scan.heading === null;
    el.querySelector("[data-scan-clear]").disabled = scan.heading === null;
    // 16 directions: done ones filled
    const cur = scan.heading === null ? -1 : Math.round(scan.heading / 22.5) % 16;
    el.querySelector(".scan-ring").innerHTML = O.NAMES.map((n, i) =>
      '<span class="' + (scan.marked.has(i) ? "is-done" : "") + (i === cur ? " is-here" : "") + '">' + n + "</span>").join("");
  }

  function markScan(clear) {
    if (!scan || scan.heading === null) return;
    const i = Math.round(scan.heading / 22.5) % 16;
    scan.values[i] = clear ? 0 : Math.round(scan.alt / 5) * 5;
    scan.marked.add(i);
    if (navigator.vibrate) navigator.vibrate(15);
    U.toast(O.NAMES[i] + ": " + (clear ? "clear sky" : scan.values[i] + "°") + " · " + scan.marked.size + " of 16 directions");
    drawScan();
  }

  function endScan(save) {
    if (!scan) return;
    window.removeEventListener("deviceorientationabsolute", scan.onOrient);
    window.removeEventListener("deviceorientation", scan.onOrient);
    if (scan.stream) scan.stream.getTracks().forEach((t) => t.stop());
    scan.el.remove();
    document.body.classList.remove("scan-open");
    if (save && scan.marked.size) {
      O.setHorizon(scan.values);
      U.toast("Horizon saved: " + scan.marked.size + " direction" + (scan.marked.size > 1 ? "s" : "") + " scanned");
    }
    scan = null;
  }

  /* ---------- Wiring ---------- */

  function mount(el) {
    host = el;
    draw();
    host.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".pano-svg")) return;
      e.preventDefault();
      painting = true;
      host.querySelector(".pano-svg").setPointerCapture(e.pointerId);
      paint(e);
    });
    host.addEventListener("pointermove", (e) => painting && paint(e));
    const finish = () => {
      if (!painting) return;
      painting = false;
      O.setHorizon(hz);
    };
    host.addEventListener("pointerup", finish);
    host.addEventListener("pointercancel", finish);
    host.addEventListener("toggle", (e) => {
      if (e.target.matches(".hz-fine")) fineOpen = e.target.open;
    }, true);
    host.addEventListener("click", (e) => {
      const q = e.target.closest("[data-q]");
      if (q) return answer(q.dataset.q, q.dataset.v);
      if (e.target.closest("[data-face-compass]")) return faceFromCompass();
      const pr = e.target.closest("[data-hz-preset]");
      if (pr) {
        O.setHorizon(PRESETS[+pr.dataset.hzPreset][1]());
        U.toast(PRESETS[+pr.dataset.hzPreset][0] + ". Now drag on the picture to adjust it");
      }
      if (e.target.closest("[data-scan]")) startScan();
    });
    document.addEventListener("click", (e) => {
      if (!scan) return;
      if (e.target.closest("[data-scan-mark]")) markScan(false);
      else if (e.target.closest("[data-scan-clear]")) markScan(true);
      else if (e.target.closest("[data-scan-done]")) endScan(true);
    });
    document.addEventListener("keydown", (e) => {
      if (scan && e.key === "Escape") endScan(true);
    });
    document.addEventListener("sky:change", draw);
    document.addEventListener("horizon:change", draw);
  }

  window.NAHorizonUI = { mount, startScan, _scan: () => scan };
})();
