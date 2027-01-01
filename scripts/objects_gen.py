"""
One static page per target: objects/<id>.html

They exist so search engines and link previews see real content ("Orion Nebula, how to
photograph it with a Seestar") and so a single object can be shared. Each page loads the
normal site header and footer, and "Plan it" opens the live planner for that object.
All links are written from the site root and a <base href="../"> makes them work from
inside objects/ (on GitHub Pages too, where the site lives in a /repo/ folder).

Called by scripts/build.py; needs Node.js to read the data files.
"""
import html, json, os, subprocess

DUMP = r"""
const vm = require("vm"), fs = require("fs");
const ctx = { window: {} }; vm.createContext(ctx);
for (const f of ["data/targets.js", "data/target-info.js", "data/photo-credits.js", "data/distances.js"]) {
  try { vm.runInContext(fs.readFileSync(f, "utf8"), ctx); } catch (e) {}
}
const w = ctx.window;
process.stdout.write(JSON.stringify({
  targets: w.NIGHT_ARCHIVE_TARGETS || [], types: w.NIGHT_ARCHIVE_TYPE_LABELS || {},
  info: w.NIGHT_ARCHIVE_TARGET_INFO || {}, credits: w.NIGHT_ARCHIVE_PHOTO_CREDITS || {},
  dist: w.NIGHT_ARCHIVE_DISTANCES || {},
}));
"""

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]
TYPE_FALLBACK = {"emission": "Emission nebula", "galaxy": "Galaxy", "globular": "Globular cluster", "open": "Open cluster",
                 "planetary": "Planetary nebula", "snr": "Supernova remnant", "reflection": "Reflection nebula"}


def best_month(ra_hours):
    """Month when the object is highest at midnight (opposite the Sun). RA 0 h: late September."""
    day = 266 + ra_hours * 15.2  # day of year, Sun at RA 12 h on ~23 Sep
    return MONTHS[int(((day % 365) / 365) * 12) % 12]


def visible_from(dec):
    if dec > 30:
        return "Best from the Northern Hemisphere; never rises from far south."
    if dec < -30:
        return "Best from the Southern Hemisphere; stays low or below the horizon from Europe."
    return "Visible from both hemispheres."


def fmt_size(a):
    return ("%.1f°" % (a / 60)).replace(".0°", "°") if a >= 60 else "%d′" % round(a)


def fmt_ly(ly):
    if ly >= 1e6:
        return "%s million light-years" % (("%.1f" % (ly / 1e6)).rstrip("0").rstrip("."))
    return "{:,} light-years".format(int(round(ly, -1 if ly < 10000 else -2)))


