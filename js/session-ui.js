/**
 * "My session" panel: your own queue of targets for one night, with times,
 * warnings, Share link, battery check and "Shot it". Lives on the Tonight page
 * (moved from the old Routines page). Needs session.js (data) loaded first.
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const esc = U.esc;

  /* ---------- My session (queue of targets with times) ---------- */

  const SS = window.NASession;
  const sessionHost = document.getElementById("session");

  // canDown / canUp: false at the edge of the dark hours; why says what the edge is
  function stepper(i, which, date, label, canDown, canUp, why) {
    const btn = (dir, ok, sign, word) =>
      '<button type="button" data-shift="' + i + ":" + which + ":" + dir + '" aria-label="' + label + " 10 minutes " + word + '"' +
      (ok ? "" : ' disabled title="' + esc(why) + '"') + ">" + sign + "</button>";
    return (
      '<span class="time-step" role="group" aria-label="' + label + '">' +
      btn(-1, canDown, "−", "earlier") + "<output>" + U.fmtTime(date) + "</output>" + btn(1, canUp, "+", "later") +
      "</span>"
    );
  }

  /* A session shared by a friend (?plan=… in the link) waits here until you choose */
  let shared = null;
  let shareFallback = null; // the link, shown in a box when copying isn't allowed
  try {
    const plan = new URLSearchParams(location.search).get("plan");
    shared = SS && SS.decode(plan);
    // A friend's plan can hold an object from the whole catalogue: fetch it, then show the plan
    const P = window.Planner;
    const unknown = String(plan || "").split(",").slice(1).map((x) => x.split("~")[0]).filter((id) => id && !P.TARGETS.some((t) => t.id === id));
    if (SS && unknown.length && window.NASearch && window.NASearch.catalogue)
      window.NASearch.catalogue().then((C) => {
        const found = unknown.map((id) => C && C.get(id)).filter(Boolean);
        found.forEach(P.addExtra);
        if (found.length && (shared = SS.decode(plan)) && sessionHost) {
          renderSession();
          sessionHost.scrollIntoView({ block: "start" });
        }
      });
  } catch (e) {}

  const todayStr = () => window.NAClock.dateStr(new Date());
  const nameOf = (id) => (window.Planner.TARGETS.find((t) => t.id === id) || {}).name || id;

  function forgetLink() {
    try {
      history.replaceState(null, "", location.pathname + "#session");
    } catch (e) {}
  }

  function sharedBox() {
    if (!shared) return "";
    const past = shared.date < todayStr();
    const mine = SS.get().length;
    const names = shared.items.map((x) => nameOf(x.id));
    return (
      '<div class="session-shared" role="region" aria-label="Shared session">' +
      '<p class="eyebrow">Shared with you</p>' +
      '<p class="session-shared-text">A session for <strong>' + esc(U.fmtNight(past ? todayStr() : shared.date)) + "</strong>" +
      (past ? " (it was planned for a night that has passed, so the times will be fitted to tonight)" : "") +
      ": " + esc(names.join(", ")) + ".</p>" +
      '<div class="session-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-shared="use">' + (mine ? "Replace my session (" + mine + ")" : "Use this plan") + "</button>" +
      '<button type="button" class="btn btn-ghost btn-sm" data-shared="no">No thanks</button>' +
      "</div></div>"
    );
  }

  async function shareSession() {
    const url = location.origin + location.pathname + "?plan=" + SS.encode(S.get().date) + "#session";
    const text = "My Night Archive session for " + U.fmtNight(S.get().date).toLowerCase() + ": " + SS.get().map((x) => nameOf(x.id)).join(", ");
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) {
      try {
        await navigator.share({ title: "Night Archive session", text, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      shareFallback = null;
      renderSession();
      U.toast("Link copied. Send it to a friend: they'll see your targets and times");
    } catch (e) {
      shareFallback = url; // copying blocked: show the link so it can be copied by hand
      renderSession();
      const input = sessionHost.querySelector(".share-link input");
      if (input) input.select();
    }
  }


  /* ---------- Plan my night: options, and exports ---------- */

  const AUTO_KEY = "nightArchive.autoplan";
  function autoOpts() {
    try {
      const v = JSON.parse(localStorage.getItem(AUTO_KEY));
      if (v && v.count) return Object.assign(v, { count: Math.min(v.count, SS.MAX) });
    } catch (e) {}
    return { count: 1, until: "dawn" };
  }
  function setAutoOpts(patch) {
    try {
      localStorage.setItem(AUTO_KEY, JSON.stringify(Object.assign(autoOpts(), patch)));
    } catch (e) {}
  }
  // "Until" choices: midnight, 2 am, or the end of darkness
  const UNTIL = [["midnight", 12 * 60], ["two", 14 * 60], ["dawn", null]];
  function autoBox(hasRows) {
    const o = autoOpts();
    const chip = (key, value, label) =>
      '<button type="button" class="chip-btn" data-auto="' + key + '" data-value="' + value + '" aria-pressed="' + (String(o[key]) === String(value)) + '">' + label + "</button>";
    const noon = window.NAClock.at(S.get().date, 12).getTime();
    const lbl = (m) => U.fmtTime(new Date(noon + m * 60000));
    return (
      '<div class="auto-plan">' +
      (hasRows ? "" : '<button type="button" class="btn btn-primary btn-sm" data-session="auto">Plan my night</button>') +
      '<div class="auto-group" role="group" aria-label="How many targets">' + chip("count", 1, "1 target (best)") + chip("count", 2, "2 targets") + "</div>" +
      '<div class="auto-group" role="group" aria-label="Until">' + UNTIL.map(([k, m]) => chip("until", k, m === null ? "Until dawn" : "Until " + lbl(m))).join("") + "</div>" +
      "</div>"
    );
  }
  function runAuto() {
    const o = autoOpts();
    const u = UNTIL.find((x) => x[0] === o.until);
    const sk = S.sky();
    const needH = (r) => (window.NAShoot ? window.NAShoot.plan(r.target, sk.scope, r, sk.night, sk.fov).hi : Infinity);
    let list = SS.autoPlan(sk, { count: o.count, endMin: u ? u[1] : null, need: needH });
    if (!list) {
      U.toast("Not enough dark time for that tonight. Try fewer targets or a later end.");
      return;
    }
    // Give each target only the time it needs (the top of its range), centred on its highest point,
    // and keep the whole night within the battery
    const sky = S.sky();
    const rt = window.NAObs && window.NAObs.runtime ? window.NAObs.runtime({}).hours : null;
    const step = SS.STEP;
    const snap = (m) => Math.round(m / step) * step;
    const centre = (x, len) => {
      const r = sky.byId[x.id];
      const peak = r && r.maxIdx >= 0 ? r.maxIdx * step : (x.start + x.end) / 2;
      const start = Math.max(x.start, Math.min(x.end - len, snap(peak - len / 2)));
      return { id: x.id, start, end: start + len };
    };
    // How long each target needs (the top of its range); never more than the block it was given
    const needMin = (x) => {
      const t = window.Planner.TARGETS.find((y) => y.id === x.id);
      const pl = window.NAShoot && t ? window.NAShoot.plan(t, sky.scope, sky.byId[x.id], sky.night, sky.fov) : null;
      return Math.min(x.end - x.start, pl ? Math.max(step * 6, snap(pl.hi * 60)) : x.end - x.start);
    };
    // Battery: the telescope runs from the first start to the last end, plus ~20 min to set up
    const budget = rt ? rt * 60 - 20 : Infinity;
    let lens = list.map(needMin);
    const sum = () => lens.reduce((m, l) => m + l, 0);
    const cut = sum() > budget; // shortened to fit the battery
    if (cut) lens = lens.map((l) => Math.max(step * 3, snap((l * budget) / sum())));
    let trimmed;
    if (list.length === 1) {
      trimmed = [centre(list[0], lens[0])]; // one target: around its highest point
    } else {
      // two targets back to back around the switch time the planner chose, so there's no idle gap
      const edge = list[0].end;
      trimmed = [
        { id: list[0].id, start: edge - lens[0], end: edge },
        { id: list[1].id, start: edge, end: edge + lens[1] },
      ];
    }
    list = trimmed;
    SS.replace(list);
    const hours = list.reduce((m, x) => m + x.end - x.start, 0) / 60;
    U.toast(
      cut
        ? "Planned " + U.fmtHours(hours) + ": that's as long as your battery lasts (about " + U.fmtHours(rt) + "). Add a power bank in Observatory to go longer"
        : "Planned " + list.length + " target" + (list.length > 1 ? "s" : "") + ", each while it's highest and only as long as it needs" +
          (rt && hours > rt + 0.25 ? ". That's longer than your battery (about " + U.fmtHours(rt) + "): end earlier or add a power bank" : "")
    );
  }

  function planRows() {
    const sky = S.sky();
    const scope = window.Planner.SCOPES.find((x) => x.id === S.get().scope) || window.Planner.SCOPES[0];
    const fov = window.Planner.scopeFov(scope);
    return SS.check(sky).map((r) => {
      const t = r.target;
      const pl = window.NAShoot && !t.solar ? window.NAShoot.plan(t, scope, sky.byId[t.id], sky.night, fov) : null;
      // Smart telescopes mostly run alt-az: 10 s frames, unless only EQ is suggested
      const exp = pl ? (/alt-az/.test(pl.exp) ? 10 : parseInt(pl.exp, 10) || 10) : 10;
      return { t, start: r.startAt, end: r.endAt, mins: r.item.end - r.item.start, exp, expText: pl ? pl.exp : "Automatic" };
    });
  }
  const isoLocal = (d) => {
    const p = window.NAClock.parts(d); // the clock where the telescope stands
    return window.NAClock.dateStr(d) + "T" + String(p.h).padStart(2, "0") + ":" + String(p.min).padStart(2, "0");
  };
  const icsTime = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  function download(name, type, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }
  async function exportPlan(kind) {
    const rows = planRows();
    if (!rows.length) return;
    const st = S.get();
    const date = st.date;
    if (kind === "text") {
      const text =
        "Night Archive plan · " + U.fmtNight(date) + " · " + st.place + "\n" +
        rows.map((r) => U.fmtTime(r.start) + "–" + U.fmtTime(r.end) + "  " + r.t.name + (r.t.code ? " (" + r.t.code.split(" · ")[0] + ")" : "") + " · frames " + r.expText).join("\n");
      try {
        await navigator.clipboard.writeText(text);
        U.toast("Plan copied. Paste it anywhere");
      } catch (e) {
        download("night-archive-plan-" + date + ".txt", "text/plain", text);
      }
    } else if (kind === "ics") {
      const now = icsTime(new Date());
      const ev = rows.map((r, i) =>
        ["BEGIN:VEVENT", "UID:" + date + "-" + r.t.id + "-" + i + "@night-archive", "DTSTAMP:" + now,
          "DTSTART:" + icsTime(r.start), "DTEND:" + icsTime(r.end),
          "SUMMARY:" + r.t.name.replace(/[,;]/g, " ") + " (telescope)",
          "DESCRIPTION:Frames " + r.expText.replace(/[,;]/g, " ") + ". Planned with Night Archive.", "END:VEVENT"].join("\r\n"));
      download("night-archive-plan-" + date + ".ics", "text/calendar",
        ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Night Archive//Plan//EN", "CALSCALE:GREGORIAN"].concat(ev, ["END:VCALENDAR"]).join("\r\n") + "\r\n");
      U.toast("Calendar file saved. Open it to add the plan to your calendar");
    } else if (kind === "csv") {
      // Columns used by the community scheduler seestar_alp (check your tool's import format)
      const lines = ["TARGET_NAME,RA_HOURS,DEC_DEGREES,START_TIME,DURATION_MIN,EXPOSURE_SEC,FRAMES"].concat(
        rows.map((r) =>
          ['"' + r.t.name.replace(/"/g, "") + '"', r.t.ra.toFixed(4), r.t.dec.toFixed(4), isoLocal(r.start), r.mins, r.exp, Math.floor((r.mins * 60) / r.exp)].join(","))
      );
      download("night-archive-plan-" + date + ".csv", "text/csv", lines.join("\n") + "\n");
      U.toast("CSV saved, for seestar_alp and similar tools");
    }
  }

  function renderSession() {
    if (!sessionHost || !SS) return;
    const sky = S.sky();
    const rows = sky.night.level === "none" ? [] : SS.check(sky);
    const head =
      sharedBox() +
      '<div class="session-head">' +
      '<div><h2 class="section-title">' + (S.get().date === S.todayStr() ? "Tonight's plan" : "Plan for " + U.fmtNight(S.get().date).toLowerCase().replace(/^(\w)/, (c) => c.toUpperCase())) + "</h2></div>" +
      (rows.length
        ? '<div class="session-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-session="share">' + U.ICON.share + "Share</button>" +
          '<details class="export-menu"><summary class="btn btn-ghost btn-sm">Export</summary><div class="export-list" role="menu">' +
          '<button type="button" role="menuitem" data-export="text">Copy as text</button>' +
          '<button type="button" role="menuitem" data-export="ics">Add to calendar (.ics)</button>' +
          '<button type="button" role="menuitem" data-export="csv">CSV for seestar_alp</button></div></details>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-session="fit">Fit to best times</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-session="clear">Clear</button></div>'
        : "") +
      "</div>" +
      (sky.night.level === "none" ? "" : autoBox(rows.length > 0)) +
      (shareFallback && rows.length
        ? '<label class="share-link"><span>Copy this link and send it</span><input type="text" readonly value="' + esc(shareFallback) + '" /></label>'
        : "");
    if (!rows.length) {
      sessionHost.innerHTML =
        head +
        '<p class="session-empty">Press <strong>Plan my night</strong>, or open a target and press <strong>+ Add to tonight\'s plan</strong>.</p>';
      return;
    }
    const first = rows[0].startAt;
    const last = rows[rows.length - 1].endAt;
    // The dark hours: the time buttons stop at their edges and say why
    const lim = SS.bounds(sky);
    const duskTxt = U.fmtTime(SS.timeAt(S.get().date, lim.lo));
    const dawnTxt = U.fmtTime(SS.timeAt(S.get().date, lim.hi));
    const edgeNote = (it) =>
      it.start === lim.lo && it.end === lim.hi ? '<em class="session-edge">the whole dark night</em>' :
      it.end === lim.hi ? '<em class="session-edge">until dawn (' + dawnTxt + ")</em>" :
      it.start === lim.lo ? '<em class="session-edge">from dark (' + duskTxt + ")</em>" : "";
    const total = rows.reduce((m, r) => m + Math.max(0, r.item.end - r.item.start), 0);
    const problems = rows.reduce((n, r) => n + r.flags.filter((f) => f.level === "warn").length, 0);
    const tooMany = rows.length > SS.MAX
      ? '<div class="state-box" role="status"><p>' + rows.length + " targets is too many for one night. One target gives the best result, two at most.</p>" +
        '<button type="button" class="btn btn-primary btn-sm" data-session="auto">Plan it for me</button></div>'
      : "";
    // How much time each target needs in total, and whether tonight's slot is enough
    const need = (r) => {
      const SH = window.NAShoot;
      if (!SH || r.target.solar) return "";
      const pl = SH.plan(r.target, sky.scope, r.res, sky.night, sky.fov);
      if (r.res && r.res.winStart >= 0 && r.res.hoursUp < 1.5)
        return '<p class="session-need is-warn">Only well placed for ' + U.fmtHours(r.res.hoursUp) + " tonight: too little for a good result. Pick another night or another target.</p>";
      // Only the part of the slot while the target is well placed counts: lower down it adds
      // haze and blur, not detail. Its well-placed window is all one night can give.
      const win = r.res && r.res.winStart >= 0 ? [r.res.winStart * SS.STEP, r.res.winEnd * SS.STEP] : null;
      const slot = win
        ? Math.max(0, Math.min(r.item.end, win[1]) - Math.max(r.item.start, win[0])) / 60
        : (r.item.end - r.item.start) / 60;
      const best = win ? (win[1] - win[0]) / 60 : null;
      if (win && slot < 0.1)
        return '<p class="session-need is-warn">Needs ' + pl.total + " in total. It's only well placed " + U.fmtTime(SS.timeAt(S.get().date, win[0])) + "–" + U.fmtTime(SS.timeAt(S.get().date, win[1])) + ", outside this slot.</p>";
      if (slot >= pl.lo) return '<p class="session-need is-ok">Needs ' + pl.total + " in total. Tonight's " + U.fmtHours(slot) + " is enough for a clean result.</p>";
      const nights = Math.ceil(((pl.lo + pl.hi) / 2) / Math.max(slot, 0.5));
      const room = best === null ? "" : best > slot + 0.1 ? " (up to " + U.fmtHours(best) + " while it's well placed)" : ", all of its well-placed time";
      return '<p class="session-need">Needs ' + pl.total + " in total. Tonight gives " + U.fmtHours(slot) + room + ": plan about " + nights + " nights and add them up.</p>";
    };
    sessionHost.innerHTML =
      head +
      tooMany +
      '<ol class="session-list">' +
      rows
        .map((r, i) => {
          const t = r.target;
          return (
            '<li class="session-item' + (r.flags.some((f) => f.level === "warn") ? " has-warn" : "") + '">' +
            '<span class="session-num">' + String(i + 1).padStart(2, "0") + "</span>" +
            '<span class="session-photo" data-target="' + t.id + '" data-tab="shoot" tabindex="0" role="button" aria-label="' + esc(t.name) + ', how to shoot">' + U.photo(t, "", "120px") + "</span>" +
            '<div class="session-main">' +
            '<span class="session-name" data-target="' + t.id + '" data-tab="shoot" tabindex="0" role="button">' + esc(t.name) + "</span>" +
            '<span class="session-type">' + esc(window.Planner.TYPE_LABELS[t.type]) +
            (r.res && r.res.winStart >= 0 ? " · well placed " + U.fmtTime(sky.night.samples[r.res.winStart].t) + "–" + U.fmtTime(sky.night.samples[r.res.winEnd].t) : " · not well placed tonight") +
            "</span>" +
            need(r) +
            '<div class="session-times">' +
            stepper(i, "start", r.startAt, "Start", r.item.start > lim.lo, r.item.start < lim.hi - SS.STEP, "It gets dark at " + duskTxt) +
            '<span class="session-dash">to</span>' +
            stepper(i, "end", r.endAt, "End", r.item.end > lim.lo + SS.STEP, r.item.end < lim.hi, "Dawn at " + dawnTxt) +
            '<span class="session-len">' + U.fmtHours((r.item.end - r.item.start) / 60) + edgeNote(r.item) + "</span></div>" +
            (r.flags.length
              ? '<ul class="session-flags">' +
                r.flags
                  .map(
                    (f) =>
                      '<li class="session-flag is-' + f.level + '">' + esc(f.text) +
                      (f.fixTo != null && f.fixTo > r.item.start
                        ? ' <button type="button" class="link-btn" data-fix="' + i + ":" + f.fixTo + '">Start then</button>'
                        : "") +
                      (f.fit ? ' <button type="button" class="link-btn" data-session="fit">Move it to its best hours</button>' : "") +
                      "</li>"
                  )
                  .join("") +
                "</ul>"
              : "") +
            "</div>" +
            '<div class="session-tools">' +
            '<button type="button" class="icon-btn" data-move="' + i + ':-1" aria-label="Move up"' + (i === 0 ? " disabled" : "") + ">" + U.ICON.left.replace("<svg", '<svg style="transform:rotate(90deg)"') + "</button>" +
            '<button type="button" class="icon-btn" data-move="' + i + ':1" aria-label="Move down"' + (i === rows.length - 1 ? " disabled" : "") + ">" + U.ICON.right.replace("<svg", '<svg style="transform:rotate(90deg)"') + "</button>" +
            '<button type="button" class="icon-btn" data-remove="' + t.id + '" aria-label="Remove ' + esc(t.name) + '">' + U.ICON.close + "</button>" +
            "</div>" +
            "</li>"
          );
        })
        .join("") +
      "</ol>" +
      '<p class="session-sum">' + rows.length + " target" + (rows.length > 1 ? "s" : "") + " · " + U.fmtTime(first) + " – " + U.fmtTime(last) + " · " + U.fmtHours(total / 60) + " of shooting" +
      (problems ? ' · <span class="is-warn">' + problems + " thing" + (problems > 1 ? "s" : "") + " to fix</span>" : ' · <span class="is-ok">no clashes</span>') + "</p>" +
      batteryBox(first, last) +
      '<div class="session-done"><button type="button" class="btn btn-ghost btn-sm" data-session="logged">✓ Shot it: add these times to my progress</button></div>';
    checkBatteryWeather(first, last);
  }

  /* ---------- Battery check (gear from the Observatory page) ---------- */

  let batteryWx = null; // { key, wx } forecast for the session window

  function batteryBox(first, last) {
    const O = window.NAObs;
    if (!O) return "";
    const need = (last - first) / 3600000 + 0.25; // + ~15 min to set up and align
    const key = first.getTime() + "-" + last.getTime() + "-" + S.get().lat;
    const wx = batteryWx && batteryWx.key === key ? batteryWx.wx : null;
    const rt = O.runtime(wx ? { tempMin: wx.tempMin, dew: wx.humidity > 85 || wx.spread <= 2 } : {});
    const g = O.getGear();
    const ok = rt.own >= need ? "own" : rt.hours >= need ? "bank" : "short";
    const msg =
      ok === "own" ? "The telescope's own battery should last." :
      ok === "bank" ? "You'll need the power bank: the battery alone runs out after about " + U.fmtHours(rt.own) + "." :
      "Not enough: about " + U.fmtHours(rt.hours) + " in total" + (g.bankMah ? "" : " (no power bank set)") + ". Bring more power or shorten the session.";
    return (
      '<div class="battery is-' + ok + '">' +
      '<div class="battery-head"><span class="battery-icon" aria-hidden="true"><span style="width:' + Math.min(100, Math.round((rt.hours / Math.max(need, rt.hours)) * 100)) + '%"></span></span>' +
      "<strong>Battery: session needs about " + U.fmtHours(need) + ", you have about " + U.fmtHours(rt.hours) + "</strong></div>" +
      "<p>" + msg + (rt.parts.length ? " Counting " + rt.parts.join(", ") + "." : "") +
      ' <a href="observatory.html#gear">Change your gear</a></p></div>'
    );
  }

  /** Refine the battery check with the forecast temperature (cold drains it). */
  function checkBatteryWeather(first, last) {
    const W = window.NAWeather;
    if (!W || !W.conditions) return;
    const key = first.getTime() + "-" + last.getTime() + "-" + S.get().lat;
    if (batteryWx && batteryWx.key === key) return;
    batteryWx = { key, wx: null };
    W.conditions(S.get().lat, S.get().lon, first, last)
      .then((wx) => {
        if (!wx || !batteryWx || batteryWx.key !== key) return;
        batteryWx.wx = wx;
        renderSession();
      })
      .catch(() => {});
  }

  if (sessionHost && SS) {
    sessionHost.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      if (b.dataset.shared === "use") {
        const plan = shared;
        shared = null;
        forgetLink();
        if (plan.date >= todayStr()) {
          S.set({ date: plan.date });
          SS.replace(plan.items);
        } else {
          SS.replace(plan.items);
          SS.fit(S.sky());
        }
        U.toast("Shared session loaded. It's now yours to change");
        sessionHost.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (b.dataset.shared === "no") {
        shared = null;
        forgetLink();
        renderSession();
        return;
      }
      if (b.dataset.session === "share") {
        shareSession();
        return;
      }
      if (b.dataset.auto) {
        // Choosing an option plans the night straight away
        setAutoOpts({ [b.dataset.auto]: b.dataset.auto === "count" ? +b.dataset.value : b.dataset.value });
        runAuto();
        return;
      }
      if (b.dataset.session === "auto") {
        runAuto();
        return;
      }
      if (b.dataset.export) {
        const menu = b.closest("details");
        if (menu) menu.open = false;
        exportPlan(b.dataset.export);
        return;
      }
      if (b.dataset.shift) {
        const [i, which, dir] = b.dataset.shift.split(":");
        SS.shift(+i, which, +dir * SS.STEP, S.sky());
      } else if (b.dataset.move) {
        const [i, dir] = b.dataset.move.split(":");
        SS.move(+i, +dir);
      } else if (b.dataset.remove) {
        SS.remove(b.dataset.remove);
        U.toast("Removed from tonight's plan");
      } else if (b.dataset.fix) {
        const [i, m] = b.dataset.fix.split(":").map(Number);
        SS.shift(i, "start", m - SS.get()[i].start, S.sky());
      } else if (b.dataset.session === "logged") {
        const O = window.NAObs;
        if (!O) return;
        const date = S.get().date > S.todayStr() ? S.todayStr() : S.get().date;
        let n = 0, mins = 0;
        SS.get().forEach((it) => {
          if (O.addLog(it.id, it.end - it.start, date)) {
            n++;
            mins += it.end - it.start;
          }
        });
        U.toast("Added " + U.fmtHours(mins / 60) + " to " + n + " project" + (n === 1 ? "" : "s") + ". See them on the Observatory page");
      } else if (b.dataset.session === "fit") {
        SS.fit(S.sky());
        U.toast("Each target now starts when the previous one ends, inside its best window");
      } else if (b.dataset.session === "clear") {
        // Two clicks, so a list is never wiped by accident
        if (!b.classList.contains("is-confirm")) {
          b.classList.add("is-confirm");
          b.textContent = "Click again to clear";
          setTimeout(() => {
            if (b.isConnected) {
              b.classList.remove("is-confirm");
              b.textContent = "Clear";
            }
          }, 3000);
          return;
        }
        SS.clear();
        U.toast("Session cleared");
      }
    });
    document.addEventListener("session:change", renderSession);
    document.addEventListener("gear:change", renderSession);
    document.addEventListener("sky:change", renderSession);
    renderSession();
  }

  if ((location.hash === "#session" || shared) && sessionHost) setTimeout(() => sessionHost.scrollIntoView({ block: "start" }), 80);
})();
