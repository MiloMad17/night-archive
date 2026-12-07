/**
 * "My session": targets queued in order, each with a start and end time.
 * Saved in this browser only. Times are stored as minutes after noon of the
 * chosen night (so 19:30 = 450 and 01:00 next morning = 780), which keeps a
 * night in one straight line and matches the planner's 10-minute samples.
 */
(function () {
  const A = window.Astro;
  const P = window.Planner;
  const KEY = "nightArchive.session";
  const STEP = P.STEP_MIN;
  const DAY = 24 * 60;

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(v)) return v.filter((x) => x && P.TARGETS.some((t) => t.id === x.id));
    } catch (e) {}
    return [];
  }
  let items = read();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch (e) {}
    document.dispatchEvent(new CustomEvent("session:change"));
  }

  const clampMin = (m) => Math.max(0, Math.min(DAY, Math.round(m / STEP) * STEP));
  const get = () => items.map((x) => Object.assign({}, x));
  const has = (id) => items.some((x) => x.id === id);

  // One target per night gives the cleanest result; two at most (he asked for this, 2026-12-04)
  const MAX = 2;

  /** Add a target after the last one, using its best window where possible. False when the plan is full. */
  function add(id, sky) {
    if (has(id)) return true;
    if (items.length >= MAX) return false;
    const night = sky.night;
    const res = sky.byId[id];
    const lastEnd = items.length ? items[items.length - 1].end : null;
    const darkStart = night.first >= 0 ? night.first * STEP : 7 * 60;
    let start, end;
    if (res && res.winStart >= 0) {
      start = Math.max(lastEnd ?? 0, res.winStart * STEP);
      end = res.winEnd * STEP;
      if (end - start < 30) {
        start = lastEnd ?? res.winStart * STEP;
        end = start + 60;
      }
    } else {
      start = lastEnd ?? darkStart;
      end = start + 60;
    }
    items.push({ id, start: clampMin(start), end: clampMin(end) });
    save();
    return true;
  }

  function remove(id) {
    items = items.filter((x) => x.id !== id);
    save();
  }

  function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    save();
  }

  /** The dark hours of the night, in minutes after noon: start and end times stay inside them. */
  function bounds(sky) {
    const n = sky && sky.night;
    if (!n || n.first < 0) return { lo: 0, hi: DAY };
    return { lo: n.first * STEP, hi: n.last * STEP };
  }

  /*
   * Move a start or end time. Both stay inside the dark hours (before, the times ran on a
   * noon-to-noon clock: the end stopped at 12:00 without a word and a slot could slide into
   * daylight). Touching a slot that is already outside the night pulls it back in.
   */
  function shift(i, which, delta, sky) {
    const it = items[i];
    if (!it) return;
    const { lo, hi } = bounds(sky);
    const inside = (m) => Math.max(lo, Math.min(hi, clampMin(m)));
    it[which] = inside(it[which] + delta);
    if (which === "start") {
      it.start = Math.min(it.start, hi - STEP);
      it.end = inside(it.end);
      if (it.end <= it.start) it.end = it.start + STEP;
    } else {
      it.end = Math.max(it.end, lo + STEP);
      it.start = inside(it.start);
      if (it.end <= it.start) it.start = it.end - STEP;
    }
    save();
  }

  function clear() {
    const old = items;
    items = [];
    save();
    return () => {
      items = old;
      save();
    };
  }

  /** Each target from the end of the previous one until its window closes. */
  function fit(sky) {
    let prevEnd = null;
    items.forEach((it) => {
      const res = sky.byId[it.id];
      if (res && res.winStart >= 0) {
        it.start = clampMin(Math.max(prevEnd ?? 0, res.winStart * STEP));
        it.end = clampMin(Math.max(it.start + STEP, res.winEnd * STEP));
      } else if (prevEnd !== null) {
        it.start = prevEnd;
        it.end = clampMin(it.start + 60);
      } else if (sky.night.first >= 0) {
        // not well placed tonight: an hour from nightfall, so it's at least inside the dark hours
        it.start = sky.night.first * STEP;
        it.end = clampMin(it.start + 60);
      }
      prevEnd = it.end;
    });
    save();
  }

  /* ---------- Checks ---------- */

  const noonOf = (dateStr) => new Date(dateStr + "T12:00:00").getTime();
  const timeAt = (dateStr, m) => new Date(noonOf(dateStr) + m * 60000);

  /**
   * Problems for every item: not high enough at its start (or when the
   * previous one ends), sets during its slot, overlaps, outside darkness.
   */
  function check(sky) {
    const { night, settings } = sky;
    const date = settings.date;
    const altAt = (t, m) => A.altAz(t.ra * 15, t.dec, timeAt(date, m), settings.lat, settings.lon).alt;
    const firstAbove = (t, from, to) => {
      for (let m = from; m <= to; m += STEP) if (altAt(t, m) >= P.MIN_ALT) return m;
      return null;
    };
    const firstBelow = (t, from, to) => {
      for (let m = from; m <= to; m += STEP) if (altAt(t, m) < P.MIN_ALT) return m;
      return null;
    };
    const darkFrom = night.first >= 0 ? night.first * STEP : null;
    const darkTo = night.last >= 0 ? night.last * STEP : null;

    return items.map((it, i) => {
      const t = P.TARGETS.find((x) => x.id === it.id);
      const flags = [];
      const prev = items[i - 1];
      const altStart = altAt(t, it.start);
      // The whole slot outside the dark hours (an old plan, or one shared for another night):
      // one clear warning with a fix, instead of altitude warnings that don't matter by daylight
      const outside = darkTo !== null && (it.start >= darkTo || it.end <= darkFrom);
      if (outside) {
        flags.push({ level: "warn", kind: "daylight", text: "This slot is outside the dark hours (" + fmt(timeAt(date, darkFrom)) + "–" + fmt(timeAt(date, darkTo)) + ").", fit: true });
        return { item: it, target: t, res: sky.byId[it.id], startAt: timeAt(date, it.start), endAt: timeAt(date, it.end), flags };
      }

      if (prev && it.start < prev.end) flags.push({ level: "warn", kind: "overlap", text: "Starts before the previous target ends." });

      const gap = prev ? it.start - prev.end : null;
      if (gap !== null && gap > STEP * 3)
        flags.push({ level: "info", kind: "gap", text: window.NAUI.fmtHours(gap / 60) + " free after the previous target." });

      if (gap !== null && gap >= 0 && gap <= STEP * 3) {
        const a = altAt(t, prev.end);
        if (a < P.MIN_ALT) {
          const up = firstAbove(t, prev.end, darkTo ?? DAY); // only a time while it's still dark
          flags.push({
            level: "warn", kind: "low-next",
            text: "When the previous target ends, this one is only " + Math.max(0, Math.round(a)) + "° high." +
              (up !== null ? " It reaches 30° at " + fmt(timeAt(date, up)) + "." : " It doesn't reach 30° tonight."),
            fixTo: up,
          });
        }
      } else if (altStart < P.MIN_ALT) {
        const up = firstAbove(t, it.start, it.end);
        flags.push({
          level: "warn", kind: "low-start",
          text: "Only " + Math.max(0, Math.round(altStart)) + "° high at the start." + (up !== null ? " It reaches 30° at " + fmt(timeAt(date, up)) + "." : " It stays low the whole slot."),
          fixTo: up,
        });
      }

      if (altStart >= P.MIN_ALT) {
        const down = firstBelow(t, it.start, it.end);
        if (down !== null && down < it.end) flags.push({ level: "info", kind: "sets", text: "Drops below 30° at " + fmt(timeAt(date, down)) + ", before this slot ends." });
      }

      if (darkFrom !== null && it.start < darkFrom) flags.push({ level: "info", kind: "early", text: "Starts before full darkness (" + fmt(timeAt(date, darkFrom)) + ")." });
      if (darkTo !== null && it.end > darkTo && it.start < darkTo) flags.push({ level: "info", kind: "late", text: "Runs past dawn (" + fmt(timeAt(date, darkTo)) + ")." });

      return { item: it, target: t, res: sky.byId[it.id], startAt: timeAt(date, it.start), endAt: timeAt(date, it.end), flags };
    });
  }

  const fmt = (d) => window.NAUI.fmtTime(d);

  /* ---------- Sharing ----------
     A session fits in a short link: ?plan=2026-11-27,m42~630~720,m31~450~600
     (night, then each target as id~start~end in minutes after noon).
     No location is included: whoever opens it uses their own. */

  const valid = (x) => x && P.TARGETS.some((t) => t.id === x.id) && x.end > x.start;

  function encode(date) {
    return [date].concat(items.map((x) => x.id + "~" + x.start + "~" + x.end)).join(",");
  }

  /** Returns { date, items } or null if the link is broken. */
  function decode(str) {
    if (!str) return null;
    const parts = String(str).split(",");
    const date = parts.shift();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const list = parts
      .map((p) => {
        const [id, s, e] = p.split("~");
        return { id, start: clampMin(+s), end: clampMin(+e) };
      })
      .filter((x, i, all) => valid(x) && all.findIndex((y) => y.id === x.id) === i)
      .slice(0, 30);
    return list.length ? { date, items: list } : null;
  }

  /** Swap in a whole list (from a shared link). Returns an undo function. */
  function replace(list) {
    const old = items;
    items = list.filter(valid).map((x) => ({ id: x.id, start: x.start, end: x.end }));
    save();
    return () => {
      items = old;
      save();
    };
  }


  /* ---------- Plan my night (automatic) ---------- */

  /**
   * Build the best night automatically: split the dark hours (until `endMin`, minutes after
   * noon) into `count` back-to-back blocks and give each block the target that is highest,
   * clear of your horizon and best rated in it. Only targets your telescope frames well
   * (no mosaics, no specks) and that are rated okay or better tonight are used; your
   * Observatory projects get a small bonus so unfinished work comes first.
   * opts.need(result) can give the hours a target needs in total: time beyond that adds no value,
   * so a quick star cluster doesn't win a whole night over a nebula that can use it.
   * Returns the new list (not saved) or null when nothing fits.
   */
  function autoPlan(sky, opts) {
    const night = sky.night;
    if (night.level === "none" || night.first < 0) return null;
    const count = Math.max(1, Math.min(MAX, opts.count || 1));
    const MIN_BLOCK = 6; // samples: 1 hour
    const first = night.first;
    let last = night.last;
    if (opts.endMin) last = Math.min(last, Math.floor(opts.endMin / STEP));
    if (last - first + 1 < MIN_BLOCK * count) return null;
    const O = window.NAObs;
    const mine = new Set(O && O.projects ? O.projects() : []);

    // Per-target, per-sample quality, as prefix sums; -1 marks an unusable sample
    const cands = sky.results.filter((r) => !r.target.solar && r.rating !== "poor" && r.winStart >= 0 && r.cap && r.cap.key === "easy" && !r.cap.mosaic);
    if (!cands.length) return null;
    const rows = cands.map((r) => {
      const w = (r.score / 100) * (mine.has(r.target.id) ? 1.25 : 1);
      const pre = [0], bad = [0];
      for (let i = first; i <= last; i++) {
        const alt = r.alts[i];
        const ok = night.samples[i].dark && alt >= 30 && (!r.hz || alt >= r.hz[i]);
        pre.push(pre[pre.length - 1] + (ok ? w * (Math.min(alt, 70) - 20) / 50 : 0));
        bad.push(bad[bad.length - 1] + (ok ? 0 : 1));
      }
      // hours of good sky this target can really use: no more than it needs in total
      const need = opts.need ? opts.need(r) : Infinity;
      return { r, pre, bad, cap: w * need * (60 / STEP) };
    });
    // best few targets for samples [a, b) (relative to `first`), each usable the whole time
    const topFor = (a, b) =>
      rows
        .filter((x) => x.bad[b] - x.bad[a] === 0)
        .map((x) => ({ id: x.r.target.id, v: Math.min(x.pre[b] - x.pre[a], x.cap) }))
        .sort((p, q) => q.v - p.v)
        .slice(0, count);

    const N = last - first + 1;
    if (count === 1) {
      // One target: the best stretch of the night for any single target (its own usable window)
      let one = null;
      rows.forEach((x) => {
        let a = 0;
        for (let b = 1; b <= N; b++) {
          const broken = x.bad[b] - x.bad[b - 1] > 0;
          if (broken || b === N) {
            const end = broken ? b - 1 : b;
            if (end - a >= MIN_BLOCK) {
              const v = Math.min(x.pre[end] - x.pre[a], x.cap);
              if (!one || v > one.v) one = { v, id: x.r.target.id, a, b: end };
            }
            a = b;
          }
        }
      });
      return one ? [{ id: one.id, start: clampMin((first + one.a) * STEP), end: clampMin((first + Math.min(one.b, N - 1)) * STEP) }] : null;
    }
    const step = 3; // try block edges every 30 minutes
    let best = null;
    const edgesList = [];
    if (count === 1) edgesList.push([0, N]);
    else if (count === 2) for (let e = MIN_BLOCK; e <= N - MIN_BLOCK; e += step) edgesList.push([0, e, N]);
    else
      for (let e1 = MIN_BLOCK; e1 <= N - 2 * MIN_BLOCK; e1 += step)
        for (let e2 = e1 + MIN_BLOCK; e2 <= N - MIN_BLOCK; e2 += step) edgesList.push([0, e1, e2, N]);
    edgesList.forEach((edges) => {
      const tops = [];
      for (let k = 0; k < edges.length - 1; k++) tops.push(topFor(edges[k], edges[k + 1]));
      if (tops.some((t) => !t.length)) return;
      // choose one target per block, all different, with the highest total
      const pick = (k, used) => {
        if (k === tops.length) return { v: 0, ids: [] };
        let b = null;
        tops[k].forEach((c) => {
          if (used.has(c.id)) return;
          const rest = pick(k + 1, new Set([...used, c.id]));
          if (rest && (!b || c.v + rest.v > b.v)) b = { v: c.v + rest.v, ids: [c.id, ...rest.ids] };
        });
        return b;
      };
      const p = pick(0, new Set());
      if (p && (!best || p.v > best.v)) best = { v: p.v, ids: p.ids, edges };
    });
    if (!best) return null;
    return best.ids.map((id, k) => ({
      id,
      start: clampMin((first + best.edges[k]) * STEP),
      end: clampMin((first + Math.min(best.edges[k + 1], N - 1)) * STEP), // the last block ends at dawn
    }));
  }

  window.NASession = { get, has, add, remove, move, shift, bounds, clear, fit, check, encode, decode, replace, autoPlan, timeAt, STEP, MAX };
})();
