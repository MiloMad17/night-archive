/**
 * The whole catalogue for the search: every NGC, IC and Sharpless object (data/catalogue.js).
 * Loaded only when someone searches (NASearch.catalogue()). An object found here works like any
 * target: cards, details, plan, projects. It has no page of its own, its picture comes from a sky
 * survey, and it stays out of the rankings (extra: true; see addExtra in js/planner.js).
 */
(function () {
  const D = window.NIGHT_ARCHIVE_CATALOGUE;
  if (!D) return;
  const TYPES = { o: "open", b: "globular", g: "galaxy", p: "planetary", e: "emission", r: "reflection", s: "snr" };
  const CON = {
    And: "Andromeda", Ant: "Antlia", Aps: "Apus", Aqr: "Aquarius", Aql: "Aquila", Ara: "Ara", Ari: "Aries", Aur: "Auriga", Boo: "Boötes",
    Cae: "Caelum", Cam: "Camelopardalis", Cnc: "Cancer", CVn: "Canes Venatici", CMa: "Canis Major", CMi: "Canis Minor", Cap: "Capricornus",
    Car: "Carina", Cas: "Cassiopeia", Cen: "Centaurus", Cep: "Cepheus", Cet: "Cetus", Cha: "Chamaeleon", Cir: "Circinus", Col: "Columba",
    Com: "Coma Berenices", CrA: "Corona Australis", CrB: "Corona Borealis", Crv: "Corvus", Crt: "Crater", Cru: "Crux", Cyg: "Cygnus",
    Del: "Delphinus", Dor: "Dorado", Dra: "Draco", Equ: "Equuleus", Eri: "Eridanus", For: "Fornax", Gem: "Gemini", Gru: "Grus",
    Her: "Hercules", Hor: "Horologium", Hya: "Hydra", Hyi: "Hydrus", Ind: "Indus", Lac: "Lacerta", Leo: "Leo", LMi: "Leo Minor", Lep: "Lepus",
    Lib: "Libra", Lup: "Lupus", Lyn: "Lynx", Lyr: "Lyra", Men: "Mensa", Mic: "Microscopium", Mon: "Monoceros", Mus: "Musca", Nor: "Norma",
    Oct: "Octans", Oph: "Ophiuchus", Ori: "Orion", Pav: "Pavo", Peg: "Pegasus", Per: "Perseus", Phe: "Phoenix", Pic: "Pictor", Psc: "Pisces",
    PsA: "Piscis Austrinus", Pup: "Puppis", Pyx: "Pyxis", Ret: "Reticulum", Sge: "Sagitta", Sgr: "Sagittarius", Sco: "Scorpius", Scl: "Sculptor",
    Sct: "Scutum", Ser: "Serpens", Se1: "Serpens", Se2: "Serpens", Sex: "Sextans", Tau: "Taurus", Tel: "Telescopium", Tri: "Triangulum",
    TrA: "Triangulum Australe", Tuc: "Tucana", UMa: "Ursa Major", UMi: "Ursa Minor", Vel: "Vela", Vir: "Virgo", Vol: "Volans", Vul: "Vulpecula",
  };
  const keyOf = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  const rows = new Map(); // "NGC2335" → its line, split
  D.rows.split("\n").forEach((l) => {
    const r = l.split("|");
    rows.set(keyOf(r[0]), r);
  });
  const notes = {}; // "NGC2344" → "s" (single star) …
  Object.keys(D.notes).forEach((k) => D.notes[k].split(" ").forEach((n) => (notes[n] = k)));
  const order = [...rows.keys()];
  const byNames = [...rows].filter(([, r]) => r[8]);
  const numbered = {}; // "M32" → "NGC221", "C18" → "NGC185"
  byNames.forEach(([k, r]) => r[8].split(";").forEach((n) => /^[CM]\d+$/.test(n) && (numbered[n] = k)));

  const made = new Map();
  /** A catalogue line as a target, the same shape as data/targets.js. */
  function make(key) {
    if (made.has(key)) return made.get(key);
    const r = rows.get(key);
    if (!r) return null;
    const names = (r[8] || "").split(";").filter(Boolean);
    const numbers = names.filter((n) => /^[CM]\d+$/.test(n));
    const name = names.find((n) => !/^[CM]\d+$/.test(n));
    const t = {
      id: r[0].toLowerCase().replace(/[^a-z0-9-]/g, ""), name: name || r[0], code: [r[0]].concat(numbers).join(" · "), type: TYPES[r[1]],
      ra: +r[2], dec: +r[3], size: [+r[4], +r[5]], con: CON[r[7]] || "", extra: true,
    };
    if (r[6]) t.mag = +r[6].replace("~", "");
    if (r[6][0] === "~") t.magEst = true; // measured in blue light only, turned into normal brightness
    made.set(key, t);
    return t;
  }

  const site = () => window.NIGHT_ARCHIVE_TARGETS || [];
  const isSite = (id) => site().some((t) => t.id === id && !t.extra);

  /** "NGc 2343", "ic0417", "sh 2-101", "Sharpless 101", "M 32", "Caldwell 14" → "NGC2343", "IC417"…; "2343" → several */
  function keysFor(q) {
    const s = plain(q).replace(/[^a-z0-9]/g, "");
    let m = /^(ngc|ic|messier|m|caldwell|c|sharpless2|sharpless|sh2|collinder|cr|melotte|mel|barnard)0*(\d+)([a-z]?)$/.exec(s);
    if (m) {
      const pre = { messier: "M", caldwell: "C", sharpless2: "SH2", sharpless: "SH2", sh2: "SH2", collinder: "COLLINDER", cr: "COLLINDER", melotte: "MELOTTE", mel: "MELOTTE" }[m[1]] || m[1].toUpperCase();
      return [pre + m[2] + m[3].toUpperCase()];
    }
    m = /^0*(\d{1,4})$/.exec(s);
    return m ? ["NGC" + m[1], "IC" + m[1]] : [];
  }

  /** Every number in a target's code: "NGC 869 / 884" → NGC869, NGC884; "M65 · M66 · NGC 3628" → all three */
  function codesOf(t) {
    let pre = "";
    return (t.code || "").split(/[·/,+&]/).map((c) => {
      const k = keyOf(c);
      if (/^\d+$/.test(k)) return pre + k;
      pre = (/^(NGC|IC|M)/.exec(k) || [""])[0];
      return k;
    });
  }

  /** What a number points to: { id } on the site, { t } from the catalogue, { note } for what isn't a deep-sky object. */
  function at(key) {
    const a = D.alias[key];
    if (a && isSite(a)) return { id: a };
    const own = site().find((t) => !t.extra && !t.members && codesOf(t).includes(key));
    if (own) return { id: own.id };
    const k = a && rows.has(a) ? a : numbered[key] || key;
    if (rows.has(k)) return { t: make(k) };
    return notes[key] ? { note: notes[key], key } : null;
  }

  const GENERIC = /^(the|galaxy|galaxies|nebula|nebulae|cluster|globular|open|star|stars|planetary|object)$/;

  /**
   * Search. Returns { exact: [targets], more: [targets], ids: [site ids with that number], note }.
   * exact = the very number or name you typed; more = numbers that start with it, names that contain it.
   */
  function find(q, limit) {
    const out = { exact: [], more: [], ids: [], note: null };
    const keys = keysFor(q);
    const nq = plain(q).trim().replace(/\s+/g, " ");
    keys.forEach((k) => {
      const r = at(k);
      if (!r) return;
      if (r.id) out.ids.push(r.id);
      else if (r.t) out.exact.push(r.t);
      else out.note = out.note || { kind: r.note, label: r.key.replace(/^(NGC|IC)/, "$1 ") };
    });
    const have = new Set(out.exact);
    const add = (k) => {
      const t = make(k);
      if (t && !have.has(t) && out.more.length < (limit || 8)) {
        have.add(t);
        out.more.push(t);
      }
    };
    if (keys.length === 1 && /\d{2}/.test(keys[0])) order.filter((k) => k !== keys[0] && k.startsWith(keys[0])).forEach(add);
    if (!keys.length && nq.length >= 3 && !GENERIC.test(nq)) {
      const words = nq.split(" ");
      byNames.forEach(([k, r]) => {
        const hay = plain(r[8]).split(/[;\s-]+/);
        if (words.every((w) => hay.some((h) => h.startsWith(w)))) {
          if (plain(make(k).name) === nq) (out.exact.push(make(k)), have.add(make(k)));
          else add(k);
        }
      });
    }
    return out;
  }

  /** The object with this id ("ngc2335"), for links and saved plans. */
  function get(id) {
    const t = make(keyOf(id));
    return t && t.id === id ? t : null;
  }

  /** One honest sentence for a number that isn't a nebula, cluster or galaxy. */
  function noteText(n) {
    return n.label + {
      s: " is a single star, so there is nothing to photograph.",
      d: " is just two or more stars close together, so there is little to photograph.",
      x: " is a mistake in the old catalogue: there is nothing at that place.",
      u: " is not a nebula, a cluster or a galaxy.",
    }[n.kind];
  }

  window.NACatalogue = { find, get, noteText, count: rows.size };
})();
