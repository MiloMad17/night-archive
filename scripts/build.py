#!/usr/bin/env python3
"""
Night Archive build helper. Run it after every change, from the project folder:

    python3 scripts/build.py

What it does (nothing else needs to be bumped by hand any more):
  1. Every page's <head> gets the same block: favicon, link-preview tags (Open Graph),
     canonical link. It is written between <!-- auto:head --> and <!-- /auto:head -->.
  2. Every local .css/.js link gets ?v=<content hash>, so browsers fetch a file again
     exactly when it changed (no more forgotten ?v=N bumps).
  3. sw.js gets a fresh VERSION and an up-to-date SHELL list (pages + their files).
  4. Object pages (objects/<id>.html), sitemap.xml and robots.txt are generated.

Settings live in scripts/site.json. Put the public address there once the site is
online (e.g. "https://username.github.io/night-archive/"): link previews on WhatsApp
need full addresses, so until it is set they use relative ones.
"""
import hashlib, html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
CONF = json.load(open("scripts/site.json"))
SITE_URL = CONF.get("url", "").strip()
if SITE_URL and not SITE_URL.endswith("/"):
    SITE_URL += "/"

# Public pages (gallery/routines/tonight/style-lab are private and gitignored).
PAGES = ["index.html", "targets.html", "weather.html", "dark-skies.html", "universe.html", "events.html", "exposure.html",
         "observatory.html", "advanced.html", "about.html", "404.html"]
PAGES = [p for p in PAGES if os.path.exists(p)]
DEFAULT_OG = "images/og/night-archive.jpg"


def file_hash(path, n=8):
    with open(path, "rb") as f:
        return hashlib.sha1(f.read()).hexdigest()[:n]


def absolute(rel):
    return SITE_URL + rel if SITE_URL else rel


def head_block(prefix, page_path, title, desc, og_image, og_size=None):
    lines = [
        '<link rel="icon" href="%sicons/favicon.svg" type="image/svg+xml" />' % prefix,
        '<link rel="icon" href="%sicons/favicon-32.png" sizes="32x32" type="image/png" />' % prefix,
        '<meta property="og:type" content="website" />',
        '<meta property="og:site_name" content="Night Archive" />',
        '<meta property="og:title" content="%s" />' % html.escape(title, quote=True),
        '<meta property="og:description" content="%s" />' % html.escape(desc, quote=True),
        '<meta property="og:image" content="%s" />' % (absolute(og_image) if SITE_URL else prefix + og_image),
    ]
    if og_size:
        lines += ['<meta property="og:image:width" content="%d" />' % og_size[0],
                  '<meta property="og:image:height" content="%d" />' % og_size[1]]
    lines.append('<meta name="twitter:card" content="summary_large_image" />')
    if SITE_URL:
        url = SITE_URL + ("" if page_path == "index.html" else page_path)
        lines += ['<link rel="canonical" href="%s" />' % url, '<meta property="og:url" content="%s" />' % url]
    return "<!-- auto:head -->\n    " + "\n    ".join(lines) + "\n    <!-- /auto:head -->"


OLD_LINES = [
    re.compile(r'\s*<link rel="icon"[^>]*>'),
    re.compile(r'\s*<link rel="preconnect" href="https://fonts\.(googleapis|gstatic)\.com"[^>]*>'),
    re.compile(r'\s*<link href="https://fonts\.googleapis\.com/[^>]*>'),
]
# Also takes the line break + indent written before the block, so rebuilding never adds blank lines
AUTO = re.compile(r"\n?[ \t]*<!-- auto:head -->.*?<!-- /auto:head -->", re.S)
VERSIONED = re.compile(r'((?:src|href)=")((?:\.\./)?(?:css|js|data)/[^"?]+\.(?:css|js))(?:\?v=[^"]*)?(")')


