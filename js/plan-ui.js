/**
 * "Plan nights" on the Observatory page: pick a project (or any target), see
 * every night of the next weeks rated for it, tap days to plan them.
 * Each planned night shows its window, the Moon and (up to ~8 days ahead)
 * the weather forecast, plus a check against the project's goal.
 *
 *   NAPlanUI.mount(hostElement)  ·  NAPlanUI.show(targetId)
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const P = window.Planner;
  const O = window.NAObs;
  const esc = U.esc;
  const DAY = 86400000;
  const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  let host, targetId = null, monthOffset = 0;
  const wx = {}; // date -> forecast for the target's window (or "none" beyond the forecast)

  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = (s) => new Date(s + "T12:00:00");
  const fmtDay = (s) => parse(s).toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { weekday: "short", day: "numeric", month: "short" });

  /* ---------- Nights, computed once per location and reused for every target ---------- */

  let cache = { key: "", nights: {} };
  function nightFor(date) {
    const st = S.get();
    const key = st.lat.toFixed(2) + "," + st.lon.toFixed(2) + "," + window.NAClock.id();
    if (cache.key !== key) cache = { key, nights: {} };
    if (!cache.nights[date]) cache.nights[date] = P.computeNight(date, st.lat, st.lon);
    return cache.nights[date];
  }

  /** How good one night is for this target. */
  function rate(t, date) {
    const st = S.get();
    const night = nightFor(date);
    if (night.level === "none") return { key: "no", hours: 0, night, note: "No real darkness" };
    const sky = S.sky();
    const r = P.evaluateTarget(t, night, st.lat, st.lon, sky.fov);
    let key;
    if (r.hoursUp < 0.5) key = "no";
    else if (r.moonPenalty > 0.45) key = "moon";
    else if (r.hoursUp >= 2 && r.moonPenalty < 0.25) key = "good";
    else key = "ok";
    return { key, hours: r.hoursUp, night, r };
  }

  /* ---------- Drawing ---------- */

  function target() {
    return P.TARGETS.find((x) => x.id === targetId) || null;
  }

  function choices() {
    const ids = O.projects().filter((id) => P.TARGETS.some((x) => x.id === id));
    if (targetId && !ids.includes(targetId)) ids.unshift(targetId);
    return ids;
  }

  /** Two months side by side, so there are always weeks ahead to choose from. */
  function calendar(t) {
    return (
      '<div class="cal-nav"><button type="button" class="icon-btn" data-month="-1" aria-label="Earlier months"' + (monthOffset <= 0 ? " disabled" : "") + ">" + U.ICON.left + "</button>" +
      '<button type="button" class="icon-btn" data-month="1" aria-label="Later months"' + (monthOffset >= 10 ? " disabled" : "") + ">" + U.ICON.right + "</button></div>" +
      '<div class="cal-months">' + month(t, monthOffset) + month(t, monthOffset + 1) + "</div>" +
      '<p class="d-legend cal-legend"><span class="lg lg-cal-good"></span>Good<span class="lg lg-cal-ok"></span>Possible<span class="lg lg-cal-moon"></span>Bright Moon nearby<span class="lg lg-cal-no"></span>Not possible · bar = hours well placed</p>'
    );
  }

  function month(t, offset) {
    const today = S.todayStr();
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const plannedSet = new Set(O.planned(t.id));
    let cells = "";
    for (let i = 0; i < lead; i++) cells += '<span class="cal-cell is-blank"></span>';
    for (let d = 1; d <= last.getDate(); d++) {
      const date = ymd(new Date(first.getFullYear(), first.getMonth(), d));
      const past = date < today;
      const q = past ? null : rate(t, date);
      const sel = plannedSet.has(date);
      const moon = q ? U.moonIcon(q.night.moonFraction, q.night.moonWaxing, 11) : "";
      const label = q
        ? fmtDay(date) + ": " + (q.key === "no" ? "not possible" : U.fmtHours(q.hours) + " well placed" + (q.key === "moon" ? ", bright Moon nearby" : "")) + (sel ? ", planned" : "")
        : fmtDay(date) + ", past";
      cells +=
        '<button type="button" class="cal-cell' + (past ? " is-past" : " q-" + q.key) + (sel ? " is-sel" : "") + (date === today ? " is-today" : "") + '"' +
        (past ? " disabled" : ' data-day="' + date + '"') + ' aria-pressed="' + sel + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
        '<span class="cal-num">' + d + "</span>" +
        (q ? '<span class="cal-moon">' + moon + '</span><span class="cal-bar"><span style="width:' + Math.min(100, Math.round((q.hours / 8) * 100)) + '%"></span></span>' : "") +
        "</button>";
    }
    const title = first.toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { month: "long", year: "numeric" });
    return (
      '<div class="cal-month"><div class="cal-head"><strong>' + title + "</strong></div>" +
      '<div class="cal-grid">' + WEEKDAYS.map((w) => '<span class="cal-wd">' + w + "</span>").join("") + cells + "</div></div>"
    );
  }

  function wxText(date) {
    const w = wx[date];
    if (w === undefined) return '<span class="plan-wx is-loading">Checking the forecast…</span>';
    if (w === "none") {
      const days = Math.round((parse(date) - parse(S.todayStr())) / DAY);
      return '<span class="plan-wx">Forecast ' + (days > 7 ? "in about " + (days - 7) + " day" + (days - 7 > 1 ? "s" : "") : "soon") + "</span>";
    }
    if (w === "error") return '<span class="plan-wx">Forecast unavailable</span>';
    const k = w.clouds < 20 ? "clear" : w.clouds < 50 ? "fair" : "cloudy";
    return '<span class="plan-wx is-' + k + '">' + (k === "clear" ? "Clear" : k === "fair" ? "Some cloud" : "Cloudy") + " · " + w.clouds + "% cloud" + (w.rain >= 40 ? " · rain " + w.rain + "%" : "") + "</span>";
  }

  function plannedList(t) {
    const today = S.todayStr();
    const days = O.planned(t.id).filter((d) => d >= today);
    if (!days.length) return '<p class="hz-note">Tap the nights you could go out.</p>';
    let hours = 0;
    const rows = days.map((date) => {
      const q = rate(t, date);
      hours += q.key === "no" ? 0 : q.hours;
      const n = q.night;
      const win = q.r && q.r.winStart >= 0 ? U.fmtTime(n.samples[q.r.winStart].t) + " – " + U.fmtTime(n.samples[q.r.winEnd].t) : "—";
      const moon = Math.round(n.moonFraction * 100) + "% Moon" + (q.r && q.r.minMoonSep !== null ? ", " + Math.round(q.r.minMoonSep) + "° away" : ", below the horizon");
      const verdict = { good: "Good night", ok: "Possible", moon: "Bright Moon nearby", no: "Not possible" }[q.key];
      return (
        '<li class="plan-day q-' + q.key + '">' +
        '<span class="plan-date">' + fmtDay(date) + "</span>" +
        '<span class="plan-info"><strong>' + verdict + "</strong>" + (q.key === "no" ? "" : " · " + win + " (" + U.fmtHours(q.hours) + ")") + "<br>" + moon + " · " + wxText(date) + "</span>" +
        '<button type="button" class="link-btn" data-day="' + date + '">Remove</button></li>'
      );
    });
    const goal = O.goal(t), done = O.total(t.id), left = Math.max(0, goal - done);
    // a night's usable shooting time: the window, minus ~30 min to set up and align
    const usable = days.reduce((m, date) => {
      const q = rate(t, date);
      return m + (q.key === "no" ? 0 : Math.max(0, q.hours - 0.5));
    }, 0);
    const enough = usable * 60 >= left;
    return (
      '<p class="plan-sum ' + (left === 0 ? "is-ok" : enough ? "is-ok" : "is-short") + '"><strong>' + days.length + " night" + (days.length > 1 ? "s" : "") + " planned · about " + U.fmtHours(usable) + " of shooting</strong> " +
      (left === 0 ? "Your goal is already reached." : enough ? "Enough for the " + U.fmtHours(left / 60) + " you still need, if the weather holds." : "You still need " + U.fmtHours(left / 60) + ": add " + Math.max(1, Math.ceil((left / 60 - usable) / 2.5)) + " more good night" + (Math.ceil((left / 60 - usable) / 2.5) > 1 ? "s" : "") + ".") +
      "</p><ul class=\"plan-list\">" + rows.join("") + "</ul>"
    );
  }

  /** Fetch the forecast for planned nights inside the forecast range. */
  function loadWeather(t) {
    const W = window.NAWeather;
    if (!W || !W.conditions) return;
    const st = S.get();
    O.planned(t.id).filter((d) => d >= S.todayStr() && wx[d] === undefined).forEach((date) => {
      const q = rate(t, date);
      const n = q.night;
      if (!q.r || q.r.winStart < 0) {
        wx[date] = "none";
        return;
      }
      W.conditions(st.lat, st.lon, n.samples[q.r.winStart].t, n.samples[q.r.winEnd].t)
        .then((w) => {
          wx[date] = w || "none";
          draw();
        })
        .catch(() => {
          wx[date] = "error";
          draw();
        });
    });
  }

  function draw() {
    if (!host) return;
    const ids = choices();
    if (!targetId && ids.length) targetId = ids[0];
    const t = target();
    const picker =
      '<div class="plan-pick"><span class="label">Plan nights for</span><div class="hz-presets">' +
      ids.map((id) => {
        const x = P.TARGETS.find((y) => y.id === id);
        return '<button type="button" class="chip-btn" data-pick="' + id + '" aria-pressed="' + (id === targetId) + '">' + esc(x.name) + "</button>";
      }).join("") +
      '<button type="button" class="chip-btn" data-pick-other>+ Another target</button></div></div>';
    if (!t) {
      host.innerHTML = picker + '<p class="session-empty">Pick a target to see which nights work for it.</p>';
      return;
    }
    host.innerHTML =
      picker +
      '<div class="plan-grid"><div class="plan-cal">' + calendar(t) + '</div><div class="plan-side"><h3 class="plan-title">' + esc(t.name) + "</h3>" + plannedList(t) + "</div></div>";
    loadWeather(t);
  }

  function show(id) {
    targetId = id;
    monthOffset = 0;
    draw();
    const sec = document.getElementById("plan");
    if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function mount(el) {
    host = el;
    const m = location.hash.match(/^#plan=([\w-]+)$/);
    if (m) targetId = m[1];
    draw();
    host.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      if (b.dataset.day && targetId) {
        O.togglePlan(targetId, b.dataset.day);
        return; // plan:change redraws
      }
      if (b.dataset.month) {
        monthOffset = Math.max(0, Math.min(10, monthOffset + +b.dataset.month));
        return draw();
      }
      if (b.dataset.pick) {
        targetId = b.dataset.pick;
        return draw();
      }
      if (b.hasAttribute("data-pick-other") && window.NASearch) {
        window.NASearch.pick((id, name) => {
          if (!P.TARGETS.some((x) => x.id === id)) return U.toast("Night planning works for deep-sky targets. For planets, see the Solar system tab.");
          targetId = id;
          draw();
        }, "Plan nights for which target?");
      }
    });
    document.addEventListener("plan:change", draw);
    document.addEventListener("log:change", draw);
    document.addEventListener("sky:change", () => {
      Object.keys(wx).forEach((k) => delete wx[k]);
      draw();
    });
  }

  window.NAPlanUI = { mount, show };
})();
