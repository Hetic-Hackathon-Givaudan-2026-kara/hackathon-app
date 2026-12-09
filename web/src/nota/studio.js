/* src/studio.js */
/* Nota V5 · Studio d'accord — dose an accord of N notes (split, application, harmony, aromatic profile, price).
   Two halves, no dependency but NotaEngine:
   · NotaStudio.model — pure, deterministic estimates derived from the engine data (curated pairings + their kind,
     catalogue references that already pair two notes, family affinities, catalogue sensory profiles, dosages, prices).
     Everything it returns is indicative: the UI labels it « indicatif · données de démonstration ».
   · NotaStudio.mount(host, opts) — the panel (glass, multi-segment split with draggable dividers, spring atoms,
     radar, harmony ring, pair list, KPI strip). Strings, formatters and illustrations come from the app (opts). */
(function () {
  'use strict';
  var E = window.NotaEngine || {};
  var doc = document;

  /* ═════════════════════════════ Model ═════════════════════════════ */
  // radar axes, in an order where neighbours are related (fruity → sweet → indulgent → intense → acid → fresh → fruity)
  var AXES = [
    'fruite',
    'sucre',
    'gourmand',
    'intensite',
    'acidite',
    'fraicheur',
  ];
  // archetype per display group (0–5 on the engine's six sensory axes) — the prior every note starts from
  var ARCH = {
    'fruits-rouges': {
      fruite: 5,
      sucre: 3,
      gourmand: 2,
      intensite: 3,
      acidite: 2,
      fraicheur: 2,
    },
    agrumes: {
      fruite: 4,
      sucre: 1,
      gourmand: 0,
      intensite: 3,
      acidite: 5,
      fraicheur: 5,
    },
    exotiques: {
      fruite: 5,
      sucre: 4,
      gourmand: 3,
      intensite: 3,
      acidite: 2,
      fraicheur: 2,
    },
    verger: {
      fruite: 4,
      sucre: 3,
      gourmand: 2,
      intensite: 2,
      acidite: 2,
      fraicheur: 3,
    },
    gourmands: {
      fruite: 0,
      sucre: 4,
      gourmand: 5,
      intensite: 3,
      acidite: 0,
      fraicheur: 0,
    },
    herbes: {
      fruite: 1,
      sucre: 1,
      gourmand: 0,
      intensite: 3,
      acidite: 1,
      fraicheur: 5,
    },
    epices: {
      fruite: 0,
      sucre: 1,
      gourmand: 3,
      intensite: 5,
      acidite: 0,
      fraicheur: 1,
    },
    fleurs: {
      fruite: 2,
      sucre: 2,
      gourmand: 1,
      intensite: 2,
      acidite: 1,
      fraicheur: 3,
    },
  };
  var FAMILY_GROUP = {
    'fruits-rouges': 'fruits-rouges',
    agrumes: 'agrumes',
    'fruits-tropicaux': 'exotiques',
    'fruits-du-verger': 'verger',
    vanille: 'gourmands',
    chocolat: 'gourmands',
    'cafe-caramel': 'gourmands',
    'menthe-plantes': 'herbes',
  };
  // family affinity (symmetric, 0–1): how naturally two groups meet in a drink when no curated pairing says so
  var AFF = {
    'fruits-rouges': {
      'fruits-rouges': 0.78,
      agrumes: 0.74,
      exotiques: 0.66,
      verger: 0.72,
      gourmands: 0.76,
      herbes: 0.72,
      epices: 0.62,
      fleurs: 0.78,
    },
    agrumes: {
      agrumes: 0.76,
      exotiques: 0.78,
      verger: 0.72,
      gourmands: 0.62,
      herbes: 0.82,
      epices: 0.8,
      fleurs: 0.7,
    },
    exotiques: {
      exotiques: 0.78,
      verger: 0.72,
      gourmands: 0.74,
      herbes: 0.68,
      epices: 0.72,
      fleurs: 0.7,
    },
    verger: {
      verger: 0.78,
      gourmands: 0.74,
      herbes: 0.72,
      epices: 0.76,
      fleurs: 0.74,
    },
    gourmands: { gourmands: 0.8, herbes: 0.6, epices: 0.76, fleurs: 0.64 },
    herbes: { herbes: 0.74, epices: 0.7, fleurs: 0.66 },
    epices: { epices: 0.7, fleurs: 0.62 },
    fleurs: { fleurs: 0.72 },
  };
  var KIND_SCORE = { classique: 93, fraicheur: 89, gourmand: 88, tendance: 84 };
  var KIND_W = {
    classique: 0.55,
    gourmand: 0.45,
    fraicheur: 0.38,
    tendance: 0.3,
  };
  var LOOSE_W = 0.3;
  var BLEND = 0.03; // +3 % blending (dosage and price) per note beyond two
  var MIN_SHARE = 3,
    MIN_BASE = 20;
  // applications: the catalogue format they use, the usages that count as « this application », a perception shift
  var APPS = {
    eau: {
      format: 'pret-a-boire',
      usages: ['eau-aromatisee', 'the-infusion'],
      product: 'eau-aromatisee',
      dose: 0.06,
      shift: { sucre: -0.5, intensite: -0.4, fraicheur: 0.4 },
    },
    soda: {
      format: 'pret-a-boire',
      usages: ['soda', 'boisson-energisante'],
      product: 'soda',
      dose: 0.09,
      shift: { acidite: 0.5, fraicheur: 0.3, intensite: 0.3, sucre: 0.3 },
    },
    lacte: {
      format: 'pret-a-boire',
      usages: ['produit-laitier', 'boisson-vegetale', 'boisson-proteinee'],
      product: 'produit-laitier',
      dose: 0.13,
      shift: { gourmand: 0.8, sucre: 0.3, acidite: -0.8, fraicheur: -0.5 },
    },
    poudre: {
      format: 'poudre',
      usages: ['boisson-proteinee', 'boisson-energisante', 'produit-laitier'],
      product: null,
      dose: 1,
      shift: { intensite: 0.3 },
    },
  };
  var APP_IDS = ['eau', 'soda', 'lacte', 'poudre'];

  function catalog() {
    return Array.isArray(E.CATALOG) ? E.CATALOG : [];
  }
  function noteOf(id) {
    if (!id) return null;
    if (typeof E.note === 'function') {
      try {
        var n = E.note(id);
        if (n) return n;
      } catch {
        /* engine */
      }
    }
    return (
      (Array.isArray(E.NOTES) ? E.NOTES : []).find(function (x) {
        return x.id === id;
      }) || null
    );
  }
  function groupOf(id) {
    var n = noteOf(id);
    return n ? n.group || FAMILY_GROUP[n.family] || 'fruits-rouges' : null;
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function langKey() {
    return String(E.lang || 'fr');
  }
  var memo = {};
  function cached(k, fn) {
    if (!(k in memo)) memo[k] = fn();
    return memo[k];
  }
  function refsWith(id) {
    return cached('refs:' + id, function () {
      return catalog().filter(function (r) {
        return (r.noteIds || []).indexOf(id) >= 0;
      });
    });
  }

  /* the sensory profile of one note: its group archetype, refined by the catalogue references that contain it
     (a single-note reference counts fully, a duo half, a trio a third…) */
  function noteProfile(id) {
    return cached('prof:' + id, function () {
      var g = groupOf(id),
        a = ARCH[g] || {
          fruite: 2.5,
          sucre: 2.5,
          gourmand: 2,
          intensite: 3,
          acidite: 1.5,
          fraicheur: 2.5,
        };
      var acc = {},
        w = 1;
      AXES.forEach(function (k) {
        acc[k] = a[k];
      });
      refsWith(id).forEach(function (r) {
        var k = 1 / Math.max(1, (r.noteIds || []).length),
          s = r.sensory || {};
        AXES.forEach(function (x) {
          acc[x] += k * (s[x] == null ? a[x] : s[x]);
        });
        w += k;
      });
      AXES.forEach(function (k) {
        acc[k] = acc[k] / w;
      });
      return acc;
    });
  }
  /* curated pairing of a with b (either direction), in the current language */
  function curated(a, b) {
    return cached('cur:' + langKey() + ':' + a + ':' + b, function () {
      var f = function (x, y) {
        if (typeof E.pairings !== 'function') return null;
        try {
          return (
            (E.pairings(x) || []).find(function (p) {
              return p.value === y;
            }) || null
          );
        } catch {
          return null;
        }
      };
      return f(a, b) || f(b, a);
    });
  }
  /* a catalogue reference that already pairs a and b (the shortest composition first) */
  function proven(a, b) {
    return cached('prov:' + a + ':' + b, function () {
      var hit = catalog().filter(function (r) {
        var ids = r.noteIds || [];
        return ids.indexOf(a) >= 0 && ids.indexOf(b) >= 0;
      });
      hit.sort(function (x, y) {
        return (x.noteIds || []).length - (y.noteIds || []).length;
      });
      return hit[0] || null;
    });
  }
  function affinity(a, b) {
    var ga = groupOf(a),
      gb = groupOf(b);
    if (!ga || !gb) return 0.66;
    return (AFF[ga] && AFF[ga][gb]) || (AFF[gb] && AFF[gb][ga]) || 0.66;
  }
  /* one pair: score (0–100), where it comes from and why — deterministic */
  function pair(a, b) {
    var c = curated(a, b),
      pr = proven(a, b),
      aff = affinity(a, b),
      same = groupOf(a) && groupOf(a) === groupOf(b);
    var score = c ? KIND_SCORE[c.kind] || 84 : Math.round(40 + 45 * aff);
    if (pr) score = Math.max(score, 86) + 4;
    score = Math.min(97, score);
    var why =
      c && c.why
        ? { text: c.why }
        : pr
          ? { key: 'catalog', ref: pr }
          : {
              key: same
                ? 'same'
                : aff >= 0.74
                  ? 'comp'
                  : aff < 0.66
                    ? 'far'
                    : 'comp',
            };
    return {
      a: a,
      b: b,
      score: score,
      kind: c ? c.kind : null,
      kindLabel: c ? c.kindLabel : null,
      source: c ? 'curated' : pr ? 'catalog' : 'family',
      proven: pr,
      why: why,
    };
  }
  function kindWithBase(base, id) {
    var c = curated(base, id);
    return c ? c.kind : null;
  }

  /* integer shares (sum 100) from weights, largest remainder, with a floor per note */
  function toShares(weights, floors) {
    var tot =
      weights.reduce(function (s, x) {
        return s + x;
      }, 0) || 1;
    var raw = weights.map(function (w) {
      return (w / tot) * 100;
    });
    for (var pass = 0; pass < 3; pass++) {
      // lift the notes under their floor, take it from the others proportionally
      var lift = 0,
        free = 0;
      raw.forEach(function (v, i) {
        if (v < floors[i]) {
          lift += floors[i] - v;
          raw[i] = floors[i];
        } else free += v - floors[i];
      });
      if (!lift) break;
      raw = raw.map(function (v, i) {
        return v > floors[i] && free > 0
          ? v - ((v - floors[i]) / free) * lift
          : v;
      });
    }
    var out = raw.map(Math.floor),
      rest =
        100 -
        out.reduce(function (s, x) {
          return s + x;
        }, 0);
    raw
      .map(function (v, i) {
        return { i: i, r: v - Math.floor(v) };
      })
      .sort(function (x, y) {
        return y.r - x.r || x.i - y.i;
      })
      .slice(0, Math.max(0, rest))
      .forEach(function (x) {
        out[x.i]++;
      });
    return out;
  }
  function floors(n) {
    var f = [];
    for (var i = 0; i < n; i++) f.push(i ? MIN_SHARE : MIN_BASE);
    return f;
  }
  /* the suggested split: the base leads; classic partners weigh more than trending accents */
  function idealWeights(ids) {
    return ids.map(function (id, i) {
      return i ? KIND_W[kindWithBase(ids[0], id)] || LOOSE_W : 1;
    });
  }
  function presets(ids) {
    var n = ids.length,
      w = idealWeights(ids),
      out = {};
    var bal = toShares(w, floors(n));
    if (bal[0] < 45 && n > 1) bal = withBase(w, 45);
    out.balanced = bal;
    out.base = withBase(w, n === 2 ? 80 : 75);
    out.bold = withBase(
      w.map(function (x, i) {
        return i ? 1.25 - x : 0;
      }),
      n === 2 ? 55 : 40,
    );
    return out;
  }
  function withBase(w, basePct) {
    var n = w.length;
    if (n < 2) return [100];
    var rest = w.slice(1),
      tot =
        rest.reduce(function (s, x) {
          return s + x;
        }, 0) || 1;
    var weights = [basePct].concat(
      rest.map(function (x) {
        return (x / tot) * (100 - basePct);
      }),
    );
    return toShares(weights, floors(n));
  }
  /* keep the shares the client set when the set of notes changes: a new note enters at its suggested share */
  function reconcile(ids, prev) {
    var n = ids.length,
      ideal = presets(ids).balanced;
    if (!prev) return ideal;
    var known = ids.map(function (id) {
      return prev[id] != null ? +prev[id] : null;
    });
    if (
      known.every(function (x) {
        return x == null;
      })
    )
      return ideal;
    var newTot = 0,
      oldTot = 0;
    ids.forEach(function (id, i) {
      if (known[i] == null) newTot += ideal[i];
      else oldTot += known[i];
    });
    var weights = ids.map(function (id, i) {
      return known[i] == null
        ? ideal[i]
        : (known[i] / (oldTot || 1)) * (100 - newTot);
    });
    return toShares(weights, floors(n));
  }
  /* overall harmony: pair scores weighted by the shares, minus the distance to a sound balance */
  function harmony(ids, shares) {
    var n = ids.length,
      p = shares.map(function (x) {
        return x / 100;
      });
    if (n < 2) return { score: 0, pairs: [] };
    var ideal = presets(ids).balanced.map(function (x) {
      return x / 100;
    });
    var sum = 0,
      wsum = 0,
      pairs = [];
    for (var i = 0; i < n; i++)
      for (var j = i + 1; j < n; j++) {
        var pr = pair(ids[i], ids[j]),
          w = Math.sqrt(p[i] * p[j]) * (i === 0 ? 1.15 : 1);
        sum += w * pr.score;
        wsum += w;
        pairs.push(Object.assign({ i: i, j: j, weight: w }, pr));
      }
    var raw = wsum ? sum / wsum : 70,
      dev = 0;
    p.forEach(function (v, k) {
      var d = Math.abs(v - ideal[k]) - 0.05;
      if (d > 0) dev += d * (k === 0 && v < ideal[k] ? 1.4 : 1);
    });
    var pen =
      26 * dev +
      Math.max(0, n - 4) * 2.5 +
      p.filter(function (v, k) {
        return k && v < 0.04;
      }).length *
        1.5;
    var tw =
      pairs.reduce(function (s, x) {
        return s + x.weight;
      }, 0) || 1;
    pairs.forEach(function (x) {
      x.share = x.weight / tw;
    });
    return {
      score: Math.round(clamp(raw - pen, 30, 98)),
      raw: raw,
      penalty: pen,
      pairs: pairs,
    };
  }
  function verdict(score) {
    return score >= 90
      ? 'great'
      : score >= 80
        ? 'good'
        : score >= 70
          ? 'bold'
          : 'risky';
  }

  function app(id) {
    return APPS[id] || APPS.eau;
  }
  /* the dosage of one note in the finished product (% of the drink / of the powder), for an application */
  function noteDose(id, appId) {
    return cached('dose:' + id + ':' + appId, function () {
      var A = app(appId),
        num = 0,
        den = 0;
      var add = function (r, k) {
        var d = (r.dosagePct || {})[A.format];
        if (d == null) return;
        var use = (r.usages || []).some(function (u) {
          return A.usages.indexOf(u) >= 0;
        })
          ? 1
          : 0.5;
        num += d * k * use;
        den += k * use;
      };
      refsWith(id).forEach(function (r) {
        add(r, 1 / Math.max(1, (r.noteIds || []).length));
      });
      if (!den) {
        var g = groupOf(id);
        catalog().forEach(function (r) {
          if (
            (r.noteIds || []).some(function (x) {
              return groupOf(x) === g;
            })
          )
            add(r, 0.5);
        });
      }
      if (!den)
        catalog().forEach(function (r) {
          add(r, 0.2);
        });
      return den ? num / den : A.dose;
    });
  }
  /* catalogue price of one note (€/kg): the references that contain it, same format first */
  function notePrice(id, appId) {
    return cached('price:' + id + ':' + appId, function () {
      var A = app(appId),
        num = 0,
        den = 0;
      var add = function (r, k) {
        if (!(r.pricePerKg > 0)) return;
        var f = (r.formats || []).indexOf(A.format) >= 0 ? 1 : 0.6;
        num += r.pricePerKg * k * f;
        den += k * f;
      };
      refsWith(id).forEach(function (r) {
        add(r, 1 / Math.max(1, (r.noteIds || []).length));
      });
      if (!den) {
        var g = groupOf(id);
        catalog().forEach(function (r) {
          if (
            (r.noteIds || []).some(function (x) {
              return groupOf(x) === g;
            })
          )
            add(r, 0.5);
        });
      }
      if (!den)
        catalog().forEach(function (r) {
          add(r, 0.2);
        });
      return den ? num / den : 55;
    });
  }
  function blendFactor(n) {
    return 1 + BLEND * Math.max(0, n - 2);
  }
  function profile(ids, shares, appId) {
    var out = {},
      sh = app(appId).shift;
    AXES.forEach(function (k) {
      out[k] = 0;
    });
    ids.forEach(function (id, i) {
      var pr = noteProfile(id);
      AXES.forEach(function (k) {
        out[k] += (pr[k] * shares[i]) / 100;
      });
    });
    AXES.forEach(function (k) {
      out[k] = clamp(out[k] + (sh[k] || 0), 0, 5);
    });
    return out;
  }
  function soloProfile(id, appId) {
    var pr = noteProfile(id),
      sh = app(appId).shift,
      out = {};
    AXES.forEach(function (k) {
      out[k] = clamp(pr[k] + (sh[k] || 0), 0, 5);
    });
    return out;
  }
  function dose(ids, shares, appId) {
    var A = app(appId),
      d = 0;
    ids.forEach(function (id, i) {
      d += (noteDose(id, appId) * shares[i]) / 100;
    });
    d *= blendFactor(ids.length);
    var liquid = A.format !== 'poudre';
    var pct = liquid ? Math.round(d * 100) / 100 : Math.round(d * 10) / 10;
    // gramsPer: g per litre of drink (liquids) or per kg of powder
    return {
      pct: Math.max(liquid ? 0.01 : 0.1, pct),
      raw: d,
      gramsPer: d * 10,
      liquid: liquid,
    };
  }
  function price(ids, shares, appId, dosePct) {
    var p = 0;
    ids.forEach(function (id, i) {
      p += (notePrice(id, appId) * shares[i]) / 100;
    });
    p = Math.round(p * blendFactor(ids.length));
    return { eurKg: p, perUnit: (p * (dosePct || 0)) / 100 }; // € per litre of drink (≈ 1 kg) or per kg of powder
  }
  /* the catalogue reference whose sensory profile is closest to the blend, among those sharing a note */
  function closest(ids, prof, appId) {
    var A = app(appId),
      best = null,
      bestD = 1e9;
    catalog().forEach(function (r) {
      var overlap = (r.noteIds || []).filter(function (x) {
        return ids.indexOf(x) >= 0;
      }).length;
      if (!overlap || !r.sensory) return;
      var d = 0;
      AXES.forEach(function (k) {
        var v = r.sensory[k] - prof[k];
        d += v * v;
      });
      d =
        Math.sqrt(d) -
        0.9 * overlap -
        ((r.formats || []).indexOf(A.format) >= 0 ? 0.6 : 0);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    });
    return best;
  }
  function appFromSlots(slots) {
    slots = slots || {};
    var p = slots.product,
      f = slots.format;
    if (f === 'poudre') return 'poudre';
    if (p === 'produit-laitier' || p === 'boisson-vegetale') return 'lacte';
    if (p === 'boisson-proteinee')
      return f === 'pret-a-boire' ? 'lacte' : 'poudre';
    if (p === 'soda' || p === 'boisson-energisante') return 'soda';
    return 'eau';
  }
  function equalShares(a, b) {
    return (
      a &&
      b &&
      a.length === b.length &&
      a.every(function (x, i) {
        return x === b[i];
      })
    );
  }
  function presetOf(ids, shares) {
    var ps = presets(ids),
      hit = null;
    ['balanced', 'base', 'bold'].forEach(function (k) {
      if (!hit && equalShares(ps[k], shares)) hit = k;
    });
    return hit;
  }
  /* one sentence of advice, in priority order: a trace note, a base that no longer leads, points to gain, all good */
  function advice(ids, shares) {
    var n = ids.length;
    if (n < 2) return null;
    for (var i = 1; i < n; i++)
      if (shares[i] < 5) return { kind: 'trace', i: i };
    var ps = presets(ids);
    if (shares[0] < 35) return { kind: 'base', i: 0, to: ps.balanced };
    var now = harmony(ids, shares).score,
      best = harmony(ids, ps.balanced).score;
    if (best - now >= 2)
      return { kind: 'gain', n: best - now, to: ps.balanced };
    return { kind: 'ok' };
  }
  function compute(ids, shares, appId) {
    var h = harmony(ids, shares),
      pr = profile(ids, shares, appId),
      ds = dose(ids, shares, appId);
    return {
      harmony: h,
      verdict: verdict(h.score),
      profile: pr,
      dose: ds,
      price: price(ids, shares, appId, ds.raw),
      closest: closest(ids, pr, appId),
      preset: presetOf(ids, shares),
      advice: advice(ids, shares),
    };
  }

  var model = {
    AXES: AXES,
    APPS: APPS,
    APP_IDS: APP_IDS,
    MIN_SHARE: MIN_SHARE,
    MIN_BASE: MIN_BASE,
    noteProfile: noteProfile,
    soloProfile: soloProfile,
    pair: pair,
    presets: presets,
    reconcile: reconcile,
    harmony: harmony,
    verdict: verdict,
    profile: profile,
    dose: dose,
    price: price,
    closest: closest,
    appFromSlots: appFromSlots,
    presetOf: presetOf,
    advice: advice,
    compute: compute,
    toShares: toShares,
    floors: floors,
    reset: function () {
      memo = {};
    },
  };

  /* ═════════════════════════════ View ═════════════════════════════ */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function sum(a, from, to) {
    var s = 0;
    for (var i = from; i < to; i++) s += a[i];
    return s;
  }
  function now() {
    return window.performance && performance.now
      ? performance.now()
      : Date.now();
  }
  function inkFor(hex) {
    var c = hexRgb(hex).map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    var L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return L > 0.36 ? '#0B1215' : '#FFFFFF';
  }
  function hexRgb(h) {
    h = String(h || '#929C00').replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return isNaN(n)
      ? [146, 156, 0]
      : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  var IC = {
    x: '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>',
    left: '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M16 10H4M8.5 5.5 4 10l4.5 4.5"/></svg>',
    right:
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5"/></svg>',
    minus:
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 10h10"/></svg>',
    plus: '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 5v10M5 10h10"/></svg>',
    info: '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 17.2a7.2 7.2 0 1 0 0-14.4 7.2 7.2 0 0 0 0 14.4zM10 9.4v4M10 6.6v.2"/></svg>',
    spark:
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M9 3.2l1.4 3.9 3.9 1.4-3.9 1.4L9 13.8 7.6 9.9 3.7 8.5l3.9-1.4z"/></svg>',
    check:
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 8 14l7.5-8"/></svg>',
    seal: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 8.4l3 3L12.5 5"/></svg>',
  };

  /* mount(host, o) → handle. o: { notes:[{id,label,color,kindLabel,why,sub}] (base first), shares:[int], app, focus,
     t(key, vars), fmt:{pct, pct2, perKg, eur, num, dec1}, art(id, size, color), noteStyle(hex), reduced(), compat(app) →
     {count, top}|null, refName(ref), from() → DOMRect|null (the pair bar), chips() → {id: DOMRect}, mobile,
     onChange(state), onClose(), onCommit(state) } */
  function mount(host, o) {
    var t = o.t,
      F = o.fmt,
      reduced = function () {
        return !!(o.reduced && o.reduced());
      };
    var st = {
      notes: o.notes.slice(),
      shares: o.shares.slice(),
      app: APPS[o.app] ? o.app : 'eau',
      focus: o.focus || null,
      touched: !!o.touched,
    };
    var ids = function () {
      return st.notes.map(function (n) {
        return n.id;
      });
    };
    var root = doc.createElement('section');
    root.className = 'c-studio' + (o.mobile ? ' is-sheet' : '');
    root.id = 'c-studio';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', o.mobile ? 'true' : 'false');
    root.setAttribute('aria-labelledby', 'c-studio-t');
    root.setAttribute('aria-describedby', 'c-studio-d');
    var R = {},
      alive = true,
      raf = 0,
      last = 0,
      drag = null,
      metrics = null,
      settleTimer = 0;
    var disp = {
      shares: null,
      radar: { blend: null, ref: null, focus: null },
      refA: 0,
      focA: 0,
      kpi: {},
    };
    var atoms = [];

    function noteById(id) {
      return (
        st.notes.find(function (n) {
          return n.id === id;
        }) || null
      );
    }
    function nameOf(i) {
      return st.notes[i] ? st.notes[i].label : '';
    }
    function minOf(i) {
      return i ? MIN_SHARE : MIN_BASE;
    }
    function pctTxt(v) {
      return F.pct(v);
    }

    /* ── markup ── */
    function headHTML() {
      return (
        '<header class="c-studio__head">' +
        '<div class="c-studio__ttl"><p class="c-studio__eyebrow"><i aria-hidden="true"></i>' +
        esc(t('studio.k')) +
        '<span>' +
        esc(t('studio.indic')) +
        '</span></p>' +
        '<h2 id="c-studio-t" tabindex="-1">' +
        st.notes
          .map(function (n, i) {
            return (
              (i
                ? '<span class="c-studio__plus" aria-hidden="true">+</span>'
                : '') +
              '<span class="c-studio__nm" style="--c:' +
              esc(n.color) +
              '">' +
              esc(n.label) +
              '</span>'
            );
          })
          .join('') +
        '</h2></div>' +
        '<div class="c-seg" role="radiogroup" aria-label="' +
        esc(t('studio.app')) +
        '" data-seg><i class="c-seg__thumb" aria-hidden="true"></i>' +
        APP_IDS.map(function (a) {
          var on = a === st.app;
          return (
            '<button type="button" role="radio" class="c-seg__opt" id="c-studio-app-' +
            a +
            '" data-app="' +
            a +
            '" aria-checked="' +
            on +
            '" tabindex="' +
            (on ? 0 : -1) +
            '">' +
            esc(t('studio.app.' + a)) +
            '</button>'
          );
        }).join('') +
        '</div>' +
        '<button type="button" class="c-studio__x" id="c-studio-x" data-sx="close" aria-label="' +
        esc(t('studio.back')) +
        '" title="' +
        esc(t('studio.back')) +
        '">' +
        IC.x +
        '</button>' +
        '</header>'
      );
    }
    function kpisHTML() {
      return (
        '<div class="c-kpis" role="group" aria-label="' +
        esc(t('studio.indic')) +
        '">' +
        '<div class="c-kpi c-kpi--h"><span class="c-ring" role="img" data-ring><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs><linearGradient id="c-studio-rg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#929C00"/><stop offset="1" stop-color="#E6ED6E"/></linearGradient></defs>' +
        '<circle class="c-ring__track" cx="32" cy="32" r="27"/><circle class="c-ring__val" cx="32" cy="32" r="27" pathLength="100" stroke="url(#c-studio-rg)" data-ringv/></svg><b data-kh>0</b></span>' +
        '<span class="c-kpi__t"><span class="c-kpi__k">' +
        esc(t('studio.harmony')) +
        '</span><span class="c-kpi__v2" data-kverdict></span></span></div>' +
        '<div class="c-kpi"><span class="c-kpi__k">' +
        esc(t('studio.dose')) +
        '</span><b class="c-kpi__v" data-kdose></b><span class="c-kpi__s" data-kdoses></span></div>' +
        '<div class="c-kpi"><span class="c-kpi__k">' +
        esc(t('studio.price')) +
        '</span><b class="c-kpi__v" data-kprice></b><span class="c-kpi__s" data-kprices></span></div>' +
        '<div class="c-kpi"><span class="c-kpi__k">' +
        esc(t('studio.refs')) +
        '</span><b class="c-kpi__v" data-krefs></b><span class="c-kpi__s" data-krefss></span></div>' +
        '</div>'
      );
    }
    function splitHTML() {
      var n = st.notes.length;
      return (
        '<section class="c-studio__col c-sp" aria-labelledby="c-studio-hs">' +
        '<h3 class="c-studio__h" id="c-studio-hs">' +
        esc(t('studio.split')) +
        '<small data-hint>' +
        esc(t('studio.splitHint')) +
        '</small></h3>' +
        '<div class="c-atoms" data-atoms><svg class="c-atoms__links" aria-hidden="true" focusable="false" data-links></svg>' +
        st.notes
          .map(function (nt, i) {
            return (
              '<button type="button" class="c-atom' +
              (i ? '' : ' is-base') +
              '" data-atom="' +
              i +
              '" tabindex="-1" aria-hidden="true" style="' +
              o.noteStyle(nt.color) +
              ';--c:' +
              esc(nt.color) +
              ';--c-rgb:' +
              hexRgb(nt.color).join(',') +
              '">' +
              '<span class="c-atom__art">' +
              o.art(nt.id, 64, nt.color) +
              '</span><i class="c-atom__gloss"></i></button>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="c-mix" data-mix><div class="c-mix__track" data-track>' +
        st.notes
          .map(function (nt, i) {
            return (
              '<span class="c-mix__seg" data-seg-i="' +
              i +
              '" style="--c:' +
              esc(nt.color) +
              ';--k:' +
              inkFor(nt.color) +
              ';--c-rgb:' +
              hexRgb(nt.color).join(',') +
              '"><b data-segl></b></span>'
            );
          })
          .join('') +
        st.notes
          .slice(0, -1)
          .map(function (nt, k) {
            return (
              '<span class="c-mix__div" id="c-studio-div-' +
              k +
              '" role="slider" tabindex="0" data-div="' +
              k +
              '" aria-orientation="horizontal" aria-label="' +
              esc(t('studio.divider', { a: nt.label, b: nameOf(k + 1) })) +
              '"><i></i></span>'
            );
          })
          .join('') +
        '</div></div>' +
        '<ul class="c-snotes' +
        (n >= 5 ? ' is-dense' : '') +
        '" data-snotes>' +
        st.notes
          .map(function (nt, i) {
            return (
              '<li class="c-snote" data-snote="' +
              i +
              '" style="--c:' +
              esc(nt.color) +
              '">' +
              '<button type="button" class="c-snote__nm" id="c-studio-nm-' +
              i +
              '" data-focus="' +
              i +
              '" aria-pressed="false" aria-label="' +
              esc(t('studio.focusOn', { name: nt.label })) +
              '" aria-describedby="c-studio-why-' +
              i +
              '"><i aria-hidden="true"></i><span>' +
              esc(nt.label) +
              '</span>' +
              '<em>' +
              esc(i ? nt.kindLabel || nt.sub || '' : t('studio.base')) +
              '</em></button>' +
              '<span class="c-snote__step"><button type="button" id="c-studio-dec-' +
              i +
              '" data-step="-1" data-i="' +
              i +
              '" aria-label="' +
              esc(t('studio.less', { name: nt.label })) +
              '">' +
              IC.minus +
              '</button>' +
              '<output data-snv aria-live="off"></output>' +
              '<button type="button" id="c-studio-inc-' +
              i +
              '" data-step="1" data-i="' +
              i +
              '" aria-label="' +
              esc(t('studio.more', { name: nt.label })) +
              '">' +
              IC.plus +
              '</button></span>' +
              '<small class="c-snote__why" id="c-studio-why-' +
              i +
              '">' +
              esc(i ? nt.why || '' : nt.sub || '') +
              '</small>' +
              '</li>'
            );
          })
          .join('') +
        '</ul>' +
        '<div class="c-presets" role="group" aria-label="' +
        esc(t('studio.presets')) +
        '">' +
        ['balanced', 'base', 'bold']
          .map(function (k) {
            return (
              '<button type="button" class="c-preset" id="c-studio-p-' +
              k +
              '" data-preset="' +
              k +
              '" aria-pressed="false">' +
              esc(t('studio.p.' + k)) +
              '</button>'
            );
          })
          .join('') +
        '</div>' +
        '</section>'
      );
    }
    function radarHTML() {
      var P = [],
        L = '',
        grid = '';
      for (var lv = 1; lv <= 5; lv++)
        grid +=
          '<polygon class="c-radar__grid' +
          (lv === 5 ? ' is-outer' : '') +
          '" points="' +
          ring(lv) +
          '"/>';
      AXES.forEach(function (k, i) {
        var a = ang(i),
          x = Math.cos(a) * 100,
          y = Math.sin(a) * 100,
          lx = Math.cos(a) * 109,
          ly =
            Math.sin(a) * 109 +
            (Math.sin(a) > 0.5 ? 11 : Math.sin(a) < -0.5 ? -3 : 4);
        P.push(
          '<line class="c-radar__axis" x1="0" y1="0" x2="' +
            x.toFixed(1) +
            '" y2="' +
            y.toFixed(1) +
            '"/>',
        );
        var anchor = Math.abs(lx) < 8 ? 'middle' : lx > 0 ? 'start' : 'end';
        L +=
          '<text class="c-radar__lbl" x="' +
          lx.toFixed(1) +
          '" y="' +
          ly.toFixed(1) +
          '" text-anchor="' +
          anchor +
          '" data-ax="' +
          k +
          '">' +
          esc(axisLabel(k)) +
          '</text>';
      });
      var cols = st.notes.map(function (n) {
        return n.color;
      });
      var stops = cols
        .map(function (c, i) {
          return (
            '<stop offset="' +
            (cols.length > 1 ? i / (cols.length - 1) : 0).toFixed(2) +
            '" stop-color="' +
            esc(c) +
            '"/>'
          );
        })
        .join('');
      return (
        '<section class="c-studio__col c-pf" aria-labelledby="c-studio-hp">' +
        '<h3 class="c-studio__h" id="c-studio-hp">' +
        esc(t('studio.profile')) +
        '</h3>' +
        '<p class="c-pf__read" data-read aria-live="polite"></p>' +
        '<div class="c-radar"><svg viewBox="-156 -122 312 240" role="img" data-radar focusable="false"><defs><linearGradient id="c-studio-bg" x1="0" y1="0" x2="1" y2="1">' +
        stops +
        '</linearGradient>' +
        '<radialGradient id="c-studio-glow"><stop offset="0" stop-color="#DAE15A" stop-opacity=".12"/><stop offset="1" stop-color="#DAE15A" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="c-studio-fill" cx="0" cy="0" r="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#DAE15A" stop-opacity=".04"/><stop offset=".7" stop-color="#DAE15A" stop-opacity=".2"/><stop offset="1" stop-color="#E6ED6E" stop-opacity=".34"/></radialGradient></defs>' +
        '<circle r="104" fill="url(#c-studio-glow)"/>' +
        grid +
        P.join('') +
        '<polygon class="c-radar__ref" data-pref points="0,0"/>' +
        '<polygon class="c-radar__tint" data-ptint points="0,0" fill="url(#c-studio-bg)"/>' +
        '<polygon class="c-radar__blend" data-pblend points="0,0" fill="url(#c-studio-fill)"/>' +
        '<polyline class="c-radar__edge" data-pedge points="0,0"/>' +
        '<polygon class="c-radar__focus" data-pfocus points="0,0"/>' +
        '<g data-pdots>' +
        AXES.map(function () {
          return '<circle class="c-radar__dot" r="2.6"/>';
        }).join('') +
        '</g>' +
        L +
        '</svg></div>' +
        '<ul class="c-radar__legend"><li><i class="is-blend"></i><span>' +
        esc(t('studio.blend')) +
        '</span></li><li data-lref><i class="is-ref"></i><span data-lrefn></span></li><li data-lfoc hidden><i class="is-focus"></i><span data-lfocn></span></li></ul>' +
        '</section>'
      );
    }
    function compatHTML() {
      return (
        '<section class="c-studio__col c-cp" aria-labelledby="c-studio-hc">' +
        '<h3 class="c-studio__h" id="c-studio-hc">' +
        esc(t('studio.compat')) +
        '<small>' +
        esc(t('studio.indic')) +
        '</small></h3>' +
        '<ul class="c-pl" data-pl></ul>' +
        '<div class="c-tip" data-tip aria-live="polite"></div>' +
        '</section>'
      );
    }
    function footHTML() {
      return (
        '<footer class="c-studio__foot">' +
        '<span class="c-studio__orb" aria-hidden="true"></span>' +
        '<span class="c-studio__fk" id="c-studio-d"><strong>' +
        esc(t('studio.demo1')) +
        '</strong><small>' +
        esc(t('studio.demo2')) +
        '<button type="button" class="c-studio__how" id="c-studio-how" data-sx="how" aria-expanded="false" aria-controls="c-studio-method" hidden>' +
        esc(t('studio.how')) +
        '</button></small></span>' +
        '<span class="c-studio__sp"></span>' +
        '<button type="button" class="ui-btn c-studio__back" id="c-studio-back" data-sx="close">' +
        IC.left +
        '<span>' +
        esc(t('studio.back')) +
        '</span></button>' +
        '<button type="button" class="ui-btn ui-btn--primary c-studio__go" id="c-studio-go" data-sx="commit"><span>' +
        esc(t('studio.go')) +
        '</span>' +
        IC.right +
        '</button>' +
        '</footer>' +
        '<div class="c-studio__method" id="c-studio-method" role="note" hidden>' +
        IC.info +
        '<p>' +
        esc(t('studio.method')) +
        '</p></div>'
      );
    }
    function render() {
      root.innerHTML =
        '<div class="c-studio__aura" aria-hidden="true"></div><div class="c-studio__in">' +
        headHTML() +
        kpisHTML() +
        '<div class="c-studio__body">' +
        splitHTML() +
        radarHTML() +
        compatHTML() +
        '</div></div>' +
        footHTML() +
        '<p class="c-studio__live" aria-live="polite" data-live></p>';
      var q = function (s) {
        return root.querySelector(s);
      };
      R = {
        seg: q('[data-seg]'),
        thumb: q('.c-seg__thumb'),
        atoms: q('[data-atoms]'),
        links: q('[data-links]'),
        track: q('[data-track]'),
        segs: root.querySelectorAll('.c-mix__seg'),
        divs: root.querySelectorAll('.c-mix__div'),
        snotes: root.querySelectorAll('.c-snote'),
        presets: root.querySelectorAll('[data-preset]'),
        hint: q('[data-hint]'),
        pl: q('[data-pl]'),
        tip: q('[data-tip]'),
        ring: q('[data-ring]'),
        ringv: q('[data-ringv]'),
        kh: q('[data-kh]'),
        kverdict: q('[data-kverdict]'),
        kdose: q('[data-kdose]'),
        kdoses: q('[data-kdoses]'),
        kprice: q('[data-kprice]'),
        kprices: q('[data-kprices]'),
        krefs: q('[data-krefs]'),
        krefss: q('[data-krefss]'),
        radar: q('[data-radar]'),
        pblend: q('[data-pblend]'),
        ptint: q('[data-ptint]'),
        pedge: q('[data-pedge]'),
        pref: q('[data-pref]'),
        pfocus: q('[data-pfocus]'),
        pdots: q('[data-pdots]').children,
        lref: q('[data-lref]'),
        lrefn: q('[data-lrefn]'),
        lfoc: q('[data-lfoc]'),
        lfocn: q('[data-lfocn]'),
        live: q('[data-live]'),
        method: q('#c-studio-method'),
        how: q('#c-studio-how'),
        orb: q('.c-studio__orb'),
        aura: q('.c-studio__aura'),
        read: q('[data-read]'),
      };
      atoms = [].map.call(root.querySelectorAll('.c-atom'), function (el, i) {
        return {
          el: el,
          i: i,
          x: 0,
          y: 0,
          s: 0,
          vx: 0,
          vy: 0,
          vs: 0,
          tx: 0,
          ts: 0,
          ready: false,
          delay: 0,
        };
      });
      var grad = st.notes.map(function (n) {
        return n.color;
      });
      R.orb.style.background =
        grad.length > 1
          ? 'conic-gradient(from 200deg, ' +
            grad.concat(grad[0]).join(',') +
            ')'
          : grad[0];
      R.aura.style.background = grad
        .slice(0, 4)
        .map(function (c, i) {
          var p = [
            [8, 0],
            [92, 10],
            [70, 100],
            [18, 92],
          ][i];
          return (
            'radial-gradient(40% 46% at ' +
            p[0] +
            '% ' +
            p[1] +
            '%, rgba(' +
            hexRgb(c).join(',') +
            ',.26), transparent 70%)'
          );
        })
        .join(',');
      disp.shares = null;
      disp.kpi = {};
    }

    /* ── geometry helpers ── */
    function ang(i) {
      return -Math.PI / 2 + (i * Math.PI * 2) / AXES.length;
    }
    function ring(lv) {
      return AXES.map(function (k, i) {
        var a = ang(i),
          r = lv * 20;
        return (
          (Math.cos(a) * r).toFixed(1) + ',' + (Math.sin(a) * r).toFixed(1)
        );
      }).join(' ');
    }
    function pts(vals) {
      return vals
        .map(function (v, i) {
          var a = ang(i),
            r = v * 20;
          return (
            (Math.cos(a) * r).toFixed(2) + ',' + (Math.sin(a) * r).toFixed(2)
          );
        })
        .join(' ');
    }
    function axisLabel(k) {
      var L = (E.LABELS && E.LABELS.sensory) || {};
      return L[k] || k;
    }
    function vec(p) {
      return AXES.map(function (k) {
        return p ? p[k] : 0;
      });
    }

    /* ── values → DOM ── */
    function compute() {
      metrics = model.compute(ids(), st.shares, st.app);
      metrics.compat = o.compat
        ? safeCall(function () {
            return o.compat(st.app);
          })
        : null;
      return metrics;
    }
    function safeCall(fn) {
      try {
        return fn();
      } catch {
        return null;
      }
    }
    function paint(instant) {
      var m = compute(),
        n = st.notes.length;
      // split labels, steppers, focus state
      st.shares.forEach(function (v, i) {
        var li = R.snotes[i];
        if (!li) return;
        li.querySelector('[data-snv]').textContent = pctTxt(v);
        li.classList.toggle('is-focus', st.focus === st.notes[i].id);
        li.classList.toggle(
          'is-dim',
          !!st.focus && st.focus !== st.notes[i].id,
        );
        li.querySelector('[data-focus]').setAttribute(
          'aria-pressed',
          String(st.focus === st.notes[i].id),
        );
        li.querySelector('[data-step="-1"]').disabled = v <= minOf(i);
        li.querySelector('[data-step="1"]').disabled =
          100 - v <=
            sum(
              st.shares.map(function (x, k) {
                return k === i ? 0 : minOf(k);
              }),
              0,
              n,
            ) || n < 2;
        var seg = R.segs[i];
        seg.querySelector('[data-segl]').textContent = v >= 9 ? pctTxt(v) : '';
        seg.classList.toggle('is-focus', st.focus === st.notes[i].id);
        seg.classList.toggle(
          'is-dim',
          !!st.focus && st.focus !== st.notes[i].id,
        );
        atoms[i].el.classList.toggle('is-focus', st.focus === st.notes[i].id);
        atoms[i].el.classList.toggle(
          'is-dim',
          !!st.focus && st.focus !== st.notes[i].id,
        );
        atoms[i].el.title = st.notes[i].label + ' · ' + pctTxt(v);
      });
      [].forEach.call(R.divs, function (dv, k) {
        var lo = minOf(k),
          hi = st.shares[k] + st.shares[k + 1] - minOf(k + 1);
        dv.setAttribute('aria-valuemin', String(lo));
        dv.setAttribute('aria-valuemax', String(hi));
        dv.setAttribute('aria-valuenow', String(st.shares[k]));
        dv.setAttribute(
          'aria-valuetext',
          nameOf(k) +
            ' ' +
            pctTxt(st.shares[k]) +
            ', ' +
            nameOf(k + 1) +
            ' ' +
            pctTxt(st.shares[k + 1]),
        );
      });
      // the note put forward (its row opens on its reason)
      var fi = st.focus ? ids().indexOf(st.focus) : -1,
        fn = fi >= 0 ? st.notes[fi] : null;
      // presets
      [].forEach.call(R.presets, function (b) {
        b.setAttribute(
          'aria-pressed',
          String(m.preset === b.getAttribute('data-preset')),
        );
      });
      var hint =
        st.touched && !m.preset ? t('studio.custom') : t('studio.splitHint');
      if (R.hint.textContent !== hint) R.hint.textContent = hint;
      R.hint.classList.toggle('is-custom', st.touched && !m.preset);
      root.classList.toggle('is-touched', !!st.touched);
      // segmented control thumb
      placeThumb(instant);
      // pairs
      paintPairs(m);
      // advice
      paintTip(m);
      // KPI targets (tweened in the loop)
      var cp = m.compat;
      disp.kpiT = {
        h: m.harmony.score,
        dose: m.dose.pct,
        price: m.price.eurKg,
      };
      R.kverdict.textContent = t('studio.h.' + m.verdict);
      R.ring.setAttribute(
        'aria-label',
        t('studio.ring', { n: m.harmony.score }) +
          ' · ' +
          t('studio.h.' + m.verdict),
      );
      R.ring.className = 'c-ring is-' + m.verdict;
      R.kdoses.textContent = t(
        m.dose.liquid ? 'studio.dose.l' : 'studio.dose.kg',
        { g: F.dec1(Math.max(0.1, m.dose.gramsPer)) + ' g' },
      );
      R.kprices.textContent = t(
        m.dose.liquid ? 'studio.price.l' : 'studio.price.kg',
        { eur: F.eur(Math.max(0.01, m.price.perUnit)) },
      );
      R.krefs.textContent = cp && cp.count != null ? F.num(cp.count) : '—';
      R.krefss.textContent =
        cp && cp.top
          ? t('studio.refs.top', { name: cp.top })
          : t('studio.refs.none');
      // radar targets
      disp.radarT = {
        blend: vec(m.profile),
        ref: m.closest && m.closest.sensory ? vec(m.closest.sensory) : null,
        focus: fn ? vec(model.soloProfile(fn.id, st.app)) : null,
      };
      R.lref.hidden = !m.closest;
      if (m.closest)
        R.lrefn.textContent =
          t('studio.closest') +
          ' · ' +
          (o.refName ? o.refName(m.closest) : m.closest.name);
      R.lfoc.hidden = !fn;
      if (fn) {
        R.lfocn.textContent = t('studio.alone', { name: fn.label });
        R.lfoc.style.setProperty('--c', fn.color);
        R.pfocus.style.setProperty('--c', fn.color);
      }
      R.radar.setAttribute(
        'aria-label',
        t('studio.radar', {
          list: AXES.map(function (k) {
            return axisLabel(k) + ' ' + F.dec1(m.profile[k]) + '/5';
          }).join(', '),
        }),
      );
      if (instant || reduced()) snap();
      kick();
    }
    function paintPairs(m) {
      var rows = m.harmony.pairs; // stable order: base pairs first, then the others — rows never jump while dragging
      var fid = st.focus;
      R.pl.innerHTML = rows
        .map(function (p) {
          var A = st.notes[p.i],
            B = st.notes[p.j],
            hit = !fid || fid === A.id || fid === B.id;
          var tag =
            p.kindLabel ||
            t(
              p.source === 'catalog'
                ? 'studio.src.catalog'
                : 'studio.src.family',
            );
          var why =
            p.why.text ||
            (p.why.key === 'catalog'
              ? t('studio.why.catalog', {
                  ref: o.refName ? o.refName(p.why.ref) : p.why.ref.name,
                })
              : t('studio.why.' + p.why.key));
          var pt = p.proven
            ? t('studio.why.catalog', {
                ref: o.refName ? o.refName(p.proven) : p.proven.name,
              })
            : '';
          var proof =
            p.proven && p.why.key !== 'catalog'
              ? '<span class="c-pl__seal" title="' +
                esc(pt) +
                '">' +
                IC.seal +
                '<span class="c-sr">' +
                esc(pt) +
                '</span></span>'
              : '';
          return (
            '<li class="c-pl__row is-' +
            verdict(p.score) +
            (hit ? '' : ' is-dim') +
            (fid && hit ? ' is-hit' : '') +
            '">' +
            '<span class="c-pl__dots" aria-hidden="true"><i style="--c:' +
            esc(A.color) +
            '"></i><i style="--c:' +
            esc(B.color) +
            '"></i></span>' +
            '<span class="c-pl__t"><strong>' +
            esc(A.label) +
            '<span aria-hidden="true"> × </span><span class="c-sr"> + </span>' +
            esc(B.label) +
            '</strong>' +
            '<span class="c-pl__meta"><em>' +
            esc(tag) +
            '</em>' +
            proof +
            '</span><small>' +
            esc(why) +
            '</small></span>' +
            '<span class="c-pl__n"><b>' +
            p.score +
            '</b><i style="--v:' +
            clamp((p.score - 50) * 2, 4, 100) +
            '%"></i></span></li>'
          );
        })
        .join('');
    }
    function paintTip(m) {
      var a = m.advice,
        html = '';
      if (!a) {
        R.tip.innerHTML = '';
        return;
      }
      if (a.kind === 'ok')
        html =
          '<span class="c-tip__i is-ok">' +
          IC.check +
          '</span><span>' +
          esc(t('studio.tip.ok')) +
          '</span>';
      else if (a.kind === 'gain')
        html =
          '<span class="c-tip__i">' +
          IC.spark +
          '</span><span>' +
          esc(t('studio.tip.gain', { n: a.n })) +
          '</span><button type="button" class="c-tip__btn" id="c-studio-apply" data-preset="balanced">' +
          esc(t('studio.apply')) +
          '</button>';
      else if (a.kind === 'trace')
        html =
          '<span class="c-tip__i is-warn">' +
          IC.info +
          '</span><span>' +
          esc(
            t('studio.tip.trace', {
              name: nameOf(a.i),
              pct: pctTxt(st.shares[a.i]),
            }),
          ) +
          '</span>';
      else if (a.kind === 'base')
        html =
          '<span class="c-tip__i is-warn">' +
          IC.info +
          '</span><span>' +
          esc(t('studio.tip.base', { name: nameOf(0) })) +
          '</span><button type="button" class="c-tip__btn" id="c-studio-apply" data-preset="balanced">' +
          esc(t('studio.apply')) +
          '</button>';
      if (R.tip._h !== html) {
        R.tip.innerHTML = html;
        R.tip._h = html;
        R.tip.className = 'c-tip is-' + a.kind;
      }
    }
    function placeThumb(instant) {
      var on = R.seg.querySelector('[aria-checked="true"]');
      if (!on) return;
      if (instant) R.thumb.style.transition = 'none';
      R.thumb.style.width = on.offsetWidth + 'px';
      R.thumb.style.transform = 'translateX(' + on.offsetLeft + 'px)';
      if (instant) {
        void R.thumb.offsetWidth;
        R.thumb.style.transition = '';
      }
    }

    /* ── animation loop: split, atoms (springs), radar, KPI ── */
    function snap() {
      disp.shares = st.shares.slice();
      disp.radar.blend = disp.radarT.blend.slice();
      if (disp.radarT.ref) disp.radar.ref = disp.radarT.ref.slice();
      if (disp.radarT.focus) disp.radar.focus = disp.radarT.focus.slice();
      disp.refA = disp.radarT.ref ? 1 : 0;
      disp.focA = disp.radarT.focus ? 1 : 0;
      Object.keys(disp.kpiT).forEach(function (k) {
        disp.kpi[k] = disp.kpiT[k];
      });
      atoms.forEach(function (a) {
        a.ready = false;
      });
    }
    function kick() {
      if (!raf && alive) {
        last = now();
        raf = requestAnimationFrame(step);
      }
    }
    function approach(cur, tgt, k) {
      return cur + (tgt - cur) * k;
    }
    function step() {
      raf = 0;
      if (!alive) return;
      var tn = now(),
        dt = Math.min(48, tn - last) / 1000;
      last = tn;
      var rm = reduced(),
        busy = false;
      var kS = rm ? 1 : 1 - Math.exp(-dt / (drag ? 0.03 : 0.085)),
        kR = rm ? 1 : 1 - Math.exp(-dt / 0.11);
      // split
      if (!disp.shares || disp.shares.length !== st.shares.length)
        disp.shares = st.shares.slice();
      disp.shares = disp.shares.map(function (v, i) {
        var nv = approach(v, st.shares[i], kS);
        if (Math.abs(nv - st.shares[i]) > 0.02) busy = true;
        else nv = st.shares[i];
        return nv;
      });
      writeSplit();
      // radar
      ['blend', 'ref', 'focus'].forEach(function (k) {
        var tg = disp.radarT[k];
        if (!tg) return;
        if (!disp.radar[k])
          disp.radar[k] =
            k === 'blend'
              ? tg.map(function () {
                  return 0;
                })
              : tg.slice();
        disp.radar[k] = disp.radar[k].map(function (v, i) {
          var nv = approach(v, tg[i], kR);
          if (Math.abs(nv - tg[i]) > 0.003) busy = true;
          else nv = tg[i];
          return nv;
        });
      });
      disp.refA = approach(disp.refA, disp.radarT.ref ? 1 : 0, kR);
      disp.focA = approach(disp.focA, disp.radarT.focus ? 1 : 0, kR);
      if (
        Math.abs(disp.refA - (disp.radarT.ref ? 1 : 0)) > 0.01 ||
        Math.abs(disp.focA - (disp.radarT.focus ? 1 : 0)) > 0.01
      )
        busy = true;
      writeRadar();
      // KPI numbers
      Object.keys(disp.kpiT).forEach(function (k) {
        var tg = disp.kpiT[k],
          cur = disp.kpi[k] == null ? (k === 'h' ? 0 : tg) : disp.kpi[k];
        var nv = approach(cur, tg, rm ? 1 : 1 - Math.exp(-dt / 0.12));
        if (Math.abs(nv - tg) > (k === 'dose' ? 0.0005 : 0.3)) busy = true;
        else nv = tg;
        disp.kpi[k] = nv;
      });
      writeKpi();
      // atoms
      if (stepAtoms(dt, rm)) busy = true;
      if (busy) raf = requestAnimationFrame(step);
    }
    function writeSplit() {
      var cum = 0,
        n = st.notes.length;
      for (var i = 0; i < n; i++) {
        var w = disp.shares[i],
          seg = R.segs[i];
        seg.style.left = cum + '%';
        seg.style.width = w + '%';
        cum += w;
        if (i < n - 1) R.divs[i].style.left = cum + '%';
      }
    }
    /* V5.6 — the radar in plain words, for a client who is not a flavourist: « Plutôt fruité et frais » */
    function writeRead(b) {
      if (!R.read) return;
      var order = AXES.map(function (k, i) {
        return i;
      }).sort(function (x, y) {
        return b[y] - b[x];
      });
      var a = order[0],
        c = order[1],
        txt =
          b[c] > b[a] * 0.72
            ? t('studio.read2', {
                a: t('studio.adj.' + AXES[a]),
                b: t('studio.adj.' + AXES[c]),
              })
            : t('studio.read1', { a: t('studio.adj.' + AXES[a]) });
      if (R.read._t !== txt) {
        R.read.textContent = txt;
        R.read._t = txt;
      }
    }
    function writeRadar() {
      var b = disp.radar.blend;
      if (!b) return;
      writeRead(b);
      var p = pts(b);
      R.pblend.setAttribute('points', p);
      R.ptint.setAttribute('points', p);
      R.pedge.setAttribute('points', p + ' ' + p.split(' ')[0]);
      [].forEach.call(R.pdots, function (c, i) {
        var a = ang(i),
          r = b[i] * 20;
        c.setAttribute('cx', (Math.cos(a) * r).toFixed(2));
        c.setAttribute('cy', (Math.sin(a) * r).toFixed(2));
      });
      if (disp.radar.ref) {
        R.pref.setAttribute('points', pts(disp.radar.ref));
      }
      R.pref.style.opacity = disp.refA.toFixed(3);
      if (disp.radar.focus) {
        R.pfocus.setAttribute('points', pts(disp.radar.focus));
      }
      R.pfocus.style.opacity = disp.focA.toFixed(3);
    }
    function writeKpi() {
      var k = disp.kpi,
        m = metrics;
      if (!m) return;
      var h = Math.round(k.h || 0);
      if (R.kh._v !== h) {
        R.kh.textContent = String(h);
        R.kh._v = h;
      }
      R.ringv.style.strokeDashoffset = String(100 - (k.h || 0));
      var d = m.dose.liquid
        ? F.pct2(k.dose)
        : F.pct(Math.round(k.dose * 10) / 10);
      if (R.kdose._v !== d) {
        R.kdose.textContent = d;
        R.kdose._v = d;
      }
      var pr = '≈ ' + F.perKg(Math.round(k.price));
      if (R.kprice._v !== pr) {
        R.kprice.textContent = pr;
        R.kprice._v = pr;
      }
    }
    /* atoms sit above their segment, pushed apart when they would overlap; each one springs to its place and size */
    function atomTargets() {
      var W = R.atoms.clientWidth || 300,
        H = R.atoms.clientHeight || 96,
        n = atoms.length,
        cum = 0,
        out = [];
      var maxS = Math.min(92, H - 8),
        k = maxS / 92;
      for (var i = 0; i < n; i++) {
        var p = (disp.shares || st.shares)[i] / 100,
          s = Math.min(maxS, (30 + 76 * Math.pow(p, 0.7)) * k);
        out.push({ x: (cum + p / 2) * W, s: s, seg: (cum + p / 2) * W });
        cum += p;
      }
      for (var it = 0; it < 6; it++) {
        for (var a = 1; a < n; a++) {
          var need = (out[a - 1].s + out[a].s) / 2 + 6,
            gap = out[a].x - out[a - 1].x;
          if (gap < need) {
            var push = (need - gap) / 2;
            out[a - 1].x -= push;
            out[a].x += push;
          }
        }
        for (var b = 0; b < n; b++)
          out[b].x = clamp(out[b].x, out[b].s / 2 + 2, W - out[b].s / 2 - 2);
      }
      return { list: out, W: W, H: H };
    }
    function stepAtoms(dt, rm) {
      var T = atomTargets(),
        busy = false,
        tn = now();
      var K = 210,
        C = 19; // slightly under-damped: a short, soft overshoot
      atoms.forEach(function (a, i) {
        var g = T.list[i];
        if (!a.ready) {
          a.x = g.x;
          a.s = g.s;
          a.y = 0;
          a.vx = a.vy = a.vs = 0;
          a.ready = true;
        }
        if (rm) {
          a.x = g.x;
          a.s = g.s;
          a.y = 0;
        } else if (tn >= a.delay) {
          var steps = Math.max(1, Math.ceil(dt / 0.008)),
            h = dt / steps;
          for (var s = 0; s < steps; s++) {
            a.vx += (K * (g.x - a.x) - C * a.vx) * h;
            a.x += a.vx * h;
            a.vy += (K * (0 - a.y) - C * a.vy) * h;
            a.y += a.vy * h;
            a.vs += (K * (g.s - a.s) - C * a.vs) * h;
            a.s += a.vs * h;
          }
          if (
            Math.abs(g.x - a.x) > 0.2 ||
            Math.abs(a.y) > 0.2 ||
            Math.abs(g.s - a.s) > 0.2 ||
            Math.abs(a.vx) + Math.abs(a.vy) + Math.abs(a.vs) > 0.5
          )
            busy = true;
        } else busy = true;
        var s0 = Math.max(4, a.s);
        a.el.style.width = s0.toFixed(1) + 'px';
        a.el.style.height = s0.toFixed(1) + 'px';
        a.el.style.transform =
          'translate(' +
          (a.x - s0 / 2).toFixed(1) +
          'px,' +
          (T.H / 2 - s0 / 2 + a.y).toFixed(1) +
          'px)';
        a.el.style.opacity = tn >= a.delay ? '' : '0';
      });
      writeLinks(T);
      return busy;
    }
    function writeLinks(T) {
      var d = '',
        n = atoms.length,
        H = T.H,
        y1 = H + 12;
      R.links.setAttribute('viewBox', '0 0 ' + T.W.toFixed(0) + ' ' + y1);
      for (var i = 0; i < n; i++) {
        var a = atoms[i],
          x0 = a.x,
          y0 = H / 2 + a.y + a.s / 2 - 1,
          x1 = T.list[i].seg;
        d +=
          '<path d="M' +
          x0.toFixed(1) +
          ' ' +
          y0.toFixed(1) +
          'C' +
          x0.toFixed(1) +
          ' ' +
          ((y0 + y1) / 2).toFixed(1) +
          ' ' +
          x1.toFixed(1) +
          ' ' +
          ((y0 + y1) / 2).toFixed(1) +
          ' ' +
          x1.toFixed(1) +
          ' ' +
          y1 +
          '" style="--c:' +
          esc(st.notes[i].color) +
          '"' +
          (st.focus && st.focus !== st.notes[i].id ? ' class="is-dim"' : '') +
          '/>';
      }
      if (R.links._d !== d) {
        R.links.innerHTML = d;
        R.links._d = d;
      }
    }

    /* ── state changes ── */
    var liveT = 0;
    function changed(silent) {
      paint(false);
      if (typeof o.onChange === 'function') o.onChange(state());
      if (silent) return;
      clearTimeout(liveT);
      liveT = setTimeout(function () {
        if (!alive || !metrics) return;
        R.live.textContent = t('studio.live', {
          h: metrics.harmony.score,
          d: R.kdose.textContent,
          p: R.kprice.textContent.replace(/^≈\s*/, ''),
        });
      }, 700);
    }
    function state() {
      var sh = {};
      st.notes.forEach(function (n, i) {
        sh[n.id] = st.shares[i];
      });
      return {
        shares: sh,
        order: ids(),
        app: st.app,
        focus: st.focus,
        touched: st.touched,
        harmony: metrics ? metrics.harmony.score : null,
      };
    }
    function setDivider(k, val) {
      // val = new share of segment k
      var lo = minOf(k),
        hi = st.shares[k] + st.shares[k + 1] - minOf(k + 1),
        v = Math.round(clamp(val, lo, hi));
      if (v === st.shares[k]) return false;
      st.shares[k + 1] = st.shares[k] + st.shares[k + 1] - v;
      st.shares[k] = v;
      st.touched = true;
      changed();
      return true;
    }
    function nudge(i, delta) {
      // ± on one note: a partner note gives / takes, the base first
      var n = st.notes.length;
      if (n < 2) return;
      var sh = st.shares.slice(),
        want = clamp(sh[i] + delta, minOf(i), 100);
      var need = want - sh[i];
      if (!need) return;
      if (i > 0) {
        var order = [0].concat(
          sh
            .map(function (v, k) {
              return k;
            })
            .filter(function (k) {
              return k && k !== i;
            })
            .sort(function (a, b) {
              return sh[b] - sh[a];
            }),
        );
        for (var q = 0; q < order.length && need; q++) {
          var k = order[q],
            room = need > 0 ? sh[k] - minOf(k) : 100;
          var take = need > 0 ? Math.min(need, room) : need;
          if (need < 0 && k !== 0) continue; // what a note gives back goes to the base
          sh[k] -= take;
          sh[i] += take;
          need -= take;
        }
      } else {
        var rest = sh.slice(1),
          tot = sum(rest, 0, rest.length);
        var room0 = need > 0 ? tot - MIN_SHARE * rest.length : 100;
        if (need > 0 && room0 <= 0) return;
        var nb = sh[0] + (need > 0 ? Math.min(need, room0) : need);
        var others = toShares(
          [nb].concat(
            rest.map(function (v) {
              return (v / (tot || 1)) * (100 - nb);
            }),
          ),
          floors(n),
        );
        sh = others;
      }
      if (sh.join() === st.shares.join()) return;
      st.shares = sh;
      st.touched = true;
      changed();
    }
    function applyPreset(k) {
      var p = presets(ids())[k];
      if (!p) return;
      st.shares = p.slice();
      st.touched = true;
      changed();
    }
    function setApp(a) {
      if (!APPS[a] || a === st.app) return;
      st.app = a;
      st.touched = true;
      [].forEach.call(R.seg.querySelectorAll('[data-app]'), function (b) {
        var on = b.getAttribute('data-app') === a;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      changed();
    }
    function setFocus(id) {
      st.focus = id && id !== st.focus && noteById(id) ? id : null;
      paint(false);
      fitHeight();
      if (typeof o.onChange === 'function') o.onChange(state());
    }

    /* ── events ── */
    function onClick(e) {
      var el = e.target.closest
        ? e.target.closest('button, [data-atom]')
        : null;
      if (!el || !root.contains(el)) return;
      if (el.hasAttribute('data-app'))
        return setApp(el.getAttribute('data-app'));
      if (el.hasAttribute('data-preset'))
        return applyPreset(el.getAttribute('data-preset'));
      if (el.hasAttribute('data-step'))
        return nudge(
          +el.getAttribute('data-i'),
          +el.getAttribute('data-step') * (e.shiftKey ? 5 : 1),
        );
      if (el.hasAttribute('data-focus'))
        return setFocus(st.notes[+el.getAttribute('data-focus')].id);
      if (el.hasAttribute('data-atom'))
        return setFocus(st.notes[+el.getAttribute('data-atom')].id);
      var sx = el.getAttribute('data-sx');
      if (sx === 'close') return o.onClose && o.onClose();
      if (sx === 'commit') {
        st.touched = true;
        return o.onCommit && o.onCommit(state());
      }
      if (sx === 'how') return toggleMethod();
    }
    function toggleMethod(force) {
      var open = force != null ? force : R.method.hidden;
      R.method.hidden = !open;
      R.how.setAttribute('aria-expanded', String(open));
      root.classList.toggle('has-method', open);
    }
    function onKey(e) {
      var el = e.target;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!R.method.hidden) {
          toggleMethod(false);
          safeCall(function () {
            R.how.focus();
          });
          return;
        }
        if (o.onClose) o.onClose();
        return;
      }
      if (el.hasAttribute && el.hasAttribute('data-div')) {
        var k = +el.getAttribute('data-div'),
          v = st.shares[k],
          lo = minOf(k),
          hi = st.shares[k] + st.shares[k + 1] - minOf(k + 1),
          to = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp')
          to = v + (e.shiftKey ? 5 : 1);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown')
          to = v - (e.shiftKey ? 5 : 1);
        else if (e.key === 'PageUp') to = v + 10;
        else if (e.key === 'PageDown') to = v - 10;
        else if (e.key === 'Home') to = lo;
        else if (e.key === 'End') to = hi;
        if (to != null) {
          e.preventDefault();
          setDivider(k, to);
        }
        return;
      }
      if (el.getAttribute && el.getAttribute('role') === 'radio') {
        // segmented control: arrows move and select
        var opts = [].slice.call(R.seg.querySelectorAll('[role="radio"]')),
          i = opts.indexOf(el),
          j = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown')
          j = (i + 1) % opts.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
          j = (i - 1 + opts.length) % opts.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = opts.length - 1;
        if (j >= 0) {
          e.preventDefault();
          setApp(opts[j].getAttribute('data-app'));
          opts[j].focus();
        }
      }
    }
    function onDown(e) {
      var dv = e.target.closest ? e.target.closest('[data-div]') : null;
      if (!dv || (e.button != null && e.button > 0)) return;
      e.preventDefault();
      drag = { k: +dv.getAttribute('data-div'), id: e.pointerId, el: dv };
      safeCall(function () {
        dv.setPointerCapture(e.pointerId);
      });
      safeCall(function () {
        dv.focus({ preventScroll: true });
      });
      root.classList.add('is-drag');
      dv.classList.add('is-active');
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var r = R.track.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * 100;
      setDivider(drag.k, x - sum(st.shares, 0, drag.k));
    }
    function onUp(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag.el.classList.remove('is-active');
      root.classList.remove('is-drag');
      drag = null;
      kick();
    }
    function onTrackClick(e) {
      // a click on a segment puts that note forward
      if (e.target.closest('[data-div]')) return;
      var seg = e.target.closest('[data-seg-i]');
      if (seg) setFocus(st.notes[+seg.getAttribute('data-seg-i')].id);
    }
    var ro = null;
    function bind() {
      root.addEventListener('click', onClick);
      root.addEventListener('keydown', onKey);
      R.track.addEventListener('pointerdown', onDown);
      R.track.addEventListener('pointermove', onMove);
      R.track.addEventListener('pointerup', onUp);
      R.track.addEventListener('pointercancel', onUp);
      R.track.addEventListener('click', onTrackClick);
    }
    function unbindTrack() {
      if (!R.track) return;
      R.track.removeEventListener('pointerdown', onDown);
      R.track.removeEventListener('pointermove', onMove);
      R.track.removeEventListener('pointerup', onUp);
      R.track.removeEventListener('pointercancel', onUp);
      R.track.removeEventListener('click', onTrackClick);
    }

    /* ── height: the panel covers the orbit and its bar; when its content needs more (many notes, a note put forward
       on a short screen) it grows downward over the « Autre accord » area instead of clipping anything ── */
    var extra = 0;
    function fitHeight() {
      if (o.mobile || !alive) return;
      var over = 0;
      [].forEach.call(root.querySelectorAll('.c-studio__col'), function (c) {
        var last = c.lastElementChild;
        if (!last) return;
        over = Math.max(
          over,
          last.offsetTop + last.offsetHeight - c.clientHeight,
        );
      });
      if (over > 1) {
        extra += Math.ceil(over) + 2;
        root.style.bottom = (o.bottom || 0) - extra + 'px';
        if (typeof o.onGrow === 'function') o.onGrow();
      }
    }

    /* ── open / close: the panel grows out of the pair bar and folds back into it ── */
    function insetFrom(r) {
      var p = root.getBoundingClientRect();
      if (!r || !p.width) return null;
      var top = clamp(r.top - p.top, 0, p.height),
        right = clamp(p.right - r.right, 0, p.width),
        bottom = clamp(p.bottom - r.bottom, 0, p.height),
        left = clamp(r.left - p.left, 0, p.width);
      return (
        'inset(' +
        top.toFixed(0) +
        'px ' +
        right.toFixed(0) +
        'px ' +
        bottom.toFixed(0) +
        'px ' +
        left.toFixed(0) +
        'px round 20px)'
      );
    }
    function flyFromChips() {
      var chips = o.chips ? safeCall(o.chips) : null;
      if (!chips || reduced()) return;
      var box = R.atoms.getBoundingClientRect(),
        T = atomTargets(),
        t0 = now() + 120;
      atoms.forEach(function (a, i) {
        var r = chips[st.notes[i].id],
          g = T.list[i];
        a.ready = true;
        if (!r) {
          a.x = g.x;
          a.s = 6;
          a.y = 30;
          a.delay = t0 + i * 70;
          return;
        }
        a.x = r.left + r.width / 2 - box.left;
        a.y = r.top + r.height / 2 - (box.top + T.H / 2);
        a.s = 14;
        a.vx = a.vy = a.vs = 0;
        a.delay = t0 + i * 70;
      });
    }
    function open() {
      render();
      bind();
      if (o.bottom > 0) root.style.bottom = o.bottom + 'px';
      // the sheet escapes the screen's stacking context (view transitions name it), the panel stays in place
      (o.mobile ? doc.body : host).appendChild(root);
      paint(true);
      fitHeight();
      if (!o.mobile && 'ResizeObserver' in window) {
        ro = new ResizeObserver(function () {
          if (alive) {
            placeThumb(true);
            kick();
          }
        });
        ro.observe(R.atoms);
      }
      if (reduced()) {
        root.classList.add('is-open', 'is-done');
      } else {
        var from = insetFrom(o.from ? safeCall(o.from) : null);
        if (from) root.style.setProperty('--from', from);
        root.classList.add('is-morph');
        flyFromChips();
        void root.offsetWidth;
        requestAnimationFrame(function () {
          if (!alive) return;
          root.classList.add('is-open');
          placeThumb(true);
          kick();
        });
        settleTimer = setTimeout(function () {
          if (alive) {
            root.classList.remove('is-morph');
            root.classList.add('is-done');
          }
        }, 760);
      }
      // disp starts from zero for the radar and the ring: they draw in
      disp.radar.blend = null;
      disp.kpi.h = 0;
      kick();
    }
    function close(cb) {
      if (!alive) {
        if (cb) cb();
        return;
      }
      clearTimeout(settleTimer);
      if (reduced()) {
        destroy();
        if (cb) cb();
        return;
      }
      var from = insetFrom(o.from ? safeCall(o.from) : null);
      if (from) root.style.setProperty('--from', from);
      root.classList.remove('is-done');
      root.classList.add('is-morph', 'is-closing');
      void root.offsetWidth;
      root.classList.remove('is-open');
      setTimeout(function () {
        destroy();
        if (cb) cb();
      }, 440);
    }
    function destroy() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      clearTimeout(liveT);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
      unbindTrack();
      if (ro) ro.disconnect();
      if (root.parentNode) root.parentNode.removeChild(root);
    }
    function setNotes(notes, shares) {
      var keepFocus =
        doc.activeElement && root.contains(doc.activeElement)
          ? doc.activeElement.id
          : null;
      st.notes = notes.slice();
      st.shares = shares.slice();
      if (st.focus && !noteById(st.focus)) st.focus = null;
      unbindTrack();
      var cls = root.className;
      render();
      bind();
      root.className = cls;
      if (ro) {
        ro.disconnect();
        ro.observe(R.atoms);
      }
      paint(true);
      fitHeight();
      if (keepFocus) {
        var f =
          doc.getElementById(keepFocus) || doc.getElementById('c-studio-t');
        if (f)
          safeCall(function () {
            f.focus({ preventScroll: true });
          });
      }
    }

    open();
    return {
      el: root,
      close: close,
      destroy: destroy,
      setNotes: setNotes,
      setFocus: function (id) {
        setFocus(id);
      },
      state: state,
      focusTitle: function () {
        var h = root.querySelector('#c-studio-t');
        if (h)
          safeCall(function () {
            h.focus({ preventScroll: true });
          });
      },
    };
  }

  window.NotaStudio = { model: model, mount: mount };
})();
