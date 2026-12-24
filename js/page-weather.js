/**
 * Weather page: tonight's rating (1–10) in big, then the next nights.
 * Follows the "Night" setting; clicking a night in the list changes it too.
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const W = window.NAWeather;
  const esc = U.esc;
  const I = window.NAWxIcon;

  U.settingsBar(document.querySelector("[data-settings]"));

  const main = document.getElementById("wx-main");
  const list = document.getElementById("wx-list");
  const meta = document.getElementById("wx-meta");
  let nights = [];
  let selected = 0;

  function dayName(dateStr, i) {
    if (i === 0) return "Tonight";
    if (i === 1) return "Tomorrow";
    return new Date(dateStr + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { weekday: "long" });
  }
  const dayDate = (dateStr) => new Date(dateStr + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : [], { day: "numeric", month: "short" });

  /** Ten blocks, the first `n` filled. */
  function blocks(n, cls) {
    let out = '<span class="wx-blocks ' + (cls || "") + '" aria-hidden="true">';
    for (let i = 1; i <= 10; i++) out += '<span class="' + (i <= n ? "on" : "") + '"></span>';
    return out + "</span>";
  }

  const level = (r) => (r >= 7 ? "good" : r >= 4 ? "ok" : "bad");

  /** One factor: plain value, its own 1–10, and what it means. */
  function factor(icon, name, value, rating, meaning) {
    return (
      '<div class="wx-factor">' +
      '<div class="wx-factor-top"><span class="label wx-factor-name">' + icon + name + '</span><span class="wx-factor-rating wx-' + level(rating) + '">' + rating + "/10</span></div>" +
      '<strong class="wx-factor-value">' + value + "</strong>" +
      blocks(rating, "wx-blocks-sm wx-" + level(rating)) +
      '<p class="wx-factor-meaning">' + meaning + "</p>" +
      "</div>"
    );
  }

  /*
   * Hour by hour: the cloud cover only, as bars with their percentage (taller = more cloud).
   * 2026-12-06: the high/mid/low, darkness and Moon rows are gone (he found they didn't say
   * much); darkness and the Moon are on the Tonight page.
   */
  function hourStrip(n) {
    if (!n.hours.length) return "";
    const pct = (v) => Math.round(Math.max(0, Math.min(100, v || 0)));
    const bar = (h) =>
      '<span class="wx-bar' + (n.bestHour && h === n.bestHour && h.clouds < 60 ? " is-best" : "") + '" title="' + U.fmtTime(h.t) + ": " + pct(h.clouds) + '% of the sky">' +
      "<b>" + pct(h.clouds) + '</b><span class="wx-bar-track"><i style="height:' + pct(h.clouds) + '%"></i></span></span>';
    const cols = "repeat(" + n.hours.length + ", minmax(0, 1fr))";
    return (
      '<div class="wx-hours-wrap">' +
      '<h3 class="wx-sub">Hour by hour</h3>' +
      '<div class="wx-layers" role="table" aria-label="Clouds hour by hour">' +
      '<div class="wx-lrow wx-lhead" role="row"><span class="wx-lname"></span><div class="wx-lcells" style="grid-template-columns:' + cols + '">' +
      n.hours.map((h) => '<span class="wx-licon" title="' + U.fmtTime(h.t) + '">' + I.svg(I.kind(h.clouds, 0), 16) + "</span>").join("") + "</div></div>" +
      '<div class="wx-lrow is-clouds" role="row"><span class="wx-lname" role="rowheader">Clouds<em>% of sky</em></span><div class="wx-lcells" style="grid-template-columns:' + cols + '">' + n.hours.map(bar).join("") + "</div></div>" +
      '<div class="wx-lrow wx-ltimes"><span class="wx-lname"></span><div class="wx-lcells" style="grid-template-columns:' + cols + '">' +
      n.hours.map((h) => "<em>" + String(window.NAClock.parts(h.t).h).padStart(2, "0") + "</em>").join("") + "</div></div>" +
      "</div>" +
      '<p class="wx-hours-note">Taller bar = more cloud' +
      (n.bestHour && n.bestHour.clouds < 60 ? " · Clearest around <strong>" + U.fmtTime(n.bestHour.t) + "</strong>" : "") + "</p>" +
      "</div>"
    );
  }

  /** Dew and frost on the telescope: verdict, hour strip, what to do. */
  /** "Water drops from 19:00, frost by 07:00": wet and frozen can start at different hours. */
  function frostText(d) {
    const ice = d.hours.find((h) => h.level === 3);
    const wet = d.firstWet;
    if (ice && wet && wet.getTime() < ice.t.getTime()) return "Water drops from " + U.fmtTime(wet) + ", frost by " + U.fmtTime(ice.t);
    return "Frost likely" + (ice ? " from " + U.fmtTime(ice.t) : wet ? " from " + U.fmtTime(wet) : "");
  }

  function dewSection(n) {
    const d = n.dew;
    if (!d) return "";
    const hh = (t) => String(window.NAClock.parts(t).h).padStart(2, "0");
    const WORD = ["Dry", "Damp", "Dew", "Frost"];
    const verdict =
      d.worst === 3 ? frostText(d)
      : d.worst === 2 ? "Water drops likely from " + U.fmtTime(d.firstWet)
      : d.worst === 1 ? "Damp" + (d.firstDamp ? " from " + U.fmtTime(d.firstDamp) : "") + ", but no drops expected"
      : "Dry: no water on the telescope";
    const tips = [];
    if (d.worst >= 2) {
      const before = new Date(d.firstWet.getTime() - 3600000);
      // short, one line each (he found the long version too big, 2026-12-05)
      tips.push("Dew heater on by <strong>" + U.fmtTime(before) + "</strong>");
      tips.push("Pack up before sunrise (<strong>" + U.fmtTime(d.sunrise) + "</strong>)");
      tips.push("Indoors, keep it in its closed case for 1–2 h");
    }
    if (d.worst === 3) tips.push("Never wipe ice off the lens: let it thaw in the case");
    if (d.worst === 1) tips.push("Borderline: the dew heater is enough");
    if (!tips.length) tips.push("Dry enough: no dew heater needed");
    return (
      '<section class="wx-dew wx-dew-' + d.worst + '" aria-labelledby="wx-dew-title">' +
      '<h3 class="wx-sub" id="wx-dew-title">Dew on your telescope</h3>' +
      '<p class="wx-dew-verdict">' + I.svg(d.worst === 3 ? "temp" : "drop", 20) + "<strong>" + verdict + "</strong></p>" +
      '<div class="wx-dew-hours" role="img" aria-label="Dew risk hour by hour">' +
      d.hours
        .map(
          (x) =>
            '<span class="wx-dew-h lv-' + x.level + '" title="' + U.fmtTime(x.t) + ": " + WORD[x.level] + " · air " + Math.round(x.temp) + "°C, dew point " + Math.round(x.dew) + '°C">' +
            '<span class="wx-dew-dot"></span><em>' + hh(x.t) + "</em></span>"
        )
        .join("") +
      "</div>" +
      '<p class="wx-dew-legend">' + WORD.map((w, i) => '<span class="wx-lg"><i class="lv-' + i + '"></i>' + (i === 2 ? "Water drops" : w) + "</span>").join("") + '<span class="wx-lg-note">From sunset to an hour after sunrise</span></p>' +
      '<ul class="wx-dew-tips">' + tips.map((t) => "<li>" + t + "</li>").join("") + "</ul>" +
      "</section>"
    );
  }

  function renderMain() {
    const n = nights[selected];
    if (!n) return;
    const p = n.parts;
    const moonPct = Math.round(n.moonFraction * 100);

    main.innerHTML =
      '<div class="wx-hero wx-' + n.verdict.key + '">' +
      '<div class="wx-score-block">' +
      '<p class="eyebrow">' + dayName(n.dateStr, selected) + " · " + dayDate(n.dateStr) + "</p>" +
      '<div class="wx-rating"><span class="wx-num">' + n.rating + '</span><span class="wx-of">/ 10</span>' +
      '<span class="wx-cond" title="' + esc(n.summary) + '">' + I.svg(I.kind(n.clouds, n.rain), 64) + "</span></div>" +
      blocks(n.rating, "wx-blocks-lg") +
      '<p class="wx-verdict">' + n.verdict.label + "</p>" +
      '<p class="wx-advice">' + esc(n.advice) + "</p>" +
      '<p class="wx-summary">' + esc(n.summary) + "</p>" +
      (n.noDarkness
        ? '<p class="wx-dark">The sky does not get fully dark on this night here.</p>'
        : '<p class="wx-dark">Dark from <strong>' + U.fmtTime(n.darkStart) + "</strong> to <strong>" + U.fmtTime(n.darkEnd) + "</strong> · " + U.fmtHours(n.darkHours) + " of darkness</p>") +
      "</div>" +
      '<div class="wx-factors">' +
      '<h3 class="wx-sub">Why this rating</h3>' +
      factor(I.svg(I.kind(n.clouds, 0), 18), "Clouds", n.clouds + "% of the sky", p.clouds,
        n.clouds < 15 ? "Clear sky. Nothing in the way." : n.clouds < 40 ? "Some clouds. Gaps between them are usable." : n.clouds < 75 ? "A lot of clouds. You'll lose much of the night." : "Covered. You won't see the stars.") +
      factor(U.moonIcon(n.moonFraction, n.moonWaxing, 16), "Moon", moonPct + "% lit" + (n.moonUpFrac === 0 ? ", set" : ""), p.moon,
        n.moonUpFrac === 0 || moonPct < 15 ? "No Moon in the sky. The darkest possible night." : moonPct > 70 ? "A bright Moon brightens the whole sky and hides faint objects." : "Some moonlight. Faint galaxies get harder.") +
      factor(I.svg("wind", 18), "Wind", n.wind + " km/h", p.wind,
        n.wind < 12 ? "Calm. The telescope stays steady." : n.wind < 25 ? "A breeze. Stars may wobble a little." : "Windy. The telescope will shake and stars will blur.") +
      factor(I.svg("drop", 18), "Humidity", n.humidity + "%", p.humidity,
        n.dew && n.dew.worst === 3 ? frostText(n.dew) + ". See Dew below."
          : n.dewRisk ? "Water drops will form" + (n.dew && n.dew.firstWet ? " from " + U.fmtTime(n.dew.firstWet) : "") + ". See Dew below."
          : n.humidity > 80 ? "Damp air. Keep an eye on the lens." : "Dry enough. Dew is unlikely.") +
      (n.aod !== null
        ? factor(I.svg("haze", 18), "Haze", n.calima ? "Saharan dust" : n.aod < 0.15 ? "Clean air" : n.aod < 0.3 ? "Slight haze" : "Hazy", p.haze,
            n.calima ? "Calima: dust from the Sahara dims the stars and turns the sky beige. Faint galaxies will struggle; nebulae with the filter cope best."
              : n.aod < 0.15 ? "Very clear air: faint targets show their best contrast."
              : n.aod < 0.3 ? "A little haze. Normal for most nights."
              : "Dust or smoke in the air: stars look dimmer and faint nebulae lose contrast.")
        : "") +
      factor(I.svg("umbrella", 18), "Rain chance", n.rain + "%", p.rain,
        n.rain < 10 ? "Dry. No rain expected." : n.rain < 40 ? "A shower is possible. Have a cover ready." : "Rain is likely. Keep the telescope inside.") +
      (n.high >= 25 && n.clouds < 60
        ? '<p class="wx-note">' + I.svg("haze", 16) + " <span><strong>Thin high cloud (" + n.high + "%).</strong> It can look clear to the eye but it dims faint nebulae and puts halos around bright stars.</span></p>"
        : "") +
      (n.fog ? '<p class="wx-note">' + I.svg("haze", 16) + " <span><strong>" + (n.fog === "fog" ? "Fog likely" : "Mist likely") + ".</strong> Water will settle on the telescope fast; see Dew below.</span></p>" : "") +
      (n.seeing
        ? '<p class="wx-note">' + I.svg("seeing", 16) + " <span><strong>Seeing: " + n.seeing + "</strong> (jet stream up to " + n.jet + " km/h). " +
          (n.seeing === "good" ? "Steady air: good for the Moon and planets." : n.seeing === "average" ? "Some twinkling: fine for nebulae, planets a bit soft." : "Fast winds high up make stars boil: skip planets and the Moon tonight; nebulae are fine.") + "</span></p>"
        : "") +
      (n.aurora
        ? '<p class="wx-note wx-aurora">' + I.svg("aurora", 16) + " <span><strong>" + n.aurora.label + "</strong> (Kp " + n.kp.toFixed(1) + "). Look " + (S.get().lat >= 0 ? "north" : "south") + ", away from lights, and take a long photo: cameras see the red glow before eyes do.</span></p>"
        : "") +
      '<p class="wx-temp">Temperature during the dark hours: <strong>' + n.tempMin + "° to " + n.tempMax + "°C</strong>" + (n.tempMin <= 3 ? ". Dress warm!" : "") + "</p>" +
      "</div>" +
      "</div>" +
      hourStrip(n) +
      dewSection(n);
  }

  function renderList() {
    list.innerHTML = nights
      .map(
        (n, i) =>
          '<button type="button" class="wx-row' + (i === selected ? " is-selected" : "") + " wx-" + n.verdict.key + '" data-night="' + i + '" aria-pressed="' + (i === selected) + '">' +
          '<span class="wx-row-day"><strong>' + dayName(n.dateStr, i) + "</strong><em>" + dayDate(n.dateStr) + "</em></span>" +
          '<span class="wx-row-score"><span class="wx-row-icon">' + I.svg(I.kind(n.clouds, n.rain), 26) + '</span><span class="wx-row-num">' + n.rating + '<small>/10</small></span>' + blocks(n.rating, "wx-blocks-row") + "</span>" +
          '<span class="wx-row-verdict">' + n.verdict.label + "</span>" +
          '<span class="wx-row-spark" aria-hidden="true">' + n.hours.map((h) => '<i style="--v:' + (h.clouds / 100).toFixed(2) + '"></i>').join("") + "</span>" +
          '<span class="wx-row-detail">' + n.clouds + "% clouds · wind " + n.wind + " km/h · Moon " + Math.round(n.moonFraction * 100) + "%" +
          (n.dew && n.dew.worst >= 2 ? ' · <span class="wx-row-dew">' + (n.dew.worst === 3 ? "frost" : "dew") + " from " + U.fmtTime(n.dew.firstWet) + "</span>" : "") + "</span>" +
          "</button>"
      )
      .join("");
  }

  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-night]");
    if (!b) return;
    // Picking a night here also changes the "Night" setting at the top
    S.set({ date: nights[+b.dataset.night].dateStr });
    main.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /** Show the night chosen in the settings bar (or a note if it's too far ahead). */
  function showChosen() {
    const date = S.get().date;
    const i = nights.findIndex((n) => n.dateStr === date);
    if (i === -1) {
      selected = -1;
      const last = nights[nights.length - 1];
      main.innerHTML =
        '<div class="empty">The forecast only reaches ' + (last ? dayName(last.dateStr, nights.length - 1) + ", " + dayDate(last.dateStr) : "a few days ahead") +
        ". Weather further ahead isn't reliable yet, so pick a closer night." +
        '<br /><button type="button" class="btn btn-ghost btn-sm" id="wx-tonight">Show tonight</button></div>';
      document.getElementById("wx-tonight").addEventListener("click", () => S.set({ date: S.todayStr() }));
    } else {
      selected = i;
      renderMain();
    }
    renderList();
  }

  let loadedFor = "";

  async function load() {
    const st = S.get();
    const where = st.lat.toFixed(2) + "," + st.lon.toFixed(2);
    // Only the night changed: no need to fetch the forecast again
    if (where === loadedFor && nights.length) return showChosen();
    main.innerHTML =
      '<div class="wx-skeleton" aria-busy="true" aria-label="Getting the forecast for ' + esc(st.place) + '">' +
      '<span class="skeleton" style="height:220px"></span><span class="skeleton" style="height:220px"></span></div>';
    list.innerHTML = "";
    try {
      nights = await W.week(st.lat, st.lon, 7);
      if (!nights.length) throw new Error("No forecast data for this location");
      loadedFor = where;
      showChosen();
      meta.textContent = "Forecast for " + st.place + " · updated " + U.fmtTime(new Date());
    } catch (err) {
      loadedFor = "";
      main.innerHTML =
        '<div class="state-box" role="alert"><p>Couldn\'t load the forecast. Check your connection.</p>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="wx-retry">Try again</button></div>';
      document.getElementById("wx-retry").addEventListener("click", load);
    }
  }

  load();
  document.addEventListener("sky:change", load);
})();
