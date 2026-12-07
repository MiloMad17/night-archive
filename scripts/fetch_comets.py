#!/usr/bin/env python3
"""
Bright comets for the Events page -> data/comets.js

Browsers can't ask COBS or JPL directly (no CORS), so this runs once a day on GitHub
(.github/workflows/comets.yml) or by hand:  python3 scripts/fetch_comets.py

1. COBS (cobs.si) lists comets with their current observed magnitude.
2. Comets brighter than MAG_LIMIT get a 30-day daily ephemeris (RA, Dec, total magnitude)
   from JPL Horizons.
Credit: COBS Comet Observation Database (cobs.si), JPL Horizons (NASA/JPL-Caltech).
"""
import datetime, json, os, re, subprocess, sys, urllib.parse, urllib.request

MAG_LIMIT = 13.0   # a Seestar can still catch a comet of about magnitude 13 with stacking
MAX_COMETS = 8
DAYS = 30
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def get(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "night-archive-comets"}), timeout=60) as r:
            return r.read().decode("utf-8")
    except Exception:
        # some Macs lack Python's certificate bundle: fall back to curl
        return subprocess.run(["curl", "-s", "-m", "60", url], capture_output=True, text=True, check=True).stdout


def bright_comets():
    data = json.loads(get("https://cobs.si/api/comet_list.api?is-observed=true&is-active=true"))
    out = []
    for c in data.get("objects", []):
        try:
            mag = float(c.get("current_mag") or 99)
        except ValueError:
            continue
        # COBS keeps the last observed magnitude, so old comets far from the Sun can look
        # bright on paper: keep only comets within ~10 months of perihelion
        try:
            peri = datetime.datetime.strptime((c.get("perihelion_date") or "")[:10], "%Y-%m-%d").date()
        except ValueError:
            continue
        if abs((peri - datetime.date.today()).days) > 300:
            continue
        if mag <= MAG_LIMIT:
            out.append({"name": c["name"], "fullname": c.get("fullname") or c["name"], "mag": mag,
                        "perihelion": c.get("perihelion_date"), "peak_mag": c.get("peak_mag"), "peak_date": c.get("peak_mag_date")})
    out.sort(key=lambda c: c["mag"])
    return out[:MAX_COMETS]


def ephemeris(designation, start, stop):
    # Periodic comets like "12P" and ones like "C/2023 A3": the newest orbit solution (CAP), no fragments
    cmd = "DES=%s;CAP;NOFRAG" % designation
    q = {
        "format": "json", "COMMAND": "'%s'" % cmd, "EPHEM_TYPE": "OBSERVER", "CENTER": "'500@399'",
        "START_TIME": "'%s'" % start, "STOP_TIME": "'%s'" % stop, "STEP_SIZE": "'1 d'",
        "QUANTITIES": "'1,9'", "ANG_FORMAT": "'DEG'", "CSV_FORMAT": "'YES'", "MAKE_EPHEM": "'YES'", "OBJ_DATA": "'NO'",
    }
    res = json.loads(get("https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(q)))
    text = res.get("result", "")
    if "$$SOE" not in text:
        return None
    rows = []
    for line in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines():
        p = [x.strip() for x in line.split(",")]
        # date, (solar/lunar flags), RA, Dec, T-mag, N-mag
        try:
            date = datetime.datetime.strptime(p[0], "%Y-%b-%d %H:%M").date().isoformat()
            ra, dec = float(p[3]), float(p[4])
            tmag = float(p[5]) if p[5] not in ("n.a.", "") else None
        except (ValueError, IndexError):
            continue
        rows.append([date, round(ra / 15, 4), round(dec, 3), tmag])
    return rows


def main():
    today = datetime.date.today()
    stop = today + datetime.timedelta(days=DAYS)
    comets = []
    for c in bright_comets():
        desig = re.sub(r"\s*\(.*\)$", "", c["name"]).strip()
        try:
            eph = ephemeris(desig, today.isoformat(), stop.isoformat())
        except Exception as e:
            print("skip", desig, e, file=sys.stderr)
            continue
        if eph:
            c["ephemeris"] = eph
            comets.append(c)
            print("ok", c["fullname"], c["mag"])
    payload = {"updated": today.isoformat(), "source": "COBS (cobs.si) and JPL Horizons", "comets": comets}
    path = os.path.join(ROOT, "data", "comets.js")
    with open(path, "w", encoding="utf-8") as f:
        f.write("/* Bright comets, made by scripts/fetch_comets.py. Do not edit by hand. */\n")
        f.write("window.NIGHT_ARCHIVE_COMETS = " + json.dumps(payload, separators=(",", ":")) + ";\n")
    print("wrote", path, len(comets), "comets")


if __name__ == "__main__":
    main()