def process_page(path, title=None, desc=None, og=DEFAULT_OG, og_size=(1200, 630)):
    s = open(path, encoding="utf-8").read()
    # Pages with <base href="../"> (objects/) write every link from the site root
    based = '<base href="../"' in s
    prefix = "" if based else "../" * path.count("/")
    s = AUTO.sub("", s)
    for rx in OLD_LINES:
        s = rx.sub("", s)
    # Fonts now come from this site.
    if "css/fonts.css" not in s:
        s = re.sub(r'(\s*)(<link rel="stylesheet" href="(?:\.\./)?css/app\.css)',
                   r'\1<link rel="stylesheet" href="%scss/fonts.css" />\1\2' % prefix, s, count=1)
    t = title or re.search(r"<title>(.*?)</title>", s, re.S).group(1).strip()
    m = re.search(r'<meta name="description" content="([^"]*)"\s*/?>', s)
    d = desc or (html.unescape(m.group(1)) if m else "")
    block = head_block(prefix, path, html.unescape(t), d, og, og_size)
    if m:
        s = s.replace(m.group(0), m.group(0) + "\n    " + block, 1)
    else:
        s = s.replace("</title>", "</title>\n    " + block, 1)

    def ver(mm):
        rel = mm.group(2)
        real = os.path.normpath(rel if based else os.path.join(os.path.dirname(path), rel))
        if not os.path.exists(real):
            print("  missing:", real, "in", path)
            return mm.group(0)
        return mm.group(1) + rel + "?v=" + file_hash(real) + mm.group(3)

    s = VERSIONED.sub(ver, s)
    # 404.html can be shown for any wrong address, even deep inside a folder: <base> keeps its links working
    if path == "404.html":
        from urllib.parse import urlparse
        base = urlparse(SITE_URL).path if SITE_URL else "/"
        s = re.sub(r'<base href="[^"]*" data-auto-base />', '<base href="%s" data-auto-base />' % base, s)
    s = re.sub(r"\n(?:[ \t]*\n){2,}", "\n\n", s)  # runs of empty (or spaces-only) lines -> one
    open(path, "w", encoding="utf-8").write(s)
    return s


def local_refs(page_html, path):
    refs = []
    for rel in re.findall(r'(?:src|href)="((?:\.\./)?(?:css|js|data)/[^"?]+\.(?:css|js))', page_html):
        refs.append(os.path.normpath(os.path.join(os.path.dirname(path), rel)))
    return refs


def main():
    import objects_gen  # objects/<id>.html pages (scripts/objects_gen.py)
    obj_pages = objects_gen.generate(SITE_URL)

    shell = ["./"] + PAGES[:]
    for p in PAGES:
        s = process_page(p)
        shell += local_refs(s, p)
    for p, meta in obj_pages.items():
        process_page(p, meta["title"], meta["desc"], meta["og"], meta.get("og_size"))

    shell += ["manifest.webmanifest", "icons/favicon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png",
              "css/fonts.css", "fonts/funnel-display-latin.woff2", "fonts/funnel-sans-latin.woff2",
              "fonts/funnel-display-latin-ext.woff2", "fonts/funnel-sans-latin-ext.woff2"]
    # js/* loaded later on demand
    shell += [f for f in ["data/target-info.js", "js/settings-ui.js", "data/catalogue.js", "js/catalogue.js"] if os.path.exists(f)]
    seen, ordered = set(), []
    for f in shell:
        if f not in seen:
            seen.add(f); ordered.append(f)
    version = hashlib.sha1("".join(file_hash(f, 12) if os.path.isfile(f) else f for f in ordered).encode()).hexdigest()[:10]

    sw = open("sw.js", encoding="utf-8").read()
    sw = re.sub(r'const VERSION = "[^"]*";', 'const VERSION = "na-%s";' % version, sw)
    lst = ",\n  ".join(", ".join('"%s"' % f for f in ordered[i:i + 6]) for i in range(0, len(ordered), 6))
    sw = re.sub(r"const SHELL = \[.*?\];", "const SHELL = [\n  %s,\n];" % lst, sw, flags=re.S)
    open("sw.js", "w", encoding="utf-8").write(sw)

    if SITE_URL:
        urls = [SITE_URL + ("" if p == "index.html" else p) for p in PAGES if p != "404.html"]
        urls += [SITE_URL + p for p in sorted(obj_pages)]
        open("sitemap.xml", "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                       + "".join("  <url><loc>%s</loc></url>\n" % u for u in urls) + "</urlset>\n")
        open("robots.txt", "w").write("User-agent: *\nAllow: /\nSitemap: %ssitemap.xml\n" % SITE_URL)
    print("Built %d pages, %d object pages, sw %s%s" % (len(PAGES), len(obj_pages), version,
          "" if SITE_URL else "  (no site url yet: previews use relative links, no sitemap)"))


if __name__ == "__main__":
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    main()
