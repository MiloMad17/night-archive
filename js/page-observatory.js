/**
 * Observatory page: horizon editor, gear (battery), projects (progress log).
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const O = window.NAObs;
  const P = window.Planner;
  const esc = U.esc;
  const SKIES = [
    ["city", "City", "Bright sky, few stars"],
    ["suburb", "Suburbs", "The Milky Way is hard to see"],
    ["village", "Village", "The Milky Way is clear overhead"],
    ["dark", "Dark site", "Far from any town"],
  ];

  U.settingsBar(document.querySelector("[data-settings]"));

  /* ======================================================
     Summary: where everything stands, at a glance
     ====================================================== */

  /** The folded setup lines show what's chosen, e.g. "My location · Madrid". */
  function drawSummary() {
    const sky = S.sky();
    const hidden = sky.results.filter((r) => r.blockedHours >= 0.5).length;
    const rt = O.runtime({});
    const sc = P.SCOPES.find((x) => x.id === S.get().scope) || P.SCOPES[0];
    const vals = {
      location: esc(S.get().place),
      sky: esc((SKIES.find((x) => x[0] === S.get().skyDark) || SKIES[1])[1]),
      telescope: esc(sc.name),
      horizon: O.hasHorizon() ? (hidden ? "Hides " + hidden + " target" + (hidden > 1 ? "s" : "") + " tonight" : "Set, hides nothing good tonight") : "Open sky",
      gear: "Battery about " + U.fmtHours(rt.hours) + (O.getGear().bankMah ? " with power bank" : ""),
    };
    Object.keys(vals).forEach((k) => {
      const el = document.querySelector('[data-fold-value="' + k + '"]');
      if (el) el.innerHTML = vals[k];
    });
  }

  /* Open the right fold from a link (#location, Settings' "Change" buttons, the old tiles) */
  function openFold(id, scroll) {
    const d = document.getElementById(id);
    if (!d || d.tagName !== "DETAILS") return;
    d.open = true;
    if (!scroll) return;
    // the sections above fill in after load (map, projects), which pushes the fold down:
    // scroll now and once more when they've settled
    requestAnimationFrame(() => d.scrollIntoView({ block: "start" }));
    setTimeout(() => d.scrollIntoView({ block: "start" }), 450);
  }
  if (location.hash) openFold(location.hash.slice(1), true);
  window.addEventListener("hashchange", () => openFold(location.hash.slice(1), true));
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a) openFold(a.getAttribute("href").slice(1), false);
  });

  /* ======================================================
     My sky: how dark it is, clock and language
     ====================================================== */

  const prefsHost = document.querySelector("[data-prefs]");
  function drawPrefs() {
    if (!prefsHost) return;
    const st = S.get();
    const chips = (key, list) =>
      list.map(([v, n]) => '<button type="button" class="chip-btn" data-pref="' + key + '" data-value="' + v + '" aria-pressed="' + (st[key] === v) + '">' + n + "</button>").join("");
    const sky = SKIES.find((x) => x[0] === st.skyDark) || SKIES[1];
    prefsHost.innerHTML =
      '<div class="gear-grid">' +
      '<div class="gear-item"><p class="label">How dark is it where you shoot?</p><div class="hz-presets">' + chips("skyDark", SKIES) + "</div>" +
      '<p class="gear-note">' + sky[2] + ". Changes the total time each target needs.</p>" +
      '<div class="mp-sky" data-sky-atlas hidden></div></div>' +
      '<div class="gear-item"><p class="label">Theme, language and clock</p><p class="gear-note"><a href="#settings" data-settings-open="language">In Settings</a></p></div>' +
      "</div>";
    // what the light pollution atlas says for this place (js/skyglow.js)
    const G = window.NASkyglow, box = prefsHost.querySelector("[data-sky-atlas]");
    if (G)
      G.lookup(st.lat, st.lon).then(
        (r) => {
          if (!r) return;
          box.hidden = false;
          box.innerHTML = G.meter(r);
        },
        () => {}
      );
  }
  if (prefsHost) {
    prefsHost.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pref]");
      if (!b) return;
      const patch = {};
      patch[b.dataset.pref] = b.dataset.value;
      S.set(patch);
      if (b.dataset.pref === "lang") location.reload(); // the whole interface is redrawn in the new language
    });
    document.addEventListener("sky:change", drawPrefs);
    drawPrefs();
  }

  /* ---------- Telescope (telescope-ui.js) ---------- */

  if (window.NAMapPicker) window.NAMapPicker.mount(document.querySelector("[data-map-inline]"));
  if (window.NATelescopeUI) window.NATelescopeUI.mount(document.querySelector("[data-telescope]"));
  if (window.NAPlanUI) window.NAPlanUI.mount(document.querySelector("[data-plan]"));

  /* ---------- Horizon (panorama + camera scan, horizon-ui.js) ---------- */

  if (window.NAHorizonUI) window.NAHorizonUI.mount(document.querySelector("[data-horizon]"));

  /* ======================================================
     Gear: battery + power bank → runtime estimate
     ====================================================== */

  const gearHost = document.querySelector("[data-gear]");
  const BANKS = [[0, "None"], [10000, "10,000 mAh"], [20000, "20,000 mAh"], [26800, "26,800 mAh"], [40000, "40,000 mAh"]];

  function drawGear() {
    const g = O.getGear();
    const rt = O.runtime({});
    const cold = O.runtime({ tempMin: 0 });
    const sc = P.SCOPES.find((x) => x.id === S.get().scope) || P.SCOPES[0];
    const batName = sc.smart === false ? "Battery" : P.scopeShort(sc) + " battery";
    const batNote = sc.battery ? "On a full charge (" + P.scopeShort(sc) + ": up to " + sc.battery.hours + " h)." : "On a full charge (S50: about 6 h).";
    gearHost.innerHTML =
      '<div class="gear-grid">' +
      '<div class="gear-item"><p class="label">' + esc(batName) + " lasts</p>" +
      '<div class="time-step" role="group" aria-label="Battery hours"><button type="button" data-gear-bat="-0.5" aria-label="Half an hour less">−</button><output>' + U.fmtHours(g.batteryHours) + '</output><button type="button" data-gear-bat="0.5" aria-label="Half an hour more">+</button></div>' +
      '<p class="gear-note">' + esc(batNote) + "</p></div>" +
      '<div class="gear-item"><p class="label">Power bank</p><div class="hz-presets">' +
      BANKS.map(([v, n]) => '<button type="button" class="chip-btn" data-gear-bank="' + v + '" aria-pressed="' + (g.bankMah === v) + '">' + n + "</button>").join("") +
      '</div></div>' +
      '<div class="gear-item"><p class="label">Dew heater</p>' +
      '<label class="switch"><input type="checkbox" data-gear-dew' + (g.dewHeater ? " checked" : "") + ' /><span class="switch-track"></span>Usually on</label>' +
      '<p class="gear-note">Uses about a fifth of the battery.</p></div>' +
      "</div>" +
      '<div class="gear-sum"><span class="battery-icon" aria-hidden="true"><span style="width:' + Math.min(100, Math.round((rt.hours / 14) * 100)) + '%"></span></span>' +
      "<p><strong>About " + U.fmtHours(rt.hours) + " of imaging</strong>" + (g.bankMah ? " (" + U.fmtHours(rt.own) + " battery + " + U.fmtHours(rt.bank) + " power bank)" : "") +
      ". On a night below 0°C, about " + U.fmtHours(cold.hours) + ".</p></div>";
  }

  gearHost.addEventListener("click", (e) => {
    const b = e.target.closest("[data-gear-bat]");
    if (b) {
      const g = O.getGear();
      O.setGear({ batteryHours: Math.max(1, Math.min(24, g.batteryHours + +b.dataset.gearBat)) });
    }
    const k = e.target.closest("[data-gear-bank]");
    if (k) O.setGear({ bankMah: +k.dataset.gearBank });
  });
  gearHost.addEventListener("change", (e) => {
    if (e.target.matches("[data-gear-dew]")) O.setGear({ dewHeater: e.target.checked });
  });

  /* ======================================================
     Projects: progress per target
     ====================================================== */

  const projHost = document.querySelector("[data-projects]");
  let openProject = null;

  function targetOf(id) {
    const t = P.TARGETS.find((x) => x.id === id);
    if (t) return t;
    const sky = S.sky();
    return sky.solarById && sky.solarById[id] ? sky.solarById[id].target : { id, name: id, type: "" };
  }

  /*
   * Log time right in the project row (2026-12-07: "Log time" only opened the target's window).
   * Which night: in the morning you're usually logging last night, in the evening tonight.
   */
  let logOpen = null; // project with its log panel open
  let logNight = window.NAClock.parts(new Date()).h < 14 ? "last" : "tonight";
  let lastLog = null; // { id, k, minutes } for Undo
  function logDateFor(which) {
    return window.NAClock.addDays(window.NAClock.dateStr(new Date()), which === "last" ? -1 : 0);
  }
  function logPanel(r) {
    const night = (v, label) => '<button type="button" data-proj-night="' + v + '" aria-pressed="' + (logNight === v) + '">' + label + "</button>";
    return (
      '<div class="proj-log" role="group" aria-label="Log time for ' + esc(r.t.name) + '">' +
      '<div class="seg" role="group" aria-label="Which night">' + night("last", "Last night") + night("tonight", "Tonight") + "</div>" +
      '<span class="proj-log-chips">' +
      [15, 30, 60, 120].map((m) => '<button type="button" class="chip-btn" data-proj-time="' + r.id + ":" + m + '">+' + (m < 60 ? m + " min" : m / 60 + " h") + "</button>").join("") +
      "</span>" +
      (lastLog && lastLog.id === r.id
        ? '<span class="proj-log-last">Added ' + U.fmtHours(lastLog.minutes / 60) + ' <button type="button" class="link-btn" data-proj-undo>Undo</button></span>'
        : "") +
      "</div>"
    );
  }

  function drawProjects() {
    const ids = O.projects();
    const sky = S.sky();
    const fmtD = (d) => new Date(d + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
    const backup =
      '<div class="proj-backup">' +
      '<button type="button" class="btn btn-ghost btn-sm" data-backup="save">Download a backup</button>' +
      '<label class="btn btn-ghost btn-sm">Restore a backup<input type="file" accept="application/json,.json" data-backup="load" hidden /></label>' +
      '<span class="gear-note">Saved only in this browser.</span></div>';
    const addBtn = '<button type="button" class="btn btn-primary btn-sm proj-add" data-proj-add>+ Add a project</button>';
    if (!ids.length) {
      projHost.innerHTML =
        '<p class="session-empty">No projects yet.</p>' +
        addBtn + backup;
      return;
    }
    const rows = ids
      .map((id) => {
        const t = targetOf(id);
        const done = O.total(id);
        const goal = O.goal(t);
        const list = O.entries(id);
        return { id, t, done, goal, list, last: list[0] ? list[0].date : "" };
      })
      .sort((a, b) => (a.last < b.last ? 1 : -1));
    const totalAll = rows.reduce((m, r) => m + r.done, 0);
    projHost.innerHTML =
      '<div class="proj-head"><p class="proj-sum">' + rows.length + " project" + (rows.length > 1 ? "s" : "") + " · " + U.fmtHours(totalAll / 60) + " collected in total</p>" + addBtn + "</div>" +
      '<ul class="proj-list">' +
      rows
        .map((r) => {
          const pct = Math.min(100, Math.round((r.done / r.goal) * 100));
          const res = sky.byId[r.id] || (sky.solarById || {})[r.id];
          const open = openProject === r.id;
          return (
            '<li class="proj' + (pct >= 100 ? " is-done" : "") + '">' +
            '<span class="proj-photo" data-target="' + r.id + '" tabindex="0" role="button" aria-label="' + esc(r.t.name) + ' details">' + (r.t.ra != null || r.t.solar ? U.photo(r.t) : "") + "</span>" +
            '<div class="proj-main">' +
            '<div class="proj-top"><span class="proj-name" data-target="' + r.id + '" tabindex="0" role="button">' + esc(r.t.name) + "</span>" +
            (res ? U.ratingChip(res.rating, res.daytime) : "") + "</div>" +
            '<div class="pbar' + (pct >= 100 ? " is-done" : "") + '"><span style="width:' + pct + '%"></span></div>' +
            '<div class="proj-meta"><span>' + U.fmtHours(r.done / 60) + " of " + U.fmtHours(r.goal / 60) + (pct >= 100 ? " · goal reached" : " · " + U.fmtHours((r.goal - r.done) / 60) + " to go") + "</span>" +
            '<span class="proj-goal">Goal <span class="time-step" role="group" aria-label="Goal"><button type="button" data-goal="' + r.id + ':-30" aria-label="30 minutes less">−</button><output>' + U.fmtHours(r.goal / 60) + '</output><button type="button" data-goal="' + r.id + ':30" aria-label="30 minutes more">+</button></span></span>' +
            '<span class="proj-next" data-proj-next="' + r.id + '"></span>' +
            (r.list.length ? '<button type="button" class="link-btn" data-proj-toggle="' + r.id + '" aria-expanded="' + open + '">' + r.list.length + " night" + (r.list.length > 1 ? "s" : "") + (open ? " ↑" : " ↓") + "</button>" : '<span class="proj-none">No nights logged yet</span>') + "</div>" +
            '<div class="proj-actions">' +
            '<button type="button" class="link-btn" data-proj-log="' + r.id + '" aria-expanded="' + (logOpen === r.id) + '">' + (logOpen === r.id ? "Done" : "Log time") + "</button>" +
            '<button type="button" class="link-btn" data-proj-plan="' + r.id + '">' + (O.nextPlanned(r.id) ? "Next night: " + new Date(O.nextPlanned(r.id) + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Plan nights") + "</button>" +
            '<button type="button" class="link-btn" data-proj-change="' + r.id + '">Change target</button>' +
            '<button type="button" class="link-btn proj-remove" data-proj-remove="' + r.id + '">Remove</button></div>' +
            (logOpen === r.id ? logPanel(r) : "") +
            (open
              ? '<ul class="proj-entries">' +
                r.list.map((e) => "<li><span>" + fmtD(e.date) + "</span><span>" + U.fmtHours(e.minutes / 60) + '</span><button type="button" class="link-btn" data-entry-del="' + e.k + '">Remove</button></li>').join("") +
                "</ul>"
              : "") +
            "</div></li>"
          );
        })
        .join("") +
      "</ul>" +
      backup;
    fillNextNights(rows.filter((r) => r.done < r.goal && r.t.ra != null));
  }

  /** "Clear nights for it: Fri, Sat": the next 7 nights with good weather (7/10 or more)
   *  when the target is also up for at least 1.5 hours. */
  let nextToken = 0;
  async function fillNextNights(rows) {
    if (!rows.length || !window.NAWeather) return;
    const token = ++nextToken;
    const st = S.get();
    let nights;
    try {
      nights = await window.NAWeather.week(st.lat, st.lon, 7);
    } catch (e) {
      return; // offline: simply leave it out
    }
    if (token !== nextToken) return;
    const scope = P.SCOPES.find((x) => x.id === st.scope) || P.SCOPES[0];
    const fov = P.scopeFov(scope);
    const good = nights.filter((n) => n.rating >= 7 && !n.noDarkness).map((n) => ({ n, night: P.computeNight(n.dateStr, st.lat, st.lon) }));
    rows.forEach((r) => {
      const el = projHost.querySelector('[data-proj-next="' + r.id + '"]');
      if (!el) return;
      const days = good
        .filter((g) => {
          const ev = P.evaluateTarget(r.t, g.night, st.lat, st.lon, fov);
          return ev.hoursUp >= 1.5 && ev.rating !== "poor";
        })
        .map((g) => (g.n.dateStr === S.todayStr() ? "tonight" : new Date(g.n.dateStr + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { weekday: "short" })));
      el.textContent = days.length ? "Clear nights for it: " + days.slice(0, 4).join(", ") : "No clear nights for it this week";
    });
  }

  projHost.addEventListener("click", (e) => {
    if (e.target.closest("[data-proj-add]")) {
      if (!window.NASearch) return;
      return window.NASearch.pick((id, name) => {
        O.addProject(id);
        U.toast(name + " added to your projects");
      }, "Which target do you want to work on?");
    }
    const lg = e.target.closest("[data-proj-log]");
    if (lg) {
      logOpen = logOpen === lg.dataset.projLog ? null : lg.dataset.projLog;
      return drawProjects();
    }
    const nt = e.target.closest("[data-proj-night]");
    if (nt) {
      logNight = nt.dataset.projNight;
      return drawProjects();
    }
    const tm = e.target.closest("[data-proj-time]");
    if (tm) {
      const [id, m] = tm.dataset.projTime.split(":");
      const entry = O.addLog(id, +m, logDateFor(logNight));
      if (entry) {
        lastLog = { id, k: entry.k, minutes: +m };
        U.toast("Added " + U.fmtHours(+m / 60) + " to " + targetOf(id).name + (logNight === "last" ? ", last night" : ", tonight"));
        drawProjects(); // again, now with Undo (the log:change redraw ran before lastLog was set)
      }
      return;
    }
    if (e.target.closest("[data-proj-undo]") && lastLog) {
      O.removeLog(lastLog.k);
      lastLog = null;
      U.toast("Undone");
      return;
    }
    const pl = e.target.closest("[data-proj-plan]");
    if (pl && window.NAPlanUI) return window.NAPlanUI.show(pl.dataset.projPlan);
    const ch = e.target.closest("[data-proj-change]");
    if (ch && window.NASearch) {
      const from = ch.dataset.projChange;
      return window.NASearch.pick((to, name) => {
        if (to === from) return;
        if (O.isProject(to)) return U.toast(name + " is already a project. Remove one of them first.");
        O.moveProject(from, to);
        U.toast("Project moved to " + name + ", with its nights and goal");
      }, "Move this project to which target?");
    }
    const rm = e.target.closest("[data-proj-remove]");
    if (rm) {
      // two clicks, so a project is never deleted by accident
      if (!rm.classList.contains("is-confirm")) {
        rm.classList.add("is-confirm");
        rm.textContent = "Click again to remove";
        setTimeout(() => {
          if (rm.isConnected) {
            rm.classList.remove("is-confirm");
            rm.textContent = "Remove";
          }
        }, 3000);
        return;
      }
      O.removeProject(rm.dataset.projRemove);
      U.toast("Project removed");
      return;
    }
    const g = e.target.closest("[data-goal]");
    if (g) {
      const [id, d] = g.dataset.goal.split(":");
      O.setGoal(id, Math.max(15, O.goal(targetOf(id)) + +d));
      return;
    }
    const tg = e.target.closest("[data-proj-toggle]");
    if (tg) {
      openProject = openProject === tg.dataset.projToggle ? null : tg.dataset.projToggle;
      return drawProjects();
    }
    const del = e.target.closest("[data-entry-del]");
    if (del) {
      O.removeLog(del.dataset.entryDel);
      U.toast("Night removed");
      return;
    }
    if (e.target.closest('[data-backup="save"]')) {
      const blob = new Blob([JSON.stringify(O.backup(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "night-archive-backup-" + S.todayStr() + ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      U.toast("Backup saved to your downloads");
    }
  });
  projHost.addEventListener("change", (e) => {
    const input = e.target.closest('[data-backup="load"]');
    if (!input || !input.files[0]) return;
    input.files[0]
      .text()
      .then((txt) => {
        O.restore(JSON.parse(txt));
        U.toast("Backup restored");
      })
      .catch((err) => U.toast(err && err.message && err.message.includes("Night Archive") ? err.message : "That file couldn't be read as a backup."));
    input.value = "";
  });

  /* ---------- Start ---------- */

  function drawAll() {
    drawSummary();
    drawGear();
    drawProjects();
  }
  drawAll();
  document.addEventListener("sky:change", () => {
    drawGear(); // the battery is named after your telescope
    drawSummary();
    drawProjects();
  });
  document.addEventListener("horizon:change", drawSummary);
  document.addEventListener("gear:change", () => {
    drawGear();
    drawSummary();
  });
  document.addEventListener("plan:change", drawProjects);
  document.addEventListener("log:change", () => {
    drawProjects();
    drawSummary();
  });
  if (location.hash) {
    const el = document.getElementById(location.hash.slice(1));
    if (el) setTimeout(() => el.scrollIntoView({ block: "start" }), 60);
  }
})();
