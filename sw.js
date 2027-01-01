/**
 * Night Archive offline support (service worker).
 *
 * - Pages, scripts and styles: NETWORK FIRST. With signal you always get the
 *   newest version (so edits never get stuck); with no signal (a dark field)
 *   the last saved copy is used.
 * - Photos: shown from the saved copy at once (fast, works offline), and
 *   checked again in the background, so a replaced photo shows up on the
 *   next visit. (Before 2026-12-01 they were never checked again, so new
 *   and fixed photos didn't appear.)
 * - Fonts: stored on this site (fonts/) since 2026-12-04, saved with the pages.
 * - Weather (Open-Meteo): never saved here; the page says when it can't load.
 *
 * VERSION and SHELL are written by scripts/build.py: run it after every change.
 */
const VERSION = "na-503e5be372";
const SHELL_CACHE = VERSION + "-shell";
const MEDIA_CACHE = "na-media-2"; // photos; the old "na-media" (never refreshed) is dropped on activate

const SHELL = [
  "./", "index.html", "targets.html", "weather.html", "dark-skies.html", "universe.html",
  "events.html", "exposure.html", "observatory.html", "advanced.html", "about.html", "404.html",
  "css/fonts.css", "css/app.css", "css/mono.css", "data/i18n-es.js", "js/i18n.js", "js/astro.js",
  "data/targets.js", "data/photo-credits.js", "js/clock.js", "js/planner.js", "js/solar.js", "js/observatory.js",
  "js/store.js", "js/ui.js", "js/skyglow.js", "js/map-picker.js", "js/yearview.js", "js/solar-view.js",
  "js/search.js", "js/routines.js", "js/wx-icons.js", "js/weather.js", "js/shoot-plan.js", "js/session.js",
  "js/zoom.js", "data/distances.js", "js/distance.js", "js/detail.js", "js/page-home.js", "js/share-card.js",
  "js/session-ui.js", "js/page-targets.js", "js/page-weather.js", "js/page-dark-skies.js", "js/universe.js", "js/vendor/astronomy.browser.min.js",
  "data/comets.js", "js/page-events.js", "js/exposure.js", "js/page-exposure.js", "js/horizon-ui.js", "js/telescope-ui.js",
  "js/plan-ui.js", "js/page-observatory.js", "data/exoplanets.js", "data/saturn-moons.js", "js/exo.js", "js/moons.js",
  "js/page-advanced.js", "js/page-about.js", "manifest.webmanifest", "icons/favicon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png",
  "fonts/funnel-display-latin.woff2", "fonts/funnel-sans-latin.woff2", "fonts/funnel-display-latin-ext.woff2", "fonts/funnel-sans-latin-ext.woff2", "data/target-info.js", "js/settings-ui.js",
  "data/catalogue.js", "js/catalogue.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== MEDIA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));

/** Newest from the network; if that fails or takes too long, the saved copy. */
async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await Promise.race([fetch(req), timeout(5000)]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const saved = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
    if (saved) return saved;
    if (req.mode === "navigate") {
      const home = await cache.match("index.html");
      if (home) return home;
    }
    throw err;
  }
}

/** Photos: the saved copy right away, and a fresh one fetched in the background. */
async function staleWhileRevalidate(e, req) {
  const cache = await caches.open(MEDIA_CACHE);
  const saved = await cache.match(req);
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => saved);
  if (saved) {
    e.waitUntil(fresh); // keep the worker alive until the update is saved
    return saved;
  }
  return fresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (/\.(jpe?g|png|webp|avif|gif|svg)$/i.test(url.pathname)) e.respondWith(staleWhileRevalidate(e, req));
    else e.respondWith(networkFirst(req));
    return;
  }
  // Everything else (weather API, Wikimedia links) goes straight to the network
});
