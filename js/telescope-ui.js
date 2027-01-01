/**
 * "My telescope" on the Observatory page.
 *  1. What do you observe with? A smart telescope · a telescope and a camera · a camera and lens
 *  2. Pick the model, or the telescope / lens, the camera and the mount
 *  3. See what it means: field of view, detail, longest frame, how many targets suit it
 *
 *   NATelescopeUI.mount(hostElement)
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const P = window.Planner;
  const esc = U.esc;

  let host;
  let mode = null; // "smart" | "telescope" | "lens"
  let draft = null; // own setup being edited: { kind, aperture, focal, camera, mount }
  let editing = false; // the picker is open

  function current() {
    return P.SCOPES.find((x) => x.id === S.get().scope) || P.SCOPES[0];
  }

  function startDraft(kind) {
    const c = current();
    if (c.custom && c.kind === kind) return { kind, aperture: c.aperture, focal: c.focal, camera: c.camera, mount: c.mount };
    return kind === "lens"
      ? { kind, aperture: 48, focal: 135, camera: "apsc", mount: "tracker" }
      : { kind, aperture: 90, focal: 500, camera: "apsc", mount: "eq" };
  }

  /** What a setup means, in plain words + how many targets suit it. */
  function summary(sc) {
    const f = P.scopeFov(sc);
    const scale = (206.265 * (sc.pixel || 2.9)) / sc.focal;
    const counts = { easy: 0, hard: 0, no: 0 };
    P.TARGETS.forEach((t) => t.extra || counts[P.capability(t, sc).key]++);
    const maxUntracked = Math.max(0.5, Math.round((500 / sc.focal) * 10) / 10);
    const frameTxt = sc.smart
      ? sc.maxExp ? "up to " + (sc.maxExp >= 60 ? sc.maxExp / 60 + " min" : sc.maxExp + " s") : "chosen by the app"
      : { eq: "minutes", altaz: "15–30 s", tracker: "1–2 min", none: "about " + maxUntracked + " s" }[sc.mount || "eq"];
    return (
      '<div class="tel-sum">' +
      '<div class="tel-stat"><span class="label">Field of view</span><strong>' + U.fmtAngle(f.w) + " × " + U.fmtAngle(f.h) + "</strong><em>The Moon is 30′ wide</em></div>" +
      '<div class="tel-stat"><span class="label">Detail</span><strong>' + scale.toFixed(1) + "″ per pixel</strong><em>" + (scale < 1.5 ? "fine: small targets OK" : scale < 3 ? "medium" : "wide-field: big targets") + "</em></div>" +
      '<div class="tel-stat"><span class="label">One frame</span><strong>' + frameTxt + "</strong><em>f/" + (sc.focal / sc.aperture).toFixed(1) + ", " + sc.aperture + " mm</em></div>" +
      '<div class="tel-stat"><span class="label">Of the ' + P.TARGETS.filter((t) => !t.extra).length + " targets</span><strong>" + counts.easy + " suit it</strong><em>" + counts.hard + " challenging · " + counts.no + " too small or faint</em></div>" +
      "</div>"
    );
  }

  const opt = (attr, v, title, note, on) =>
    '<button type="button" class="hzq-opt" data-' + attr + '="' + v + '" aria-pressed="' + !!on + '"><strong>' + esc(title) + "</strong>" + (note ? "<span>" + esc(note) + "</span>" : "") + "</button>";

  function draw() {
    const c = current();
    // Closed: just your telescope and what it means. The picker opens on demand.
    if (!editing) {
      host.innerHTML =
        '<div class="tel-current"><strong class="tel-name">' + esc(c.name) + "</strong>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit>Change telescope</button></div>' +
        summary(c);
      return;
    }
    if (!mode) mode = c.custom ? c.kind : "smart";
    if (mode !== "smart" && (!draft || draft.kind !== mode)) draft = startDraft(mode);

    let body = "";
    if (mode === "smart") {
      const brands = [...new Set(P.SCOPES.filter((x) => !x.custom).map((x) => x.brand))];
      body =
        '<p class="hzq-q"><span class="hz-num">2</span>Which one?</p>' +
        brands.map((b) =>
          '<p class="option-group tel-brand">' + esc(b) + '</p><div class="hzq-opts tel-models">' +
          P.SCOPES.filter((x) => x.brand === b).map((x) => {
            const f = P.scopeFov(x);
            return opt("model", x.id, x.name, x.aperture + " mm · " + U.fmtAngle(f.w) + " × " + U.fmtAngle(f.h), c.id === x.id);
          }).join("") + "</div>"
        ).join("") +
        "";
    } else {
      const presets = P.SETUP_PRESETS.filter((x) => x.kind === mode);
      const sc = Object.assign({}, P.SCOPES.find((x) => x.id === "custom") || {}, (function () {
        const cam = P.CAMERAS.find((x) => x.id === draft.camera) || P.CAMERAS[0];
        return { id: "draft", name: "Your setup", smart: false, aperture: draft.aperture, focal: draft.focal, sensorW: cam.w, sensorH: cam.h, pixel: cam.pixel, mount: draft.mount, kind: draft.kind };
      })());
      const mounts = P.MOUNTS.filter((m) => (mode === "lens" ? m.id === "tracker" || m.id === "none" : m.id !== "tracker"));
      body =
        '<p class="hzq-q"><span class="hz-num">2</span>' + (mode === "lens" ? "Which lens?" : "Which telescope?") + "</p>" +
        '<p class="hz-note">Pick one, then match the numbers on your tube or lens.</p>' +
        '<div class="hz-presets tel-presets">' + presets.map((p) => '<button type="button" class="chip-btn" data-preset="' + p.id + '">' + esc(p.name) + "</button>").join("") + "</div>" +
        '<div class="cust-grid tel-nums">' +
        (mode === "lens"
          ? '<label class="cust-field"><span class="label">Focal length</span><span class="cust-input"><input type="number" min="10" max="1200" value="' + draft.focal + '" data-n="focal" /> mm</span></label>' +
            '<label class="cust-field"><span class="label">Widest aperture</span><span class="cust-input">f/<input type="number" min="0.9" max="16" step="0.1" value="' + (draft.focal / draft.aperture).toFixed(1) + '" data-n="fnum" /></span></label>'
          : '<label class="cust-field"><span class="label">Aperture</span><span class="cust-input"><input type="number" min="20" max="600" value="' + draft.aperture + '" data-n="aperture" /> mm</span></label>' +
            '<label class="cust-field"><span class="label">Focal length</span><span class="cust-input"><input type="number" min="100" max="5000" step="10" value="' + draft.focal + '" data-n="focal" /> mm</span></label>') +
        "</div>" +
        '<p class="hzq-q"><span class="hz-num">3</span>Which camera?</p><div class="hzq-opts">' +
        P.CAMERAS.map((cm) => opt("camera", cm.id, cm.name.replace(/ \(.*\)$/, ""), cm.w + " × " + cm.h + " mm sensor", draft.camera === cm.id)).join("") + "</div>" +
        '<p class="hzq-q"><span class="hz-num">4</span>On what mount?</p><div class="hzq-opts">' +
        mounts.map((m) => opt("mount", m.id, m.name, m.note, draft.mount === m.id)).join("") + "</div>" +
        summary(sc) +
        '<div class="tel-actions"><button type="button" class="btn btn-primary" data-use>Use this setup everywhere</button>' +
        (c.custom ? '<span class="tel-now">Now using: <strong>' + esc(c.name) + "</strong></span>" : "") + "</div>";
    }

    host.innerHTML =
      '<p class="hzq-q"><span class="hz-num">1</span>What do you observe with?</p><div class="hzq-opts">' +
      opt("mode", "smart", "A smart telescope", "Seestar, Vespera, Dwarf, Unistellar, Origin…", mode === "smart") +
      opt("mode", "telescope", "A telescope and a camera", "Refractor, Newtonian, Schmidt-Cassegrain…", mode === "telescope") +
      opt("mode", "lens", "A camera and lens", "On a star tracker or a tripod", mode === "lens") +
      "</div>" +
      '<div class="tel-body">' + body + "</div>" +
      '<div class="tel-done"><button type="button" class="btn btn-primary btn-sm" data-done>Done</button></div>';
  }

  function readNumbers() {
    host.querySelectorAll("[data-n]").forEach((i) => {
      const v = +i.value;
      if (!(v > 0)) return;
      if (i.dataset.n === "fnum") draft.aperture = Math.round(draft.focal / v);
      else draft[i.dataset.n] = v;
    });
    if (draft.kind === "lens") {
      const f = host.querySelector('[data-n="fnum"]');
      if (f && +f.value > 0) draft.aperture = Math.round(draft.focal / +f.value);
    }
  }

  function mount(el) {
    host = el;
    draw();
    host.addEventListener("click", (e) => {
      if (e.target.closest("[data-edit]")) {
        editing = true;
        return draw();
      }
      if (e.target.closest("[data-done]")) {
        editing = false;
        draw();
        host.scrollIntoView({ block: "nearest" });
        return;
      }
      const b = e.target.closest("[data-mode],[data-model],[data-preset],[data-camera],[data-mount],[data-use]");
      if (!b) return;
      if (b.dataset.mode) {
        mode = b.dataset.mode;
        if (mode !== "smart") draft = startDraft(mode);
        return draw();
      }
      if (b.dataset.model) {
        editing = false; // picked: back to the short view
        const full = (sc) => (sc && sc.battery && sc.battery.hours) || 6; // Seestar S50: about 6 h
        const O = window.NAObs, next = P.SCOPES.find((x) => x.id === b.dataset.model);
        if (O && O.getGear().batteryHours === full(current())) O.setGear({ batteryHours: full(next) });
        S.set({ scope: b.dataset.model });
        U.toast("Planning for the " + P.SCOPES.find((x) => x.id === b.dataset.model).name);
        return; // sky:change redraws
      }
      readNumbers();
      if (b.dataset.preset) {
        const p = P.SETUP_PRESETS.find((x) => x.id === b.dataset.preset);
        draft.aperture = p.aperture;
        draft.focal = p.focal;
      }
      if (b.dataset.camera) draft.camera = b.dataset.camera;
      if (b.dataset.mount) draft.mount = b.dataset.mount;
      if (b.hasAttribute("data-use")) {
        if (!(draft.aperture >= 5 && draft.focal >= 10)) return U.toast("Check the numbers first.");
        const sc = P.setCustomScope(draft);
        editing = false;
        S.set({ scope: "custom" });
        U.toast("Every page now plans for " + sc.name.replace(/^My/, "your"));
        return;
      }
      draw();
    });
    // numbers: update the summary as you type (without redrawing the inputs)
    host.addEventListener("change", (e) => {
      if (!e.target.matches("[data-n]")) return;
      readNumbers();
      draw();
    });
    document.addEventListener("sky:change", draw);
  }

  window.NATelescopeUI = { mount };
})();
