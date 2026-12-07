/**
 * Home: one question, three settings, one top pick, six more, routines.
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const U = window.NAUI;
  const R = window.NARoutines;
  const esc = U.esc;

  U.settingsBar(document.querySelector("[data-settings]"));

  function nightStrip(sky) {
    const n = sky.night;
    const el = document.getElementById("night-strip");
    if (n.level === "none") {
      el.innerHTML = "<span>The sky does not get properly dark on this night here.</span>";
      return;
    }
    const pct = Math.round(n.moonFraction * 100);
    const good = sky.results.filter((r) => r.rating !== "poor").length;
    el.innerHTML =
      "<span>Dark <strong>" + U.fmtTime(n.darkStart) + " – " + U.fmtTime(n.darkEnd) + "</strong></span>" +
      "<span>" + U.moonIcon(n.moonFraction, n.moonWaxing, 18) + "Moon <strong>" + pct + "%</strong>" +
      (n.moonUpFrac === 0 ? " · down all night" : "") + "</span>" +
      "<span><strong>" + good + "</strong> targets well placed</span>";
  }

  /*
   * Night timeline: one band from sunset to sunrise. Rows: how dark the sky is (twilight greys
   * to black), clouds hour by hour (forecast, when it loads), when the Moon is up (brighter =
   * fuller Moon), and the hours the top three targets are well placed. A line marks "now".
   */
  function skyShade(alt) {
    // sun altitude -> grey: daylight, civil, nautical, astronomical twilight, dark
    if (alt > 0) return "#5c5c5c";
    if (alt > -6) return "#3d3d3d";
    if (alt > -12) return "#242424";
    if (alt > -18) return "#121212";
    return "#000";
  }
  let tlToken = 0;
  function timeline(sky) {
    const el = document.getElementById("night-tl");
    if (!el) return;
    const n = sky.night;
    if (n.level === "none") {
      el.innerHTML = "";
      return;
    }
    const sm = n.samples;
    // from an hour before darkness to an hour after it
    const a = Math.max(0, n.first - 6), b = Math.min(sm.length - 1, n.last + 6);
    const t0 = sm[a].t.getTime(), t1 = sm[b].t.getTime();
    const pct = (t) => (((t instanceof Date ? t.getTime() : t) - t0) / (t1 - t0)) * 100;
    const clamp = (x) => Math.max(0, Math.min(100, x));
    // sky band as a gradient, one colour stop per 10-minute sample
    const stops = [];
    for (let i = a; i <= b; i++) stops.push(skyShade(sm[i].sunAlt) + " " + pct(sm[i].t).toFixed(2) + "%");
    // Moon: stretches where it's above the horizon
    const moonBars = [];
    let start = null;
    for (let i = a; i <= b + 1; i++) {
      const up = i <= b && sm[i].moonAlt > 0;
      if (up && start === null) start = i;
      if (!up && start !== null) {
        moonBars.push([start, i - 1]);
        start = null;
      }
    }
    const moonPct = Math.round(n.moonFraction * 100);
    const moonOp = (0.25 + 0.75 * n.moonFraction).toFixed(2);
    // hour ticks
    const ticks = [];
    const first = new Date(t0);
    first.setMinutes(0, 0, 0);
    for (let t = first.getTime() + 3600000; t < t1; t += 3600000) {
      const h = new Date(t).getHours();
      if (h % 2 === 0) ticks.push('<span class="tl-tick" style="left:' + pct(t).toFixed(2) + '%">' + U.fmtTime(new Date(t)).replace(/:00/, "") + "</span>");
    }
    const now = Date.now();
    const nowLine = now > t0 && now < t1 ? '<span class="tl-now" style="left:' + pct(now).toFixed(2) + '%"><em>Now</em></span>' : "";
    const top = sky.results.filter((r) => r.winStart >= 0).slice(0, 3);
    const row = (label, track, cls) =>
      '<div class="tl-row ' + (cls || "") + '"><span class="tl-label">' + label + '</span><div class="tl-track">' + track + "</div></div>";
    el.innerHTML =
      row("Sky", '<div class="tl-sky" style="background:linear-gradient(to right,' + stops.join(",") + ')"></div>' +
        '<span class="tl-dark" style="left:' + clamp(pct(n.darkStart)).toFixed(2) + "%;width:" + (clamp(pct(n.darkEnd)) - clamp(pct(n.darkStart))).toFixed(2) + '%"><em>Dark ' + U.fmtTime(n.darkStart) + " – " + U.fmtTime(n.darkEnd) + "</em></span>", "is-sky") +
      row("Clouds", '<div class="tl-clouds" id="tl-clouds"><span class="tl-wait">Loading the forecast…</span></div>', "is-clouds") +
      row("Moon " + moonPct + "%", moonBars.length
        ? moonBars.map(([s, e]) => '<span class="tl-bar tl-moon" style="left:' + pct(sm[s].t).toFixed(2) + "%;width:" + (pct(sm[e].t) - pct(sm[s].t)).toFixed(2) + "%;opacity:" + moonOp + '"></span>').join("")
        : '<span class="tl-none">Below the horizon all night</span>', "is-moon") +
      top.map((r) =>
        row('<button type="button" class="tl-name" data-target="' + r.target.id + '">' + esc(r.target.name) + "</button>",
          '<span class="tl-bar tl-target" data-target="' + r.target.id + '" role="button" tabindex="0" aria-label="' + esc(r.target.name) + " well placed " + U.fmtTime(sm[r.winStart].t) + " to " + U.fmtTime(sm[r.winEnd].t) + '" style="left:' + clamp(pct(sm[r.winStart].t)).toFixed(2) + "%;width:" + Math.max(1, clamp(pct(sm[r.winEnd].t)) - clamp(pct(sm[r.winStart].t))).toFixed(2) + '%">' +
          '<em class="tl-times">' + U.fmtTime(sm[r.winStart].t) + " – " + U.fmtTime(sm[r.winEnd].t) + '</em><em class="tl-nm">' + esc(r.target.name) + "</em></span>", "is-target")
      ).join("") +
      '<div class="tl-row tl-axis"><span class="tl-label"></span><div class="tl-track">' + ticks.join("") + nowLine + "</div></div>";
    // the "now" line runs the full height of the timeline
    el.style.setProperty("--tl-h", el.getBoundingClientRect().height - 18 + "px");
    // clouds arrive later from the forecast (same data as the Weather page)
    const token = ++tlToken;
    const W = window.NAWeather;
    const st = S.get();
    if (!W) return;
    W.week(st.lat, st.lon, 2)
      .then((list) => {
        if (token !== tlToken) return;
        const host = document.getElementById("tl-clouds");
        const night = list.find((x) => x.dateStr === st.date);
        if (!host) return;
        if (!night) {
          host.innerHTML = '<span class="tl-none">Beyond the forecast</span>';
          return;
        }
        host.innerHTML = night.hours
          .filter((h) => h.t.getTime() >= t0 - 1800000 && h.t.getTime() <= t1)
          .map((h) => '<span class="tl-cloud" style="left:' + clamp(pct(h.t.getTime() - 1800000)).toFixed(2) + "%;width:" + (100 * 3600000 / (t1 - t0)).toFixed(2) + "%;opacity:" + Math.min(0.95, 0.06 + h.clouds / 100).toFixed(2) + '" title="' + U.fmtTime(h.t) + ": " + h.clouds + '% clouds"></span>')
          .join("") + '<span class="tl-cloud-sum">' + esc(night.verdict.label) + " · " + night.rating + "/10</span>";
      })
      .catch(() => {
        const host = document.getElementById("tl-clouds");
        if (host && token === tlToken) host.innerHTML = '<span class="tl-none">Forecast unavailable</span>';
      });
  }

  function feature(sky) {
    const el = document.getElementById("feature");
    const r = sky.results[0];
    if (!r) {
      el.innerHTML = '<div class="empty">No darkness tonight at this location. Try another date.</div>';
      return;
    }
    const t = r.target;
    const n = sky.night;
    el.innerHTML =
      '<article class="feature reveal" data-target="' + t.id + '" tabindex="0" role="button" aria-label="' + esc(t.name) + ', details">' +
      '<div class="feature-media">' + U.photo(t, "", "(max-width: 900px) 100vw, 720px") + "</div>" +
      '<div class="feature-body">' +
      '<p class="eyebrow">' + esc(P.TYPE_LABELS[t.type]) + " · " + esc(t.code) + "</p>" +
      '<h3 class="feature-title">' + esc(t.name) + "</h3>" +
      '<p class="feature-reason">' + esc(P.reason(r, n)) + ".</p>" +
      '<dl class="feature-facts">' +
      "<div><dt>Best at</dt><dd>" + U.fmtTime(n.samples[r.maxIdx].t) + "</dd></div>" +
      "<div><dt>Height</dt><dd>" + Math.round(r.maxAlt) + "°</dd></div>" +
      "<div><dt>Framing</dt><dd>" + esc(r.fit.label) + "</dd></div>" +
      "</dl>" +
      '<button type="button" class="btn btn-primary" data-target="' + t.id + '">See details</button>' +
      "</div></article>";
  }

  function picks(sky) {
    const el = document.getElementById("picks");
    el.innerHTML = sky.results.slice(1, 7).map((r) => U.card(r, sky.night)).join("");
  }

  function routines(sky) {
    const el = document.getElementById("routine-teaser");
    if (!el) return;
    const list = R.build(sky).filter((r) => r.ok);
    list.sort((a, b) => (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0));
    el.innerHTML = list
      .slice(0, 3)
      .map(
        (r) =>
          '<a class="routine" href="routines.html#' + r.id + '" style="text-decoration:none">' +
          '<div class="routine-thumbs">' + r.steps.slice(0, 4).map((s) => U.photo(s.res.target, "", "120px")).join("") + "</div>" +
          '<div class="routine-info">' +
          '<span class="routine-tag' + (r.recommended ? " is-recommended" : "") + '">' + (r.recommended ? "Recommended tonight" : r.tag) + "</span>" +
          '<h3 class="routine-title">' + esc(r.title) + "</h3>" +
          '<p class="routine-desc">' + esc(r.desc) + "</p>" +
          '<div class="routine-meta"><span>' + r.steps.length + " targets · " + U.fmtTime(r.from) + "–" + U.fmtTime(r.to) + '</span><span class="link-arrow">Open plan →</span></div>' +
          "</div></a>"
      )
      .join("");
  }

  function render() {
    const sky = S.sky();
    document.getElementById("hero-date").textContent =
      new Date(sky.settings.date + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { weekday: "long", day: "numeric", month: "long" });
    nightStrip(sky);
    timeline(sky);
    feature(sky);
    picks(sky);
    routines(sky);
  }

  render();
  document.addEventListener("sky:change", render);
})();
