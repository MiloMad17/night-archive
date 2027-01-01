/**
 * Search, on every page: the magnifier in the header, or press "/" or ⌘K.
 * Finds targets by name, catalogue number (M16, NGC 6611, "Messier 16"),
 * type ("galaxy") or constellation ("Cygnus"), plus the Sun, Moon and planets,
 * and every other NGC, IC and Sharpless number (js/catalogue.js).
 * Enter opens the full details (on pages without them, it goes to Targets).
 */
(function () {
  const U = window.NAUI;
  if (!U) return;
  const esc = U.esc;

  const SOLAR_FALLBACK = [
    ["moon", "Moon"], ["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"],
    ["saturn", "Saturn"], ["uranus", "Uranus"], ["neptune", "Neptune"], ["sun", "Sun"],
  ];

  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const compact = (s) => norm(s).replace(/[^a-z0-9]/g, "");

  /* ---------- Data (loaded on demand on pages that don't have it) ---------- */

  function loadScript(src) {
    return new Promise((resolve) => {
      const el = document.createElement("script");
      el.src = src;
      el.onload = el.onerror = resolve;
      document.head.appendChild(el);
    });
  }
  let ready = null;
  function ensureData() {
    if (ready) return ready;
    const need = [];
    if (!window.NIGHT_ARCHIVE_TARGETS) need.push("data/targets.js");
    if (!window.NIGHT_ARCHIVE_TARGET_INFO) need.push("data/target-info.js");
    if (!window.NIGHT_ARCHIVE_PHOTO_CREDITS) need.push("data/photo-credits.js");
    ready = Promise.all(need.map(loadScript)).then(buildIndex);
    return ready;
  }

  /* The whole catalogue (js/catalogue.js + data/catalogue.js, 170 KB zipped): only when someone searches */
  let catalogueLoading = null;
  function catalogue() {
    if (window.NACatalogue) return Promise.resolve(window.NACatalogue);
    if (!catalogueLoading)
      catalogueLoading = loadScript("data/catalogue.js").then(() => loadScript("js/catalogue.js")).then(() => {
        if (!window.NACatalogue) catalogueLoading = null; // offline: try again at the next search
        return window.NACatalogue || null;
      });
    return catalogueLoading;
  }

  let index = [];
  function buildIndex() {
    const TYPES = window.NIGHT_ARCHIVE_TYPE_LABELS || {};
    const INFO = window.NIGHT_ARCHIVE_TARGET_INFO || {};
    const list = (window.NIGHT_ARCHIVE_TARGETS || []).filter((t) => !t.extra).map((t) => {
      const ex = (INFO[t.id] && INFO[t.id].extract) || "";
      const con = /constellation(?: of)? ([A-Z][a-z]+(?: [A-Z][a-z]+)?)/.exec(ex);
      return {
        id: t.id, t, name: t.name, code: t.code || "", type: TYPES[t.type] || t.type,
        constellation: con ? con[1] : "",
        nName: norm(t.name), cName: compact(t.name), cCode: compact(t.code), nType: norm(TYPES[t.type] || t.type),
        nExtract: norm(ex), cExtract: compact(ex),
      };
    });
    const solar = window.NASolar ? window.NASolar.BODIES.map((b) => [b.id, b.name, b.type]) : SOLAR_FALLBACK.map(([id, n]) => [id, n, id === "sun" ? "sun" : id === "moon" ? "moon" : "planet"]);
    solar.forEach(([id, name, type]) => {
      const label = type === "planet" ? "Planet" : type === "moon" ? "Moon" : "Our star";
      list.push({ id, name, code: "", type: label, solar: true, nName: norm(name), cName: compact(name), cCode: "", nType: norm(label) + " solar system planets", nExtract: "", cExtract: "" });
    });
    index = list;
  }

  function score(e, q) {
    const nq = norm(q).trim();
    let cq = compact(q);
    if (!cq) return 0;
    const mm = /^messier(\d+)$/.exec(cq); // "Messier 16" → "m16"
    if (mm) cq = "m" + mm[1];
    let s = 0;
    if (e.cName === cq) s = 100;
    else if (e.nName.startsWith(nq) || e.cName.startsWith(cq)) s = 90;
    else if (e.nName.split(/\s+/).some((w) => w.startsWith(nq))) s = 80;
    else if (e.cName.includes(cq)) s = 70;
    // catalogue numbers: exact code, or inside the code ("IC 434 / NGC 2024")
    if (/\d/.test(cq)) {
      const parts = e.code.split(/[\/,]/).map(compact);
      if (parts.includes(cq)) s = Math.max(s, 95);
      else if (cq.length >= 3 && e.cCode.startsWith(cq)) s = Math.max(s, 60);
      else if (cq.length >= 4 && new RegExp("(^|[a-z])" + cq + "(?![0-9])").test(e.cExtract)) s = Math.max(s, 75); // "NGC 6611" in the description
    } else if (nq.length >= 3) {
      if (e.nType.includes(nq)) s = Math.max(s, 50);
      if (e.constellation && norm(e.constellation).startsWith(nq)) s = Math.max(s, 55);
      else if (nq.length >= 4 && new RegExp("\\b" + nq.replace(/[^a-z0-9 ]/g, "")).test(e.nExtract)) s = Math.max(s, 25);
    }
    return s;
  }

  /* ---------- Overlay ---------- */

  let box, input, list, results = [], active = 0, lastFocus = null;

  function sky() {
    try {
      return window.NAStore && window.Planner ? window.NAStore.sky() : null;
    } catch (e) {
      return null;
    }
  }

  function build() {
    box = document.createElement("div");
    box.className = "search";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Search targets");
    box.innerHTML =
      '<div class="search-backdrop" data-search-close></div>' +
      '<div class="search-panel">' +
      '<div class="search-field">' + U.ICON.search +
      '<input type="search" placeholder="Search: Eagle, M31, NGC 7000, Cygnus, Saturn…" autocomplete="off" spellcheck="false" aria-label="Search targets" aria-controls="search-results" />' +
      '<button type="button" class="search-esc" data-search-close aria-label="Close search">Esc</button></div>' +
      '<ul class="search-results" id="search-results" role="listbox"></ul>' +
      '<p class="search-foot"><span>↑ ↓ to move</span><span>Enter to open</span><span>/ or ⌘K to search from anywhere</span></p>' +
      "</div>";
    document.body.appendChild(box);
    input = box.querySelector("input");
    list = box.querySelector(".search-results");

    box.addEventListener("click", (e) => {
      if (e.target.closest("[data-search-close]")) return close();
      const r = e.target.closest("[data-result]");
      if (r) go(+r.dataset.result);
    });
    list.addEventListener("mousemove", (e) => {
      const r = e.target.closest("[data-result]");
      if (r && +r.dataset.result !== active) {
        active = +r.dataset.result;
        mark();
      }
    });
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!results.length) return;
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        mark();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (results.length) go(active);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });
  }

  function row(e, i, sk) {
    const res = sk && (e.extra ? window.NAStore.rate(e.t) : sk.byId[e.id] || (sk.solarById || {})[e.id]);
    const t = e.t || (res && res.target);
    const thumb = t ? U.photo(t, "", "96px") : "";
    const meta = [e.type, e.code, e.constellation ? "in " + e.constellation : ""].filter(Boolean).join(" · ");
    return (
      '<li class="search-item" role="option" id="sr-' + i + '" data-result="' + i + '" aria-selected="' + (i === active) + '">' +
      '<span class="search-thumb">' + thumb + "</span>" +
      '<span class="search-text"><strong>' + esc(e.name) + "</strong><span>" + esc(meta) + "</span></span>" +
      // a speck in your telescope isn't "Great tonight", however high it stands
      (res ? (e.extra && res.cap && res.cap.key === "no" ? '<span class="rating rating-poor">' + esc(res.cap.label) + "</span>" : U.ratingChip(res.rating, res.daytime)) : "") +
      "</li>"
    );
  }

  function draw() {
    const q = input.value.trim();
    const sk = sky();
    if (!q) {
      // Nothing typed: tonight's best, so the box is useful straight away
      const best = sk ? sk.results.slice(0, 5).map((r) => index.find((e) => e.id === r.target.id)).filter(Boolean) : [];
      results = best;
      active = 0;
      list.innerHTML = (best.length ? '<li class="search-hint">Best tonight</li>' : '<li class="search-hint">Type a name, a catalogue number like M16 or NGC 7000, a type or a constellation.</li>') +
        best.map((e, i) => row(e, i, sk)).join("");
      return;
    }
    const C = window.NACatalogue;
    const found = C ? C.find(q, 6) : { exact: [], more: [], ids: [], note: null };
    const TYPES = window.NIGHT_ARCHIVE_TYPE_LABELS || {};
    const extra = (t, s) => ({ s, e: { id: t.id, t, extra: true, name: t.name, code: t.code === t.name ? "" : t.code, type: TYPES[t.type] || t.type, constellation: t.con } });
    results = index
      .map((e) => ({ e, s: found.ids.includes(e.id) ? 110 : score(e, q) })) // 110: that very number
      .filter((x) => x.s > 0)
      .concat(found.exact.map((t) => extra(t, 105)), found.more.map((t) => extra(t, 20)))
      .sort((a, b) => b.s - a.s || (a.e.extra && b.e.extra ? 0 : a.e.name.localeCompare(b.e.name)))
      .slice(0, 12)
      .map((x) => x.e);
    active = 0;
    const note = found.note && !found.exact.length && !found.ids.length ? '<li class="search-hint">' + esc(C.noteText(found.note)) + "</li>" : "";
    list.innerHTML = note + results.map((e, i) => row(e, i, sk)).join("") ||
      '<li class="search-hint">' + (C || !catalogueLoading ? "Nothing found for “" + esc(q) + "”. Try a number like M42 or NGC 2343, or a name like Orion." : "Searching the whole catalogue…") + "</li>";
    input.setAttribute("aria-activedescendant", results.length ? "sr-0" : "");
  }

  function mark() {
    list.querySelectorAll("[data-result]").forEach((el) => el.setAttribute("aria-selected", String(+el.dataset.result === active)));
    const el = list.querySelector('[data-result="' + active + '"]');
    if (el) {
      el.scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", el.id);
    }
  }

  let picker = null; // when set, choosing a result calls it instead of opening the details

  function go(i) {
    const e = results[i];
    if (!e) return;
    close(true);
    if (e.extra && window.Planner && window.Planner.addExtra) window.Planner.addExtra(e.t);
    if (picker) {
      const cb = picker;
      picker = null;
      return cb(e.id, e.name);
    }
    if (window.NADetail) {
      if (e.solar && location.pathname.endsWith("targets.html")) {
        // show the Solar system list behind it, so next/previous make sense
        const chip = document.querySelector('[data-type="solar"]');
        if (chip && chip.getAttribute("aria-pressed") !== "true") chip.click();
      }
      window.NADetail.open(e.id);
    } else location.href = "targets.html#t=" + e.id;
  }

  /** Open the search box to choose a target; cb(id, name) gets the choice. */
  function pick(cb, placeholder) {
    open().then(() => {
      picker = cb;
      input.placeholder = placeholder || "Choose a target…";
    });
  }

  async function open() {
    picker = null;
    if (!box) build();
    input && (input.placeholder = "Search: Eagle, M31, NGC 7000, Cygnus, Saturn…");
    lastFocus = document.activeElement;
    box.hidden = false;
    document.body.classList.add("search-open");
    requestAnimationFrame(() => box.classList.add("is-open"));
    input.value = "";
    input.focus();
    list.innerHTML = '<li class="search-hint">Loading…</li>';
    await ensureData();
    draw();
    catalogue().then(() => {
      if (!box.hidden && input.value.trim()) draw();
    });
  }

  function close(keepFocus) {
    if (!box || box.hidden) return;
    box.classList.remove("is-open");
    document.body.classList.remove("search-open");
    box.hidden = true;
    if (!keepFocus && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-search-open]")) open();
  });
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      box && !box.hidden ? close() : open();
    } else if (e.key === "/" && !typing && !(box && !box.hidden)) {
      e.preventDefault();
      open();
    }
  });

  window.NASearch = { open, close, pick, catalogue };
})();
