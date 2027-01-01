/**
 * Targets: every object, ranked for the chosen night, with simple filters.
 */
(function () {
  const P = window.Planner;
  const S = window.NAStore;
  const U = window.NAUI;
  const KEY = "nightArchive.filters";

  let f = { type: "all", onlyGood: true, onlyCap: true, sort: "best", hour: "any" };
  try {
    f = Object.assign(f, JSON.parse(localStorage.getItem(KEY)) || {});
  } catch (e) {}
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch (e) {}
  };

  U.settingsBar(document.querySelector("[data-settings]"));

  // Type chips
  const chips = document.getElementById("type-chips");
  const TYPES = [["all", "All"], ["nebula", "Nebulae"], ["galaxy", "Galaxies"], ["cluster", "Star clusters"], ["solar", "Solar system"]];
  chips.innerHTML = TYPES.map(([v, l]) => '<button type="button" class="chip-btn" data-type="' + v + '" aria-pressed="' + (f.type === v) + '">' + l + "</button>").join("");
  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    f.type = b.dataset.type;
    chips.querySelectorAll("[data-type]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    save();
    render();
  });

  // "Only well placed" switch
  const sw = document.getElementById("only-good");
  sw.checked = f.onlyGood;
  sw.addEventListener("change", () => {
    f.onlyGood = sw.checked;
    save();
    render();
  });

  // "Only what my telescope can capture" switch (hides the too small / too faint)
  const capSw = document.getElementById("only-cap");
  if (capSw) {
    capSw.checked = f.onlyCap;
    capSw.addEventListener("change", () => {
      f.onlyCap = capSw.checked;
      save();
      render();
    });
  }

  /* ---------- "Shoot at": pick an hour, see what's best at that moment ---------- */
  const A = window.Astro;
  const DIRS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const dirOf = (az) => DIRS[Math.round((((az % 360) + 360) % 360) / 45) % 8];

  /** Whole hours inside the dark part of the night. */
  function hourOptions(night) {
    const opts = [{ value: "any", label: "Any time" }];
    if (!night || night.level === "none") return opts;
    const seen = new Set();
    night.samples.forEach((smp) => {
      const c = window.NAClock.parts(smp.t);
      if (!smp.dark || c.min !== 0 || seen.has(c.h)) return;
      seen.add(c.h);
      opts.push({ value: String(c.h), label: U.fmtTime(smp.t) });
    });
    return opts;
  }

  /** Sample index of the chosen hour, or -1 for "any time". */
  function hourIndex(night) {
    if (f.hour === "any" || !night || !night.samples) return -1;
    return night.samples.findIndex((smp) => {
      const c = window.NAClock.parts(smp.t);
      return smp.dark && c.min === 0 && c.h === +f.hour;
    });
  }

  /** How good a target is at one moment: height, time left, Moon, and your telescope. */
  function atHour(r, night, i) {
    const smp = night.samples[i];
    const alt = r.alts[i];
    const blocked = !!(r.hz && alt < r.hz[i]);
    const up = smp.dark && alt >= P.MIN_ALT && !blocked;
    let left = 0;
    for (let k = i; k < night.samples.length; k++) {
      const sk = night.samples[k];
      if (!sk.dark || r.alts[k] < P.MIN_ALT || (r.hz && r.alts[k] < r.hz[k])) break;
      left++;
    }
    const hoursLeft = (left * P.STEP_MIN) / 60;
    let moon = 0;
    if (smp.moonAlt > 0) {
      const sep = A.separation(r.target.ra * 15, r.target.dec, smp.moonRa, smp.moonDec);
      moon = night.moonFraction * (sep <= 30 ? 1 : sep >= 100 ? 0.15 : 1 - ((sep - 30) / 70) * 0.85);
      if (P.FILTER_FRIENDLY[r.target.type]) moon *= 0.5;
    }
    const capMult = !r.cap ? 1 : r.cap.key === "no" ? 0.35 : r.cap.key === "hard" ? (r.cap.reason === "small" ? 0.55 : 0.8) : 1;
    const altPart = Math.min(1, Math.max(0, (alt - P.MIN_ALT) / 50));
    const score = up ? 100 * (0.6 * altPart + 0.4 * Math.min(1, hoursLeft / 3)) * (1 - 0.7 * moon) * capMult : -1;
    return { up, alt, blocked, hoursLeft, score, dir: dirOf(r.azs[i]) };
  }

  const hourHost = document.getElementById("at-hour");
  const sortHost = document.getElementById("sort");
  const SORTS = [
    { value: "best", label: "Best tonight" },
    { value: "high", label: "Highest in the sky" },
    { value: "time", label: "Best time, earliest first" },
    { value: "big", label: "Biggest in the frame" },
    { value: "small", label: "Smallest in the frame" },
    { value: "name", label: "Name, A to Z" },
  ];

  function drawMenus() {
    const opts = hourOptions(S.sky().night);
    if (!opts.some((o) => o.value === String(f.hour))) f.hour = "any";
    const chosen = opts.find((o) => o.value === String(f.hour));
    if (hourHost)
      U.select(hourHost, opts, String(f.hour), (v) => {
        f.hour = v;
        save();
        drawMenus();
        render();
      }, "Shoot at");
    SORTS[0].label = f.hour === "any" ? "Best tonight" : "Best at " + chosen.label;
    SORTS[1].label = f.hour === "any" ? "Highest in the sky" : "Highest at " + chosen.label;
    U.select(sortHost, SORTS, f.sort, (v) => {
      f.sort = v;
      save();
      render();
    }, "Sort");
  }
  drawMenus();

  /* ---------- Find: type a name or catalogue number, the list filters as you type ---------- */
  const findEl = document.getElementById("find");
  let q = "";
  const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const compact = (x) => norm(x).replace(/[^a-z0-9]/g, "");
  function matches(t, typeLabel) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const hay = norm(t.name + " " + (t.code || "") + " " + typeLabel);
    const hayC = compact(t.name + (t.code || "").replace(/ · /g, " "));
    // every word must appear; "m42", "ngc7000" and "ngc 7000" all work
    return words.every((w) => hay.includes(w) || hayC.includes(compact(w)));
  }
  // The whole catalogue joins in once you stop typing for a moment (each result has a picture to fetch)
  let wide = null; // { q, exact, more, ids, note } from js/catalogue.js
  let wideTimer = 0;
  function searchWide() {
    clearTimeout(wideTimer);
    const text = q.trim();
    if (!text || !window.NASearch || !window.NASearch.catalogue) return;
    wideTimer = setTimeout(() => {
      window.NASearch.catalogue().then((C) => {
        if (q.trim() !== text) return;
        wide = Object.assign({ q: text, offline: !C }, C ? C.find(text, 8) : { exact: [], more: [], ids: [], note: null });
        render();
      });
    }, 300);
  }

  function renderFind(sky, grid, count) {
    const W = wide && wide.q === q.trim() ? wide : { waiting: true, exact: [], more: [], ids: [], note: null };
    // While searching, every target counts: filters and type are paused
    const all = sky.results.concat(sky.solar || []);
    // exact catalogue number or name first, then names starting with it, then the rest by tonight's score
    const cq = compact(q);
    const rank = (t) => {
      const exact = W.ids.includes(t.id) || (t.code || "").split("·").some((c) => compact(c) === cq) || compact(t.name) === cq;
      if (exact) return t.members ? 1 : 0; // the object itself before a combined field that contains it
      return compact(t.name).startsWith(cq) ? 2 : 3;
    };
    const list = all
      .filter((r) => W.ids.includes(r.target.id) || matches(r.target, P.TYPE_LABELS[r.target.type] || r.target.type))
      .sort((a, b) => rank(a.target) - rank(b.target) || b.score - a.score);
    // from the whole catalogue: the exact number right after the site's own exact match, the rest at the end
    const rated = (l) => (sky.results.length ? l.map((t) => S.rate(t)).filter(Boolean) : []);
    const firsts = list.filter((r) => rank(r.target) < 2).length;
    list.splice(firsts, 0, ...rated(W.exact));
    list.push(...rated(W.more));
    const note = W.note && !W.exact.length && !W.ids.length ? '<p class="find-note" style="grid-column:1/-1">' + U.esc(window.NACatalogue.noteText(W.note)) + "</p>" : "";
    count.textContent = list.length
      ? list.length + (list.length === 1 ? " match" : " matches") + " for “" + q.trim() + "” · filters are paused while you search"
      : "";
    grid.innerHTML = note + list.map((r) => U.card(r, sky.night)).join("") ||
      '<div class="empty" style="grid-column:1/-1">' +
        (W.waiting ? "Searching the whole catalogue…"
          : W.offline ? "“" + U.esc(q.trim()) + "” is not in the main list, and the whole catalogue needs an internet connection."
          : "Nothing found for “" + U.esc(q.trim()) + "”. Try a number like M42 or NGC 2343, or a name like Orion.") + "</div>";
  }
  if (findEl) {
    findEl.addEventListener("input", () => {
      q = findEl.value;
      render();
      searchWide();
    });
    findEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && findEl.value) {
        findEl.value = "";
        q = "";
        render();
        e.stopPropagation();
      }
    });
  }

  function render() {
    const sky = S.sky();
    const grid = document.getElementById("grid");
    const count = document.getElementById("count");
    document.body.classList.toggle("is-finding", !!q.trim());
    if (q.trim()) return renderFind(sky, grid, count);
    if (f.type === "solar") return renderSolar(sky, grid, count);
    if (!sky.results.length) {
      count.textContent = "";
      grid.innerHTML = '<div class="empty">The sky does not get properly dark on this night here. Try another date.</div>';
      return;
    }
    let list = sky.results.filter((r) => f.type === "all" || P.TYPE_GROUP[r.target.type] === f.type);
    const total = list.length;
    // A chosen hour: score every target for that moment (copies, the cached results stay as they are)
    const hi = hourIndex(sky.night);
    const hourLabel = hi >= 0 ? U.fmtTime(sky.night.samples[hi].t) : "";
    if (hi >= 0)
      list = list.map((r) => {
        const a = atHour(r, sky.night, hi);
        const whenText = a.up
          ? "At " + hourLabel + ": " + Math.round(a.alt) + "° high, " + a.dir + " · " + U.fmtHours(a.hoursLeft) + " left"
          : a.blocked
          ? "Behind your horizon at " + hourLabel
          : "Too low at " + hourLabel;
        return Object.assign({}, r, { at: a, whenText });
      });
    if (f.onlyGood) list = hi >= 0 ? list.filter((r) => r.at.up) : list.filter((r) => r.rating !== "poor");
    // "captures well": fits in ONE frame, big enough to show detail and bright enough
    // (hides the too small, the too faint, and the ones that need a mosaic)
    const poorFit = (r) => r.cap && (r.cap.key !== "easy" || !!r.cap.mosaic);
    const beyond = list.filter(poorFit).length;
    if (f.onlyCap) list = list.filter((r) => !poorFit(r));
    // how much of the frame it fills (1 = edge to edge)
    // (in its better orientation: landscape or portrait)
    const fill = (r) => {
      const [a, b] = r.target.size, w = sky.fov.w, h = sky.fov.h;
      return Math.min(Math.max(a / w, b / h), Math.max(a / h, b / w));
    };
    const sorters = {
      best: hi >= 0 ? (a, b) => b.at.score - a.at.score : (a, b) => b.score - a.score,
      high: hi >= 0 ? (a, b) => b.at.alt - a.at.alt : (a, b) => b.maxAlt - a.maxAlt,
      time: (a, b) => (a.winStart < 0) - (b.winStart < 0) || a.maxIdx - b.maxIdx,
      big: (a, b) => fill(b) - fill(a),
      small: (a, b) => fill(a) - fill(b),
      name: (a, b) => a.target.name.localeCompare(b.target.name),
    };
    list = list.slice().sort(sorters[f.sort] || sorters.best);
    // sorted by size in the frame: say how much of it each target fills
    if (f.sort === "big" || f.sort === "small")
      list = list.map((r) => {
        const pct = Math.round(fill(r) * 100);
        return Object.assign({}, r, { whenText: (r.whenText ? r.whenText + " · " : "") + (pct > 100 ? "Bigger than the frame" : "Fills " + Math.max(1, pct) + "% of the frame") });
      });

    count.textContent = (f.onlyGood
      ? list.length + " of " + total + " targets are " + (hi >= 0 ? "well placed at " + hourLabel : "well placed " + U.fmtNight(sky.settings.date).toLowerCase())
      : list.length + " targets") +
      (f.onlyCap && beyond ? " · " + beyond + " hidden: too small, too faint or too big for one frame of your " + P.scopeShort(sky.scope) : "");
    grid.innerHTML = list.length
      ? list.map((r) => U.card(r, sky.night)).join("")
      : '<div class="empty" style="grid-column:1/-1">Nothing of this type is well placed ' + U.fmtNight(sky.settings.date).toLowerCase() +
        '.<br /><button type="button" class="btn btn-ghost btn-sm" id="show-all">Show them anyway</button></div>';
    const showAll = document.getElementById("show-all");
    if (showAll)
      showAll.addEventListener("click", () => {
        sw.checked = false;
        f.onlyGood = false;
        save();
        render();
      });
  }

  /** Sun, Moon and planets: same cards, their own list (they move, so they're worked out per night). */
  function renderSolar(sky, grid, count) {
    const sorters = {
      best: (a, b) => b.score - a.score,
      high: (a, b) => b.maxAlt - a.maxAlt,
      time: (a, b) => (a.winFrom ? a.winFrom.getTime() : Infinity) - (b.winFrom ? b.winFrom.getTime() : Infinity),
      big: (a, b) => b.target.size[0] - a.target.size[0],
      small: (a, b) => a.target.size[0] - b.target.size[0],
      name: (a, b) => a.target.name.localeCompare(b.target.name),
    };
    let list = sky.solar.slice();
    const total = list.length;
    if (f.onlyGood) list = list.filter((r) => r.rating !== "poor");
    // "captures well": not too small/faint, and not a speck in the frame
    const poorFit = (r) => r.cap && (r.cap.key === "no" || r.cap.reason === "small");
    const beyond = list.filter(poorFit).length;
    if (f.onlyCap) list = list.filter((r) => !poorFit(r));
    // The Sun goes last unless sorting by name: it's a daytime target
    list.sort((a, b) => (f.sort !== "name" && (a.daytime ? 1 : 0) - (b.daytime ? 1 : 0)) || (sorters[f.sort] || sorters.best)(a, b));
    count.textContent = f.onlyGood
      ? list.length + " of " + total + " are worth a look " + U.fmtNight(sky.settings.date).toLowerCase()
      : "The Sun, the Moon and the planets, worked out for " + U.fmtNight(sky.settings.date).toLowerCase();
    grid.innerHTML = list.length
      ? list.map((r) => U.card(r, sky.night)).join("")
      : '<div class="empty" style="grid-column:1/-1">No planet is well placed ' + U.fmtNight(sky.settings.date).toLowerCase() +
        '.<br /><button type="button" class="btn btn-ghost btn-sm" id="show-all">Show them anyway</button></div>';
    const showAll = document.getElementById("show-all");
    if (showAll)
      showAll.addEventListener("click", () => {
        sw.checked = false;
        f.onlyGood = false;
        save();
        render();
      });
  }

  render();
  document.addEventListener("sky:change", () => {
    drawMenus(); // a new night or place has its own dark hours
    render();
  });
})();
