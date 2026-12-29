/**
 * Dark skies page (2026-12-28): a map of how bright the night sky is, with you on it.
 *  - Colours: the Light Pollution Atlas (js/skyglow.js), drawn from the same numbers as the reading
 *  - You: the exact position from this device, followed while the page is open. It is only used in
 *    this browser; nothing is saved until you tap "Plan for this spot"
 *  - Tap anywhere to read the sky there
 * The atlas's author asks not to call his map a Bortle map: it gives the brightness overhead, and
 * the Bortle class next to it is our estimate. Keep both numbers wherever one is shown.
 */
(function () {
  const S = window.NAStore, U = window.NAUI, G = window.NASkyglow, MP = window.NAMapPicker;
  const esc = U.esc;
  const here = document.getElementById("ds-here"), box = document.getElementById("ds-map"), note = document.getElementById("ds-note"), goBtn = document.getElementById("ds-go");
  const loc = () => (window.NA_LANG === "es" ? "es-ES" : "en-GB");
  const num = (v, d) => v.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d });

  // What each class looks like by eye (Bortle's own descriptions, shortened)
  const LOOKS = {
    1: "The Milky Way is so bright that it casts shadows.",
    2: "The Milky Way is full of detail.",
    3: "The Milky Way is clear, with a little glow near the horizon.",
    4: "The Milky Way is clear overhead and weak near the horizon.",
    5: "The Milky Way is faint, even overhead.",
    6: "The Milky Way is only just visible overhead.",
    7: "The Milky Way is invisible.",
    8: "Only the brighter stars are left.",
    9: "Only the Moon, the planets and the brightest stars are left.",
  };

  let me = null; // { lat, lon, acc }
  let state = "chosen"; // chosen place · finding · found · denied · failed
  let watch = null, follow = true, map = null, dot = null, ring = null, popup = null;

  const km = (a, b) => {
    const k = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * k) / 2) ** 2 + Math.cos(a.lat * k) * Math.cos(b.lat * k) * Math.sin(((b.lon - a.lon) * k) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(s));
  };
  const spot = () => me || S.get();
  const accText = (m) => (m < 1000 ? Math.round(m) + " m" : num(m / 1000, m < 10000 ? 1 : 0) + " km");

  /* ---------- The reading above the map ---------- */

  let drawn = 0;
  async function drawHere() {
    const id = ++drawn, st = S.get(), at = spot();
    let sky = null, failed = false;
    try {
      sky = await G.lookup(at.lat, at.lon);
    } catch (e) {
      failed = true;
    }
    if (id !== drawn) return;
    const planned = me && km(me, st) < 0.2;
    const title = me ? "You are here" : esc(st.place);
    const sub = me ? '<span class="ds-acc">±' + accText(me.acc) + "</span>" : "";
    const say =
      state === "finding" ? "Finding you…"
      : state === "denied" ? "Location is blocked for this page. Allow it in your browser's settings and try again."
      : state === "failed" ? "Couldn't get your location. Try again, or tap the map."
      : me && me.acc > 1500 ? "This device only knows roughly where you are. A phone outdoors is more exact." : "";
    here.innerHTML =
      '<div class="ds-top"><p class="ds-place">' + (me ? "" : '<span data-no-i18n>') + title + (me ? "" : "</span>") + " " + sub + "</p>" +
      (me
        ? planned ? '<span class="ds-planned">Your plans use this spot</span>' : '<button type="button" class="btn btn-ghost btn-sm" data-plan-me>Plan for this spot</button>'
        : '<button type="button" class="btn btn-primary btn-sm" data-locate' + (state === "finding" ? " disabled" : "") + ">" + U.ICON.locate + "Use my exact location</button>") +
      "</div>" +
      '<div class="mp-sky">' + (sky ? G.meter(sky, true) : '<span class="bortle-text">' + (failed ? "Sky brightness couldn't load. Check your connection." : "No sky brightness data this close to the pole.") + "</span>") + "</div>" +
      (sky ? '<p class="ds-looks">' + LOOKS[sky.hi] + "</p>" : "") +
      (say ? '<p class="ds-say" role="status">' + say + "</p>" : "");
  }

  /* ---------- You on the map ---------- */

  function drawMe() {
    if (!map) return;
    const at = spot(), p = [at.lat, at.lon], L = window.L;
    if (!dot) {
      ring = L.circle(p, { radius: 1, color: "#fff", weight: 1, opacity: 0.7, fillColor: "#fff", fillOpacity: 0.12, interactive: false }).addTo(map);
      dot = L.circleMarker(p, { radius: 8, color: "#000", weight: 3, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map);
      dot.bindTooltip("", { permanent: true, direction: "top", offset: [0, -10], className: "ds-you" });
    }
    dot.setLatLng(p);
    ring.setLatLng(p).setRadius(me ? me.acc : 1);
    dot.setTooltipContent(me ? "You are here" : '<span data-no-i18n>' + esc(at.place) + "</span>");
  }

  function onFix(pos) {
    const first = !me;
    me = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy };
    state = "found";
    drawMe();
    drawHere();
    if (!map) return;
    if (first) map.setView([me.lat, me.lon], 10);
    else if (follow) map.panTo([me.lat, me.lon]);
  }
  function onFail(err) {
    if (me) return; // a later miss doesn't matter: the last position stays
    stop();
    state = err && err.code === 1 ? "denied" : "failed";
    drawHere();
  }
  function stop() {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
  }
  function start() {
    if (watch !== null) return;
    if (!navigator.geolocation) return onFail();
    if (!me) state = "finding";
    follow = true;
    drawHere();
    // keeps listening: the first answer is often rough and gets better in a few seconds
    watch = navigator.geolocation.watchPosition(onFix, onFail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  }
  document.addEventListener("visibilitychange", () => {
    if (!me) return;
    if (document.hidden) stop();
    else start();
  });

  /* ---------- Tap anywhere ---------- */

  async function read(e) {
    const p = e.latlng.wrap(), at = { lat: p.lat, lon: p.lng };
    const pop = (popup = window.L.popup({ className: "ds-pop", closeButton: false, minWidth: 180 }).setLatLng(e.latlng).setContent("…").openOn(map));
    let html;
    try {
      const sky = await G.lookup(at.lat, at.lon);
      const far = km(spot(), at);
      html = sky
        ? '<p class="ds-pop-head"><i style="background:' + G.colour((sky.lo + sky.hi) / 2) + '"></i><strong>About ' + sky.text + "</strong></p>" +
          "<p>Sky overhead " + sky.sqm.toFixed(1) + " mag/arcsec²</p>" +
          "<p>" + num(far, far < 10 ? 1 : 0) + " km from " + (me ? "you" : '<span data-no-i18n>' + esc(S.get().place) + "</span>") + "</p>" +
          '<button type="button" class="link-btn" data-plan-at="' + at.lat.toFixed(4) + "," + at.lon.toFixed(4) + '">Plan for this spot</button>'
        : "<p>No sky brightness data this close to the pole.</p>";
    } catch (err) {
      html = "<p>Sky brightness couldn't load. Check your connection.</p>";
    }
    if (popup === pop) pop.setContent(html);
  }

  /** Every page plans for this place from now on. */
  async function plan(lat, lon, place, tz) {
    const patch = { lat: +lat.toFixed(4), lon: +lon.toFixed(4), place };
    if (tz) patch.tz = tz;
    try {
      const sky = await G.lookup(lat, lon);
      if (sky) Object.assign(patch, { sqm: +sky.sqm.toFixed(2), skyDark: sky.skyDark });
    } catch (e) {}
    S.set(patch);
    U.toast("Planning for " + place);
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-locate]")) return start();
    if (e.target.closest("[data-plan-me]")) return plan(me.lat, me.lon, "My location", window.NAClock.device());
    const at = e.target.closest("[data-plan-at]");
    if (at) {
      const [lat, lon] = at.dataset.planAt.split(",").map(Number);
      map.closePopup();
      plan(lat, lon, lat.toFixed(2) + "°, " + lon.toFixed(2) + "°");
    }
  });
  goBtn.addEventListener("click", () => {
    follow = true;
    if (me && map) map.setView([me.lat, me.lon], Math.max(map.getZoom(), 10));
    start();
  });
  document.addEventListener("sky:change", () => {
    drawHere();
    drawMe();
    if (!me && map) map.panTo([S.get().lat, S.get().lon]);
  });

  /* ---------- The map ---------- */

  async function build() {
    try {
      await MP.loadLeaflet();
    } catch (e) {
      box.innerHTML = '<p class="mp-error">' + esc(e.message) + "</p>";
      return;
    }
    const L = window.L, at = spot(), GLOW_FROM = 7; // further out it would load too much of the atlas at once
    map = L.map(box, { worldCopyJump: true, fadeAnimation: false, minZoom: 3, maxZoom: 16 }).setView([at.lat, at.lon], me ? 10 : 8);
    L.tileLayer(MP.tiles(), { maxZoom: 19, className: "ds-base", updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 3, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    const glow = G.layer(L, { minZoom: GLOW_FROM, maxZoom: 16, updateWhenZooming: false, updateWhenIdle: true, attribution: '<a href="https://djlorenz.github.io/astronomy/lp/">Light Pollution Atlas</a>' }).addTo(map);
    glow.on("tileerror", () => {
      note.hidden = false;
      note.textContent = "Sky brightness couldn't load. Check your connection.";
    });
    const zoomNote = () => {
      note.hidden = map.getZoom() >= GLOW_FROM;
      note.textContent = "Zoom in to see the sky brightness";
    };
    map.on("zoomend", zoomNote);
    map.on("dragstart", () => (follow = false));
    map.on("click", read);
    drawMe();
  }

  drawHere();
  build();
  // Already allowed before: show you at once. Otherwise the browser only asks when you tap the button
  if (navigator.permissions && navigator.permissions.query)
    navigator.permissions.query({ name: "geolocation" }).then((p) => p.state === "granted" && start(), () => {});
})();
