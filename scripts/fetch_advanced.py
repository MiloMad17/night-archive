#!/usr/bin/env python3
"""
Data for the Advanced page. Runs once a week on GitHub (.github/workflows/advanced.yml) or by hand:

    python3 scripts/fetch_advanced.py

1. data/exoplanets.js: transit times, periods and depths from ExoClock (exoclock.space), the
   catalogue kept up to date for ESA's Ariel mission by professionals and amateurs together.
   Also the planet's size, its path across the star and the star's temperature, for the drawing.
2. data/saturn-moons.js: orbits of Titan, Rhea, Dione and Tethys from JPL Horizons, one set
   every 10 days for the next 14 months.

If a source is down or its answer looks wrong, the old file stays as it is and the run fails,
so the site never shows half-broken data.
"""
import concurrent.futures, datetime, json, math, os, re, subprocess, sys, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXOCLOCK = "https://www.exoclock.space/database/planets_json"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api?"
MAX_INCH = 16          # planets that need a bigger telescope than this are left out
MAX_ERROR_MIN = 10     # planets whose time could be off by more than this two years from now are left out
MOONS = {"tethys": 603, "dione": 604, "rhea": 605, "titan": 606}
STEP, SETS = 10, 43    # days between orbits, number of orbits


def get(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "night-archive-advanced"}), timeout=90) as r:
            return r.read().decode("utf-8")
    except Exception:
        # some Macs lack Python's certificate bundle: fall back to curl
        return subprocess.run(["curl", "-sSf", "-m", "90", url], capture_output=True, text=True, check=True).stdout


def degrees(text, hours=False):
    sign = -1 if text.strip().startswith("-") else 1
    a, b, c = (abs(float(x)) for x in text.strip().split(":"))
    return round(sign * (a + b / 60 + c / 3600) * (15 if hours else 1), 5)


def spaced(star):
    """ExoClock writes names without spaces: HD189733 -> HD 189733, AUMic -> AU Mic, 55Cnc -> 55 Cnc."""
    star = re.sub(r"^(HD|HIP|GJ|LHS|LTT|LP|TYC|BD)(?=[\d+])", r"\1 ", star)
    return re.sub(r"^(\d+|[A-Z]{2})([A-Z][a-z]{2})$", r"\1 \2", star)


def jd(date):
    return date.toordinal() + 1721424.5


def path(x):
    """How far from the star's centre the planet crosses, in star radii (0 = through the middle)."""
    e, w = x["eccentricity"] or 0, math.radians(x["periastron"] or 0)
    b = x["sma_over_rs"] * math.cos(math.radians(x["inclination"])) * (1 - e * e) / (1 + e * math.sin(w))
    return round(min(abs(b), 1 + 0.9 * x["rp_over_rs"]), 3)  # every planet in the list does touch its star


def exoplanets(today):
    rows, skipped = [], {"big": 0, "time": 0}
    until = jd(today) + 730
    for x in json.loads(get(EXOCLOCK)).values():
        if x["ephem_mid_time_format"] != "BJD_TDB" or not x["period_days"] or not x["duration_hours"] or not x["depth_r_mmag"]:
            continue
        n = (until - x["t0_bjd_tdb"]) / x["period_days"]
        if math.hypot(x["t0_unc"], n * x["period_unc"]) * 1440 > MAX_ERROR_MIN:
            skipped["time"] += 1
            continue
        if x["min_telescope_inches"] > MAX_INCH:
            skipped["big"] += 1
            continue
        star = spaced(x["star"])
        name = star + " " + x["name"][-1]  # the last letter is the planet: b, c, d…
        rows.append([name, star, degrees(x["ra_j2000"], True), degrees(x["dec_j2000"]), round(x["v_mag"], 2), round(x["r_mag"], 2),
                     round(x["depth_r_mmag"], 2), round(x["duration_hours"], 3), x["t0_bjd_tdb"], x["t0_unc"], x["period_days"], x["period_unc"],
                     round(x["min_telescope_inches"], 1), 1 if x["priority"] == "alert" else 0,
                     round(x["rp_over_rs"], 4), path(x), int(x["teff"])])
    if len(rows) < 250:
        raise SystemExit("ExoClock: only %d usable planets, keeping the old file" % len(rows))
    rows.sort(key=lambda r: r[0].lower())
    print("exoplanets:", len(rows), "kept;", skipped["time"], "too uncertain;", skipped["big"], "need more than", MAX_INCH, "inches")
    return {"updated": today.isoformat(), "source": "ExoClock (exoclock.space)", "planets": rows}


def orbit(code, start, stop):
    q = {
        "format": "json", "COMMAND": "'%d'" % code, "EPHEM_TYPE": "ELEMENTS", "CENTER": "'500@699'", "REF_PLANE": "'FRAME'",
        "START_TIME": "'%s'" % start, "STOP_TIME": "'%s'" % stop, "STEP_SIZE": "'%d d'" % STEP, "OUT_UNITS": "'KM-D'",
        "CSV_FORMAT": "'YES'", "MAKE_EPHEM": "'YES'", "OBJ_DATA": "'NO'",
    }
    text = json.loads(get(HORIZONS + urllib.parse.urlencode(q))).get("result", "")
    if "$$SOE" not in text:
        raise SystemExit("Horizons gave no orbit for %d, keeping the old file" % code)
    out = []
    for line in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines():
        p = [v.strip() for v in line.split(",")]
        # JD, date, EC, QR, IN, OM, W, Tp, N, MA, ...
        ec, qr, inc, om, w, n, ma = (float(p[i]) for i in (2, 3, 4, 5, 6, 8, 9))
        out.append((float(p[0]), [round(ec, 7), round(qr, 1), round(inc, 5), round(om, 5), round(w, 5), round(ma, 5), round(n, 7)]))
    return out


def saturn(today):
    # start on a fixed 10-day grid, so the file only changes when a new set begins
    first = datetime.date(2026, 1, 1)
    start = first + datetime.timedelta(days=((today - first).days // STEP - 1) * STEP)
    stop = start + datetime.timedelta(days=STEP * (SETS - 1))
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        got = dict(zip(MOONS, pool.map(lambda c: orbit(c, start, stop), MOONS.values())))
    for name, rows in got.items():
        if len(rows) != SETS or abs(rows[0][0] - jd(start)) > 1e-6:
            raise SystemExit("Horizons: unexpected dates for %s, keeping the old file" % name)
    print("saturn:", ", ".join(got), start, "to", stop)
    return {"start": jd(start), "step": STEP, "source": "JPL Horizons", "moons": {k: [r[1] for r in v] for k, v in got.items()}}


def write(name, var, note, payload):
    path = os.path.join(ROOT, "data", name)
    with open(path, "w", encoding="utf-8") as f:
        f.write("/* %s Made by scripts/fetch_advanced.py. Do not edit by hand. */\n" % note)
        f.write("window.%s = %s;\n" % (var, json.dumps(payload, separators=(",", ":"), ensure_ascii=False)))
    print("wrote", name, os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    today = datetime.datetime.now(datetime.timezone.utc).date()
    ex, sa = exoplanets(today), saturn(today)  # both must work before anything is written
    write("exoplanets.js", "NIGHT_ARCHIVE_EXOPLANETS", "Transiting exoplanets.", ex)
    write("saturn-moons.js", "NIGHT_ARCHIVE_SATURN_MOONS", "Orbits of Saturn's big moons.", sa)
