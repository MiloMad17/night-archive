/**
 * Night weather: fetches a 7-day hourly forecast from Open-Meteo (free, no key)
 * and turns each night's dark hours into one simple rating from 1 to 10.
 *
 * Clouds are the median of four forecast models (see cloudConsensus).
 *
 * Rating (only the hours when the sky is dark), weights:
 *   Clouds 55% · Moon 15% · Wind 10% · Humidity 10% · Rain chance 10%
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const CACHE_MIN = 30;

  const HOURLY = [
    "cloud_cover", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
    "wind_speed_10m", "wind_gusts_10m", "relative_humidity_2m", "dew_point_2m",
    "temperature_2m", "precipitation_probability",
    "visibility", "wind_speed_250hPa", // fog/mist, and the jet stream (seeing)
  ];

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

  /*
   * Clouds come from four forecast models (Germany's ICON, the European ECMWF,
   * Météo-France and the UK Met Office). For every hour we keep the MIDDLE value
   * (the median), so one model that sees fog or a cloud band the others don't
   * can't turn a clear night grey on its own. Same request, same rounded place.
   */
  const CLOUD_MODELS = ["icon_seamless", "ecmwf_ifs025", "meteofrance_seamless", "ukmo_seamless"];
  const CLOUD_VARS = ["cloud_cover", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high"];

  function median(vals) {
    const v = vals.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
  }

  async function cloudConsensus(base, la, lo) {
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=" + la + "&longitude=" + lo +
      "&hourly=" + CLOUD_VARS.join(",") + "&models=" + CLOUD_MODELS.join(",") + "&past_days=1&forecast_days=8&timezone=GMT";
    const res = await fetch(url);
    if (!res.ok) return; // keep the single-model clouds
    const m = (await res.json()).hourly;
    const at = new Map(m.time.map((t, i) => [t, i]));
    const h = base.hourly;
    h.time.forEach((t, i) => {
      const j = at.get(t);
      if (j === undefined) return;
      CLOUD_VARS.forEach((v) => {
        const mid = median(CLOUD_MODELS.map((model) => (m[v + "_" + model] || [])[j]));
        if (mid !== null) h[v][i] = mid;
      });
    });
    base.cloudModels = CLOUD_MODELS.length;
  }

  /*
   * Haze: Saharan dust (calima) and other particles dim the stars and wash out faint
   * nebulae even under a cloudless sky. Open-Meteo's air-quality forecast (CAMS) gives
   * dust (µg/m³) and aerosol optical depth (AOD, 0 = perfectly clean air).
   */
  async function addHaze(base, la, lo) {
    const url =
      "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + la + "&longitude=" + lo +
      "&hourly=dust,aerosol_optical_depth&past_days=1&forecast_days=5&timezone=GMT";
    const res = await fetch(url);
    if (!res.ok) return;
    const aq = await res.json();
    const at = {};
    aq.hourly.time.forEach((t, i) => (at[t] = i));
    base.hourly.dust = base.hourly.time.map((t) => (t in at ? aq.hourly.dust[at[t]] : null));
    base.hourly.aod = base.hourly.time.map((t) => (t in at ? aq.hourly.aerosol_optical_depth[at[t]] : null));
  }

  /*
   * Aurora: NOAA's planetary Kp forecast (3-hour blocks, worldwide, no location sent).
   * The file is moving from rows-with-a-header to plain objects (NOAA notice SCN 26-21),
   * so both layouts are read.
   */
  async function kpForecast() {
    const key = "nightArchive.kp";
    try {
      const c = JSON.parse(sessionStorage.getItem(key));
      if (c && Date.now() - c.at < 60 * 60000) return c.list;
    } catch (e) {}
    const res = await fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json");
    if (!res.ok) throw new Error("Kp " + res.status);
    const raw = await res.json();
    let rows = raw;
    if (Array.isArray(raw[0])) {
      const head = raw[0];
      rows = raw.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    }
    const list = rows
      .map((r) => ({ t: Date.parse(String(r.time_tag).replace(" ", "T") + "Z"), kp: parseFloat(r.kp) }))
      .filter((r) => isFinite(r.t) && isFinite(r.kp));
    try {
      sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), list }));
    } catch (e) {}
    return list;
  }

  /**
   * Can the aurora be seen from this latitude with this Kp? A rough rule of thumb:
   * the lowest latitude where it shows low on the poleward horizon is about 64° − 2.5° × Kp
   * for the eye, a few degrees further for a camera (which sees the red glow first).
   */
  function auroraChance(kp, lat) {
    const L = Math.abs(lat);
    const eye = 64 - 2.5 * kp;
    if (L >= eye + 4) return { key: "overhead", label: "Aurora likely", kp };
    if (L >= eye) return { key: "horizon", label: "Aurora possible low on the " + (lat >= 0 ? "northern" : "southern") + " horizon", kp };
    if (L >= eye - 4) return { key: "camera", label: "A camera may catch a red glow low in the " + (lat >= 0 ? "north" : "south"), kp };
    return null;
  }

  async function fetchForecast(lat, lon) {
    // Rounded to ~1 km: enough for weather, kinder to privacy
    const la = lat.toFixed(2);
    const lo = lon.toFixed(2);
    const key = "nightArchive.wx4." + la + "," + lo;
    try {
      const c = JSON.parse(sessionStorage.getItem(key));
      if (c && Date.now() - c.at < CACHE_MIN * 60000) return c.data;
    } catch (e) {}
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=" + la + "&longitude=" + lo +
      "&hourly=" + HOURLY.join(",") + "&past_days=1&forecast_days=8&timezone=GMT";
    const res = await fetch(url);
    if (!res.ok) throw new Error("Forecast service answered " + res.status);
    const data = await res.json();
    await Promise.all([
      cloudConsensus(data, la, lo).catch(() => {}), // if the models can't be reached, the default forecast still works
      addHaze(data, la, lo).catch(() => {}),
    ]);
    try {
      sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
    } catch (e) {}
    return data;
  }

  /** 1–10 rating from a 0–100 score: 1 = worst, 10 = perfect. */
  const toRating = (score) => Math.max(1, Math.min(10, Math.round(score / 10)));

  function verdict(rating) {
    if (rating >= 9) return { key: "excellent", label: "Excellent", advice: "Worth staying up late. Even faint galaxies will look great." };
    if (rating >= 7) return { key: "good", label: "Good", advice: "Set up the telescope. Most targets will work well." };
    if (rating >= 5) return { key: "fair", label: "Fair", advice: "Try bright targets, like nebulae with the filter on or star clusters. Faint galaxies will struggle." };
    if (rating >= 3) return { key: "poor", label: "Poor", advice: "Only worth a quick look between clouds. Better to process old data." };
    return { key: "bad", label: "Bad", advice: "Stay inside. A good night to edit your photos instead." };
  }

  function words(n) {
    const parts = [];
    const c = n.clouds;
    if (c < 15) parts.push("Clear sky");
    else if (c < 35) parts.push("Mostly clear");
    else if (c < 60) parts.push("Partly cloudy");
    else if (c < 85) parts.push("Mostly cloudy");
    else parts.push("Overcast");
    if (n.rain >= 50) parts.push("rain likely");
    else if (n.rain >= 25) parts.push("some chance of rain");
    if (n.wind >= 30) parts.push("strong wind");
    else if (n.wind >= 18) parts.push("breezy");
    else parts.push("calm");
    if (n.dewRisk) parts.push("dew on the lens is likely");
    if (n.calima) parts.push("Saharan dust in the air");
    else if (n.aod !== null && n.aod >= 0.3) parts.push("hazy");
    if (n.high >= 30 && n.clouds < 50) parts.push("thin high cloud");
    if (n.fog) parts.push(n.fog === "fog" ? "fog likely" : "mist likely");
    if (n.moonFraction > 0.7 && n.moonUpFrac > 0.4) parts.push("bright Moon");
    else if (n.moonFraction < 0.15 || n.moonUpFrac === 0) parts.push("no Moon in the way");
    return parts.join(", ").replace(/^./, (m) => m.toUpperCase()) + ".";
  }

  /*
   * Dew and frost on the telescope, hour by hour from sunset to an hour after sunrise.
   * Water forms on a surface that cools to the dew point. Under a clear, calm sky
   * the lens and body radiate heat away and end up ~3 °C colder than the air; clouds
   * and wind cut that cooling. Below 0 °C on the surface it's frost (ice) instead.
   *   level 0 dry · 1 damp (borderline) · 2 dew (water drops) · 3 frost
   */
  function dewNight(data, night) {
    const s = night.samples;
    let set = -1, rise = -1;
    for (let i = 1; i < s.length; i++) {
      if (set === -1 && s[i - 1].sunAlt >= -0.83 && s[i].sunAlt < -0.83) set = i;
      if (set !== -1 && s[i - 1].sunAlt < -0.83 && s[i].sunAlt >= -0.83) {
        rise = i;
        break;
      }
    }
    if (set === -1 || rise === -1) return null;
    const sunset = s[set].t, sunrise = s[rise].t;
    const from = sunset.getTime(), to = sunrise.getTime() + 3600000;
    const h = data.hourly;
    const hours = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = Date.parse(h.time[i] + ":00Z");
      if (t < from - 1800000 || t > to) continue;
      const temp = h.temperature_2m[i], dew = h.dew_point_2m[i];
      if (temp == null || dew == null) continue;
      const clouds = h.cloud_cover[i] ?? 0, wind = h.wind_speed_10m[i] ?? 0;
      // How much colder than the air the telescope gets: it builds up over ~2 h after
      // sunset as it radiates heat to the sky, and fades within an hour of sunrise.
      const ramp = Math.min(1, Math.max(0, (t - sunset.getTime()) / 7200000)) * (t > sunrise.getTime() ? Math.max(0, 1 - (t - sunrise.getTime()) / 3600000) : 1);
      const cool = 3 * ramp * (1 - clouds / 100) * (wind < 10 ? 1 : wind < 20 ? 0.6 : 0.3);
      const spread = temp - dew;
      const surface = temp - cool;
      let level = spread <= cool ? 2 : spread <= cool + 1.5 ? 1 : 0;
      if (level === 2 && surface <= 0) level = 3;
      hours.push({ t: new Date(t), temp, dew, spread, rh: h.relative_humidity_2m[i], level, surface });
    }
    if (!hours.length) return null;
    const worst = Math.max(...hours.map((x) => x.level));
    const firstWet = hours.find((x) => x.level >= 2);
    const firstDamp = hours.find((x) => x.level >= 1);
    const atDawn = hours.reduce((b, x) => (Math.abs(x.t - sunrise) < Math.abs(b.t - sunrise) ? x : b), hours[0]);
    return { hours, worst, firstWet: firstWet ? firstWet.t : null, firstDamp: firstDamp ? firstDamp.t : null, sunrise, dawnLevel: atDawn.level, minTemp: Math.min(...hours.map((x) => x.temp)) };
  }

  /** Score one night (dateStr = evening date) from the hourly forecast. */
  function scoreNight(data, dateStr, lat, lon) {
    const night = P.computeNight(dateStr, lat, lon);
    let start, end;
    if (night.level !== "none") {
      start = night.darkStart.getTime();
      end = night.darkEnd.getTime();
    } else {
      // No real darkness (summer at high latitude): use 22:00–04:00 local
      start = new Date(dateStr + "T22:00:00").getTime();
      end = start + 6 * 3600000;
    }
    const h = data.hourly;
    const idx = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = Date.parse(h.time[i] + ":00Z");
      if (t >= start - 1800000 && t <= end + 1800000) idx.push(i);
    }
    if (!idx.length) return null;

    const pick = (k) => idx.map((i) => h[k][i]).filter((v) => v !== null && v !== undefined);
    const clouds = avg(pick("cloud_cover"));
    const wind = avg(pick("wind_speed_10m"));
    const gusts = Math.max(...pick("wind_gusts_10m"), 0);
    const humidity = avg(pick("relative_humidity_2m"));
    const rain = Math.max(...pick("precipitation_probability"), 0);
    const temps = pick("temperature_2m");
    const dews = pick("dew_point_2m");
    const spread = Math.min(...temps.map((t, i) => t - (dews[i] ?? t)));
    const high = avg(pick("cloud_cover_high"));
    const aodV = h.aod ? pick("aod") : [];
    const dustV = h.dust ? pick("dust") : [];
    const aod = aodV.length ? avg(aodV) : null;
    const dust = dustV.length ? Math.max(...dustV) : null;
    const jetV = h.wind_speed_250hPa ? pick("wind_speed_250hPa") : [];
    const jet = jetV.length ? Math.max(...jetV) : null;
    const visV = h.visibility ? pick("visibility") : [];
    const visMin = visV.length ? Math.min(...visV) : null;
    const moonFraction = night.level === "none" ? 0 : night.moonFraction;
    const moonUpFrac = night.level === "none" ? 0 : night.moonUpFrac;

    const sClouds = 1 - clouds / 100;
    const sRain = 1 - rain / 100;
    const sWind = clamp01(1 - (wind - 10) / 30);
    const sHum = clamp01(1 - (humidity - 70) / 28);
    const sMoon = 1 - moonFraction * moonUpFrac;
    // Clouds dominate: a cloudy night can never score well
    let score = 100 * (0.55 * sClouds + 0.15 * sMoon + 0.1 * sWind + 0.1 * sHum + 0.1 * sRain);
    score = Math.min(score, 100 * (0.25 + 0.75 * sClouds));
    // Haze (dust, smoke) dims everything: up to 30% off a clear night's score
    const sHaze = aod === null ? 1 : clamp01(1 - (aod - 0.15) / 0.45);
    score *= 1 - 0.3 * (1 - sHaze);
    score = Math.round(score);
    const rating = toRating(score);
    const part = (x) => Math.max(1, Math.min(10, Math.round(x * 10)));

    const hours = idx.map((i) => ({
      t: new Date(Date.parse(h.time[i] + ":00Z")),
      clouds: h.cloud_cover[i],
      low: h.cloud_cover_low[i],
      mid: h.cloud_cover_mid[i],
      high: h.cloud_cover_high[i],
    }));

    const n = {
      dateStr,
      score,
      rating,
      verdict: verdict(rating),
      parts: { clouds: part(sClouds), moon: part(sMoon), wind: part(sWind), humidity: part(sHum), rain: part(sRain), haze: part(sHaze) },
      high: Math.round(high),
      aod: aod === null ? null : Math.round(aod * 100) / 100,
      dust: dust === null ? null : Math.round(dust),
      // Calima: Saharan dust over Spain and the Canaries
      calima: dust !== null && dust >= 50,
      jet: jet === null ? null : Math.round(jet),
      seeing: jet === null ? null : jet < 90 ? "good" : jet < 150 ? "average" : "poor",
      fog: visMin !== null && visMin < 1000 ? "fog" : visMin !== null && visMin < 5000 ? "mist" : null,
      clouds: Math.round(clouds),
      wind: Math.round(wind),
      gusts: Math.round(gusts),
      humidity: Math.round(humidity),
      rain: Math.round(rain),
      tempMin: Math.round(Math.min(...temps)),
      tempMax: Math.round(Math.max(...temps)),
      dewRisk: spread < 2.5,
      moonFraction,
      moonWaxing: night.moonWaxing,
      moonUpFrac,
      darkStart: night.level === "none" ? null : night.darkStart,
      darkEnd: night.level === "none" ? null : night.darkEnd,
      darkHours: night.level === "none" ? 0 : night.darkHours,
      noDarkness: night.level === "none",
      hours,
      bestHour: hours.reduce((b, x) => (x.clouds < b.clouds ? x : b), hours[0]),
    };
    n.dew = night.level === "none" ? null : dewNight(data, night);
    if (n.dew && n.dew.worst >= 2) n.dewRisk = true;
    n.summary = words(n);
    if (n.calima) n.advice += " Saharan dust (calima) will dim the stars: nebulae with the filter cope best.";
    else if (n.aod !== null && n.aod >= 0.4) n.advice += " The air is hazy, so faint targets will look washed out.";
    n.advice = n.verdict.advice;
    if (rating >= 5 && n.parts.moon <= 4 && n.parts.clouds >= 7)
      n.advice += " The Moon is bright, so pick nebulae and use the light-pollution filter.";
    return n;
  }

  async function week(lat, lon, days) {
    const [data, kp] = await Promise.all([fetchForecast(lat, lon), kpForecast().catch(() => null)]);
    const out = [];
    const start = new Date(S.todayStr() + "T12:00:00");
    for (let d = 0; d < (days || 7); d++) {
      const day = new Date(start);
      day.setDate(day.getDate() + d);
      const n = scoreNight(data, S.toDateStr(day), lat, lon);
      if (n && kp && n.darkStart) {
        // strongest 3-hour Kp block that overlaps the dark hours
        const s0 = n.darkStart.getTime(), e0 = n.darkEnd.getTime();
        const blocks = kp.filter((k) => k.t < e0 && k.t + 3 * 3600000 > s0);
        if (blocks.length) {
          n.kp = Math.max(...blocks.map((b) => b.kp));
          n.aurora = auroraChance(n.kp, lat);
        }
      }
      if (n) out.push(n);
    }
    return out;
  }

  /**
   * Weather for one time window (e.g. while a target is well placed).
   * Returns null when the window is beyond the forecast.
   */
  async function conditions(lat, lon, start, end) {
    const data = await fetchForecast(lat, lon);
    const h = data.hourly;
    const a = start.getTime() - 1800000;
    const b = end.getTime() + 1800000;
    const idx = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = Date.parse(h.time[i] + ":00Z");
      if (t >= a && t <= b) idx.push(i);
    }
    if (!idx.length) return null;
    const pick = (k) => idx.map((i) => h[k][i]).filter((v) => v !== null && v !== undefined);
    const temps = pick("temperature_2m");
    const dews = pick("dew_point_2m");
    const spreads = temps.map((t, i) => t - (dews[i] ?? -99));
    return {
      humidity: Math.round(Math.max(...pick("relative_humidity_2m"))),
      spread: Math.min(...spreads),
      tempMin: Math.round(Math.min(...temps)),
      clouds: Math.round(avg(pick("cloud_cover"))),
      wind: Math.round(avg(pick("wind_speed_10m"))),
      rain: Math.round(Math.max(...pick("precipitation_probability"), 0)),
    };
  }

  window.NAWeather = { week, verdict, toRating, conditions, dewNight };
})();
