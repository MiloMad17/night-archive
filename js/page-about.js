/**
 * About: the photo-credits list, built from data/photo-credits.js so it
 * always matches the photos the site really shows. CC BY / BY-SA licences
 * need the title, author, source and licence for each one.
 */
(function () {
  const U = window.NAUI;
  const esc = U.esc;
  const CREDITS = window.NIGHT_ARCHIVE_PHOTO_CREDITS || {};
  const TARGETS = window.NIGHT_ARCHIVE_TARGETS || [];
  const list = document.getElementById("credits-list");
  if (!list) return;

  const nameOf = (id) => (TARGETS.find((t) => t.id === id) || {}).name || id;
  const rows = Object.keys(CREDITS)
    .map((id) => Object.assign({ id, name: nameOf(id) }, CREDITS[id]))
    .sort((a, b) => a.name.localeCompare(b.name));

  list.innerHTML = rows
    .map((c) => {
      const lic = c.licenseUrl
        ? '<a href="' + esc(c.licenseUrl) + '" target="_blank" rel="noopener">' + esc(c.license) + "</a>"
        : esc(c.license);
      return (
        "<li><strong>" + esc(c.name) + "</strong>" +
        '<span class="credit-line">' +
        '<a href="' + esc(c.source) + '" target="_blank" rel="noopener">' + esc(c.title.replace(/\.(jpe?g|png|tiff?)$/i, "")) + "</a>" +
        " · " + esc(c.author) + " · " + lic +
        "</span></li>"
      );
    })
    .join("");

  // Sun, Moon and planet photos (solar-view.js), when that script is on the page
  const SC = (window.NASolarDraw && window.NASolarDraw.CREDITS) || {};
  const NAMES = { moon: "Moon", mercury: "Mercury", venus: "Venus", mars: "Mars", jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptune: "Neptune", sun: "Sun" };
  list.innerHTML += Object.keys(SC)
    .map((id) => {
      const c = SC[id];
      const lic = c.licenseUrl ? '<a href="' + esc(c.licenseUrl) + '" target="_blank" rel="noopener">' + esc(c.license) + "</a>" : esc(c.license);
      return "<li><strong>" + esc(NAMES[id] || id) + '</strong><span class="credit-line"><a href="' + esc(c.source) + '" target="_blank" rel="noopener">' +
        esc(c.title.replace(/\.(jpe?g|png)$/i, "")) + "</a> · " + esc(c.author) + " · " + lic + "</span></li>";
    })
    .join("");

  const count = document.getElementById("credits-count");
  if (count) count.textContent = rows.length + Object.keys(SC).length;
})();
