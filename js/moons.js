/**
 * The big moons of Jupiter and Saturn: where they are, and when they cross their planet.
 * Pure maths, no page code (page: js/page-advanced.js, checks: scripts/test.js against JPL Horizons).
 *
 * Positions: Jupiter's four moons from Astronomy Engine (js/vendor). Saturn's from JPL Horizons
 * orbits, one set every 10 days (data/saturn-moons.js, made by scripts/fetch_advanced.py): the two
 * nearest sets are blended, which cancels the slow drift between them.
 *
 * Four things can happen, all worked out from two viewpoints with the planet's real, flattened shape:
 *   transit      the moon is in front of the planet, seen from Earth
 *   occultation  the moon is behind the planet, seen from Earth
 *   shadow       the moon's shadow falls on the side of the planet we see
 *   eclipse      the moon is inside the planet's shadow and goes dark
 * Start and end are when the moon's centre (or its shadow's) crosses the edge.
 *
 *   NAMoons.state("jupiter", date)          -> planet size and tilt, and every moon's place
 *   NAMoons.events("jupiter", from, to)     -> [{ moon, kind, start, end }]
 * JPL's own transit/occulted flags treat Saturn as a round ball, so near its poles they list
 * crossings that the real, flattened planet doesn't have (checked 2026-12-22: with a round Saturn
 * this file and JPL agree). The flattened shape is used here.
 */
