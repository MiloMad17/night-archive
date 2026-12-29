/**
 * World map to choose your exact observing spot.
 *  - Tap the map to drop the pin, zoom in for a precise spot (a field, a roof).
 *  - "Use my location now" asks the device (GPS on phones).
 *  - Under the map: how dark the sky is there (light pollution atlas, js/skyglow.js).
 *  - Name the spot, then "Use this spot": every page plans for it, with that sky.
 * Uses Leaflet (cdnjs) with OpenStreetMap tiles, loaded only when a map is opened.
 *
 *   NAMapPicker.open()           -> full-screen picker
 *   NAMapPicker.mount(hostEl)    -> map inside a page section
 *   NAMapPicker.loadLeaflet(), .tiles()  -> the map library, for the Dark skies page
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const esc = U.esc;
  const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";

  let loading = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = LEAFLET + "leaflet.min.css";
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = LEAFLET + "leaflet.min.js";
      js.onload = resolve;
      js.onerror = () => reject(new Error("The map couldn't load. Check your connection."));
      document.head.appendChild(js);
    });
    return loading;
  }

  // OpenStreetMap tiles (free, with attribution); night mode dims them
  const tiles = () => "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const fmt = (v, pos, neg) => Math.abs(v).toFixed(3) + "° " + (v >= 0 ? pos : neg);

  /** Build a picker inside `box`. Returns { map, destroy }. */
  async function build(box, opts) {
    opts = opts || {};
    const st = S.get();
    let pick = { lat: st.lat, lon: st.lon };
    box.innerHTML =
      '<form class="mp-search" role="search"><span class="mp-search-field">' + U.ICON.search +
      '<input type="search" placeholder="Search a place: town, mountain, observatory…" aria-label="Search a place on the map" autocomplete="off" data-mp-q /></span>' +
      '<button type="submit" class="btn btn-ghost btn-sm">Search</button></form>' +
      '<ul class="mp-results" data-mp-results hidden></ul>' +
      '<div class="mp-map" role="application" aria-label="World map. Tap to choose your observing spot."></div>' +
      '<div class="mp-sky" data-mp-sky aria-live="polite" hidden></div>' +
      '<div class="mp-bar">' +
      '<button type="button" class="btn btn-ghost btn-sm mp-geo" data-mp-geo>' + U.ICON.locate + "Use my location now</button>" +
      '<span class="mp-coords" data-mp-coords></span>' +
      '<label class="mp-name"><span class="label">Name</span><input type="text" maxlength="40" value="' + esc(st.place || "My spot") + '" data-mp-name /></label>' +
      '<button type="button" class="btn btn-primary btn-sm" data-mp-use>Use this spot</button>' +
      "</div>" +
      '<p class="pop-hint mp-hint">Saved only in this browser. Map and search by OpenStreetMap. Sky brightness: <a href="https://djlorenz.github.io/astronomy/lp/" target="_blank" rel="noopener">Light Pollution Atlas</a> (satellite data, 2025). ' +
      "Bortle is judged by eye, so our estimate can be a class off." +
      (document.querySelector("[data-map-inline]") ? ' <a href="dark-skies.html">See how dark it is around you</a>' : "") + "</p>";
    const coords = box.querySelector("[data-mp-coords]");
    const skyEl = box.querySelector("[data-mp-sky]");
    let glow = null; // the sky at the pin
    function showSky() {
      const G = window.NASkyglow;
      if (!G) return;
      const at = pick;
      glow = null;
      G.lookup(at.lat, at.lon).then(
        (r) => {
          if (at !== pick) return; // the pin moved on
          glow = r;
          skyEl.hidden = false;
          skyEl.innerHTML = r ? G.meter(r) : '<span class="bortle-text">No sky brightness data this close to the pole.</span>';
        },
        () => {
          if (at !== pick) return;
          skyEl.hidden = false;
          skyEl.innerHTML = '<span class="bortle-text">Sky brightness couldn\'t load. Check your connection.</span>';
        }
      );
    }
    const show = () => {
      coords.textContent = fmt(pick.lat, "N", "S") + " · " + fmt(pick.lon, "E", "W");
      showSky();
    };
    show();

    try {
      await loadLeaflet();
    } catch (e) {
      box.querySelector(".mp-map").innerHTML = '<p class="mp-error">' + esc(e.message) + "</p>";
      return { destroy() {} };
    }
    const L = window.L;
    const map = L.map(box.querySelector(".mp-map"), { worldCopyJump: true, zoomControl: true, attributionControl: true, fadeAnimation: false }).setView([pick.lat, pick.lon], opts.zoom || 6);
    // fewer tile requests while dragging or zooming: tiles fill in when you stop
    L.tileLayer(tiles(), { maxZoom: 19, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 3, detectRetina: false, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    const pin = L.circleMarker([pick.lat, pick.lon], { radius: 8, color: "#ffffff", weight: 2, fillColor: "#ffffff", fillOpacity: 0.3 }).addTo(map);
    const moveTo = (lat, lon, zoom) => {
      pick = { lat: +lat.toFixed(4), lon: +(((lon + 540) % 360) - 180).toFixed(4) };
      pin.setLatLng([pick.lat, pick.lon]);
      if (zoom) map.setView([pick.lat, pick.lon], zoom);
      show();
    };
    map.on("click", (e) => moveTo(e.latlng.lat, e.latlng.lng));

    /* Place search: the built-in city list first (instant), then OpenStreetMap's Nominatim */
    const form = box.querySelector(".mp-search");
    const qIn = box.querySelector("[data-mp-q]");
    const list = box.querySelector("[data-mp-results]");
    const nameIn = () => box.querySelector("[data-mp-name]");
    let found = [];
    const fold = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    function showResults(items, note) {
      found = items;
      list.hidden = false;
      list.innerHTML = items.length
        ? items.map((r, i) => '<li><button type="button" data-mp-r="' + i + '"><strong>' + esc(r.name) + "</strong><span>" + esc(r.where) + "</span></button></li>").join("")
        : '<li class="mp-none">' + esc(note || "Nothing found. Try another spelling, or tap the map.") + "</li>";
    }
    function go(r) {
      list.hidden = true;
      moveTo(r.lat, r.lon, r.zoom || 11);
      nameIn().value = r.name;
      qIn.value = "";
    }
    let lastSearch = 0;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = qIn.value.trim();
      if (q.length < 2) return;
      const local = window.Planner.CITIES.filter((c) => fold(c.name).startsWith(fold(q))).map((c) => ({ name: c.name, where: c.country, lat: c.lat, lon: c.lon, zoom: 10 }));
      if (local.length === 1) return go(local[0]);
      showResults(local, "Searching…");
      if (Date.now() - lastSearch < 1100) await new Promise((r) => setTimeout(r, 1100)); // OpenStreetMap asks for at most one search a second
      lastSearch = Date.now();
      try {
        const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=" + encodeURIComponent(q), { headers: { "Accept-Language": "en" } });
        const data = await res.json();
        const more = data.map((d) => {
          const parts = d.display_name.split(", ");
          return { name: d.name || parts[0], where: parts.slice(1, 4).join(", "), lat: +d.lat, lon: +d.lon, zoom: d.type === "city" || d.addresstype === "city" ? 11 : 13 };
        });
        showResults(local.concat(more.filter((m) => !local.some((l) => Math.abs(l.lat - m.lat) < 0.05 && Math.abs(l.lon - m.lon) < 0.05))));
        if (found.length === 1) go(found[0]);
      } catch (err) {
        showResults(local, "Search isn't available right now. Tap the map instead.");
      }
    });
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mp-r]");
      if (b) go(found[+b.dataset.mpR]);
    });
    setTimeout(() => map.invalidateSize(), 60);

    box.querySelector("[data-mp-geo]").addEventListener("click", (e) => {
      const b = e.currentTarget;
      if (!navigator.geolocation) return U.toast("Location isn't available in this browser.");
      b.disabled = true;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          b.disabled = false;
          moveTo(pos.coords.latitude, pos.coords.longitude, 13);
          const n = box.querySelector("[data-mp-name]");
          if (/^(My spot|My location)?$/.test(n.value) || n.value === S.get().place) n.value = "My location";
          U.toast("Found you (±" + Math.round(pos.coords.accuracy) + " m). Tap \"Use this spot\" to keep it");
        },
        () => {
          b.disabled = false;
          U.toast("Couldn't get your location. Tap the map instead.");
        },
        { enableHighAccuracy: true, timeout: 12000 }
      );
    });
    box.querySelector("[data-mp-use]").addEventListener("click", () => {
      const name = box.querySelector("[data-mp-name]").value.trim() || "My spot";
      const patch = { lat: pick.lat, lon: pick.lon, place: name };
      if (glow) Object.assign(patch, { sqm: +glow.sqm.toFixed(2), skyDark: glow.skyDark });
      S.set(patch);
      U.toast("Planning for " + name + " (" + pick.lat.toFixed(2) + "°, " + pick.lon.toFixed(2) + "°)");
      if (opts.onDone) opts.onDone();
    });
    return { map, moveTo, destroy: () => map.remove() };
  }

  /** Full-screen picker (from the location menu on any page). */
  async function open() {
    const el = document.createElement("div");
    el.className = "mp-modal";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Choose your location on a map");
    el.innerHTML =
      '<div class="mp-panel"><div class="mp-head"><strong>Where are you observing from?</strong>' +
      '<button type="button" class="icon-btn" data-mp-close aria-label="Close">' + U.ICON.close + "</button></div><div class=\"mp-body\"></div></div>";
    document.body.appendChild(el);
    document.body.classList.add("search-open");
    let api = null;
    const close = () => {
      if (api) api.destroy();
      el.remove();
      document.body.classList.remove("search-open");
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    el.addEventListener("click", (e) => {
      if (e.target === el || e.target.closest("[data-mp-close]")) close();
    });
    api = await build(el.querySelector(".mp-body"), { onDone: close });
  }

  /** Map inside a page section (Observatory): only built when it scrolls into view. */
  async function mount(host) {
    if ("IntersectionObserver" in window) {
      host.innerHTML = '<div class="mp-map mp-wait"></div>';
      await new Promise((resolve) => {
        const io = new IntersectionObserver((es) => {
          if (es.some((e) => e.isIntersecting)) {
            io.disconnect();
            resolve();
          }
        }, { rootMargin: "300px" });
        io.observe(host);
      });
    }
    let api = await build(host, { zoom: 5 });
    document.addEventListener("sky:change", () => {
      // keep the pin where the chosen place is, if it was changed elsewhere
      const st = S.get();
      if (api.map) {
        api.moveTo(st.lat, st.lon);
        api.map.panTo([st.lat, st.lon]);
      }
    });
  }

  window.NAMapPicker = { open, mount, loadLeaflet, tiles };
})();
