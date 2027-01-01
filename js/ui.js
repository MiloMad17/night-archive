/**
 * Night Archive — shared interface pieces.
 *  - Header (with phone menu) and footer, filled in on every page
 *  - Custom popover menus styled like the site (no native Mac menus)
 *  - The settings bar: location · date · telescope
 *  - Target cards, visibility bar, framing diagram, toast messages
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const CREDITS = window.NIGHT_ARCHIVE_PHOTO_CREDITS || {};

  /* ---------- Formatting ---------- */

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  /** 24-hour unless the browser uses 12-hour outside Europe, or the clock setting says otherwise. */
  function hourCycle() {
    const c = S.get().clock;
    if (c === "24") return "h23";
    if (c === "12") return "h12";
    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (e) {}
    return tz.startsWith("Europe/") ? "h23" : undefined;
  }
  const C = window.NAClock; // every time on the site is on the clock of the chosen place
  const fmtTime = (d) => C.text(d, [], { hour: "2-digit", minute: "2-digit", hourCycle: hourCycle() });
  /** "7 h behind you", or "" when the place shares this device's clock. */
  function clockNote() {
    const m = Math.round(C.ahead(Date.now()));
    if (!m) return "";
    const by = (Math.abs(m) >= 60 ? Math.floor(Math.abs(m) / 60) + " h" : "") + (m % 60 ? (Math.abs(m) >= 60 ? " " : "") + (Math.abs(m) % 60) + " min" : "");
    return "Times are local to this place, " + by + (m < 0 ? " behind you." : " ahead of you.") + (S.zoneUnsure() ? " They can be an hour or two off: the time zone couldn't be checked." : "");
  }
  const fmtHours = (h) => {
    const m = Math.round(h * 60);
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h" + (m % 60 ? " " + pad(m % 60) : "");
  };
  const fmtAngle = (am) => (am >= 60 ? (Math.round((am / 60) * 10) / 10) + "°" : Math.round(am * 10) / 10 + "′");
  function fmtNight(dateStr) {
    const d = new Date(dateStr + "T12:00:00");
    if (dateStr === S.todayStr()) return "Tonight";
    const tomorrow = new Date(S.todayStr() + "T12:00:00");
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (dateStr === S.toDateStr(tomorrow)) return "Tomorrow";
    return d.toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { weekday: "short", day: "numeric", month: "short" });
  }
  const RATING_LABEL = { good: "Great tonight", okay: "Okay tonight", poor: "Not tonight" };

  /* ---------- Icons (inline, so they follow the colour) ---------- */

  const ICON = {
    gear: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.6"/></svg>',
    scope: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14l12-6 2 4-12 6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 16.5L7 21M11 15.5l2 5.5M16 8l1.5-1 2 4-1.5.9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    locate: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="1.6"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.7"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M8 7.5l4-4 4 4M5 11.5v8.5h14v-8.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7v7M9 11.5l3 3 3-3M10.5 18.5h3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.7"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" stroke-width="1.6"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle class="red-dot" cx="12" cy="12" r="2.6" fill="currentColor"/></svg>',
    left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  };

  function moonIcon(fraction, waxing, size) {
    const r = 9;
    const k = 1 - 2 * fraction;
    const lit = "M0," + -r + " A" + r + "," + r + " 0 0 1 0," + r + " A" + Math.abs(k) * r + "," + r + " 0 0 " + (fraction > 0.5 ? 1 : 0) + " 0," + -r + "Z";
    return (
      '<svg class="moon-icon" viewBox="-11 -11 22 22" width="' + (size || 22) + '" height="' + (size || 22) + '" aria-hidden="true">' +
      '<circle r="' + r + '" class="moon-shadow"/><path d="' + lit + '" class="moon-lit" transform="scale(' + (waxing ? 1 : -1) + ',1)"/></svg>'
    );
  }

  /* ---------- Header + footer ---------- */

  const NAV = [
    { id: "home", href: "index.html", label: "Tonight" },
    { id: "targets", href: "targets.html", label: "Targets" },
    { id: "weather", href: "weather.html", label: "Weather" },
    { id: "darkskies", href: "dark-skies.html", label: "Dark skies" },
    { id: "events", href: "events.html", label: "Events" },
    { id: "exposure", href: "exposure.html", label: "Exposure" },
    { id: "observatory", href: "observatory.html", label: "Observatory" },
    { id: "advanced", href: "advanced.html", label: "Advanced" },
    // menuOnly: in the ≡ menu and the footer, not the top bar. Universe moved there 2026-12-06:
    // he felt it didn't add much, so it stays reachable but out of the way
    { id: "universe", href: "universe.html", label: "Universe", menuOnly: true },
    { id: "about", href: "about.html", label: "About", menuOnly: true },
  ];

  function header() {
    const el = document.querySelector("[data-site-header]");
    if (!el) return;
    const page = el.dataset.page;
    const link = (n) => '<a href="' + n.href + '"' + (n.id === page ? ' aria-current="page"' : "") + ">" + n.label + "</a>";
    const links = NAV.filter((n) => !n.menuOnly).map(link).join(""); // top bar
    const menuLinks = NAV.map(link).join(""); // menu: everything
    el.className = "site-header";
    // "Skip to content" for keyboard users: the first Tab press shows it
    const main = document.querySelector("main");
    if (main && !document.querySelector(".skip-link")) {
      if (!main.id) main.id = "main";
      main.setAttribute("tabindex", "-1");
      el.insertAdjacentHTML("beforebegin", '<a class="skip-link" href="#' + main.id + '">Skip to content</a>');
    }
    el.innerHTML =
      '<div class="header-inner">' +
      '<a class="brand" href="index.html"><span class="brand-mark">✦</span><span>Night Archive</span></a>' +
      '<nav class="nav" aria-label="Main">' + links + "</nav>" +
      '<div class="header-actions">' +
      '<button type="button" class="mode-toggle search-toggle" data-search-open aria-label="Search targets (press /)" title="Search (/)">' + ICON.search + "</button>" +
      '<button type="button" class="nav-toggle" aria-label="Open menu" aria-expanded="false">' + ICON.menu + "</button>" +
      "</div>" +
      "</div>" +
      '<nav class="nav-drawer" aria-label="Menu" hidden>' + menuLinks +
      '<a class="nav-settings" href="#settings" data-settings-open>' + ICON.gear + "<span>Settings</span></a></nav>";

    const toggle = el.querySelector(".nav-toggle");
    const drawer = el.querySelector(".nav-drawer");
    function setMenu(open) {
      // on wide screens the panel lines up with the button's right edge
      if (open && window.innerWidth > 640) drawer.style.right = Math.max(8, document.documentElement.clientWidth - toggle.getBoundingClientRect().right) + "px";
      else drawer.style.right = "";
      drawer.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.innerHTML = open ? ICON.close : ICON.menu;
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }
    toggle.addEventListener("click", (e) => {
      e.stopPropagation(); // the icon inside is swapped, so the outside-click check must not see this click
      setMenu(drawer.hidden);
    });
    // The menu closes on a click outside it or with Escape
    document.addEventListener("click", (e) => {
      if (!drawer.hidden && !drawer.contains(e.target) && !toggle.contains(e.target)) setMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !drawer.hidden) {
        setMenu(false);
        toggle.focus();
      }
    });

    // Theme and Night vision are chosen in Settings (header buttons removed 2026-12-04).
    const root = document.documentElement;
    const store = (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    };
    function drawMode() {
      const red = root.dataset.red === "on";
      const light = !red && root.dataset.mode === "light";
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", light ? "#ffffff" : "#000000");
    }
    document.addEventListener("mode:change", drawMode);
    // Night mode comes back by itself after dusk: the head script of every page reads this
    // window (civil dusk to dawn for your location) and ignores a day-mode choice made before dusk.
    try {
      const st = S.get();
      const n = window.Planner.computeNight(S.todayStr(), st.lat, st.lon);
      const dusk = n.samples.find((x) => x.sunAlt < -6);
      const dawn = [...n.samples].reverse().find((x) => x.sunAlt < -6);
      if (dusk && dawn) store("nightArchive.dark", dusk.t.getTime() + "," + dawn.t.getTime());
    } catch (e) {}
    drawMode();

    // Slightly stronger header once you scroll
    const onScroll = () => el.classList.toggle("is-scrolled", window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  function footer() {
    const el = document.querySelector("[data-site-footer]");
    if (!el) return;
    el.className = "site-footer";
    el.innerHTML =
      '<div class="footer-inner">' +
      '<div><a class="brand" href="index.html"><span class="brand-mark">✦</span><span>Night Archive</span></a>' +
      '<button type="button" class="install-btn" data-install hidden>' + ICON.download + "<span>Install as an app</span></button></div>" +
      '<nav class="footer-nav" aria-label="Footer">' + NAV.map((n) => '<a href="' + n.href + '">' + n.label + "</a>").join("") + '<a href="#settings" data-settings-open>Settings</a></nav>' +
      '<p class="footer-credit">Photos: Wikimedia Commons · Text: Wikipedia (CC BY-SA) · Distances: Wikidata · Weather: Open-Meteo · Fonts: Funnel (OFL)</p>' +
      '<details class="footer-privacy"><summary>Privacy</summary><p>No account, no cookies, no tracking. Your settings stay in this browser and never leave it. ' +
      "The weather service (Open-Meteo) gets your location rounded to about 1 km. The maps load tiles from OpenStreetMap, " +
      "the sky brightness of a place comes from the Light Pollution Atlas (GitHub), " +
      "and the framing view loads sky images from the CDS (Strasbourg). Fonts and photos come from this site.</p></details>" +
      "</div>";
  }

  /* ---------- Appearance: night, day or automatic (Settings page) ---------- */

  /** "dark" | "light" | "auto". Automatic = day mode in daylight, night mode from dusk to dawn here. */
  function appearance() {
    try {
      return localStorage.getItem("nightArchive.mode") || "dark";
    } catch (e) {
      return "dark";
    }
  }
  function setAppearance(mode) {
    const root = document.documentElement;
    try {
      localStorage.setItem("nightArchive.mode", mode);
      localStorage.setItem("nightArchive.modeAt", String(Date.now()));
    } catch (e) {}
    let light = mode === "light";
    if (mode === "auto") {
      const w = (localStorage.getItem("nightArchive.dark") || "").split(",").map(Number);
      const n = Date.now();
      light = !(n > w[0] && n < w[1]);
    }
    if (light && root.dataset.red !== "on") root.dataset.mode = "light";
    else delete root.dataset.mode;
    document.dispatchEvent(new CustomEvent("mode:change"));
  }

  /** Night vision (red) on or off (Settings → Appearance). Red always sits on the night theme. */
  function setRed(on) {
    const root = document.documentElement;
    if (on) {
      root.dataset.red = "on";
      delete root.dataset.mode;
    } else {
      delete root.dataset.red;
      setAppearance(appearance()); // back to night, day or automatic
    }
    try {
      localStorage.setItem("nightArchive.red", on ? "on" : "off");
    } catch (e) {}
    document.dispatchEvent(new CustomEvent("mode:change"));
    toast(on ? "Night vision on: your eyes stay dark-adapted" : "Night vision off");
  }

  /* ---------- Settings window (js/settings-ui.js, loaded the first time it opens) ---------- */

  let settingsReady = null;
  function openSettings(section) {
    if (!settingsReady) {
      settingsReady = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = "js/settings-ui.js";
        el.onload = resolve;
        el.onerror = () => {
          settingsReady = null;
          reject();
        };
        document.head.appendChild(el);
      });
    }
    settingsReady.then(() => window.NASettings.open(section)).catch(() => toast("Settings couldn't load. Check your connection."));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-settings-open]");
    if (!b) return;
    e.preventDefault();
    const drawer = document.querySelector(".nav-drawer");
    if (drawer && !drawer.hidden) document.querySelector(".nav-toggle").click(); // close the menu first
    openSettings(b.dataset.settingsOpen || "");
  });
  if (location.hash === "#settings") setTimeout(() => openSettings(), 0);

  /* ---------- Toast ---------- */

  let toastTimer;
  function toast(msg) {
    let el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }

  /* ---------- Popover (custom menu) ---------- */

  let openPop = null;

  function closePopover() {
    if (!openPop) return;
    const { el, anchor } = openPop;
    el.classList.remove("is-open");
    anchor.setAttribute("aria-expanded", "false");
    setTimeout(() => el.remove(), 150);
    document.body.classList.remove("sheet-open");
    openPop = null;
  }

  function position(el, anchor) {
    if (window.innerWidth < 640) {
      el.classList.add("is-sheet"); // bottom sheet on phones
      document.body.classList.add("sheet-open");
      return;
    }
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    let left = r.left + window.scrollX;
    left = Math.min(left, window.scrollX + window.innerWidth - w - 16);
    left = Math.max(window.scrollX + 16, left);
    let top = r.bottom + window.scrollY + 8;
    const h = el.offsetHeight;
    if (r.bottom + h + 16 > window.innerHeight && r.top - h - 8 > 0) top = r.top + window.scrollY - h - 8;
    el.style.left = left + "px";
    el.style.top = top + "px";
  }

  /** Opens a styled popover under `anchor`. `build(el, close)` fills it. */
  function popover(anchor, build, opts) {
    const same = openPop && openPop.anchor === anchor;
    closePopover();
    if (same) return;
    const el = document.createElement("div");
    el.className = "popover" + (opts && opts.wide ? " popover-wide" : "");
    el.setAttribute("role", "dialog");
    if (opts && opts.label) el.setAttribute("aria-label", opts.label);
    document.body.appendChild(el);
    build(el, closePopover);
    if (window.innerWidth < 640) {
      const grab = document.createElement("div");
      grab.className = "sheet-grab";
      el.prepend(grab);
    }
    position(el, anchor);
    anchor.setAttribute("aria-expanded", "true");
    openPop = { el, anchor };
    requestAnimationFrame(() => el.classList.add("is-open"));
    const focusable = el.querySelector("[data-autofocus]") || el.querySelector("button, input, [tabindex]");
    if (focusable) focusable.focus({ preventScroll: true });
  }

  document.addEventListener("mousedown", (e) => {
    if (openPop && !openPop.el.contains(e.target) && !openPop.anchor.contains(e.target)) closePopover();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openPop) {
      const a = openPop.anchor;
      closePopover();
      a.focus();
    }
  });
  window.addEventListener("resize", closePopover);

  /** Keyboard ↑ ↓ inside a list of option buttons. */
  function listKeys(listEl) {
    listEl.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...listEl.querySelectorAll(".option:not([hidden])")];
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    });
  }

  /* ---------- Custom select (used for sorting, etc.) ---------- */

  function select(host, options, value, onChange, label) {
    let current = value;
    host.classList.add("select");
    function draw() {
      const opt = options.find((o) => o.value === current) || options[0];
      host.innerHTML =
        '<button type="button" class="select-btn" aria-haspopup="listbox" aria-expanded="false">' +
        (label ? '<span class="select-label">' + esc(label) + "</span>" : "") +
        '<span class="select-value">' + esc(opt.label) + "</span>" + ICON.chev + "</button>";
      host.querySelector(".select-btn").addEventListener("click", (e) => {
        popover(e.currentTarget, (el, close) => {
          el.innerHTML =
            '<div class="option-list" role="listbox">' +
            options
              .map(
                (o) =>
                  '<button type="button" class="option" role="option" aria-selected="' + (o.value === current) + '" data-value="' + esc(o.value) + '">' +
                  '<span class="option-main">' + esc(o.label) + "</span>" + (o.value === current ? ICON.check : "") + "</button>"
              )
              .join("") +
            "</div>";
          listKeys(el.querySelector(".option-list"));
          el.querySelectorAll(".option").forEach((b) =>
            b.addEventListener("click", () => {
              current = b.dataset.value;
              close();
              draw();
              onChange(current);
            })
          );
          const sel = el.querySelector('[aria-selected="true"]');
          if (sel) sel.setAttribute("data-autofocus", "");
        }, { label: label || "Choose" });
      });
    }
    draw();
    return { set: (v) => ((current = v), draw()) };
  }

  /* ---------- Settings bar: location · date · telescope ---------- */

  function locationMenu(el, close) {
    const st = S.get();
    el.innerHTML =
      '<p class="pop-title">Where are you observing from?</p>' +
      '<button type="button" class="pop-action" data-geo>' + ICON.locate + "<span>Use my current location</span></button>" +
      (window.NAMapPicker ? '<button type="button" class="pop-action" data-map>' + ICON.pin + "<span>Pick the exact spot on a world map</span></button>" : "") +
      '<label class="search-field">' + ICON.search + '<input type="text" placeholder="Search a city" aria-label="Search a city" data-autofocus /></label>' +
      '<div class="option-list option-scroll" role="listbox">' +
      P.CITIES.map(
        (c) =>
          '<button type="button" class="option" role="option" data-city="' + esc(c.name) + '" aria-selected="' + (st.place === c.name) + '">' +
          '<span class="option-main">' + esc(c.name) + '<span class="option-sub">' + esc(c.country) + "</span></span>" +
          (st.place === c.name ? ICON.check : "") + "</button>"
      ).join("") +
      '<p class="option-empty" hidden>No city found. Use your location or enter coordinates below.</p>' +
      "</div>" +
      '<details class="pop-more"><summary>Enter coordinates</summary>' +
      '<form class="coord-form">' +
      '<label><span>Latitude</span><input type="number" step="0.01" min="-90" max="90" name="lat" value="' + st.lat + '" required /></label>' +
      '<label><span>Longitude</span><input type="number" step="0.01" min="-180" max="180" name="lon" value="' + st.lon + '" required /></label>' +
      '<button type="submit" class="btn btn-primary btn-sm">Apply</button>' +
      "</form></details>";

    const list = el.querySelector(".option-list");
    listKeys(list);
    const input = el.querySelector(".search-field input");
    input.addEventListener("input", () => {
      const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const q = fold(input.value.trim());
      let shown = 0;
      list.querySelectorAll(".option").forEach((b) => {
        const match = !q || fold(b.textContent).includes(q);
        b.hidden = !match;
        if (match) shown++;
      });
      list.querySelector(".option-empty").hidden = shown > 0;
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        const first = list.querySelector(".option:not([hidden])");
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
      if (e.key === "Enter") {
        const first = list.querySelector(".option:not([hidden])");
        if (first) first.click();
      }
    });
    list.querySelectorAll("[data-city]").forEach((b) =>
      b.addEventListener("click", () => {
        const c = P.CITIES.find((x) => x.name === b.dataset.city);
        close();
        S.set({ lat: c.lat, lon: c.lon, place: c.name });
        toast("Showing the sky from " + c.name);
      })
    );

    const mapBtn = el.querySelector("[data-map]");
    if (mapBtn)
      mapBtn.addEventListener("click", () => {
        close();
        window.NAMapPicker.open();
      });

    const geo = el.querySelector("[data-geo]");
    geo.addEventListener("click", () => {
      if (!navigator.geolocation) return (geo.querySelector("span").textContent = "Location is not available here");
      geo.classList.add("is-loading");
      geo.querySelector("span").textContent = "Finding you…";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          close();
          S.set({ lat: +pos.coords.latitude.toFixed(2), lon: +pos.coords.longitude.toFixed(2), place: "My location", tz: C.device() });
          toast("Showing the sky from your location");
        },
        () => {
          geo.classList.remove("is-loading");
          geo.querySelector("span").textContent = "Location blocked. Pick a city instead";
        },
        { timeout: 10000 }
      );
    });

    el.querySelector(".coord-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const lat = parseFloat(e.target.lat.value);
      const lon = parseFloat(e.target.lon.value);
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return toast("Those coordinates are not valid");
      close();
      S.set({ lat, lon, place: lat.toFixed(2) + "°, " + lon.toFixed(2) + "°" });
      toast("Showing the sky from " + lat.toFixed(2) + "°, " + lon.toFixed(2) + "°");
    });
  }

  function dateMenu(el, close) {
    const selected = S.get().date;
    const today = S.todayStr();
    let view = new Date(selected + "T12:00:00");
    view.setDate(1);

    function draw() {
      const y = view.getFullYear();
      const m = view.getMonth();
      const first = new Date(y, m, 1);
      const offset = (first.getDay() + 6) % 7; // Monday first
      const days = new Date(y, m + 1, 0).getDate();
      let cells = "";
      for (let i = 0; i < offset; i++) cells += "<span></span>";
      for (let d = 1; d <= days; d++) {
        const ds = y + "-" + pad(m + 1) + "-" + pad(d);
        cells +=
          '<button type="button" class="day' + (ds === selected ? " is-selected" : "") + (ds === today ? " is-today" : "") +
          '" data-date="' + ds + '"' + (ds === selected ? " data-autofocus" : "") + ">" + d + "</button>";
      }
      const tomorrow = new Date(today + "T12:00:00");
      tomorrow.setDate(tomorrow.getDate() + 1);
      el.innerHTML =
        '<p class="pop-title">Which night?</p>' +
        '<div class="quick-row">' +
        '<button type="button" class="chip-btn' + (selected === today ? " is-active" : "") + '" data-date="' + today + '">Tonight</button>' +
        '<button type="button" class="chip-btn' + (selected === S.toDateStr(tomorrow) ? " is-active" : "") + '" data-date="' + S.toDateStr(tomorrow) + '">Tomorrow</button>' +
        "</div>" +
        '<div class="cal-head"><button type="button" class="icon-btn" data-month="-1" aria-label="Previous month">' + ICON.left + "</button>" +
        "<strong>" + first.toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { month: "long", year: "numeric" }) + "</strong>" +
        '<button type="button" class="icon-btn" data-month="1" aria-label="Next month">' + ICON.right + "</button></div>" +
        '<div class="cal-grid cal-week">' + ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => "<span>" + d + "</span>").join("") + "</div>" +
        '<div class="cal-grid">' + cells + "</div>";
      el.querySelectorAll("[data-month]").forEach((b) =>
        b.addEventListener("click", () => {
          view.setMonth(view.getMonth() + Number(b.dataset.month));
          draw();
        })
      );
      el.querySelectorAll("[data-date]").forEach((b) =>
        b.addEventListener("click", () => {
          close();
          S.set({ date: b.dataset.date });
          toast("Showing the night of " + new Date(b.dataset.date + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { weekday: "long", day: "numeric", month: "long" }));
        })
      );
    }
    draw();
  }

  function scopeMenu(el, close) {
    const cur = S.get().scope;
    const custom = P.SCOPES.find((x) => x.id === "custom");
    el.innerHTML =
      '<p class="pop-title">Your telescope</p>' +
      '<div class="option-list option-scroll scope-list" role="listbox">' +
      [...new Set(P.SCOPES.map((x) => x.brand || "Smart telescopes"))]
        .map((brand) =>
          '<p class="option-group" role="presentation">' + esc(brand) + "</p>" +
          P.SCOPES.filter((x) => (x.brand || "Smart telescopes") === brand).map((s) => {
            const f = P.scopeFov(s);
            return (
              '<button type="button" class="option" role="option" data-scope="' + s.id + '" aria-selected="' + (s.id === cur) + '"' + (s.id === cur ? " data-autofocus" : "") + ">" +
              '<span class="option-main">' + esc(s.name) +
              '<span class="option-sub">' + fmtAngle(f.w) + " × " + fmtAngle(f.h) + " field · " + s.aperture + " mm · f/" + (s.focal / s.aperture).toFixed(1) + "</span></span>" +
              (s.id === cur ? ICON.check : "") + "</button>"
            );
          }).join("")
        ).join("") +
      "</div>" +
      '<div class="scope-own"><button type="button" class="link-btn" data-custom-open>' + (custom ? "Edit my own setup" : "+ No smart telescope? Add your own telescope or lens") + "</button>" +
      '<a class="link-btn" href="observatory.html#telescope">Full setup on the Observatory page</a></div>';
    listKeys(el.querySelector(".option-list"));
    el.querySelectorAll("[data-scope]").forEach((b) =>
      b.addEventListener("click", () => {
        close();
        S.set({ scope: b.dataset.scope });
        toast("Framing for the " + P.SCOPES.find((x) => x.id === b.dataset.scope).name);
      })
    );
    el.querySelector("[data-custom-open]").addEventListener("click", () => customForm(el, close, custom));
  }

  /** "My own telescope": aperture, focal length and camera → field of view and pixel scale. */
  function customForm(el, close, cur) {
    const v = { aperture: cur ? cur.aperture : 90, focal: cur ? cur.focal : 500, camera: cur ? cur.camera : "apsc" };
    function preview() {
      const cam = P.CAMERAS.find((c) => c.id === v.camera);
      if (!(v.aperture > 0 && v.focal > 0)) return "Enter the aperture and focal length.";
      const f = P.scopeFov({ focal: v.focal, sensorW: cam.w, sensorH: cam.h });
      const scale = (206.265 * cam.pixel) / v.focal;
      return fmtAngle(f.w) + " × " + fmtAngle(f.h) + " field · f/" + (v.focal / v.aperture).toFixed(1) + " · " + scale.toFixed(2) + "″ per pixel";
    }
    el.innerHTML =
      '<p class="pop-title">My own telescope</p>' +
      '<div class="cust-grid">' +
      '<label class="cust-field"><span class="label">Aperture (lens or mirror width)</span><span class="cust-input"><input type="number" inputmode="numeric" min="20" max="600" step="1" value="' + v.aperture + '" data-f="aperture" /> mm</span></label>' +
      '<label class="cust-field"><span class="label">Focal length</span><span class="cust-input"><input type="number" inputmode="numeric" min="100" max="5000" step="10" value="' + v.focal + '" data-f="focal" /> mm</span></label>' +
      "</div>" +
      '<p class="label cust-cam-label">Camera</p>' +
      '<div class="option-list cust-cams" role="radiogroup" aria-label="Camera">' +
      P.CAMERAS.map((c) => '<button type="button" class="option" role="radio" data-cam="' + c.id + '" aria-checked="' + (c.id === v.camera) + '" aria-selected="' + (c.id === v.camera) + '"><span class="option-main">' + esc(c.name) + '<span class="option-sub">' + c.w + " × " + c.h + " mm sensor · " + c.pixel + " µm pixels</span></span>" + (c.id === v.camera ? ICON.check : "") + "</button>").join("") +
      "</div>" +
      '<p class="cust-preview" data-preview>' + preview() + "</p>" +
      '<p class="pop-hint">Printed on the tube, e.g. D=90mm F=500mm.</p>' +
      '<div class="cust-actions"><button type="button" class="btn btn-ghost btn-sm" data-back>Back</button><button type="button" class="btn btn-primary btn-sm" data-save>Use this telescope</button></div>';
    const upd = () => (el.querySelector("[data-preview]").textContent = preview());
    el.querySelectorAll("[data-f]").forEach((i) => i.addEventListener("input", () => {
      v[i.dataset.f] = +i.value;
      upd();
    }));
    el.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => {
      v.camera = b.dataset.cam;
      el.querySelectorAll("[data-cam]").forEach((x) => {
        const on = x === b;
        x.setAttribute("aria-checked", String(on));
        x.setAttribute("aria-selected", String(on));
        const ck = x.querySelector("svg");
        if (on && !ck) x.insertAdjacentHTML("beforeend", ICON.check);
        if (!on && ck) ck.remove();
      });
      upd();
    }));
    el.querySelector("[data-back]").addEventListener("click", () => scopeMenu(el, close));
    el.querySelector("[data-save]").addEventListener("click", () => {
      if (!(v.aperture >= 20 && v.focal >= 100)) return toast("Check the aperture (20 mm or more) and focal length (100 mm or more).");
      const sc = P.setCustomScope(v);
      close();
      S.set({ scope: "custom" });
      toast("Planning for your " + sc.aperture + " mm telescope");
    });
    const first = el.querySelector("input");
    if (first) first.focus();
  }

  function settingsBar(host) {
    if (!host) return;
    const compact = host.dataset.settings === "compact";
    function drawCompact() {
      const st = S.get();
      const scope = P.SCOPES.find((x) => x.id === st.scope) || P.SCOPES[0];
      host.className = "ctx-line";
      host.innerHTML =
        '<button type="button" class="ctx-item" data-set="location" aria-haspopup="dialog" aria-expanded="false" title="Change location">' + ICON.pin + "<span>" + esc(st.place) + "</span></button>" +
        '<span class="ctx-dot" aria-hidden="true">·</span>' +
        '<button type="button" class="ctx-item" data-set="scope" aria-haspopup="dialog" aria-expanded="false" title="Change telescope">' + ICON.scope + "<span>" + esc(scope.name) + "</span></button>" +
        '<span class="ctx-dot" aria-hidden="true">·</span>' +
        '<button type="button" class="ctx-item ctx-night" data-set="date" aria-haspopup="dialog" aria-expanded="false" title="Change night">' + ICON.cal + "<span>" + esc(fmtNight(st.date)) + "</span>" + ICON.chev + "</button>" +
        (clockNote() ? '<span class="ctx-clock">' + clockNote() + "</span>" : "");
      host.querySelector('[data-set="location"]').addEventListener("click", (e) => popover(e.currentTarget, locationMenu, { label: "Location", wide: true }));
      host.querySelector('[data-set="date"]').addEventListener("click", (e) => popover(e.currentTarget, dateMenu, { label: "Night" }));
      host.querySelector('[data-set="scope"]').addEventListener("click", (e) => popover(e.currentTarget, scopeMenu, { label: "Telescope", wide: true }));
    }
    function draw() {
      if (compact) return drawCompact();
      const st = S.get();
      const scope = P.SCOPES.find((x) => x.id === st.scope);
      host.className = "settings-bar";
      host.innerHTML =
        '<button type="button" class="setting" data-set="location" aria-haspopup="dialog" aria-expanded="false">' +
        '<span class="setting-icon">' + ICON.pin + '</span><span class="setting-text"><span class="setting-label">Location</span><span class="setting-value">' + esc(st.place) + "</span></span>" + ICON.chev + "</button>" +
        '<button type="button" class="setting" data-set="date" aria-haspopup="dialog" aria-expanded="false">' +
        '<span class="setting-icon">' + ICON.cal + '</span><span class="setting-text"><span class="setting-label">Night</span><span class="setting-value">' + esc(fmtNight(st.date)) + "</span></span>" + ICON.chev + "</button>" +
        '<button type="button" class="setting" data-set="scope" aria-haspopup="dialog" aria-expanded="false">' +
        '<span class="setting-icon">' + ICON.scope + '</span><span class="setting-text"><span class="setting-label">Telescope</span><span class="setting-value">' + esc(scope.name) + "</span></span>" + ICON.chev + "</button>";
      host.querySelector('[data-set="location"]').addEventListener("click", (e) => popover(e.currentTarget, locationMenu, { label: "Location", wide: true }));
      host.querySelector('[data-set="date"]').addEventListener("click", (e) => popover(e.currentTarget, dateMenu, { label: "Night" }));
      host.querySelector('[data-set="scope"]').addEventListener("click", (e) => popover(e.currentTarget, scopeMenu, { label: "Telescope", wide: true }));
    }
    draw();
    document.addEventListener("sky:change", draw);
  }

  /* ---------- Cards ---------- */

  /**
   * Objects from the whole catalogue have no photo here: a cutout of the DSS2 colour sky survey,
   * from CDS Strasbourg, wide enough that a small object doesn't look bigger or sharper than it is.
   */
  function surveyFov(t) {
    return Math.max(0.25, Math.min(6, (t.size[0] / 60) * 1.7));
  }
  function surveyUrl(t, w) {
    return "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&projection=TAN&coordsys=icrs&format=jpg&width=" + w + "&height=" + Math.round(w * 0.75) +
      "&fov=" + surveyFov(t).toFixed(3) + "&ra=" + (t.ra * 15).toFixed(4) + "&dec=" + t.dec.toFixed(4);
  }
  /** Where the survey picture comes from, for the credit line. */
  function surveyCredit(t) {
    const deg = (t.ra * 15).toFixed(4) + (t.dec < 0 ? " " : " +") + t.dec.toFixed(4);
    return { author: "DSS2, CDS Strasbourg", source: "https://aladin.cds.unistra.fr/AladinLite/?target=" + encodeURIComponent(deg) + "&fov=" + surveyFov(t).toFixed(2) + "&survey=CDS%2FP%2FDSS2%2Fcolor" };
  }
  // No internet, or the survey is down: the quiet placeholder takes its place
  document.addEventListener("error", (e) => {
    const im = e.target;
    const t = im && im.dataset && im.dataset.survey && P.TARGETS.concat(surveyShown).find((x) => x.id === im.dataset.survey);
    if (t) im.outerHTML = placeholder(t, im.className, "NO PICTURE");
  }, true);
  const surveyShown = []; // found by a search but not opened yet: not in P.TARGETS

  function placeholder(t, cls, line) {
    const code = t.code.split(" · ")[0];
    return (
      '<svg class="solar-art photo-pending ' + (cls || "") + '" viewBox="0 0 100 75" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(t.name) + (line ? ", " + line.toLowerCase() : "") + '">' +
      '<rect width="100" height="75" fill="#07070a"/>' +
      '<circle cx="22" cy="18" r=".5" fill="#fff" opacity=".5"/><circle cx="78" cy="14" r=".4" fill="#fff" opacity=".4"/><circle cx="64" cy="58" r=".5" fill="#fff" opacity=".45"/><circle cx="14" cy="55" r=".35" fill="#fff" opacity=".35"/><circle cx="88" cy="46" r=".45" fill="#fff" opacity=".4"/>' +
      '<text x="50" y="' + (line ? 38 : 43) + '" text-anchor="middle" fill="#ffffff" font-family="Funnel Display, Funnel Sans, sans-serif" font-size="' + (line ? 9 : Math.min(16, 112 / code.length).toFixed(1)) + '">' + esc(code) + "</text>" +
      (line ? '<text x="50" y="47" text-anchor="middle" fill="#71717a" font-family="Inter, sans-serif" font-size="3.6" letter-spacing=".3">' + line + "</text>" : "") + "</svg>"
    );
  }

  function photo(t, cls, sizes) {
    if (t.solar && window.NASolarDraw) return window.NASolarDraw.svg(t, cls);
    if (t.extra) {
      const big = cls === "detail-photo";
      // small thumbnails in a list: no request to the survey for each one
      if (!big && parseInt(sizes, 10) < 100) return placeholder(t, cls);
      if (!surveyShown.some((x) => x.id === t.id)) surveyShown.push(t);
      return '<img class="' + (cls || "") + '" data-survey="' + t.id + '" src="' + surveyUrl(t, big ? 1200 : 640) + '" alt="Sky survey picture of ' + esc(t.name) + '" loading="' + (big ? "eager" : "lazy") + '" decoding="async" />';
    }
    if (t.members && !CREDITS[t.id]) {
      // A combined field: the members' photos side by side
      // members that share one photo (same source) show it once
      const seen = new Set();
      // ordered as in the sky: north up, east on the left (larger RA = further east)
      const east = (m) => ((m.ra - t.ra + 36) % 24) - 12;
      const ms = t.members.map((id) => P.TARGETS.find((x) => x.id === id)).filter(Boolean).sort((a, b) => east(b) - east(a)).filter((m) => {
        const src = (CREDITS[m.id] && CREDITS[m.id].source) || m.id;
        if (seen.has(src)) return false;
        seen.add(src);
        return true;
      });
      return (
        '<span class="collage collage-' + ms.length + " " + (cls || "") + '" role="img" aria-label="' + esc(t.name) + ": " + esc(ms.map((m) => m.name).join(", ")) + '">' +
        // the big detail view gets each member's full photo (the 640 px card copies were stretched
        // across the window and looked blurry, 2026-12-06); cards get the small copies
        // --n: north first, for when the big view stacks them (css/mono.css)
        ms.map((m) => (m.nophoto ? '<span class="collage-empty">' + esc(m.code.split(" · ")[0]) + "</span>"
          : cls === "detail-photo" ? '<img src="images/photos/' + m.id + '.jpg" style="--n:' + ms.filter((o) => o.dec > m.dec).length + '" alt="" decoding="async" />'
          : '<img src="images/cards/' + m.id + '-640.jpg" srcset="images/cards/' + m.id + "-640.jpg 640w, images/cards/" + m.id + '-960.jpg 960w" sizes="(max-width: 640px) 50vw, 320px" alt="" loading="lazy" decoding="async" />')).join("") +
        "</span>"
      );
    }
    if (t.nophoto) {
      return placeholder(t, cls, "PHOTO COMING SOON"); // not downloaded yet
    }
    // The big detail photo keeps the full JPEG (it can be zoomed). Everywhere else a smaller JPEG
    // copy (images/cards, 640/960 px, made by scripts/make-cards.sh) is used.
    // The credit is shown in the detail view and on About, so it is not repeated as a tooltip here.
    const alt = "Photo of " + esc(t.name);
    if (cls === "detail-photo") {
      return '<img class="' + cls + '" src="images/photos/' + t.id + '.jpg" alt="' + alt + '" decoding="async" />';
    }
    return (
      '<img class="' + (cls || "") + '" src="images/cards/' + t.id + '-640.jpg" srcset="images/cards/' + t.id + "-640.jpg 640w, images/cards/" + t.id + '-960.jpg 960w"' +
      ' sizes="' + (sizes || "(max-width: 640px) 100vw, 480px") + '" alt="' + alt + '" loading="lazy" decoding="async" />'
    );
  }

  function ratingChip(rating, daytime) {
    const label = RATING_LABEL[rating];
    return '<span class="rating rating-' + rating + '">' + (daytime ? label.replace("tonight", "today") : label) + "</span>";
  }

  /** Thin bar: the night, with the hours this target is well placed highlighted. */
  function visibility(res, night) {
    if (res.daytime) {
      // The Sun: the bar is the day (04:00–24:00), its window highlighted
      const n = res.day.length - 1;
      const at = (d) => (((d - res.day[0].t) / (res.day[n].t - res.day[0].t)) * 100).toFixed(2) + "%";
      const day = res.day.filter((s) => s.sunAlt > 0);
      return (
        '<div class="vis vis-day" aria-hidden="true">' +
        (day.length ? '<span class="vis-dark" style="left:' + at(day[0].t) + ";width:calc(" + at(day[day.length - 1].t) + " - " + at(day[0].t) + ')"></span>' : "") +
        (res.winFrom ? '<span class="vis-win" style="left:' + at(res.winFrom) + ";width:calc(" + at(res.winTo) + " - " + at(res.winFrom) + ')"></span>' : "") +
        "</div>"
      );
    }
    if (night.first < 0) return "";
    const i0 = Math.max(0, night.first - 6);
    const i1 = Math.min(night.samples.length - 1, night.last + 6);
    const pct = (i) => (((i - i0) / (i1 - i0)) * 100).toFixed(2) + "%";
    const win = res.winStart >= 0
      ? '<span class="vis-win" style="left:' + pct(res.winStart) + ";width:calc(" + pct(res.winEnd) + " - " + pct(res.winStart) + ')"></span>'
      : "";
    const best = res.maxIdx >= 0 && res.winStart >= 0 ? '<span class="vis-best" style="left:' + pct(res.maxIdx) + '"></span>' : "";
    return (
      '<div class="vis" aria-hidden="true"><span class="vis-dark" style="left:' + pct(night.first) + ";width:calc(" + pct(night.last) + " - " + pct(night.first) + ')"></span>' +
      win + best + "</div>"
    );
  }

  function card(res, night) {
    const t = res.target;
    const when = res.whenText
      ? res.whenText
      : res.winStart >= 0
      ? fmtTime(night.samples[res.winStart].t) + " – " + fmtTime(night.samples[res.winEnd].t)
      : "Not well placed tonight";
    return (
      '<article class="card' + (t.solar ? " card-solar" : "") + '" data-target="' + t.id + '" tabindex="0" role="button" aria-label="' + esc(t.name) + ", " + (res.daytime ? RATING_LABEL[res.rating].replace("tonight", "today") : RATING_LABEL[res.rating]) + '">' +
      '<div class="card-media">' + photo(t) + "</div>" +
      '<div class="card-body">' + ratingChip(res.rating, res.daytime) +
      '<h3 class="card-title">' + esc(t.name) + "</h3>" +
      '<p class="card-meta">' + esc(P.TYPE_LABELS[t.type]) + " · " + esc(t.code) + "</p>" +
      visibility(res, night) +
      '<p class="card-when">' + when + "</p>" +
      (res.cap && (res.cap.key !== "easy" || res.cap.mosaic) ? '<p class="card-cap is-' + (res.cap.mosaic && res.cap.key === "easy" ? "mosaic" : res.cap.key) + '">' + esc(res.cap.label) + "</p>" : "") +
      "</div></article>"
    );
  }

  /** Accurate framing diagram: the telescope frame and the target, same scale. */
  function framing(t, fov, portrait) {
    const fw = portrait ? fov.h : fov.w;
    const fh = portrait ? fov.w : fov.h;
    const L = t.size[0];
    const Sm = t.size[1];
    const span = Math.max(fw, fh, L, Sm) * 1.18;
    const W = 320;
    const k = W / span;
    const c = W / 2;
    const rx = Math.max((L * k) / 2, 2);
    const ry = Math.max((Sm * k) / 2, 2);
    return (
      '<svg class="framing" viewBox="0 0 ' + W + " " + W + '" role="img" aria-label="' + esc(t.name) + ' compared with the telescope frame, to scale">' +
      '<defs><radialGradient id="fg-' + t.id + '"><stop offset="0" class="fg-in"/><stop offset="1" class="fg-out"/></radialGradient></defs>' +
      '<ellipse cx="' + c + '" cy="' + c + '" rx="' + rx + '" ry="' + ry + '" fill="url(#fg-' + t.id + ')" class="framing-target"/>' +
      '<rect x="' + (c - (fw * k) / 2) + '" y="' + (c - (fh * k) / 2) + '" width="' + fw * k + '" height="' + fh * k + '" class="framing-frame"/>' +
      "</svg>"
    );
  }

  /* ---------- Phone app: offline support + install button ---------- */

  function app() {
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    }

    const btn = document.querySelector("[data-install]");
    if (!btn) return;
    const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (installed()) return; // already opened as the app

    let prompt = null; // Chrome / Edge / Android give us their own install dialog
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      prompt = e;
    });
    window.addEventListener("appinstalled", () => {
      btn.hidden = true;
      toast("Installed. Open Night Archive from your home screen.");
    });

    const ua = navigator.userAgent;
    const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    btn.hidden = false;
    btn.addEventListener("click", async () => {
      if (prompt) {
        prompt.prompt();
        const choice = await prompt.userChoice.catch(() => null);
        prompt = null;
        if (choice && choice.outcome === "dismissed") toast("No problem. The button stays here for later.");
      } else if (iOS) {
        toast("On iPhone: tap the Share button, then “Add to Home Screen”.");
      } else {
        toast("Open your browser’s menu and choose “Install app” or “Add to Home Screen”.");
      }
    });
  }

  /* ---------- Start ---------- */

  header();
  footer();
  app();

  window.NAUI = { appearance, setAppearance, setRed, openSettings, esc, fmtTime, fmtHours, fmtAngle, fmtNight, ICON, moonIcon, toast, popover, select, settingsBar, card, photo, surveyUrl, surveyCredit, ratingChip, visibility, framing, RATING_LABEL };
})();