(function () {
  const AE = window.Astronomy;
  const DAY = 86400000;
  const RAD = Math.PI / 180;
  const AU = 149597870.7; // km
  const LIGHT = 173.1446326846693; // AU per day

  const PLANETS = {
    jupiter: {
      body: "Jupiter", name: "Jupiter", a: 71492, b: 66854,
      moons: [
        { id: "io", name: "Io", mag: 5.0, r: 1821 },
        { id: "europa", name: "Europa", mag: 5.3, r: 1561 },
        { id: "ganymede", name: "Ganymede", mag: 4.6, r: 2631 },
        { id: "callisto", name: "Callisto", mag: 5.7, r: 2410 },
      ],
    },
    saturn: {
      body: "Saturn", name: "Saturn", a: 60268, b: 54364, rings: [[74658, 91975], [91975, 117507], [122340, 136780]],
      moons: [
        { id: "tethys", name: "Tethys", mag: 10.2, r: 531 },
        { id: "dione", name: "Dione", mag: 10.4, r: 561 },
        { id: "rhea", name: "Rhea", mag: 9.7, r: 764 },
        { id: "titan", name: "Titan", mag: 8.4, r: 2575 },
      ],
    },
  };

  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const mul = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const len = (a) => Math.sqrt(dot(a, a));
  const unit = (a) => mul(a, 1 / len(a));
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

  /* ---------- Saturn's moons: JPL orbits ---------- */

  const SAT = window.NIGHT_ARCHIVE_SATURN_MOONS;
  /** Orbit [e, q km, i, node, peri, mean anomaly, motion °/day] → position in km, `dt` days after its date. */
  function kepler(o, dt) {
    const e = o[0], a = o[1] / (1 - e);
    const M = (o[5] + o[6] * dt) * RAD;
    let E = M;
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const w = o[4] * RAD, n = o[3] * RAD, i = o[2] * RAD;
    const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(n), sn = Math.sin(n), ci = Math.cos(i), si = Math.sin(i);
    return {
      x: (cn * cw - sn * sw * ci) * x + (-cn * sw - sn * cw * ci) * y,
      y: (sn * cw + cn * sw * ci) * x + (-sn * sw + cn * cw * ci) * y,
      z: sw * si * x + cw * si * y,
    };
  }
  function saturnMoon(id, date) {
    const jd = +date / DAY + 2440587.5 + 69.184 / 86400;
    const s = (jd - SAT.start) / SAT.step;
    const rows = SAT.moons[id];
    if (!rows || s < 0 || s > rows.length - 1) return null;
    const k = Math.min(rows.length - 2, Math.floor(s)), f = s - k;
    return add(mul(kepler(rows[k], f * SAT.step), 1 - f), mul(kepler(rows[k + 1], (f - 1) * SAT.step), f));
  }
  /** First and last date Saturn's moons are known for. */
  const saturnRange = SAT ? [new Date((SAT.start - 2440587.5) * DAY), new Date((SAT.start + SAT.step * (SAT.moons.titan.length - 1) - 2440587.5) * DAY)] : null;

  /** Every moon's position around its planet (km, J2000 axes) when the light left. */
  function moonVectors(id, date) {
    if (id === "jupiter") {
      const j = AE.JupiterMoons(date);
      return PLANETS.jupiter.moons.map((m) => mul(j[m.id], AU));
    }
    return PLANETS.saturn.moons.map((m) => (SAT ? saturnMoon(m.id, date) : null));
  }

  /* ---------- Geometry ---------- */

  /** Everything needed at one moment: planet seen from Earth and from the Sun, its pole, the moons. */
  function scene(id, date) {
    const P = PLANETS[id];
    const earth = AE.HelioVector(AE.Body.Earth, date);
    let then = date, fromEarth = null, helio = null, dist = 0;
    for (let k = 0; k < 3; k++) {
      helio = AE.HelioVector(AE.Body[P.body], then);
      fromEarth = sub(helio, earth);
      dist = len(fromEarth);
      then = new Date(+date - (dist / LIGHT) * DAY); // the light we see left this long ago
    }
    const pole = unit(AE.RotationAxis(AE.Body[P.body], then).north);
    return {
      P, date, dist, pole,
      earth: mul(fromEarth, AU), n: unit(fromEarth), // Earth → planet
      sun: mul(helio, AU), s: unit(helio), // Sun → planet
      moons: moonVectors(id, then),
    };
  }

  /**
   * Where a line from `eye` (planet at `toPlanet` from it) through a moon at `m` meets the planet,
   * squashed to a sphere along the pole. Returns the first point it hits (km from the centre), or null.
   */
  function hit(sc, toPlanet, m) {
    const { a, b } = sc.P, k = a / b - 1;
    const squash = (v) => add(v, mul(sc.pole, dot(v, sc.pole) * k)); // stretch the polar axis so the planet is a sphere
    const o = squash(mul(toPlanet, -1)); // the eye, from the planet's centre
    const d = squash(add(toPlanet, m)); // eye → moon
    const A = dot(d, d), B = dot(o, d), C = dot(o, o) - a * a;
    const disc = B * B - A * C;
    if (disc < 0) return null;
    const t = (-B - Math.sqrt(disc)) / A;
    const eye = mul(toPlanet, -1);
    return add(eye, mul(add(toPlanet, m), t));
  }

  /** Is this point on the planet's surface turned towards Earth? */
  function facesEarth(sc, p) {
    const { a, b } = sc.P;
    const h = dot(p, sc.pole);
    const normal = add(p, mul(sc.pole, h * ((a * a) / (b * b) - 1)));
    return dot(normal, sc.n) < 0;
  }

  /** What a moon is doing: { transit, occultation, shadow, eclipse, spot } */
  function status(sc, m) {
    const near = dot(m, sc.n) < 0, sunny = dot(m, sc.s) < 0;
    const inDisc = !!hit(sc, sc.earth, m);
    const spot = hit(sc, sc.sun, m); // where the moon's shadow would fall
    return {
      transit: near && inDisc,
      occultation: !near && inDisc,
      eclipse: !sunny && !!spot,
      shadow: sunny && !!spot && facesEarth(sc, spot),
      spot: sunny && spot ? spot : null,
    };
  }

  /** Point near the planet (km) → on the sky, in arcseconds: x to the planet's west (right), y to its north pole (up). */
  function project(sc, p) {
    const up = unit(sub(sc.pole, mul(sc.n, dot(sc.pole, sc.n))));
    const west = cross(sc.n, up); // north up, west to the right, as with the naked eye
    const D = sc.dist * AU + dot(p, sc.n);
    return { x: ((dot(p, west) / D) / RAD) * 3600, y: ((dot(p, up) / D) / RAD) * 3600 };
  }

  function state(id, date) {
    const sc = scene(id, date), P = sc.P;
    const as = (km) => (km / (sc.dist * AU) / RAD) * 3600;
    const tilt = Math.asin(-dot(sc.pole, sc.n)) / RAD; // latitude of the planet's centre: + when its north side faces us
    const e2 = 1 - (P.b * P.b) / (P.a * P.a);
    // direction of the planet's pole on the sky, from celestial north towards east
    const N = { x: 0, y: 0, z: 1 };
    const north = unit(sub(N, mul(sc.n, dot(N, sc.n)))), east = cross(north, sc.n);
    const up = unit(sub(sc.pole, mul(sc.n, dot(sc.pole, sc.n))));
    return {
      id, name: P.name, dist: sc.dist, tilt,
      pa: Math.atan2(dot(up, east), dot(up, north)) / RAD,
      rx: as(P.a), ry: as(P.a) * Math.sqrt(1 - e2 * Math.cos(tilt * RAD) ** 2),
      rings: P.rings ? P.rings.map((r) => r.map(as)) : null,
      ra: ((Math.atan2(sc.n.y, sc.n.x) / RAD + 360) % 360) / 15, dec: Math.asin(sc.n.z) / RAD,
      moons: P.moons.map((mo, i) => {
        const m = sc.moons[i];
        if (!m) return null;
        const st = status(sc, m);
        return Object.assign({ id: mo.id, name: mo.name, mag: mo.mag, r: as(mo.r), front: dot(m, sc.n) < 0 }, project(sc, m), st, {
          shadowAt: st.shadow ? project(sc, st.spot) : null,
          hidden: st.occultation || st.eclipse,
        });
      }).filter(Boolean),
    };
  }

  /* ---------- Events ---------- */

  const KINDS = ["transit", "shadow", "occultation", "eclipse"];

  /** Every crossing between two dates; `date` objects accurate to a few seconds of the model. */
  function events(id, from, to) {
    const P = PLANETS[id];
    if (id === "saturn") {
      if (!saturnRange) return [];
      from = new Date(Math.max(+from, +saturnRange[0] + DAY));
      to = new Date(Math.min(+to, +saturnRange[1] - DAY));
    }
    const step = 4 * 60000;
    const at = (t) => {
      const sc = scene(id, new Date(t));
      return sc.moons.map((m) => (m ? status(sc, m) : null));
    };
    const one = (t, i, k) => {
      const sc = scene(id, new Date(t));
      return status(sc, sc.moons[i])[k];
    };
    const edge = (lo, hi, i, k) => {
      const was = one(lo, i, k);
      while (hi - lo > 2000) {
        const mid = (lo + hi) / 2;
        if (one(mid, i, k) === was) lo = mid;
        else hi = mid;
      }
      return new Date((lo + hi) / 2);
    };
    const out = [], open = {};
    let prev = null, tPrev = 0;
    for (let t = +from; t <= +to + step; t += step) {
      const now = at(t);
      now.forEach((st, i) => {
        if (!st) return;
        KINDS.forEach((k) => {
          const key = i + k, was = prev ? prev[i][k] : false;
          if (st[k] && !was) open[key] = { moon: P.moons[i], kind: k, start: prev ? edge(tPrev, t, i, k) : null, end: null };
          if (!st[k] && was && open[key]) {
            open[key].end = edge(tPrev, t, i, k);
            out.push(open[key]);
            delete open[key];
          }
        });
      });
      prev = now;
      tPrev = t;
    }
    Object.values(open).forEach((e) => out.push(e)); // still going on at the end
    return out.sort((a, b) => +(a.start || from) - +(b.start || from));
  }

  window.NAMoons = { PLANETS, state, events, scene, status, saturnRange, NEXT_TITAN: "2038" };
})();
