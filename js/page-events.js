/**
 * Events: what's coming up in the sky for your location over the next year.
 * Eclipses, planet oppositions and elongations and Moon phases are calculated in the
 * browser with Astronomy Engine (MIT, js/vendor). Meteor showers come from the IMO
 * calendar (peaks move by a day at most), each rated by the Moon on its peak night.
 * Comets come from data/comets.js, refreshed daily by a GitHub workflow.
 */
(function () {
  const AE = window.Astronomy;
  const S = window.NAStore;
  const U = window.NAUI;
  const esc = U.esc;
  const DAY = 86400000;

  const host = document.getElementById("ev-list");
  const chipsEl = document.getElementById("ev-types");
  const cometsEl = document.getElementById("ev-comets");

  const TYPES = [["all", "All"], ["meteors", "Meteor showers"], ["eclipses", "Eclipses"], ["planets", "Planets"], ["moon", "Moon"]];
  let type = "all";

  // IMO: peak (month, day), zenithal hourly rate, where to look
  const SHOWERS = [
    ["Quadrantids", 1, 4, 110, "Boötes, after midnight"],
    ["Lyrids", 4, 22, 18, "Lyra, after midnight"],
    ["Eta Aquariids", 5, 6, 50, "low in the east before dawn"],
    ["Perseids", 8, 12, 100, "Perseus, after midnight"],
    ["Orionids", 10, 21, 20, "Orion, after midnight"],
    ["Leonids", 11, 17, 15, "Leo, before dawn"],
    ["Geminids", 12, 14, 150, "Gemini, all night"],
    ["Ursids", 12, 22, 10, "Ursa Minor, before dawn"],
  ];

  // Photos for each kind of event (Wikimedia Commons, free licences); planets and the Moon use
  // the site's own solar-system photos (js/solar-view.js)
  const PHOTOS = {
    meteors: { src: "images/events/meteors.jpg", author: "KPNO/NOIRLab/NSF/AURA/R. Sparks", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Geminids_Over_Kitt_Peak_National_Observatory_(iotw2352a).jpg", what: "Geminids over Kitt Peak" },
    dark: { src: "images/events/dark-sky.jpg", author: "ESO/S. Brunier", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:ESO_-_Milky_Way.jpg", what: "The Milky Way from a dark site" },
    lunar: { src: "images/events/lunar-eclipse.jpg", author: "Robert Jay GaBany", license: "CC BY-SA 3.0", source: "https://commons.wikimedia.org/wiki/File:Lunar_eclipse_04-15-2014_by_R_Jay_GaBany.jpg", what: "Total lunar eclipse, April 2014" },
    solar: { src: "images/events/solar-eclipse.jpg", author: "Michael S Adler", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Total_Solar_Eclipse_8-21-17.jpg", what: "Total solar eclipse, August 2017" },
    comet: { src: "images/events/comet.jpg", author: "Davrou", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:2020-07-21_-_Neowise_-_D_Rousseau.jpg", what: "Example: Comet NEOWISE in 2020" },
    // 2026-12-05: a different photo for every event, not one per kind
    dark2: { src: "images/events/dark-sky-2.jpg", author: "P. Horálek/ESO", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:A_Dark_Sky_Full_of_Light_(horalek-vst-milky-way).jpg", what: "The Milky Way over Paranal, Chile" },
    dark3: { src: "images/events/dark-sky-3.jpg", author: "Giles Laurent", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:018_Human_looking_at_the_stars_during_Perseids_with_the_Milky_Way_in_the_background_Photo_by_Giles_Laurent.jpg", what: "The Milky Way from the Swiss Alps" },
    fullMoon: { src: "images/events/full-moon.jpg", author: "Giles Laurent", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:042_Full_Moon_rising_behind_Chasseral_during_sunset_Photo_by_Giles_Laurent.jpg", what: "Full Moon rising over the Jura mountains" },
    lunarPartial: { src: "images/events/lunar-partial.jpg", author: "Fallaner", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Partial_Lunar_Eclipse_July_2019_seen_from_Wroclaw_Poland_P03.jpg", what: "Partial lunar eclipse, July 2019" },
    lunarPenumbral: { src: "images/events/lunar-penumbral.jpg", author: "H. Raab", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Penumbral_Lunar_Eclipse_2020-01-10.jpg", what: "Penumbral eclipse, January 2020: the middle Moon is a little shaded", fit: "contain" },
    solarPartial: { src: "images/events/solar-partial.jpg", author: "Marika Caruana", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Partial_solar_eclipse_sequence.jpg", what: "Partial solar eclipse at sunset, August 2026" },
    solarPartial2: { src: "images/events/solar-partial-2.jpg", author: "W.carter", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Partial_solar_eclipse_with_some_clouds_in_Tuntorp_43.jpg", what: "Partial solar eclipse through clouds, March 2025" },
    mercuryDawn: { src: "images/events/mercury-dawn.jpg", author: "Mike Lewinski", license: "CC BY 2.0", source: "https://commons.wikimedia.org/wiki/File:Saturn,_Moon,_Venus_and_Mercury_at_dawn_-_10_Dec._2012.jpg", what: "The Moon, Venus and Mercury at dawn, December 2012" },
    mercuryLaSilla: { src: "images/events/mercury-la-silla.jpg", author: "ESO/Y. Beletsky", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Three_Planets_Dance_Over_La_Silla.jpg", what: "Mercury, Venus and Jupiter after sunset over La Silla, 2013" },
    mercuryMoon: { src: "images/events/mercury-moon.jpg", author: "Raymond Shobe", license: "CC BY-SA 2.0", source: "https://commons.wikimedia.org/wiki/File:Bossco_-_Moon_and_Mercury_in_tonight-s_evening_sky_05.06.2008_(by-sa).jpg", what: "The Moon and Mercury (below) in the evening sky, 2008" },
    venusSea: { src: "images/events/venus-sea.jpg", author: "Brocken Inaglory", license: "CC BY-SA 3.0", source: "https://commons.wikimedia.org/wiki/File:Venus-pacific-levelled.jpg", what: "Venus over the Pacific" },
    venusDunes: { src: "images/events/venus-dunes.jpg", author: "NPS/Patrick Myers", license: "Public domain", source: "https://commons.wikimedia.org/wiki/File:Venus_Over_Dunes_(39916414910).jpg", what: "Venus at dusk over sand dunes" },
    cometLovejoy: { src: "images/events/comet-lovejoy.jpg", author: "Y. Beletsky (LCO)/ESO", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Comet_Lovejoy_over_Santiago_by_beletsky.jpg", what: "Example: Comet Lovejoy over Chile" },
    cometTsuchinshan: { src: "images/events/comet-tsuchinshan.jpg", author: "Whyistheskyblue1", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:William_Herschel_Telescope_and_Comet_Tsuchinshan%E2%80%93ATLAS.jpg", what: "Example: Comet Tsuchinshan–ATLAS in 2024" },
  };
  // Each meteor shower its own photo
  const SHOWER_PHOTOS = {
    Quadrantids: { src: "images/events/quadrantids.jpg", author: "Eneas De Troya", license: "CC BY 2.0", source: "https://commons.wikimedia.org/wiki/File:Esperando_a_que_cayeran_las_Cuadr%C3%A1ntidas_Waiting_for_the_Quadrantids_(5326077556).jpg", what: "Waiting for the Quadrantids, Mexico" },
    Lyrids: { src: "images/events/lyrids.jpg", author: "NASA/Don Pettit", license: "Public domain", source: "https://commons.wikimedia.org/wiki/File:Stunning_Lyrids_Over_Earth_at_Night.jpg", what: "A Lyrid meteor seen from the Space Station, 2012" },
    "Eta Aquariids": { src: "images/events/eta-aquariids.jpg", author: "ESO/P. Horálek", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Meteor_shower_in_the_Chilean_Desert_(potw2227a).jpg", what: "Eta Aquariids over the Chilean desert, 2022" },
    Perseids: { src: "images/events/perseids.jpg", author: "ESO/S. Guisard", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:The_2010_Perseids_over_the_VLT.jpg", what: "Perseids over the Very Large Telescope, 2010" },
    Orionids: { src: "images/events/orionids.jpg", author: "Brocken Inaglory", license: "CC BY-SA 3.0", source: "https://commons.wikimedia.org/wiki/File:Orionid_at_Death_Valley.jpg", what: "An Orionid over Death Valley" },
    Leonids: { src: "images/events/leonids.jpg", author: "Navicore", license: "CC BY 3.0", source: "https://commons.wikimedia.org/wiki/File:Leonid_Meteor.jpg", what: "A Leonid meteor, 2009" },
    Geminids: PHOTOS.meteors,
    Ursids: { src: "images/events/ursids.jpg", author: "Clyde Charles Brown", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Ursids_meteor_shower_over_a_saguaro_in_Arizona,_US.jpg", what: "An Ursid over a saguaro, Arizona, 2022 (brightened)" },
  };
  function solarPhoto(id) {
    const c = window.NASolarDraw && window.NASolarDraw.CREDITS[id];
    return c ? { src: "images/solar/" + id + ".jpg", author: c.author.split("/")[0].split(",")[0], license: c.license, source: c.source, what: c.mission } : null;
  }
  // Where each meteor shower's dust comes from
  const PARENT = {
    Quadrantids: "the asteroid 2003 EH1, probably a dead comet", Lyrids: "Comet Thatcher", "Eta Aquariids": "Halley's Comet",
    Perseids: "Comet Swift–Tuttle", Orionids: "Halley's Comet", Leonids: "Comet Tempel–Tuttle", Geminids: "the asteroid 3200 Phaethon", Ursids: "Comet Tuttle",
  };

  const C = window.NAClock; // dates and times on the clock of the chosen place
  const fmtDay = (d) => C.text(d, S.get().lang === "es" ? "es-ES" : "en-GB", { weekday: "short", day: "numeric", month: "short" });
  function inDays(d) {
    const n = C.daysBetween(C.dateStr(new Date()), C.dateStr(d));
    return n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days";
  }
  const moonPct = (d) => Math.round(AE.Illumination("Moon", d).phase_fraction * 100);
  function altAt(body, d, obs) {
    const eq = AE.Equator(body, d, obs, true, true);
    return AE.Horizon(d, obs, eq.ra, eq.dec, "normal").altitude;
  }

  /** Tips in the words of the telescope you plan for (Seestar by default). */
  function scopeTips() {
    const P = window.Planner;
    const sc = (P && P.SCOPES.find((x) => x.id === S.get().scope)) || {};
    const app = sc.app || (sc.brand && sc.brand !== "ZWO Seestar" ? "your telescope's app" : "Seestar app");
    const solar =
      sc.solarFilter === "built-in" ? "Switch on the " + sc.name + "'s built-in ND filter in the " + app + " before it turns to the Sun, then choose the Sun." :
      sc.solarFilter === "magnetic" ? "Attach the " + sc.name + "'s magnetic ND filter over the lens before it turns to the Sun, then choose the Sun in the " + app + "." :
      sc.brand === "ZWO Seestar" || !sc.brand ? "Fit the Seestar's solar filter over the lens before it turns to the Sun, then use Solar system → Sun." :
      "Fit a certified solar filter over the lens before it turns to the Sun, then choose the Sun in " + app + ".";
    return { app: app.startsWith("your") ? app : "the " + app, solar };
  }

  function build() {
    const st = S.get();
    const tipsFor = scopeTips();
    const obs = new AE.Observer(st.lat, st.lon, 0);
    const now = new Date();
    const end = new Date(now.getTime() + 365 * DAY);
    const endLong = new Date(now.getTime() + 2 * 365 * DAY); // eclipses are rare: look two years ahead
    const ev = [];

    // Meteor showers: next peak of each, rated by the Moon
    SHOWERS.forEach(([name, m, d, zhr, where]) => {
      const on = (y) => C.at(y + "-" + m + "-" + d, 2); // 2 am there
      const year = C.parts(now).y;
      let peak = on(year);
      if (peak < new Date(now.getTime() - DAY)) peak = on(year + 1);
      const moon = moonPct(peak);
      const verdict = moon < 30 ? { key: "good", label: "Dark sky" } : moon < 65 ? { key: "okay", label: "Some moonlight" } : { key: "poor", label: "Bright Moon" };
      ev.push({
        type: "meteors", date: peak, title: name,
        meta: "Up to " + zhr + " meteors an hour at best · " + where + " · Moon " + moon + "%",
        tag: verdict,
        more: {
          photo: SHOWER_PHOTOS[name] || PHOTOS.meteors,
          text: [
            "Every year Earth crosses the dust left by " + PARENT[name] + ". The grains burn up about 100 km above you as shooting stars.",
            "Best on the night of " + fmtDay(peak) + ", " + where + ". " + zhr + " an hour is for a perfectly dark sky; from a town you'll see far fewer. " +
              (moon < 30 ? "The Moon stays out of the way this year." : moon < 65 ? "The Moon is " + moon + "% lit, so faint meteors get lost." : "A bright Moon (" + moon + "%) hides most of them this year."),
          ],
          tips: [
            "A smart telescope's view is far too narrow for meteors. Use a phone or camera on a tripod with the widest lens, 10–20 s exposures, aimed about 45° away from " + where.split(",")[0] + ".",
            "Give your eyes 20 minutes in the dark and turn on Night vision in Settings.",
          ],
        },
      });
    });

    // Moon: the next three new Moons (the darkest weeks)
    let q = AE.SearchMoonQuarter(now);
    let news = 0, fulls = 0;
    while (news < 3 && q.time.date < end) {
      if (q.quarter === 0) {
        news++;
        ev.push({ type: "moon", date: q.time.date, title: "New Moon", meta: "Darkest nights for faint galaxies: about 5 days either side", tag: { key: "good", label: "Dark" },
          more: {
            photo: [PHOTOS.dark, PHOTOS.dark2, PHOTOS.dark3][(news - 1) % 3],
            text: ["The Moon sits between Earth and the Sun, lost in its glare. The nights around it are the darkest of the month."],
            tips: ["Save these nights for galaxies and faint nebulae without the filter.", "Shoot the same target several nights in a row: the hours add up to a much cleaner picture."],
          } });
      } else if (q.quarter === 2 && news < 3) {
        ev.push({ type: "moon", date: q.time.date, title: "Full Moon", meta: "Bright all night: nebulae with the filter, or the Moon itself", tag: { key: "poor", label: "Bright" },
          more: {
            photo: fulls++ % 2 ? PHOTOS.fullMoon : solarPhoto("moon"),
            text: ["The Moon is opposite the Sun, so it's up all night and lights the whole sky like light pollution."],
            tips: ["Shoot emission nebulae with the dual-band filter, at least 60° away from the Moon.", "For the Moon itself, the best detail is a few days before or after Full, along the shadow line."],
            link: ["targets.html#t=moon", "The Moon tonight"],
          } });
      }
      q = AE.NextMoonQuarter(q);
    }

    // Solar eclipses seen from here
    let se = AE.SearchLocalSolarEclipse(now, obs), partials = 0;
    while (se.peak.time.date < endLong) {
      if (se.peak.altitude > 0) {
        const pct = Math.round(se.obscuration * 100);
        ev.push({
          type: "eclipses", date: se.peak.time.date, special: true,
          title: (se.kind === "total" ? "Total" : se.kind === "annular" ? "Annular" : "Partial") + " solar eclipse",
          meta: pct + "% of the Sun covered at " + U.fmtTime(se.peak.time.date) + ", " + Math.round(se.peak.altitude) + "° high. Never look at the Sun or point the telescope at it without a certified solar filter.",
          tag: { key: "good", label: "Visible here" },
          more: {
            photo: se.kind === "total" ? PHOTOS.solar : partials++ % 2 ? PHOTOS.solarPartial2 : PHOTOS.solarPartial,
            text: [
              "The Moon passes in front of the Sun. From your location " + pct + "% of the Sun is covered" + (se.kind === "partial" ? "; the full eclipse happens elsewhere." : "."),
              "Starts " + U.fmtTime(se.partial_begin.time.date) + " · deepest " + U.fmtTime(se.peak.time.date) + " · ends " + U.fmtTime(se.partial_end.time.date) + ".",
            ],
            tips: [
              "Only look with certified eclipse glasses (ISO 12312-2). Sunglasses are not enough.",
              tipsFor.solar + " Take a frame every few minutes for a sequence.",
            ],
          },
        });
      }
      se = AE.NextLocalSolarEclipse(se.peak.time, obs);
    }

    // Lunar eclipses with the Moon above your horizon at mid-eclipse
    let le = AE.SearchLunarEclipse(now);
    while (le.peak.date < endLong) {
      const alt = altAt("Moon", le.peak.date, obs);
      if (alt > 0) {
        ev.push({
          type: "eclipses", date: le.peak.date, special: le.kind !== "penumbral",
          title: (le.kind === "total" ? "Total" : le.kind === "partial" ? "Partial" : "Penumbral") + " lunar eclipse",
          meta: (le.kind === "penumbral" ? "Only a faint shading on the Moon. " : "") + "Middle at " + U.fmtTime(le.peak.date) + ", Moon " + Math.round(alt) + "° high. Safe to look at.",
          tag: { key: le.kind === "penumbral" ? "okay" : "good", label: "Visible here" },
          more: {
            photo: le.kind === "total" ? PHOTOS.lunar : le.kind === "partial" ? PHOTOS.lunarPartial : PHOTOS.lunarPenumbral,
            text: [
              "Earth's shadow falls on the Moon." + (le.kind === "total" ? " In totality it turns copper-red: sunlight bent through Earth's atmosphere still reaches it." : le.kind === "partial" ? " Part of it goes dark, with a curved edge: Earth's shadow." : " Only the faint outer shadow touches it, so it just looks a little dimmer."),
              (le.sd_partial > 0 ? "Partial phase " + U.fmtTime(new Date(le.peak.date.getTime() - le.sd_partial * 60000)) + "–" + U.fmtTime(new Date(le.peak.date.getTime() + le.sd_partial * 60000)) + ". " : "") +
                (le.sd_total > 0 ? "Totality " + U.fmtTime(new Date(le.peak.date.getTime() - le.sd_total * 60000)) + "–" + U.fmtTime(new Date(le.peak.date.getTime() + le.sd_total * 60000)) + ". " : "") +
                "Middle at " + U.fmtTime(le.peak.date) + ".",
            ],
            tips: ["Safe to watch with your eyes, binoculars or the telescope.", "Use Solar system → Moon and take a picture every 5–10 minutes: as the Moon darkens the exposure has to get longer."],
          },
        });
      }
      le = AE.NextLunarEclipse(le.peak);
    }

    // Planets: oppositions (closest and brightest, up all night)
    ["Mars", "Jupiter", "Saturn", "Uranus", "Neptune"].forEach((b) => {
      const t = AE.SearchRelativeLongitude(b, 0, now);
      if (t.date < end) {
        ev.push({ type: "planets", date: t.date, title: b + " at opposition", meta: "Closest and brightest of the year, up all night", tag: { key: "good", label: "Best of the year" },
          more: {
            photo: solarPhoto(b.toLowerCase()),
            text: ["Earth passes between the Sun and " + b + ". It's at its closest and brightest, and up all night, highest around midnight."],
            tips: ["Use Solar system → Planet: short videos, where the sharpest frames are stacked.", "Steady air matters most: check the seeing on the Weather page."],
            link: ["targets.html#t=" + b.toLowerCase(), b + " tonight"],
          } });
      }
    });
    // Mercury and Venus: greatest distance from the Sun
    ["Mercury", "Venus"].forEach((b) => {
      let x = AE.SearchMaxElongation(b, now);
      for (let i = 0; i < 4 && x.time.date < end; i++) {
        const pics = b === "Venus" ? [PHOTOS.venusSea, PHOTOS.venusDunes] : [PHOTOS.mercuryDawn, PHOTOS.mercuryLaSilla, PHOTOS.mercuryMoon, solarPhoto("mercury")];
        ev.push({
          type: "planets", date: x.time.date, title: b + " furthest from the Sun",
          meta: "Best seen in the " + (x.visibility === "morning" ? "morning, before sunrise" : "evening, after sunset") + " · " + Math.round(x.elongation) + "° from the Sun",
          tag: { key: "okay", label: x.visibility === "morning" ? "Morning" : "Evening" },
          more: {
            photo: pics[i % pics.length],
            text: [b + " is as far from the Sun as it gets in our sky (" + Math.round(x.elongation) + "°), so it's easiest to find: low in the " + (x.visibility === "morning" ? "east before sunrise." : "west after sunset.")],
            tips: [b === "Venus" ? "In the telescope Venus shows a phase, like a small Moon." : "Mercury stays low: you need a clear view of the horizon.", "Stop as soon as the Sun is about to rise, and never point at the Sun without the filter."],
            link: ["targets.html#t=" + b.toLowerCase(), b + " tonight"],
          },
        });
        x = AE.SearchMaxElongation(b, new Date(x.time.date.getTime() + 20 * DAY));
      }
    });

    return ev.sort((a, b) => a.date - b.date);
  }

  let events = [];
  const open = new Set();
  const keyOf = (e) => e.type + "-" + e.title + "-" + e.date.toISOString().slice(0, 10);
  function moreBlock(m) {
    if (!m) return "";
    const ph = m.photo;
    return (
      '<div class="ev-more">' +
      (ph ? '<figure class="ev-photo"><img' + (ph.fit === "contain" ? ' class="is-contain"' : "") + ' src="' + ph.src + '" alt="' + esc(ph.what) + '" loading="lazy" decoding="async" /><figcaption>' + esc(ph.what) + ' · <a href="' + esc(ph.source) + '" target="_blank" rel="noopener">© ' + esc(ph.author) + "</a> · " + esc(ph.license) + "</figcaption></figure>" : "") +
      '<div class="ev-text">' + m.text.map((t) => "<p>" + esc(t) + "</p>").join("") +
      (m.tips && m.tips.length ? '<ul class="ev-tips">' + m.tips.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>" : "") +
      (m.link ? '<a class="btn btn-ghost btn-sm" href="' + m.link[0] + '">' + esc(m.link[1]) + "</a>" : "") +
      "</div></div>"
    );
  }
  function render() {
    chipsEl.innerHTML = TYPES.map(([v, l]) => '<button type="button" class="chip-btn" data-type="' + v + '" aria-pressed="' + (type === v) + '">' + l + "</button>").join("");
    const list = events.filter((e) => type === "all" || e.type === type);
    let month = "";
    host.innerHTML = list.length
      ? '<ol class="ev-list">' +
        list
          .map((e) => {
            const m = C.text(e.date, S.get().lang === "es" ? "es-ES" : "en-GB", { month: "long", year: "numeric" });
            const head = m !== month ? '<li class="ev-month" aria-hidden="true">' + esc(m) + "</li>" : "";
            month = m;
            return (
              head +
              '<li class="ev-item' + (e.special ? " is-special" : "") + (open.has(keyOf(e)) ? " is-open" : "") + '">' +
              '<button type="button" class="ev ev-row" data-ev="' + esc(keyOf(e)) + '" aria-expanded="' + open.has(keyOf(e)) + '">' +
              '<span class="ev-date"><strong>' + C.parts(e.date).d + "</strong><span>" + esc(C.text(e.date, window.NA_LANG === "es" ? "es-ES" : "en-GB", { month: "short" })) + "</span></span>" +
              '<span class="ev-main"><span class="ev-title">' + esc(e.title) + '</span><span class="ev-meta">' + esc(fmtDay(e.date) + " · " + inDays(e.date) + " · " + e.meta) + "</span></span>" +
              '<span class="rating rating-' + e.tag.key + '">' + esc(e.tag.label) + "</span>" +
              "</button>" +
              (open.has(keyOf(e)) ? moreBlock(e.more) : "") +
              "</li>"
            );
          })
          .join("") +
        "</ol>"
      : '<p class="d-muted">Nothing of this kind in the next year.</p>';
  }

  function renderComets() {
    const C = window.NIGHT_ARCHIVE_COMETS;
    if (!cometsEl) return;
    if (!C || !C.comets || !C.comets.length) {
      cometsEl.innerHTML = '<p class="d-muted">No comet is bright enough for a smart telescope right now.</p>';
      return;
    }
    const st = S.get();
    const today = S.todayStr();
    const night = window.Planner.computeNight(today, st.lat, st.lon);
    cometsEl.innerHTML =
      '<ul class="ev-list">' +
      C.comets
        .map((c, ci) => {
          const row = c.ephemeris.find((r) => r[0] >= today) || c.ephemeris[0];
          let up = "";
          if (night.level !== "none") {
            // highest point during tonight's darkness
            let best = { alt: -90, t: null };
            night.samples.forEach((s) => {
              if (!s.dark) return;
              const p = window.Astro.altAz(row[1] * 15, row[2], s.t, st.lat, st.lon);
              if (p.alt > best.alt) best = { alt: p.alt, t: s.t };
            });
            up = best.alt > 20 ? "Up to " + Math.round(best.alt) + "° high tonight, best at " + U.fmtTime(best.t) : best.alt > 0 ? "Low tonight (" + Math.round(best.alt) + "°)" : "Not up during darkness tonight";
          }
          const con = AE.Constellation(row[1], row[2]).name;
          const k = "comet-" + c.name;
          const raH = Math.floor(row[1]), raM = Math.round((row[1] - raH) * 60);
          const more = {
            photo: [PHOTOS.comet, PHOTOS.cometLovejoy, PHOTOS.cometTsuchinshan][ci % 3],
            text: [
              "A comet is a lump of ice and dust. Near the Sun its ice turns to gas, which makes the glowing head and the tails.",
              c.fullname + " is about magnitude " + c.mag.toFixed(1) + " (observed by amateurs)" + (c.perihelion ? ", closest to the Sun on " + fmtDay(new Date(c.perihelion.replace(" ", "T") + "Z")) : "") + ". It moves against the stars every night.",
            ],
            tips: [
              "In " + scopeTips().app + " search the coordinates for tonight: RA " + raH + "h " + raM + "m, Dec " + row[2].toFixed(1) + "°.",
              "Use the comet stacking option (newer firmware) so the comet stays sharp and the stars trail; otherwise keep the total under 30 minutes.",
            ],
          };
          return (
            '<li class="ev-item' + (open.has(k) ? " is-open" : "") + '"><button type="button" class="ev ev-row" data-ev="' + esc(k) + '" aria-expanded="' + open.has(k) + '">' +
            '<span class="ev-date ev-mag"><strong>' + c.mag.toFixed(1) + "</strong><span>mag</span></span>" +
            '<span class="ev-main"><span class="ev-title">' + esc(c.fullname) + '</span><span class="ev-meta">' + esc("In " + con + " · " + up) + "</span></span>" +
            '<span class="rating rating-' + (c.mag <= 10 ? "good" : "okay") + '">' + (c.mag <= 8 ? "Binoculars" : c.mag <= 11 ? "Easy" : "Faint") + "</span></button>" +
            (open.has(k) ? moreBlock(more) : "") + "</li>"
          );
        })
        .join("") +
      "</ul>" +
      '<p class="ev-source">Brightness observed by amateurs (COBS) · positions from JPL Horizons · updated ' + esc(C.updated) + "</p>";
  }

  function toggle(e) {
    const b = e.target.closest("[data-ev]");
    if (!b) return;
    const k = b.dataset.ev;
    if (open.has(k)) open.delete(k);
    else open.add(k);
    render();
    renderComets();
  }
  host.addEventListener("click", toggle);
  if (cometsEl) cometsEl.addEventListener("click", toggle);

  chipsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    type = b.dataset.type;
    render();
  });

  function all() {
    try {
      events = build();
    } catch (e) {
      events = [];
      host.innerHTML = '<div class="state-box" role="alert"><p>Couldn\'t calculate the events.</p></div>';
      return;
    }
    render();
    renderComets();
  }
  U.settingsBar(document.querySelector("[data-settings]"));
  all();
  document.addEventListener("sky:change", all);
})();