def page(t, d):
    e = html.escape
    tid = t["id"]
    type_label = d["types"].get(t["type"]) or TYPE_FALLBACK.get(t["type"], t["type"])
    info = d["info"].get(tid) or {}
    credit = d["credits"].get(tid)
    code = (t.get("code") or "").split(" · ")
    ly = d["dist"].get(tid)
    extract = info.get("extract", "")
    title = "%s (%s)" % (t["name"], code[0]) if code[0] and code[0] != t["name"] else t["name"]
    month = best_month(t["ra"])
    desc = "%s, %s %s. Best in %s. When to see it tonight, how long to expose and how to frame it with a smart telescope." % (
        t["name"], "an" if type_label[0].lower() in "aeiou" else "a", type_label.lower(), month)
    facts = [("Type", type_label), ("Catalogue", " · ".join(code) if code[0] else "—"),
             ("Size", " × ".join(fmt_size(a) for a in t.get("size", [])[:2])),
             ("Best month", month + " (highest at midnight)")]
    if t.get("mag") is not None:
        facts.append(("Brightness", "magnitude %s" % t["mag"]))
    if ly:
        facts.append(("Distance", fmt_ly(ly)))
    facts.append(("Seen from", visible_from(t["dec"])))
    photo = ""
    # Combined fields without their own photo (e.g. Leo Triplet) show their first member's photo
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    pid = tid
    if not os.path.exists(os.path.join(root, "images/photos/%s.jpg" % tid)):
        pid = next((m for m in t.get("members", []) if os.path.exists(os.path.join(root, "images/photos/%s.jpg" % m))), None)
        credit = d["credits"].get(pid) if pid else None
    if pid and not t.get("nophoto"):
        cap = ('<figcaption><a href="%s" target="_blank" rel="noopener">© %s</a> · %s</figcaption>' % (
            e(credit["source"]), e(credit["author"]), e(credit["license"]))) if credit else ""
        photo = ('<figure class="obj-photo"><img src="images/cards/%s-960.jpg" srcset="images/cards/%s-640.jpg 640w, images/cards/%s-960.jpg 960w, images/photos/%s.jpg 1600w" sizes="(max-width: 900px) 100vw, 720px" alt="Photo of %s" decoding="async" />%s</figure>') % (pid, pid, pid, pid, e(t["name"]), cap)
    text = ""
    if extract:
        text = '<p class="obj-text">%s</p>' % e(extract)
        if info.get("wiki"):
            text += '<p class="obj-source"><a href="%s" target="_blank" rel="noopener">Read more on Wikipedia</a> · text CC BY-SA 4.0</p>' % e(info["wiki"])
    og_image = "images/photos/%s.jpg" % pid if pid and not t.get("nophoto") else "images/og/night-archive.jpg"
    body = """<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <base href="../" />
    <script>try{{var d=document.documentElement,s=localStorage;var w=(s.getItem("nightArchive.dark")||"").split(","),n=Date.now(),at=+s.getItem("nightArchive.modeAt")||0,m=s.getItem("nightArchive.mode"),dk=n>w[0]&&n<w[1];if(s.getItem("nightArchive.red")==="on")d.dataset.red="on";else if((m==="light"&&!(dk&&at<w[0]))||(m==="auto"&&w[1]&&!dk))d.dataset.mode="light"}}catch(e){{}}</script>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#000000" />
    <link rel="manifest" href="manifest.webmanifest" />
    <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />
    <title>{title} · Night Archive</title>
    <meta name="description" content="{desc}" />
    <link rel="stylesheet" href="css/fonts.css" />
    <link rel="stylesheet" href="css/app.css" />
    <link rel="stylesheet" href="css/mono.css" />
  </head>
  <body>
    <header data-site-header data-page="targets"></header>
    <main>
      <div class="wrap obj">
        <p class="eyebrow"><a href="targets.html">Targets</a> · {type}</p>
        <h1 class="obj-title">{name}</h1>
        <p class="obj-actions"><a class="btn btn-primary" href="targets.html#t={id}">Plan it for tonight</a>{far}</p>
        {photo}
        {text}
        <dl class="obj-facts">{facts}</dl>
      </div>
    </main>
    <footer data-site-footer></footer>
    <script src="data/i18n-es.js"></script>
    <script src="js/i18n.js"></script>
    <script src="js/astro.js"></script>
    <script src="data/targets.js"></script>
    <script src="data/photo-credits.js"></script>
    <script src="js/clock.js"></script>
    <script src="js/planner.js"></script>
    <script src="js/store.js"></script>
    <script src="js/ui.js"></script>
    <script src="js/search.js"></script>
  </body>
</html>
""".format(title=e(title), desc=e(desc), type=e(type_label), name=e(t["name"]), id=tid, photo=photo, text=text,
           # the Coathanger, Kemble's Cascade and M73 are stars at different distances
           far='' if not ly and not t.get("members") else ' <a class="btn btn-ghost" href="universe.html#%s">How far is it?</a>' % tid,
           facts="".join("<div><dt>%s</dt><dd>%s</dd></div>" % (e(k), e(v)) for k, v in facts))
    return body, {"title": title + " · Night Archive", "desc": desc, "og": og_image, "og_size": None}


def generate(site_url):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    try:
        raw = subprocess.run(["node", "-e", DUMP], cwd=root, capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError) as err:
        print("  object pages skipped (needs Node.js):", err)
        return {}
    d = json.loads(raw)
    os.makedirs(os.path.join(root, "objects"), exist_ok=True)
    out = {}
    for t in d["targets"]:
        if t.get("solar") or t.get("ra") is None:
            continue
        body, meta = page(t, d)
        rel = "objects/%s.html" % t["id"]
        with open(os.path.join(root, rel), "w", encoding="utf-8") as f:
            f.write(body)
        out[rel] = meta
    return out
