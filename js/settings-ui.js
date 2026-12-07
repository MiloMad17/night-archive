/**
 * Settings window: opens over the page from the menu (Menu → Settings, or any address ending
 * in #settings). Sections on the left, options on the right, like a desktop app's settings.
 * Loaded by ui.js the first time it's opened. Everything is saved in this browser only.
 *
 *   NASettings.open("appearance")
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const P = window.Planner;
  const esc = U.esc;

  const SECTIONS = [
    ["setup", "Your setup", '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'],
    ["appearance", "Appearance", '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor"/>'],
    ["language", "Language and time", '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.3 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.3-3.5-8.5s1-5.9 3.5-8.5z"/>'],
    ["data", "Your data", '<ellipse cx="12" cy="6" rx="7.5" ry="2.5"/><path d="M4.5 6v12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5V6M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"/>'],
  ];
  const icon = (d) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";

  let dlg = null;
  let section = "setup";

  const row = (title, desc, control) =>
    '<div class="set-row"><div class="set-text"><p class="set-title">' + title + "</p>" + (desc ? '<p class="set-desc">' + desc + "</p>" : "") + "</div>" +
    '<div class="set-control">' + control + "</div></div>";
  const seg = (key, list, current) =>
    '<div class="set-seg" role="group">' +
    list.map(([v, l]) => '<button type="button" data-set="' + key + '" data-value="' + v + '" aria-pressed="' + (String(current) === String(v)) + '">' + l + "</button>").join("") +
    "</div>";
  const link = (href, label) => '<a class="set-btn" href="' + href + '">' + label + "</a>";

  function body() {
    const st = S.get();
    if (section === "setup") {
      const sc = P.SCOPES.find((x) => x.id === st.scope) || P.SCOPES[0];
      const O = window.NAObs;
      const rt = O && O.runtime ? O.runtime({}) : null;
      return (
        '<h3 class="set-h">Your setup</h3>' +
        row("Location", esc(st.place) + " · " + st.lat.toFixed(2) + "°, " + st.lon.toFixed(2) + "°", link("observatory.html#location", "Change")) +
        row("Telescope", esc(sc.name), link("observatory.html#telescope", "Change")) +
        row("Sky darkness", "Changes the total time each target needs.",
          seg("skyDark", [["city", "City"], ["suburb", "Suburbs"], ["village", "Village"], ["dark", "Dark site"]], st.skyDark)) +
        (rt ? row("Battery", "About " + U.fmtHours(rt.hours) + " of imaging a night.", link("observatory.html#gear", "Change")) : "") +
        row("Horizon", "Walls, trees or roofs that hide part of your sky.", link("observatory.html#horizon", "Set up"))
      );
    }
    if (section === "appearance") {
      const red = document.documentElement.dataset.red === "on";
      return (
        '<h3 class="set-h">Appearance</h3>' +
        row("Theme", "Automatic: day mode in daylight, night mode from dusk to dawn where you are.",
          seg("mode", [["dark", "Night"], ["light", "Day"], ["auto", "Automatic"]], U.appearance())) +
        row("Night vision", "Turns the whole site red, so your eyes stay used to the dark outside.",
          '<label class="switch"><input type="checkbox" data-red' + (red ? " checked" : "") + ' aria-label="Night vision" /><span class="switch-track"></span></label>')
      );
    }
    if (section === "language") {
      return (
        '<h3 class="set-h">Language and time</h3>' +
        row("Language", "Object names and Wikipedia texts stay in English.", seg("lang", [["en", "English"], ["es", "Español"]], st.lang)) +
        row("Clock", "Now: " + U.fmtTime(new Date()), seg("clock", [["auto", "Automatic"], ["24", "24-hour"], ["12", "12-hour"]], st.clock))
      );
    }
    return (
      '<h3 class="set-h">Your data</h3>' +
      row("Saved in this browser", "No account and no cookies. Your settings, plans and projects never leave this device.", "") +
      row("Backup", "Move your projects to another device with a backup file.", link("observatory.html#projects", "Open"))
    );
  }

  function draw() {
    if (!dlg) return;
    dlg.querySelector(".set-nav").innerHTML = SECTIONS.map(
      ([id, label, d]) => '<button type="button" data-section="' + id + '" aria-current="' + (id === section) + '">' + icon(d) + "<span>" + label + "</span></button>"
    ).join("");
    dlg.querySelector(".set-body").innerHTML = body();
  }

  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "set-dialog";
    dlg.setAttribute("aria-labelledby", "set-title");
    dlg.innerHTML =
      '<div class="set-head"><h2 id="set-title">Settings</h2>' +
      '<button type="button" class="set-close" data-close aria-label="Close settings">' + U.ICON.close + "</button></div>" +
      '<div class="set-main"><nav class="set-nav" aria-label="Settings sections"></nav><div class="set-body"></div></div>';
    document.body.appendChild(dlg);

    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || e.target.closest("[data-close]")) return close(); // backdrop or ×
      const sec = e.target.closest("[data-section]");
      if (sec) {
        section = sec.dataset.section;
        return draw();
      }
      const b = e.target.closest("[data-set]");
      if (!b) return;
      const k = b.dataset.set, v = b.dataset.value;
      if (k === "mode") U.setAppearance(v);
      else {
        const patch = {};
        patch[k] = v;
        S.set(patch);
        if (k === "lang") return location.reload(); // the whole interface is redrawn in the new language
      }
      draw();
    });
    dlg.addEventListener("change", (e) => {
      if (e.target.matches("[data-red]")) {
        U.setRed(e.target.checked);
        draw();
      }
    });
    dlg.addEventListener("close", () => {
      document.documentElement.classList.remove("set-open");
      if (location.hash === "#settings") history.replaceState(null, "", location.pathname + location.search);
    });
    document.addEventListener("sky:change", draw);
  }

  function open(sec) {
    if (!dlg) build();
    if (sec) section = sec;
    draw();
    document.documentElement.classList.add("set-open");
    if (!dlg.open) dlg.showModal();
  }
  function close() {
    if (dlg && dlg.open) dlg.close();
  }

  window.NASettings = { open, close };
})();
