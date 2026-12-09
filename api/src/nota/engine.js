/* src/engine.js */
/*!
 * Nota V3 — engine.js
 * Deterministic "brain" of the prototype: vocabulary, synthetic catalogue, text understanding,
 * question ordering, recommendation, volume conversion, potential scoring, routing, dossier.
 *
 * Pure: no DOM, no network, no dependency, no build step. Plain ES2020 in one IIFE.
 * Exposes `NotaEngine` on window/globalThis and through `module.exports` when available.
 * The only non-pure input is the clock, read through `NotaEngine.today()` (pin it with setToday(), or pass `today` to route()).
 *
 * All French copy goes through `fr()` (typographic apostrophes, non-breaking spaces before : ; ? !
 * and inside « »). All data is synthetic ("Catalogue synthétique de démonstration").
 */
(function (root) {
  'use strict';

  /* ====================================================================== *
   * 0. Small helpers
   * ====================================================================== */

  var NBSP = '\u00a0'; // espace insécable: number ↔ unit
  var NNBSP = '\u202f'; // espace fine insécable: before ? ! ; :, inside « », thousands separator
  var APOS = '\u2019';

  /**
   * French typography: ’ apostrophes, narrow no-break space (U+202F) before : ; ? ! and inside « », and as the
   * thousands separator; no-break space (U+00A0) between a number and its unit. Idempotent.
   */
  function fr(s) {
    return String(s)
      .replace(/'/g, APOS)
      .replace(/«[ \u00a0]/g, '«' + NNBSP)
      .replace(/[ \u00a0]»/g, NNBSP + '»')
      .replace(/[ \u00a0]([:;?!])/g, NNBSP + '$1')
      .replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, '$1' + NNBSP)
      .replace(
        /(\d) (?=(?:kg\b|g\b|cl\b|L\b|€|%|h\b|j\b|M\b|mois\b|jours?\b|semaines?\b|ans?\b|salariés?\b))/g,
        '$1' + NBSP,
      )
      .replace(/(^|[\s(])n° (?=\d)/g, '$1n°' + NBSP);
  }

  /** Inverse of fr() for comparisons in tests or logs: plain spaces and straight apostrophes. */
  function plain(s) {
    return String(s)
      .replace(/[\u00a0\u202f]/g, ' ')
      .replace(/\u2019/g, "'");
  }

  /** French integer/decimal formatting used only inside explanatory sentences (the UI formats its own numbers). */
  function nf(n, decimals) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    if (LANG !== 'fr' || LOCALE === 'fr-CH') {
      // V4: Intl grouping and decimals of the current locale
      try {
        var d = decimals != null ? decimals : 0;
        var out = new Intl.NumberFormat(LOCALE, {
          minimumFractionDigits: d,
          maximumFractionDigits: d,
        }).format(decimals != null ? v : Math.round(v));
        return /-CH$/.test(LOCALE)
          ? out.replace(/(\d)'(?=\d)/g, '$1\u2019')
          : out;
      } catch {
        /* fall through */
      }
    }
    var fixed =
      decimals != null
        ? Math.abs(v).toFixed(decimals)
        : String(Math.round(Math.abs(v)));
    var parts = fixed.split('.');
    var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
    return (v < 0 ? '-' : '') + int + (parts[1] ? ',' + parts[1] : '');
  }
  function nfKg(n) {
    return Math.abs(n - Math.round(n)) < 1e-9 ? nf(n) : nf(n, n < 1 ? 2 : 1);
  }
  function nfEur(n) {
    return Math.abs(n - Math.round(n)) < 0.005 ? nf(n) : nf(n, 2);
  }
  /** An amount in EUR inside a sentence: « 1 450 € » · « €1,450 » · « 1.450 € » (never converted). */
  function money(n) {
    if (LANG === 'fr' && LOCALE !== 'fr-CH') return nfEur(n) + ' €';
    var v = Number(n),
      d = Math.abs(v - Math.round(v)) < 0.005 ? 0 : 2;
    try {
      var s0 = new Intl.NumberFormat(LOCALE, {
        style: 'currency',
        currency: 'EUR',
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      }).format(v);
      return /-CH$/.test(LOCALE)
        ? s0
            .replace(/(\d)'(?=\d)/g, '$1\u2019')
            .replace(/EUR\u00a0?/, '€\u00a0')
        : s0;
    } catch {
      return nfEur(n) + ' €';
    }
  }
  /** A percentage inside a sentence: « 1,2 % » · « 1.2% » · « 1,2 % ». */
  function pctText(n) {
    if (LANG === 'fr' && LOCALE !== 'fr-CH')
      return String(n).replace('.', ',') + ' %';
    try {
      return new Intl.NumberFormat(LOCALE, {
        style: 'percent',
        maximumFractionDigits: 3,
      }).format(Number(n) / 100);
    } catch {
      return n + ' %';
    }
  }

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }
  /** Prototype-free lookup table: user words such as "constructor" must never hit Object.prototype. */
  function dict(o) {
    var d = Object.create(null);
    if (o)
      Object.keys(o).forEach(function (k) {
        d[k] = o[k];
      });
    return d;
  }
  function own(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }
  function lower(s) {
    return String(s).toLowerCase();
  }
  function uniq(arr) {
    return arr.filter(function (v, i) {
      return arr.indexOf(v) === i;
    });
  }
  function clone(o) {
    if (o === null || typeof o !== 'object') return o;
    if (o instanceof Date) return new Date(o.getTime());
    if (Array.isArray(o)) return o.map(clone);
    var out = {};
    Object.keys(o).forEach(function (k) {
      out[k] = clone(o[k]);
    });
    return out;
  }
  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) {
        deepFreeze(o[k]);
      });
    }
    return o;
  }
  function joinList(list, type) {
    try {
      return new Intl.ListFormat(LOCALE, { type: type }).format(
        list.map(String),
      );
    } catch {
      return list.join(', ');
    }
  }
  function joinOr(list) {
    if (list.length <= 1) return list.join('');
    if (LANG !== 'fr') return joinList(list, 'disjunction');
    return list.slice(0, -1).join(', ') + ' ou ' + list[list.length - 1];
  }
  function joinAnd(list) {
    if (list.length <= 1) return list.join('');
    if (LANG !== 'fr') return joinList(list, 'conjunction');
    return list.slice(0, -1).join(', ') + ' et ' + list[list.length - 1];
  }
  /** « 1re », « 2e » · « 2nd » · « 2. » · « 2.ª » · « 2ª » (ordinal of a feminine noun: référence, referencia, referenza). */
  function ordinal(n) {
    if (LANG === 'en') {
      var t = n % 100,
        u = n % 10;
      return (
        n +
        (t >= 11 && t <= 13
          ? 'th'
          : u === 1
            ? 'st'
            : u === 2
              ? 'nd'
              : u === 3
                ? 'rd'
                : 'th')
      );
    }
    if (LANG === 'de') return n + '.';
    if (LANG === 'es') return n + '.ª';
    if (LANG === 'it') return n + 'ª';
    return n === 1 ? '1re' : n + 'e';
  }

  /* ---- clock (the only impure input) ---- */
  var PINNED = null;
  /** The single date helper: the real clock, unless a date was pinned with setToday() (tests, rehearsed demos). */
  function today() {
    return PINNED ? new Date(PINNED.getTime()) : new Date();
  }
  function setToday(d) {
    PINNED = d ? new Date(d) : null;
    return today();
  }
  /** Adds n working days (Saturdays and Sundays are skipped). */
  function addBusinessDays(date, n) {
    var d = new Date(date instanceof Date ? date.getTime() : date);
    var left = Math.max(0, Math.round(Number(n) || 0));
    while (left > 0) {
      d.setDate(d.getDate() + 1);
      var day = d.getDay();
      if (day !== 0 && day !== 6) left--;
    }
    return d;
  }

  /* ====================================================================== *
   * 0b. V4 — localisation core
   * String tables per language keyed by stable ids (section 16). French is built from the French source data of
   * this file; en/de/es/it are written in section 16; regional overrides (en-US, es-MX, de-AT, fr-CA) are partial.
   * Data objects keep their ids and expose localized getters, so records created earlier re-render in the new language.
   * ====================================================================== */

  var I18N = root.NotaI18n || null;
  var LANGS = ['fr', 'en', 'de', 'es', 'it'];
  var LANG_LOCALE = {
    fr: 'fr-FR',
    en: 'en-GB',
    de: 'de-DE',
    es: 'es-ES',
    it: 'it-IT',
  };
  var LOCALES = [
    'fr-FR',
    'fr-BE',
    'fr-CH',
    'fr-CA',
    'en-GB',
    'en-US',
    'de-DE',
    'de-AT',
    'de-CH',
    'es-ES',
    'es-MX',
    'it-IT',
  ];
  var LANG = 'fr',
    LOCALE = 'fr-FR';
  var TR = {}; // lang → nested table (TR.fr is built from the French source, section 16)
  var TR_REGION = {}; // locale → partial nested overrides
  var FLAT = {}; // flat table of the current locale (resolved: region → lang → fr)
  var FLAT_CACHE = {};
  var langListeners = [];
  var LP = null; // language pack of the text being analysed (section 4b); French by default

  function flattenTable(obj, prefix, out) {
    out = out || {};
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k],
        key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object') flattenTable(v, key, out);
      else if (v != null) out[key] = v;
    });
    return out;
  }
  function normLocale(x) {
    if (!x) return null;
    var s = String(x).replace('_', '-');
    for (var i = 0; i < LOCALES.length; i++)
      if (LOCALES[i].toLowerCase() === s.toLowerCase()) return LOCALES[i];
    var l = s.slice(0, 2).toLowerCase();
    return LANG_LOCALE[l] || null;
  }
  function spellingOf(locale) {
    if (I18N && I18N.spellingFor) return I18N.spellingFor(locale);
    if (locale === 'de-CH')
      return function (s) {
        return String(s).replace(/ß/g, 'ss');
      };
    return null;
  }
  /** Flat table of a locale: French base, then the language, then the regional overrides; regional spelling on non-French strings. */
  function resolvedTable(locale) {
    if (FLAT_CACHE[locale]) return FLAT_CACHE[locale];
    var lang = locale.slice(0, 2);
    var out = {},
      base = flattenTable(TR.fr, ''),
      own = lang === 'fr' ? {} : flattenTable(TR[lang], ''),
      reg = flattenTable(TR_REGION[locale], '');
    var sp = lang === 'fr' ? null : spellingOf(locale);
    Object.keys(base).forEach(function (k) {
      out[k] = base[k];
    });
    Object.keys(own).forEach(function (k) {
      out[k] = sp && typeof own[k] === 'string' ? sp(own[k]) : own[k];
    });
    Object.keys(reg).forEach(function (k) {
      out[k] = reg[k];
    });
    out.__missing = Object.keys(base).filter(function (k) {
      return lang !== 'fr' && !(k in own) && !(k in reg);
    });
    FLAT_CACHE[locale] = out;
    return out;
  }
  /** Raw string of the current locale (no typography), fr fallback, else `fallback`, else the key. */
  function S(key, fallback) {
    var v = FLAT[key];
    if (v == null) v = fallback != null ? fallback : key;
    return v;
  }
  function fill(s, vars) {
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) {
      return own(vars, k) && vars[k] != null ? String(vars[k]) : '';
    });
  }
  /** Typography of the current locale: French rules (narrow no-break spaces…) for fr, typographic apostrophes elsewhere. */
  function ty(s) {
    if (LANG === 'fr' && LOCALE !== 'fr-CA' && LOCALE !== 'fr-CH') return fr(s);
    if (I18N && I18N.typoFor) return I18N.typoFor(s, LOCALE);
    return LANG === 'fr' ? fr(s) : String(s).replace(/'/g, APOS);
  }
  /** Localized sentence: template of the current locale, {var} filled, typography applied. */
  function T(key, vars) {
    var tpl = S(key),
      out = ty(fill(tpl, vars));
    return tpl.charAt(0) === '{' && out
      ? out.charAt(0).toUpperCase() + out.slice(1)
      : out; // « {taste} pairing » starts a sentence
  }
  /** Lower-case form of a label inside a sentence (German keeps its capitalised nouns; only a leading adjective is lowered). */
  function lc(s) {
    if (s == null) return s;
    if (LANG !== 'de') return lower(s);
    var w0 = String(s).split(/[\s-]/)[0];
    return DE_LOWER[w0] ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  }
  /** German words that start a label but are not nouns (adjectives, adverbs): lower-cased inside a sentence. */
  var DE_LOWER = {};
  (
    'Grüner Grüne Grünes Rote Roter Schwarze Schwarzer Milder Milde Weißer Weiße Tropische Breite Aromatisiertes Pflanzliche Trinkfertig Weniger Mehr Süßer Fruchtiger ' +
    'Intensiver Säuerlicher Frischer Genussvoller Natürlicher Natürliches Natürlich Rund Genussvoll Frisch Säuerlich Mild Intensiv Cremig Dezent Authentisch Saftig Vegan ' +
    'Halal Koscher Allergenfrei Glutenfrei Laktosefrei Ohne Zuckerfrei Bio-geeignet Fruchtig Kein Keine Bereits Egal Ja'
  )
    .split(' ')
    .forEach(function (w) {
      DE_LOWER[w] = 1;
    });
  function getters(o, map) {
    Object.keys(map).forEach(function (k) {
      Object.defineProperty(o, k, {
        get: map[k],
        enumerable: true,
        configurable: false,
      });
    });
    return o;
  }
  function onLang(fn) {
    if (typeof fn !== 'function') return function () {};
    langListeners.push(fn);
    return function () {
      langListeners = langListeners.filter(function (l) {
        return l !== fn;
      });
    };
  }

  /* ====================================================================== *
   * 1. Vocabulary (SPEC §5.1) and labels
   * ====================================================================== */

  var FAMILIES = [
    'fruits-rouges',
    'agrumes',
    'vanille',
    'chocolat',
    'fruits-tropicaux',
    'fruits-du-verger',
    'cafe-caramel',
    'menthe-plantes',
  ];
  var FRUIT_FAMILIES = [
    'fruits-rouges',
    'agrumes',
    'fruits-tropicaux',
    'fruits-du-verger',
  ];
  var PRODUCTS = [
    'boisson-proteinee',
    'eau-aromatisee',
    'soda',
    'boisson-energisante',
    'produit-laitier',
    'boisson-vegetale',
    'the-infusion',
  ];
  var FORMATS = ['poudre', 'pret-a-boire'];
  var NATURALS = ['exige', 'indifferent'];
  var TARGETS = ['sportifs', 'famille', 'grand-public', 'premium'];
  var STAGES = ['test', 'lancement', 'production'];
  var HORIZONS = ['moins-3-mois', '3-6-mois', 'plus-6-mois'];
  var QUESTION_SLOTS = ['family', 'product', 'format', 'natural', 'target']; // also the tie-break order

  var VOCAB = {
    family: FAMILIES,
    product: PRODUCTS,
    format: FORMATS,
    natural: NATURALS,
    target: TARGETS,
    stage: STAGES,
    horizon: HORIZONS,
  };
  var GROUPS = {
    family: { fruite: FRUIT_FAMILIES },
    product: { boisson: PRODUCTS },
  };

  function frMap(o) {
    var out = {};
    Object.keys(o).forEach(function (k) {
      out[k] = typeof o[k] === 'string' ? fr(o[k]) : frMap(o[k]);
    });
    return out;
  }

  var SRC_LABELS = {
    slot: {
      family: 'Goût',
      product: 'Type de produit',
      format: 'Format',
      natural: 'Naturel',
      target: 'Cible',
      stage: 'Stade du projet',
      taste: 'Saveur',
      company: 'Entreprise et contact',
      volume: 'Volume sur 12 mois',
    },
    family: {
      'fruits-rouges': 'Fruits rouges',
      agrumes: 'Agrumes',
      vanille: 'Vanille',
      chocolat: 'Chocolat',
      'fruits-tropicaux': 'Fruits tropicaux',
      'fruits-du-verger': 'Fruits du verger',
      'cafe-caramel': 'Café et caramel',
      'menthe-plantes': 'Menthe et plantes',
    },
    familyGroup: { fruite: 'Fruité' },
    group: {
      'fruits-rouges': 'Fruits rouges',
      agrumes: 'Agrumes',
      exotiques: 'Fruits exotiques',
      verger: 'Fruits du verger',
      gourmands: 'Gourmands',
      herbes: 'Herbes et thés',
      epices: 'Épices',
      fleurs: 'Fleurs',
    },
    product: {
      'boisson-proteinee': 'Boisson protéinée',
      'eau-aromatisee': 'Eau aromatisée',
      soda: 'Soda',
      'boisson-energisante': 'Boisson énergisante',
      'produit-laitier': 'Produit laitier',
      'boisson-vegetale': 'Boisson végétale',
      'the-infusion': 'Thé et infusion',
    },
    productGroup: { boisson: 'Boisson (type à préciser)' },
    format: { poudre: 'Poudre à mélanger', 'pret-a-boire': 'Prêt à boire' },
    natural: { exige: 'Oui, naturel exigé', indifferent: 'Peu importe' },
    target: {
      sportifs: 'Sportifs',
      famille: 'Familles et enfants',
      'grand-public': 'Grand public',
      premium: 'Premium & bien-être',
    },
    stage: {
      test: "Test d'une idée",
      lancement: 'Nouveau lancement',
      production: 'Déjà en production',
    },
    stageChoice: {
      test: 'Je teste une idée',
      lancement: 'Je lance un nouveau produit',
      production: 'Je produis déjà',
    },
    horizon: {
      'moins-3-mois': 'Moins de 3 mois',
      '3-6-mois': '3 à 6 mois',
      'plus-6-mois': 'Plus de 6 mois',
    },
    // option subtitles
    sub: {
      tasteMode: {
        unique: 'Une note franche : fraise, citron, vanille…',
        accord:
          'Deux notes qui se complètent : fraise et basilic, mangue et passion…',
      },
      format: {
        poudre: 'Shaker, sachet, stick',
        'pret-a-boire': 'Bouteille, canette',
      },
      natural: {
        exige: 'Pour une étiquette « naturel »',
        indifferent: 'Plus de choix dans le catalogue',
      },
      target: {
        sportifs: 'Nutrition, effort, récupération',
        famille: 'Goûts doux, recettes rassurantes',
        'grand-public': 'Pour plaire au plus grand nombre',
        premium: 'Haut de gamme, naturalité',
      },
    },
    // short labels used on chips ("Ce que j'ai compris", recap chips)
    chip: {
      natural: { exige: 'Naturel', indifferent: 'Naturel non exigé' },
      familyGroup: { fruite: 'Fruité (famille à préciser)' },
      productGroup: { boisson: 'Boisson (type à préciser)' },
      term: { arome: 'Arôme alimentaire' },
      protein: 'Enrichi en protéines',
      // what the client says about his own product (the catalogue side is LABELS.claims)
      claims: {
        vegan: 'Recette vegan',
        halal: 'Halal',
        casher: 'Casher',
        'sans-allergenes': 'Sans allergènes',
        'sans-sucre': 'Sans sucre',
        bio: 'Produit bio',
        'sans-gluten': 'Sans gluten',
        'sans-lactose': 'Sans lactose',
      },
    },
    profile: {
      rond: 'Rond',
      gourmand: 'Gourmand',
      frais: 'Frais',
      acidulé: 'Acidulé',
      doux: 'Doux',
      intense: 'Intense',
      crémeux: 'Crémeux',
      subtil: 'Subtil',
      authentique: 'Authentique',
      juteux: 'Juteux',
    },
    claims: {
      vegan: 'Vegan',
      halal: 'Halal',
      casher: 'Casher',
      'sans-allergenes': 'Sans allergènes',
      'sans-sucre': 'Sans sucre ajouté',
      bio: 'Utilisable en bio',
      'sans-gluten': 'Sans gluten',
      'sans-lactose': 'Sans lactose',
    },
    // what is still missing, phrased for the "Ce qu'il me manque" block
    missing: {
      family: 'La famille de goût',
      product: 'Le type de produit',
      format: 'Poudre ou prêt à boire',
      natural: 'Naturel exigé ou non',
      target: 'Les consommateurs visés',
      taste: 'La saveur précise',
      tastePairing: "La note qui l'accompagne",
      company: 'Votre entreprise',
      stage: 'Le stade du projet',
      volume: 'Vos volumes sur 12 mois',
    },
    status: { low: 'À préciser', mid: 'Presque prête', high: 'Prête' },
    tag: {
      best: 'Meilleure correspondance',
      second: 'Option 2',
      anchor: 'Votre référence',
    },
    tier: {
      decouverte: 'Découverte',
      croissance: 'Croissance',
      strategique: 'Stratégique',
    },
    // V3 naming (CPO + marketing): ids stay auto / review / expert
    routing: {
      auto: 'Commande directe',
      review: 'Commande accompagnée',
      expert: "Demande d'expert",
      sample: 'Échantillon en libre-service',
    },
    routingSub: {
      auto: 'Confirmée sans intervention',
      review: 'Assignée à un commercial',
      expert: 'Assignée à un expert application',
      sample: 'Toujours sans validation',
    },
    lane: {
      directe: 'Commande directe',
      accompagnee: 'Commande accompagnée',
      expert: "Demande d'expert",
    },
    lanePlural: {
      directes: 'Commandes directes',
      accompagnees: 'Commandes accompagnées',
      experts: "Demandes d'expert",
    },
    tasteMode: { unique: 'Saveur unique', accord: 'Accord de saveurs' },
    pairingKind: {
      classique: 'Accord classique',
      fraicheur: 'Fraîcheur',
      gourmand: 'Gourmand',
      tendance: 'Tendance',
    },
    sensory: {
      sucre: 'Sucré',
      fruite: 'Fruité',
      intensite: 'Intensité',
      acidite: 'Acidité',
      fraicheur: 'Fraîcheur',
      gourmand: 'Gourmandise',
    },
    custom: 'Personnalisé',
  };
  var LABELS = frMap(SRC_LABELS);

  var SRC_QUESTIONS = {
    family: {
      title: 'Quel goût recherchez-vous ?',
      help: 'Choisissez la famille la plus proche, vous pourrez préciser ensuite.',
    },
    format: {
      title: 'Votre produit est-il en poudre à mélanger ou prêt à boire ?',
      help: "Le type d'arôme recommandé n'est pas le même.",
    },
    natural: {
      title: 'Souhaitez-vous un arôme naturel ?',
      help: 'Utile si votre étiquette met en avant le naturel.',
    },
    product: {
      title: 'Pour quel type de produit ?',
      help: 'Certains arômes sont conçus pour un usage précis.',
    },
    target: {
      title: "À qui s'adresse votre produit ?",
      help: 'Le profil de goût recommandé change selon vos consommateurs.',
    },
    tasteMode: {
      title: 'Une saveur ou un accord ?',
      help: 'Vous choisirez la saveur juste après.',
    },
    note: {
      title: 'Quelle saveur ?',
      help: "Choisissez la note qui doit dominer. Elle n'y est pas ? Écrivez-la dans « Autre… ».",
    },
    noteBase: {
      title: 'Quelle note principale ?',
      help: "Je vous proposerai ensuite ce qui s'accorde avec elle.",
    },
    pairing: {
      title: "Ce qui s'accorde avec {phrase}",
      help: 'Des accords éprouvés en boisson. Choisissez celui qui vous parle.',
    },
  };
  var QUESTIONS = frMap(SRC_QUESTIONS);
  /** Title of the note question when the family is already known ("fruits rouges" → « Quels fruits rouges ? »). */
  var SRC_NOTE_TITLES = {
    'fruits-rouges': 'Quels fruits rouges ?',
    agrumes: 'Quel agrume ?',
    'fruits-tropicaux': 'Quel fruit tropical ?',
    'fruits-du-verger': 'Quel fruit du verger ?',
    vanille: 'Quelle vanille ?',
    chocolat: 'Quelle note chocolatée ?',
    'cafe-caramel': 'Café ou caramel ?',
    'menthe-plantes': 'Quelle plante ou épice ?',
    fruite: 'Quel fruit ?',
  };
  var NOTE_TITLES = frMap(SRC_NOTE_TITLES);

  var SRC_COPY = {
    source: 'Catalogue synthétique de démonstration',
    routing: {
      auto: 'Commande standard : confirmation immédiate au tarif catalogue.',
      review:
        "Volume important : votre commande est transmise à l'équipe commerciale Givaudan, qui confirme prix et planning sous 24 h ouvrées. Rien à ressaisir.",
      sample: "Demande d'échantillon envoyée, sans validation préalable.",
      expert:
        'Votre demande est transmise à un expert Givaudan avec sa synthèse. Rien à répéter.',
      promise: 'Réponse sous 24 h ouvrées',
      reviewPack:
        "Conditionnement à vérifier : votre commande est transmise à l'équipe commerciale Givaudan, qui confirme prix et planning sous 24 h ouvrées. Rien à ressaisir.",
      reviewMoq:
        "Quantité sous le minimum de la fiche : votre commande est transmise à l'équipe commerciale Givaudan, qui confirme sous 24 h ouvrées. Rien à ressaisir.",
    },
    expertFollow: 'Un expert Givaudan suit votre projet',
    accordExpert: 'Accord à affiner avec un expert',
    customExpert: 'un expert confirmera',
    historyNone:
      'Je ne retrouve pas cette commande dans votre historique : décrivez simplement le goût recherché.',
    volumeUnknown: 'Volume à préciser',
    projectTitle: 'Parlez-moi de votre projet',
    eyebrowLast: 'DERNIÈRE QUESTION',
  };
  var COPY = frMap(SRC_COPY);

  // V3: « Je veux un ajustement » became « Je préfère une autre référence » (no formula iteration, brief scope).
  var SRC_FEEDBACK = [
    'Le goût me convient',
    'Bonne tenue dans mon produit',
    'Trop sucré',
    'Pas assez intense',
    'Note trop artificielle',
    'Je préfère une autre référence',
  ];
  var FEEDBACK_TAGS = SRC_FEEDBACK.map(fr);

  var SRC_GLOSSARY = [
    {
      id: 'arome',
      term: 'Arôme',
      definition:
        "Ingrédient qui donne son goût à un produit. Dans l'alimentaire, on dit « arôme » plutôt que « parfum ».",
    },
    {
      id: 'arome-naturel',
      term: 'Arôme naturel',
      definition:
        "Arôme obtenu uniquement à partir de matières premières naturelles (fruits, plantes, épices). Il permet d'écrire « arôme naturel » sur l'étiquette.",
    },
    {
      id: 'poudre-a-melanger',
      term: 'Poudre à mélanger',
      definition:
        'Arôme sous forme de poudre, à mélanger à sec avec vos autres ingrédients. Pour les produits vendus en sachet, en stick ou à préparer au shaker.',
    },
    {
      id: 'pret-a-boire',
      term: 'Prêt à boire',
      definition:
        "Boisson vendue déjà liquide, en bouteille ou en canette. L'arôme utilisé est liquide et se dissout dans la boisson.",
    },
    {
      id: 'conditionnement',
      term: 'Conditionnement',
      definition:
        "Taille du contenant dans lequel l'arôme est livré : 1 kg, 5 kg, 25 kg. On commande par contenants entiers.",
    },
    {
      id: 'dosage',
      term: 'Dosage',
      definition:
        "Quantité d'arôme à mettre dans votre produit, en pourcentage du poids. À 1 %, il faut 10 g d'arôme pour 1 kg de produit.",
    },
    {
      id: 'mention-etiquette',
      term: "Mention d'étiquette",
      definition:
        "Ce que vous pouvez écrire dans la liste d'ingrédients de votre produit, par exemple « arôme naturel de fraise ».",
    },
    {
      id: 'tarif-catalogue',
      term: 'Tarif catalogue',
      definition:
        'Prix au kilo, hors taxes, indiqué sur la fiche. Dans cette démonstration, les prix sont fictifs.',
    },
    {
      id: 'delai',
      term: 'Délai',
      definition:
        'Nombre de jours ouvrés entre la confirmation de votre commande et la livraison estimée.',
    },
    {
      id: 'minimum-de-commande',
      term: 'Minimum de commande',
      definition:
        "Plus petite quantité que l'on peut commander pour une référence.",
    },
    {
      id: 'echantillon',
      term: 'Échantillon',
      definition:
        "Petite quantité préparée par le laboratoire pour tester l'arôme dans votre propre recette avant de commander.",
    },
    {
      id: 'note-des-proteines',
      term: 'Note des protéines',
      definition:
        'Arrière-goût laissé par les protéines dans une boisson. Certains arômes sont formulés pour le couvrir.',
    },
    {
      id: 'allergenes',
      term: 'Allergènes',
      definition:
        "Ingrédients à déclarer obligatoirement (lait, fruits à coque, soja). La fiche indique ceux que contient l'arôme.",
    },
  ];
  var GLOSSARY = SRC_GLOSSARY.map(function (g) {
    return { id: g.id, term: fr(g.term), definition: fr(g.definition) };
  });

  /* ====================================================================== *
   * 1b. Flavour notes, colours, icons, pairings (V3)
   * ====================================================================== */

  var INK_DARK = '#0B1215',
    INK_LIGHT = '#FFFFFF';
  function hexRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    return [0, 2, 4].map(function (i) {
      return parseInt(m[1].slice(i, i + 2), 16);
    });
  }
  function relLum(hex) {
    var c = hexRgb(hex);
    if (!c) return 0;
    var l = c.map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  /** WCAG 2.x contrast ratio between two hex colours (1 … 21). */
  function contrastRatio(a, b) {
    var x = relLum(a),
      y = relLum(b);
    return (
      Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) /
      100
    );
  }
  /** Text colour to print on `hex`: the ink with the higher WCAG ratio ('#0B1215' or '#FFFFFF'). */
  function contrastInk(hex) {
    if (!hexRgb(hex)) return INK_DARK;
    return contrastRatio(hex, INK_DARK) >= contrastRatio(hex, INK_LIGHT)
      ? INK_DARK
      : INK_LIGHT;
  }

  /**
   * 41 notes. Colours are appetising, never neon, perceptually distinct inside a family (CIEDE2000 ≥ 8) and every
   * one reaches ≥ 4.5:1 with its ink. `icon` = note id (drawn by NotaIcons); `iconFallback` = a §B1 icon id for the
   * seven extra notes. `x` = extraction aliases (a word of the text that means this note); `s` = search-only aliases.
   */
  var NOTE_DATA = [
    // fruits rouges
    {
      id: 'fraise',
      label: 'Fraise',
      family: 'fruits-rouges',
      color: '#D8394F',
      phrase: 'la fraise',
      rank: 1,
      x: 'fraise|fraises|fraise des bois|fraize|fraisse|strawberry',
    },
    {
      id: 'framboise',
      label: 'Framboise',
      family: 'fruits-rouges',
      color: '#C93974',
      phrase: 'la framboise',
      rank: 3,
      x: 'framboise|framboises|raspberry',
    },
    {
      id: 'cassis',
      label: 'Cassis',
      family: 'fruits-rouges',
      color: '#5C2350',
      phrase: 'le cassis',
      rank: 19,
      x: 'cassis|blackcurrant',
    },
    {
      id: 'cerise',
      label: 'Cerise',
      family: 'fruits-rouges',
      color: '#720628',
      phrase: 'la cerise',
      rank: 18,
      x: 'cerise|cerises|griotte|griottes|cerize|cherry|amarena',
    },
    {
      id: 'groseille',
      label: 'Groseille',
      family: 'fruits-rouges',
      color: '#EE6B6E',
      phrase: 'la groseille',
      rank: 34,
      x: 'groseille|groseilles',
    },
    {
      id: 'mure',
      label: 'Mûre',
      family: 'fruits-rouges',
      color: '#33233D',
      phrase: 'la mûre',
      rank: 35,
      x: 'mûre|mûres|blackberry',
    },
    {
      id: 'myrtille',
      label: 'Myrtille',
      family: 'fruits-rouges',
      color: '#3F4B8A',
      phrase: 'la myrtille',
      rank: 29,
      x: 'myrtille|myrtilles|blueberry|bleuet',
      fallback: 'cassis',
    },
    {
      id: 'rhubarbe',
      label: 'Rhubarbe',
      family: 'fruits-rouges',
      color: '#E8909F',
      phrase: 'la rhubarbe',
      rank: 33,
      x: 'rhubarbe',
    },
    {
      id: 'fruits-rouges-melange',
      label: 'Mélange fruits rouges',
      family: 'fruits-rouges',
      color: '#A62749',
      phrase: 'les fruits rouges',
      rank: 7,
      x: 'mélange fruits rouges|mélange de fruits rouges|mix fruits rouges|fruits rouges mélangés|cocktail de fruits rouges',
      s: 'fruits rouges|fruits des bois|baies',
    },
    // agrumes
    {
      id: 'citron',
      label: 'Citron',
      family: 'agrumes',
      color: '#F8E672',
      phrase: 'le citron',
      rank: 4,
      x: 'citron|citrons|citron jaune|citronné|lemon|citon|citrron|zeste de citron',
      s: 'citron de sicile',
    },
    {
      id: 'citron-vert',
      label: 'Citron vert',
      family: 'agrumes',
      color: '#74AF41',
      phrase: 'le citron vert',
      rank: 14,
      x: 'citron vert|citrons verts|lime|limette',
    },
    {
      id: 'orange',
      label: 'Orange',
      family: 'agrumes',
      color: '#E8722B',
      phrase: "l'orange",
      rank: 8,
      x: 'orange|oranges|mandarine|clémentine',
    },
    {
      id: 'pamplemousse',
      label: 'Pamplemousse',
      family: 'agrumes',
      color: '#F08A78',
      phrase: 'le pamplemousse',
      rank: 27,
      x: 'pamplemousse|pamplemousse rose|pomelo|grapefruit',
    },
    {
      id: 'yuzu',
      label: 'Yuzu',
      family: 'agrumes',
      color: '#CDBE3A',
      phrase: 'le yuzu',
      rank: 24,
      x: 'yuzu',
    },
    {
      id: 'orange-sanguine',
      label: 'Orange sanguine',
      family: 'agrumes',
      color: '#B8352F',
      phrase: "l'orange sanguine",
      rank: 42,
      x: 'orange sanguine|oranges sanguines|sanguine|tarocco',
      fallback: 'orange',
    },
    {
      id: 'bergamote',
      label: 'Bergamote',
      family: 'agrumes',
      color: '#C3CC6B',
      phrase: 'la bergamote',
      rank: 43,
      x: 'bergamote|bergamotes',
      fallback: 'citron',
    },
    // fruits tropicaux
    {
      id: 'mangue',
      label: 'Mangue',
      family: 'fruits-tropicaux',
      color: '#F8A43E',
      phrase: 'la mangue',
      rank: 6,
      x: 'mangue|mangues|mango',
    },
    {
      id: 'passion',
      label: 'Fruit de la passion',
      family: 'fruits-tropicaux',
      color: '#7B3E70',
      phrase: 'le fruit de la passion',
      rank: 13,
      x: 'fruit de la passion|fruits de la passion|passion|maracuja',
    },
    {
      id: 'ananas',
      label: 'Ananas',
      family: 'fruits-tropicaux',
      color: '#F4CD62',
      phrase: "l'ananas",
      rank: 17,
      x: 'ananas|pineapple',
    },
    {
      id: 'coco',
      label: 'Noix de coco',
      family: 'fruits-tropicaux',
      color: '#F2ECE2',
      phrase: 'la noix de coco',
      rank: 16,
      x: 'noix de coco|lait de coco|coco',
    },
    {
      id: 'litchi',
      label: 'Litchi',
      family: 'fruits-tropicaux',
      color: '#F4CBD3',
      phrase: 'le litchi',
      rank: 30,
      x: 'litchi|litchis|lychee',
      fallback: 'peche',
    },
    {
      id: 'tamarin',
      label: 'Tamarin',
      family: 'fruits-tropicaux',
      color: '#7A4A2E',
      phrase: 'le tamarin',
      rank: 45,
      x: 'tamarin|tamarins|tamarind|tamarindo',
      fallback: 'cacao',
    },
    // fruits du verger
    {
      id: 'peche',
      label: 'Pêche',
      family: 'fruits-du-verger',
      color: '#FCC19C',
      phrase: 'la pêche',
      rank: 9,
      x: 'pêche|pêches|pêche blanche|pêche jaune|nectarine|peach',
    },
    {
      id: 'abricot',
      label: 'Abricot',
      family: 'fruits-du-verger',
      color: '#EE9A5C',
      phrase: "l'abricot",
      rank: 22,
      x: 'abricot|abricots',
    },
    {
      id: 'pomme',
      label: 'Pomme',
      family: 'fruits-du-verger',
      color: '#BBDE79',
      phrase: 'la pomme',
      rank: 15,
      x: 'pomme|pommes|pomme verte|pome|apple',
    },
    {
      id: 'poire',
      label: 'Poire',
      family: 'fruits-du-verger',
      color: '#D6CB7A',
      phrase: 'la poire',
      rank: 23,
      x: 'poire|poires|poire williams',
    },
    // vanille, chocolat, café et caramel
    {
      id: 'vanille',
      label: 'Vanille',
      family: 'vanille',
      color: '#E5D09B',
      phrase: 'la vanille',
      rank: 2,
      x: 'vanille|vanille bourbon|vanilla|vanile|gousse de vanille|vanille de madagascar',
    },
    {
      id: 'chocolat',
      label: 'Chocolat',
      family: 'chocolat',
      color: '#734534',
      phrase: 'le chocolat',
      rank: 5,
      x: 'chocolat|chocolat noir|chocolat au lait|choco|chocolate',
    },
    {
      id: 'cacao',
      label: 'Cacao',
      family: 'chocolat',
      color: '#43291F',
      phrase: 'le cacao',
      rank: 26,
      x: 'cacao|cocoa',
    },
    {
      id: 'noisette',
      label: 'Noisette',
      family: 'chocolat',
      color: '#A97A52',
      phrase: 'la noisette',
      rank: 25,
      x: 'noisette|noisettes|praliné|hazelnut',
    },
    {
      id: 'cafe',
      label: 'Café',
      family: 'cafe-caramel',
      color: '#2F2420',
      phrase: 'le café',
      rank: 10,
      x: 'café|café au lait|café latte|latte|cappuccino|moka|mocha|expresso|espresso|caffé|coffee',
    },
    {
      id: 'caramel',
      label: 'Caramel',
      family: 'cafe-caramel',
      color: '#C98A3E',
      phrase: 'le caramel',
      rank: 11,
      x: 'caramel|caramel beurre salé|caramélisé|toffee',
    },
    // plantes, fleurs, épices
    {
      id: 'menthe',
      label: 'Menthe',
      family: 'menthe-plantes',
      color: '#4FBF98',
      phrase: 'la menthe',
      rank: 12,
      x: 'menthe|menthe poivrée|menthe verte|mentholé|mint',
    },
    {
      id: 'basilic',
      label: 'Basilic',
      family: 'menthe-plantes',
      color: '#3D7A47',
      phrase: 'le basilic',
      rank: 28,
      x: 'basilic',
    },
    {
      id: 'gingembre',
      label: 'Gingembre',
      family: 'menthe-plantes',
      color: '#CFA868',
      phrase: 'le gingembre',
      rank: 21,
      x: 'gingembre|ginger',
    },
    {
      id: 'rose',
      label: 'Rose',
      family: 'menthe-plantes',
      color: '#D97FA5',
      phrase: 'la rose',
      rank: 31,
      x: 'rose|roses|eau de rose|pétale de rose|pétales de rose',
    },
    {
      id: 'the-vert',
      label: 'Thé vert',
      family: 'menthe-plantes',
      color: '#7DA257',
      phrase: 'le thé vert',
      rank: 20,
      x: 'thé vert|matcha',
      s: 'green tea|sencha',
    },
    {
      id: 'cannelle',
      label: 'Cannelle',
      family: 'menthe-plantes',
      color: '#8C482B',
      phrase: 'la cannelle',
      rank: 32,
      x: 'cannelle',
    },
    {
      id: 'violette',
      label: 'Violette',
      family: 'menthe-plantes',
      color: '#7A5CA6',
      phrase: 'la violette',
      rank: 39,
      x: 'violette|violettes',
    },
    {
      id: 'hibiscus',
      label: 'Hibiscus',
      family: 'menthe-plantes',
      color: '#94205A',
      phrase: "l'hibiscus",
      rank: 36,
      x: 'hibiscus|bissap',
      fallback: 'rose',
    },
    {
      id: 'verveine',
      label: 'Verveine',
      family: 'menthe-plantes',
      color: '#A9C77C',
      phrase: 'la verveine',
      rank: 37,
      x: 'verveine',
      fallback: 'menthe',
    },
    {
      id: 'sureau',
      label: 'Fleur de sureau',
      family: 'menthe-plantes',
      color: '#ECE6B8',
      phrase: 'la fleur de sureau',
      rank: 38,
      x: 'fleur de sureau|sureau',
      fallback: 'violette',
    },
    {
      id: 'cardamome',
      label: 'Cardamome',
      family: 'menthe-plantes',
      color: '#A3A47C',
      phrase: 'la cardamome',
      rank: 40,
      x: 'cardamome',
      fallback: 'cannelle',
    },
    {
      id: 'piment-doux',
      label: 'Piment doux',
      family: 'menthe-plantes',
      color: '#C9452F',
      phrase: 'le piment doux',
      rank: 41,
      x: 'piment doux|piment|paprika',
      fallback: 'gingembre',
    },
    {
      id: 'concombre',
      label: 'Concombre',
      family: 'menthe-plantes',
      color: '#9DD3B0',
      phrase: 'le concombre',
      rank: 44,
      x: 'concombre|concombres',
      fallback: 'menthe',
    },
  ];

  var TYPO_ALIASES = dict({
    fraize: 1,
    fraisse: 1,
    cerize: 1,
    citon: 1,
    citrron: 1,
    vanile: 1,
    pome: 1,
  });
  /** Localized forms of a note: l = label, p = phrase in a sentence (« la fraise » · « strawberry » · « Erdbeere » · « la fresa » · « la fragola »),
   *  d = German dative after « zu » (« grünem Tee »), a = Italian « a » + article (« alla fragola »). */
  function noteForm(id, form) {
    var v = FLAT['notes.' + id + '.' + form];
    if (v == null && form !== 'l')
      v = form === 'd' || form === 'a' ? null : FLAT['notes.' + id + '.l'];
    if (v == null && form === 'd') v = FLAT['notes.' + id + '.p'];
    if (v == null && form === 'a') v = 'a ' + FLAT['notes.' + id + '.p'];
    return v == null ? id : ty(v);
  }
  var NOTES = NOTE_DATA.map(function (n) {
    var x = n.x.split('|'),
      s = n.s ? n.s.split('|') : [];
    var o = { id: n.id };
    getters(o, {
      label: function () {
        return noteForm(n.id, 'l');
      },
    });
    o.family = n.family;
    getters(o, {
      familyLabel: function () {
        return LABELS.family[n.family];
      },
    });
    o.color = n.color;
    o.ink = contrastInk(n.color);
    o.icon = n.id;
    o.iconFallback = n.fallback || n.id;
    o.aliases = x.concat(s).filter(function (a) {
      return fold(a) !== fold(n.label) && !TYPO_ALIASES[fold(a)];
    });
    getters(o, {
      phrase: function () {
        return noteForm(n.id, 'p');
      },
    });
    o.rank = n.rank;
    return o;
  });
  var NOTE_BY_ID = dict();
  NOTES.forEach(function (n) {
    NOTE_BY_ID[n.id] = n;
  });
  function noteOf(id) {
    return (typeof id === 'string' && NOTE_BY_ID[id]) || null;
  }
  function lowerFirst(s) {
    return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  }
  /** Folded alias → note id, used to read a note out of a recognised word of the text ("fraise des bois" → fraise). */
  var NOTE_BY_ALIAS = dict();
  NOTE_DATA.forEach(function (n) {
    n.x
      .split('|')
      .concat([n.label])
      .forEach(function (a) {
        NOTE_BY_ALIAS[
          tokenize(a)
            .tokens.map(function (t) {
              return t.raw;
            })
            .join(' ')
        ] = n.id;
      });
  });
  function noteFromPhrase(phrase) {
    var key = tokenize(String(phrase || ''))
      .tokens.map(function (t) {
        return t.raw;
      })
      .join(' ');
    if (LP && LP !== LP_FR && LP.NOTE_BY_ALIAS[key])
      return LP.NOTE_BY_ALIAS[key];
    if (NOTE_BY_ALIAS[key]) return NOTE_BY_ALIAS[key];
    if (LP) {
      // a note word of another language (state sources typed in English, read after a switch)
      var other = null;
      LANGS.some(function (l) {
        var pk = PACKS[l];
        if (pk && pk !== LP_FR && pk.NOTE_BY_ALIAS[key]) {
          other = pk.NOTE_BY_ALIAS[key];
          return true;
        }
        return false;
      });
      if (other) return other;
    }
    var stemmed = tokenize(String(phrase || ''))
      .tokens.map(function (t) {
        return t.stem;
      })
      .join(' ');
    var found = null;
    Object.keys(NOTE_BY_ALIAS).some(function (k) {
      if (
        tokenize(k)
          .tokens.map(function (t) {
            return t.stem;
          })
          .join(' ') === stemmed
      ) {
        found = NOTE_BY_ALIAS[k];
        return true;
      }
      return false;
    });
    return found;
  }

  var FAMILY_COLORS = {
    'fruits-rouges': '#B0304C',
    agrumes: '#EDC43F',
    vanille: '#E6CF95',
    chocolat: '#5E3828',
    'fruits-tropicaux': '#F29B38',
    'fruits-du-verger': '#9FC65C',
    'cafe-caramel': '#B5793A',
    'menthe-plantes': '#4E9E78',
  };
  var FAMILY_META = {};
  FAMILIES.forEach(function (f) {
    var notes = NOTES.filter(function (n) {
      return n.family === f;
    });
    var blend =
      notes.filter(function (n) {
        return /-melange$/.test(n.id);
      })[0] || null;
    var ordered = blend
      ? [blend].concat(
          notes.filter(function (n) {
            return n !== blend;
          }),
        )
      : notes;
    FAMILY_META[f] = getters(
      { id: f },
      {
        label: function () {
          return LABELS.family[f];
        },
      },
    );
    FAMILY_META[f].color = FAMILY_COLORS[f];
    FAMILY_META[f].ink = contrastInk(FAMILY_COLORS[f]);
    FAMILY_META[f].icon = f;
    FAMILY_META[f].notes = ordered.map(function (n) {
      return n.id;
    });
    FAMILY_META[f].blend = blend ? blend.id : null;
  });

  /** Display groups (art review): the line under a flavour card. The 8 recommendation families are unchanged. */
  var GROUPS_ORDER = [
    'fruits-rouges',
    'agrumes',
    'exotiques',
    'verger',
    'gourmands',
    'herbes',
    'epices',
    'fleurs',
  ];
  var GROUP_COLORS = {
    'fruits-rouges': '#B0304C',
    agrumes: '#EDC43F',
    exotiques: '#F29B38',
    verger: '#9FC65C',
    gourmands: '#B5793A',
    herbes: '#4E9E78',
    epices: '#B8643A',
    fleurs: '#C46A93',
  };
  var FAMILY_GROUP = {
    'fruits-rouges': 'fruits-rouges',
    agrumes: 'agrumes',
    'fruits-tropicaux': 'exotiques',
    'fruits-du-verger': 'verger',
    vanille: 'gourmands',
    chocolat: 'gourmands',
    'cafe-caramel': 'gourmands',
  };
  var NOTE_GROUP = {
    menthe: 'herbes',
    basilic: 'herbes',
    'the-vert': 'herbes',
    verveine: 'herbes',
    concombre: 'herbes',
    gingembre: 'epices',
    cannelle: 'epices',
    cardamome: 'epices',
    'piment-doux': 'epices',
    rose: 'fleurs',
    violette: 'fleurs',
    hibiscus: 'fleurs',
    sureau: 'fleurs',
  };
  function groupOf(noteId) {
    var n = NOTE_BY_ID[noteId];
    return (
      NOTE_GROUP[noteId] || (n ? FAMILY_GROUP[n.family] : null) || 'herbes'
    );
  }
  var GROUP_META = {};
  GROUPS_ORDER.forEach(function (g) {
    GROUP_META[g] = getters(
      { id: g },
      {
        label: function () {
          return LABELS.group[g];
        },
      },
    );
    GROUP_META[g].color = GROUP_COLORS[g];
    GROUP_META[g].ink = contrastInk(GROUP_COLORS[g]);
    GROUP_META[g].notes = NOTES.filter(function (n) {
      return groupOf(n.id) === g;
    }).map(function (n) {
      return n.id;
    });
  });
  NOTES.forEach(function (n) {
    Object.defineProperty(n, 'group', {
      value: groupOf(n.id),
      enumerable: true,
    });
    Object.defineProperty(n, 'groupLabel', {
      get: function () {
        return LABELS.group[groupOf(n.id)];
      },
      enumerable: true,
    });
  });

  var PRODUCT_META = {},
    TARGET_META = {},
    FORMAT_META = {};
  var SRC_NEEDS = { product: {}, target: {} };
  [
    [
      'boisson-proteinee',
      'shaker',
      'Masquer le goût des protéines, tenir au shaker',
    ],
    [
      'eau-aromatisee',
      'bouteille',
      "Un fruit net et léger, sans alourdir l'eau",
    ],
    ['soda', 'canette', 'Un goût franc qui tient avec les bulles'],
    [
      'boisson-energisante',
      'eclair',
      "Couvrir l'amertume de la caféine, rester vif",
    ],
    [
      'produit-laitier',
      'verre-de-lait',
      'Rond et crémeux, stable avec le lait',
    ],
    [
      'boisson-vegetale',
      'brique',
      'Couvrir la note de céréale ou de légumineuse',
    ],
    ['the-infusion', 'tasse', 'Rester délicat et respecter le thé'],
  ].forEach(function (p) {
    SRC_NEEDS.product[p[0]] = p[2];
    PRODUCT_META[p[0]] = getters(
      { id: p[0] },
      {
        label: function () {
          return LABELS.product[p[0]];
        },
      },
    );
    PRODUCT_META[p[0]].icon = p[1];
    getters(PRODUCT_META[p[0]], {
      need: function () {
        return T('needs.product.' + p[0]);
      },
    });
  });
  [
    ['sportifs', "Des goûts nets et frais, pendant et après l'effort"],
    ['famille', 'Doux et rassurant, sans allergène'],
    ['grand-public', 'Facile à aimer, pour le plus grand nombre'],
    ['premium', 'Subtil et authentique, mention naturelle'],
  ].forEach(function (t) {
    SRC_NEEDS.target[t[0]] = t[1];
    TARGET_META[t[0]] = getters(
      { id: t[0] },
      {
        label: function () {
          return LABELS.target[t[0]];
        },
      },
    );
    TARGET_META[t[0]].icon = t[0];
    getters(TARGET_META[t[0]], {
      need: function () {
        return T('needs.target.' + t[0]);
      },
    });
  });
  [
    ['poudre', 'sachet'],
    ['pret-a-boire', 'bouteille'],
  ].forEach(function (f) {
    FORMAT_META[f[0]] = getters(
      { id: f[0] },
      {
        label: function () {
          return LABELS.format[f[0]];
        },
        sub: function () {
          return LABELS.sub.format[f[0]];
        },
      },
    );
    FORMAT_META[f[0]].icon = f[1];
  });

  /** Curated beverage pairings: [note, kind, why ≤ 60 chars]. Kinds: classique · fraicheur · gourmand · tendance. */
  var PAIRING_DATA = {
    fraise: [
      ['rhubarbe', 'classique', 'Le duo de saison, acidulé et fruité'],
      ['vanille', 'gourmand', 'Rond et crémeux, esprit milk-shake'],
      [
        'citron-vert',
        'fraicheur',
        'Le zeste réveille le fruit et allège le sucre',
      ],
      ['basilic', 'tendance', 'Une note verte et poivrée, très cocktail'],
      ['rose', 'tendance', 'Floral et délicat, pour une gamme premium'],
    ],
    framboise: [
      ['rose', 'classique', 'Le duo des grands pâtissiers'],
      ['citron', 'fraicheur', "L'acidité du citron prolonge le fruit"],
      ['chocolat', 'gourmand', 'Fruité et intense, un classique du dessert'],
      ['litchi', 'tendance', 'Floral et juteux, très pâtissier'],
      ['menthe', 'fraicheur', 'Vif et désaltérant, idéal en eau aromatisée'],
    ],
    cassis: [
      ['violette', 'classique', 'Floral et profond, un duo de confiseur'],
      ['mure', 'classique', 'Deux baies sombres, plus de profondeur'],
      ['pomme', 'fraicheur', 'La pomme allonge et rafraîchit le cassis'],
      ['vanille', 'gourmand', 'Arrondit le côté vif du cassis'],
      ['gingembre', 'tendance', 'Le piquant du gingembre relève le fruit'],
    ],
    cerise: [
      ['vanille', 'classique', 'Le grand classique des sodas'],
      ['chocolat', 'gourmand', 'Riche et fruité, esprit forêt-noire'],
      ['citron-vert', 'fraicheur', 'Le citron vert éclaire la cerise'],
      ['cannelle', 'tendance', "Chaleureux et épicé, esprit d'hiver"],
    ],
    groseille: [
      ['framboise', 'classique', 'Deux fruits acidulés qui se répondent'],
      ['menthe', 'fraicheur', 'Vif et très désaltérant'],
      ['vanille', 'gourmand', "Adoucit l'acidité marquée de la groseille"],
      ['rose', 'tendance', 'Floral et acidulé, très délicat'],
    ],
    mure: [
      ['pomme', 'classique', 'Le duo du crumble, en boisson'],
      ['cassis', 'classique', 'Deux baies sombres, plus de profondeur'],
      ['citron', 'fraicheur', 'Le citron souligne le fruit'],
      ['vanille', 'gourmand', 'Rond et réconfortant'],
      ['violette', 'tendance', 'Floral et sombre, très original'],
    ],
    myrtille: [
      ['framboise', 'classique', 'Le mélange de baies le plus aimé'],
      ['citron', 'fraicheur', 'Le citron réveille la myrtille'],
      ['vanille', 'gourmand', 'Rond et doux, esprit pâtisserie'],
      ['violette', 'tendance', 'Floral et bleuté, très original'],
    ],
    rhubarbe: [
      ['fraise', 'classique', 'Le duo de saison, acidulé et fruité'],
      ['pomme', 'fraicheur', 'Croquant et acidulé, très désaltérant'],
      ['vanille', 'gourmand', "Arrondit l'acidité, esprit crumble"],
      ['gingembre', 'tendance', 'Vif et piquant, esprit craft'],
      ['rose', 'tendance', 'Floral et acidulé, très raffiné'],
    ],
    'fruits-rouges-melange': [
      ['vanille', 'gourmand', 'Rond et crémeux, idéal en boisson lactée'],
      ['citron-vert', 'fraicheur', 'Plus vif, moins sucré en bouche'],
      ['menthe', 'fraicheur', 'Un coup de frais sur les fruits rouges'],
      ['chocolat', 'gourmand', 'Fruité et intense, esprit dessert'],
      ['basilic', 'tendance', 'Une touche verte, plus adulte'],
    ],
    citron: [
      ['gingembre', 'classique', 'Piquant et zesté, très désaltérant'],
      ['menthe', 'fraicheur', 'Le duo le plus rafraîchissant'],
      ['the-vert', 'classique', 'Le thé glacé au citron, en plus fin'],
      ['vanille', 'gourmand', 'Doux et zesté, esprit tarte au citron'],
      ['basilic', 'tendance', 'Herbacé et zesté, esprit limonade de chef'],
    ],
    'citron-vert': [
      ['menthe', 'classique', 'Net et frais, esprit mojito'],
      ['gingembre', 'fraicheur', 'Vif et piquant, très tonique'],
      ['coco', 'gourmand', 'Doux et exotique, esprit des îles'],
      ['fraise', 'fraicheur', 'Fruité et acidulé, très désaltérant'],
      ['piment-doux', 'tendance', 'Une chaleur douce, très tendance'],
    ],
    orange: [
      ['cannelle', 'classique', "Chaleureux et épicé, un classique d'hiver"],
      ['chocolat', 'gourmand', "L'esprit de l'orangette, en boisson"],
      ['vanille', 'gourmand', 'Rond et doux, esprit crème glacée'],
      ['gingembre', 'fraicheur', 'Tonique et ensoleillé'],
      ['cardamome', 'tendance', 'Épicé et parfumé, très raffiné'],
    ],
    pamplemousse: [
      ['orange', 'classique', "Un mélange d'agrumes équilibré"],
      ['rose', 'tendance', 'Floral et amer, très chic'],
      ['basilic', 'tendance', 'Herbacé et amer, esprit tonic'],
      ['gingembre', 'fraicheur', 'Piquant et zesté, très tonique'],
    ],
    yuzu: [
      ['the-vert', 'classique', 'Le duo japonais, fin et frais'],
      ['gingembre', 'fraicheur', 'Vif, zesté, très tonique'],
      ['peche', 'gourmand', 'Rond et zesté, idéal en thé glacé'],
      ['framboise', 'tendance', 'Acidulé et fruité, très moderne'],
      ['menthe', 'fraicheur', 'Zesté et mentholé, très désaltérant'],
    ],
    mangue: [
      ['passion', 'classique', 'Le duo tropical par excellence'],
      ['citron-vert', 'fraicheur', 'Le citron vert allège la mangue'],
      ['coco', 'gourmand', 'Crémeux et exotique, esprit smoothie'],
      ['piment-doux', 'tendance', 'Une chaleur douce qui réveille le fruit'],
      ['gingembre', 'fraicheur', 'Piquant et ensoleillé'],
    ],
    passion: [
      ['mangue', 'classique', 'Le duo tropical par excellence'],
      ['vanille', 'gourmand', 'Rond et parfumé, très gourmand'],
      ['citron-vert', 'fraicheur', 'Encore plus vif et désaltérant'],
      ['coco', 'gourmand', 'Doux et exotique, esprit des îles'],
      ['framboise', 'tendance', 'Acidulé et fruité, très vif'],
    ],
    ananas: [
      ['coco', 'classique', 'Le cocktail des îles, sans alcool'],
      ['gingembre', 'fraicheur', 'Piquant et juteux, très tonique'],
      ['menthe', 'fraicheur', 'Juteux et rafraîchissant'],
      ['vanille', 'gourmand', 'Rond et doux, esprit ananas rôti'],
      ['piment-doux', 'tendance', 'Sucré et épicé, très tendance'],
    ],
    coco: [
      ['ananas', 'classique', 'Le cocktail des îles, sans alcool'],
      ['citron-vert', 'fraicheur', 'Le citron vert allège la noix de coco'],
      ['mangue', 'gourmand', 'Crémeux et exotique'],
      ['chocolat', 'gourmand', 'Gourmand et régressif, esprit confiserie'],
      ['cafe', 'tendance', 'Doux et torréfié, esprit coffee-shop'],
    ],
    litchi: [
      ['rose', 'classique', 'Le duo floral des grands pâtissiers'],
      ['framboise', 'tendance', 'Floral et fruité, très pâtissier'],
      ['citron-vert', 'fraicheur', 'Le citron vert éclaire le litchi'],
      ['the-vert', 'fraicheur', 'Fin et parfumé, idéal en thé glacé'],
    ],
    peche: [
      ['the-vert', 'classique', 'Le thé glacé à la pêche, en plus fin'],
      ['abricot', 'classique', 'Deux fruits du verger, ronds et veloutés'],
      ['vanille', 'gourmand', 'Rond et doux, esprit pêche Melba'],
      ['verveine', 'fraicheur', 'Herbacé et doux, très apaisant'],
      ['basilic', 'tendance', 'Doux et herbacé, très estival'],
    ],
    abricot: [
      ['peche', 'classique', 'Deux fruits du verger, ronds et veloutés'],
      ['vanille', 'gourmand', 'Rond et velouté, esprit tarte'],
      ['gingembre', 'fraicheur', 'Le gingembre réveille le fruit'],
      ['cardamome', 'tendance', 'Épicé et fruité, très raffiné'],
    ],
    pomme: [
      ['cannelle', 'classique', 'Le duo de la tarte aux pommes'],
      ['caramel', 'gourmand', "Acidulé et fondant, esprit pomme d'amour"],
      ['gingembre', 'fraicheur', 'Vif et tonique, très désaltérant'],
      ['poire', 'classique', 'Deux fruits du verger, doux et juteux'],
      ['sureau', 'tendance', 'Floral et léger, très nordique'],
    ],
    poire: [
      ['vanille', 'gourmand', 'Doux et crémeux, très réconfortant'],
      ['chocolat', 'gourmand', 'Le duo de la poire Belle-Hélène'],
      ['cannelle', 'classique', "Chaleureux, un classique d'hiver"],
      ['gingembre', 'fraicheur', 'Juteux et piquant, très tonique'],
      ['sureau', 'tendance', 'Floral et délicat, très frais'],
    ],
    vanille: [
      ['caramel', 'gourmand', 'Doux et rond, esprit crème brûlée'],
      ['cafe', 'classique', 'Le latte vanille des coffee-shops'],
      ['fraise', 'classique', 'Le duo du milk-shake'],
      ['noisette', 'gourmand', 'Pâtissier et réconfortant'],
      ['coco', 'tendance', 'Doux et exotique, très tendance'],
    ],
    chocolat: [
      ['noisette', 'classique', 'Le praliné, en boisson'],
      ['menthe', 'fraicheur', 'Frais et intense, un grand classique'],
      ['orange', 'gourmand', "L'esprit de l'orangette, en boisson"],
      ['caramel', 'gourmand', 'Rond et fondant, très régressif'],
      ['piment-doux', 'tendance', 'Chaleureux et épicé, esprit maya'],
    ],
    cacao: [
      ['cafe', 'classique', 'Le moka, intense et torréfié'],
      ['vanille', 'gourmand', "Adoucit l'amertume du cacao"],
      ['noisette', 'gourmand', 'Rond et torréfié, très gourmand'],
      ['cannelle', 'tendance', 'Chaleureux et épicé, esprit mexicain'],
      ['menthe', 'fraicheur', 'Frais et intense, très net'],
    ],
    noisette: [
      ['chocolat', 'classique', 'Le praliné, en boisson'],
      ['cafe', 'classique', 'Le café noisette, rond et torréfié'],
      ['caramel', 'gourmand', 'Croquant et fondant, très gourmand'],
      ['vanille', 'gourmand', 'Pâtissier et réconfortant'],
      ['poire', 'tendance', 'Fruité et torréfié, très délicat'],
    ],
    cafe: [
      ['caramel', 'gourmand', 'Rond et doux, esprit macchiato'],
      ['noisette', 'classique', 'Rond et torréfié, un incontournable'],
      ['vanille', 'gourmand', 'Plus doux, moins amer'],
      ['cardamome', 'tendance', 'Le café à la cardamome, très parfumé'],
      ['chocolat', 'classique', 'Le moka, intense et rond'],
    ],
    caramel: [
      ['vanille', 'classique', 'Doux et rond, un incontournable'],
      ['cafe', 'gourmand', 'Rond et torréfié, esprit macchiato'],
      ['noisette', 'gourmand', 'Croquant et fondant, très gourmand'],
      ['pomme', 'fraicheur', 'La pomme apporte une pointe acidulée'],
      ['cannelle', 'tendance', "Chaleureux et épicé, esprit pain d'épices"],
    ],
    menthe: [
      ['the-vert', 'classique', 'Le thé à la menthe, désaltérant'],
      ['citron-vert', 'fraicheur', 'Net et frais, esprit mojito'],
      ['chocolat', 'gourmand', 'Frais et intense, un grand classique'],
      ['framboise', 'tendance', 'Fruité et rafraîchissant'],
      ['gingembre', 'fraicheur', 'Double fraîcheur, très tonique'],
    ],
    basilic: [
      ['fraise', 'tendance', 'Une note verte et poivrée sur le fruit'],
      ['citron', 'fraicheur', 'Herbacé et zesté, très désaltérant'],
      ['citron-vert', 'fraicheur', 'Vert et acidulé, esprit cocktail'],
      ['peche', 'tendance', 'Doux et herbacé, très estival'],
      ['framboise', 'tendance', 'Fruité et vert, très cocktail'],
    ],
    gingembre: [
      ['citron', 'classique', 'Le shot tonique, vif et zesté'],
      ['citron-vert', 'fraicheur', 'Vif et piquant, très tonique'],
      ['pomme', 'fraicheur', 'Croquant et piquant, très désaltérant'],
      ['mangue', 'tendance', 'Exotique et piquant'],
      ['cannelle', 'gourmand', "Chaleureux, esprit pain d'épices"],
    ],
    rose: [
      ['framboise', 'classique', 'Le duo des grands pâtissiers'],
      ['litchi', 'classique', 'Floral et juteux, très raffiné'],
      ['fraise', 'tendance', 'Fruité et floral, très délicat'],
      ['vanille', 'gourmand', 'Doux et floral, esprit loukoum'],
      ['pamplemousse', 'fraicheur', 'Floral et amer, très chic'],
    ],
    'the-vert': [
      ['menthe', 'classique', 'Le thé à la menthe, désaltérant'],
      ['citron', 'fraicheur', 'Fin et zesté, le thé glacé idéal'],
      ['peche', 'gourmand', 'Doux et fruité, très facile à aimer'],
      ['yuzu', 'tendance', 'Le duo japonais, fin et zesté'],
      ['gingembre', 'fraicheur', 'Tonique et légèrement piquant'],
    ],
    cannelle: [
      ['pomme', 'classique', 'Le duo de la tarte aux pommes'],
      ['orange', 'classique', "Chaleureux et épicé, un classique d'hiver"],
      ['vanille', 'gourmand', 'Doux et épicé, très réconfortant'],
      ['cafe', 'tendance', 'Le latte épicé des coffee-shops'],
      ['chocolat', 'gourmand', 'Esprit chocolat chaud épicé'],
    ],
    violette: [
      ['cassis', 'classique', 'Floral et profond, un duo de confiseur'],
      ['framboise', 'tendance', 'Floral et fruité, très délicat'],
      ['vanille', 'gourmand', 'Doux et floral, esprit confiserie'],
      ['citron', 'fraicheur', 'Le citron éclaire la note florale'],
    ],
    hibiscus: [
      ['gingembre', 'classique', 'Piquant et acidulé, esprit bissap'],
      ['menthe', 'fraicheur', 'Acidulé et mentholé, très désaltérant'],
      ['citron-vert', 'fraicheur', 'Encore plus vif et tonique'],
      ['framboise', 'tendance', 'Floral et fruité, très gourmand'],
      ['rose', 'tendance', 'Deux fleurs, une boisson très chic'],
    ],
    verveine: [
      ['citron', 'classique', 'Herbacé et zesté, très apaisant'],
      ['menthe', 'fraicheur', 'Double fraîcheur, très légère'],
      ['peche', 'gourmand', 'Doux et fruité, très apaisant'],
      ['framboise', 'tendance', 'Herbacé et fruité, très original'],
    ],
    sureau: [
      ['citron', 'classique', 'Floral et zesté, esprit limonade'],
      ['pomme', 'fraicheur', 'Floral et croquant, très léger'],
      ['poire', 'gourmand', 'Doux et floral, très délicat'],
      ['gingembre', 'tendance', 'Floral et piquant, esprit craft'],
    ],
    cardamome: [
      ['cafe', 'classique', 'Le café à la cardamome, très parfumé'],
      ['vanille', 'gourmand', 'Rond et épicé, très chaleureux'],
      ['orange', 'tendance', 'Épicé et ensoleillé'],
      ['rose', 'tendance', 'Floral et épicé, esprit oriental'],
    ],
    'orange-sanguine': [
      ['bergamote', 'classique', 'Deux agrumes de Sicile, amers et parfumés'],
      ['vanille', 'gourmand', 'Rond et doux, esprit sorbet'],
      ['gingembre', 'fraicheur', 'Vif et tonique, très désaltérant'],
      ['cardamome', 'tendance', 'Épicé et parfumé, très raffiné'],
      ['chocolat', 'gourmand', "L'esprit de l'orangette, en plus vif"],
    ],
    bergamote: [
      [
        'orange-sanguine',
        'classique',
        'Deux agrumes de Sicile, amers et parfumés',
      ],
      ['the-vert', 'classique', 'Le parfum du thé Earl Grey, en plus frais'],
      ['citron', 'fraicheur', 'Zesté et lumineux, très désaltérant'],
      ['rose', 'tendance', 'Floral et zesté, très élégant'],
      ['vanille', 'gourmand', 'Doux et parfumé, très raffiné'],
    ],
    tamarin: [
      ['piment-doux', 'classique', 'Aigre-doux et épicé, esprit mexicain'],
      [
        'citron-vert',
        'fraicheur',
        "Le citron vert réveille l'acidité du fruit",
      ],
      ['mangue', 'gourmand', 'Fruité et acidulé, esprit street-food'],
      ['gingembre', 'tendance', 'Acidulé et piquant, très tonique'],
      ['cannelle', 'gourmand', 'Chaleureux et fruité, esprit chutney'],
    ],
    concombre: [
      ['sureau', 'classique', 'Le duo floral et vert des cordials anglais'],
      ['citron-vert', 'fraicheur', 'Vert et vif, très désaltérant'],
      ['menthe', 'fraicheur', 'Double fraîcheur, esprit spa'],
      ['basilic', 'tendance', 'Herbacé et croquant, esprit jardin'],
      ['yuzu', 'tendance', 'Zesté et vert, très moderne'],
    ],
    'piment-doux': [
      ['mangue', 'tendance', 'Une chaleur douce qui réveille la mangue'],
      ['ananas', 'tendance', 'Sucré et épicé, très tendance'],
      ['chocolat', 'classique', 'Chaleureux et épicé, esprit maya'],
      ['citron-vert', 'fraicheur', 'Vif et légèrement piquant'],
    ],
  };
  var PAIRINGS = dict();
  Object.keys(PAIRING_DATA).forEach(function (base) {
    PAIRINGS[base] = PAIRING_DATA[base].map(function (p) {
      var n = NOTE_BY_ID[p[0]];
      var o = getters(
        { value: n.id },
        {
          label: function () {
            return n.label;
          },
        },
      );
      o.color = n.color;
      o.ink = n.ink;
      o.icon = n.icon;
      o.iconFallback = n.iconFallback;
      o.family = n.family;
      o.kind = p[1];
      return getters(o, {
        kindLabel: function () {
          return LABELS.pairingKind[p[1]];
        },
        why: function () {
          return T('pairs.' + base + '.' + p[0]);
        },
      });
    });
  });
  /** Curated pairings for a base note (4–6), most classic first. Unknown note → []. */
  function pairings(noteId) {
    return (PAIRINGS[noteId] || []).map(clone);
  }

  /* ====================================================================== *
   * 2. Synthetic catalogue (every value shown to the client comes from here)
   * ====================================================================== */

  var PP = 'boisson-proteinee',
    EA = 'eau-aromatisee',
    SO = 'soda',
    EN = 'boisson-energisante',
    PL = 'produit-laitier',
    BV = 'boisson-vegetale',
    TI = 'the-infusion';
  var STD = ['vegan', 'halal', 'casher', 'sans-allergenes'];

  /**
   * One format per reference: a flavour is either a powder (dry mixes) or a liquid (ready-to-drink).
   * dosagePct is a percentage of the finished product weight: powders 0.5–2 %, liquids 0.03–0.2 %.
   */
  /** Stable key of a French word or phrase (« fruit frais » → fruit-frais), for the translation tables. */
  function slug(s) {
    return fold(String(s))
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
  var SRC_REFS = {},
    SRC_DESC = {},
    SRC_MENTIONS = {};
  /** Label mention of a reference in the current language (en-US: « Natural strawberry flavor », FDA style). */
  function mentionOf(r) {
    if (!r.labelMention)
      return T(r.natural ? 'msg.mention.natural' : 'msg.mention.plain');
    var m = T('mentions.' + slug(r.labelMention));
    return LOCALE === 'en-US' ? m.replace(/\bflavo(u)?ring\b/g, 'flavor') : m;
  }
  function makeRef(r) {
    var format = r.format;
    var dosage = {};
    dosage[format] = r.dosage;
    SRC_REFS[r.id] = { n: r.name, d: r.description };
    r.notes.forEach(function (w) {
      SRC_DESC[slug(w)] = w;
    });
    if (r.labelMention) SRC_MENTIONS[slug(r.labelMention)] = r.labelMention;
    var ref = getters(
      { id: r.id },
      {
        name: function () {
          return T('refs.' + r.id + '.n');
        },
      },
    );
    ref.family = r.family;
    getters(ref, {
      familyLabel: function () {
        return LABELS.family[r.family];
      },
      description: function () {
        return T('refs.' + r.id + '.d');
      },
      notes: function () {
        return r.notes.map(function (w) {
          return T('desc.' + slug(w));
        });
      },
    });
    ref.formats = [format];
    getters(ref, {
      formatLabels: function () {
        return [T('msg.formatShort.' + format)];
      },
    });
    ref.form = format === 'poudre' ? 'poudre' : 'liquide';
    ref.usages = r.usages.slice();
    getters(ref, {
      usageLabels: function () {
        return r.usages.map(function (u) {
          return lc(LABELS.product[u]);
        });
      },
    });
    ref.natural = !!r.natural;
    getters(ref, {
      labelMention: function () {
        return mentionOf(r);
      },
    });
    var rest = {
      profile: r.profile.slice(),
      targets: r.targets.slice(),
      masksProtein: !!r.masksProtein,
      claims: r.claims.slice(),
      allergens: (r.allergens || []).slice(),
      dosagePct: dosage,
      packsKg: r.packs.slice(),
      moqKg: r.moq,
      pricePerKg: r.price,
      leadDays: r.lead,
      color: r.color,
      reorderRank: r.rank,
    };
    Object.keys(rest).forEach(function (k) {
      ref[k] = rest[k];
    });
    getters(ref, {
      source: function () {
        return T('msg.refSource', { id: r.id });
      },
    });
    // V3
    ref.noteIds = noteIdsOf(r);
    ref.sensory = {
      sucre: r.s[0],
      fruite: r.s[1],
      intensite: r.s[2],
      acidite: r.s[3],
      fraicheur: r.s[4],
      gourmand: r.s[5],
    };
    ref.ink = contrastInk(r.color);
    ref.icon = noteIdsOf(r)[0] || r.family;
    ref.gender = genderOf(r.name);
    return ref;
  }
  var SENSORY = [
    'sucre',
    'fruite',
    'intensite',
    'acidite',
    'fraicheur',
    'gourmand',
  ];
  var FEMININE_HEADS = dict({
    vanille: 1,
    fraise: 1,
    framboise: 1,
    cerise: 1,
    orange: 1,
    mangue: 1,
    passion: 1,
    pomme: 1,
    peche: 1,
    menthe: 1,
    verveine: 1,
    fleur: 1,
    poire: 1,
    rose: 1,
    violette: 1,
    cannelle: 1,
    myrtille: 1,
    groseille: 1,
    mure: 1,
  });
  /** Grammatical gender of a reference name (its head noun), for agreement: « Moins sucrée que votre Vanille bourbon ». */
  function genderOf(name) {
    var head = tokenize(String(name)).tokens[0];
    return head && FEMININE_HEADS[head.raw] ? 'f' : 'm';
  }
  /**
   * Note ids of a reference, normalised from its notes (and its name for blends): every note word that names a
   * flavour note ("fraise des bois" → fraise, "noisette grillée" → noisette). A fruits-rouges reference whose name
   * starts with « Fruits rouges » is a blend: it carries the blend note first.
   */
  function noteIdsOf(r) {
    var ids = [];
    if (/^fruits rouges/i.test(r.name)) ids.push('fruits-rouges-melange');
    // a nuance ("caramel léger", "cacao léger") is not a note of the reference
    [r.name]
      .concat(
        r.notes.filter(function (n) {
          return !/\bl[ée]g[eè]re?\b/i.test(n);
        }),
      )
      .forEach(function (phrase, i) {
        var id = noteFromPhrase(phrase);
        if (!id && i > 0) {
          // "noisette grillée", "vanille de Madagascar": first words of the note
          var toks = tokenize(phrase).tokens.map(function (t) {
            return t.raw;
          });
          for (var k = toks.length - 1; k >= 1 && !id; k--)
            id = noteFromPhrase(toks.slice(0, k).join(' '));
        }
        if (i === 0 && !id) {
          // name of an accord: "Fraise basilic", "Citron vert menthe", "Yuzu thé vert"
          var words = tokenize(phrase).tokens.map(function (t) {
            return t.raw;
          });
          for (var a = 0; a < words.length; a++) {
            for (var b = words.length; b > a; b--) {
              var hit = noteFromPhrase(words.slice(a, b).join(' '));
              if (hit === 'mure' && a > 0) hit = null; // "Mangue mûre": ripe, not blackberry
              if (hit) {
                if (ids.indexOf(hit) === -1) ids.push(hit);
                a = b - 1;
                break;
              }
            }
          }
          return;
        }
        if (id && ids.indexOf(id) === -1) ids.push(id);
      });
    return ids;
  }

  // Catalogue : celui de la base PostgreSQL (table nota_flavors), fourni par l'API ou le front avant le
  // chargement du moteur dans root.NotaCatalogSource. La liste ci-dessous est la source d'origine du
  // prototype, qui a servi à remplir db/init/004-nota.sql ; elle ne sert que si aucun catalogue n'est fourni.
  var CATALOG_SOURCE =
    Array.isArray(root.NotaCatalogSource) && root.NotaCatalogSource.length
      ? root.NotaCatalogSource
      : null;
  var CATALOG = (
    CATALOG_SOURCE || [
      /* ---- Fruits rouges ---- */
      {
        id: 'SYN-FR-101',
        s: [4, 4, 3, 1, 1, 4],
        name: 'Fruits rouges gourmand',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fruits rouges rond et gourmand, formulé pour les poudres à reconstituer.',
        notes: ['fraise', 'framboise', 'cassis', 'sucré'],
        usages: [PP, PL],
        labelMention: 'Arôme naturel de fruits rouges',
        profile: ['rond', 'gourmand'],
        targets: ['sportifs', 'grand-public', 'famille'],
        masksProtein: true,
        claims: STD,
        dosage: 1.2,
        packs: [1, 5, 25],
        moq: 1,
        price: 48,
        lead: 7,
        color: '#C8324F',
        rank: 2,
      },
      {
        id: 'SYN-FR-102',
        s: [1, 4, 4, 4, 3, 1],
        name: 'Fruits rouges acidulé',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fruits rouges vif, à dominante framboise et groseille.',
        notes: ['framboise', 'groseille', 'cranberry', 'acidulé'],
        usages: [PP, EN],
        labelMention: 'Arôme naturel de fruits rouges',
        profile: ['frais', 'acidulé'],
        targets: ['sportifs', 'premium'],
        masksProtein: false,
        claims: ['vegan', 'halal', 'sans-allergenes', 'sans-sucre'],
        dosage: 1.0,
        packs: [1, 5, 25],
        moq: 1,
        price: 52,
        lead: 7,
        color: '#E24A7A',
        rank: 10,
      },
      {
        id: 'SYN-FR-103',
        s: [5, 3, 3, 1, 1, 5],
        name: 'Fraise bonbon',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: false,
        description:
          'Arôme fraise doux et sucré, façon confiserie, pour les poudres à diluer.',
        notes: ['fraise', 'bonbon', 'vanillé'],
        usages: [PL, EN],
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: STD,
        dosage: 0.8,
        packs: [1, 5, 25],
        moq: 1,
        price: 29,
        lead: 5,
        color: '#F47C9C',
        rank: 15,
      },
      {
        id: 'SYN-FR-111',
        s: [2, 5, 3, 3, 4, 1],
        name: 'Framboise fraîche',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel framboise net et juteux, pour les boissons prêtes à boire.',
        notes: ['framboise', 'fruit frais', 'légèrement acidulé'],
        usages: [EA, SO, TI],
        labelMention: 'Arôme naturel de framboise',
        profile: ['frais', 'juteux'],
        targets: ['grand-public', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.08,
        packs: [5, 25],
        moq: 5,
        price: 44,
        lead: 10,
        color: '#D81E5B',
        rank: 7,
      },
      {
        id: 'SYN-FR-112',
        s: [4, 4, 2, 1, 1, 4],
        name: 'Fraise des bois',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel fraise douce et parfumée, pensé pour les bases lactées et végétales.',
        notes: ['fraise des bois', 'crème', 'sucré'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de fraise',
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 0.12,
        packs: [5, 25],
        moq: 5,
        price: 58,
        lead: 10,
        color: '#EE5C6C',
        rank: 13,
      },
      {
        id: 'SYN-FR-113',
        s: [3, 4, 5, 4, 1, 2],
        name: 'Cerise griotte',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme cerise intense, façon griotte, pour les sodas et les boissons énergisantes.',
        notes: ['cerise', 'griotte', 'amande amère'],
        usages: [SO, EN],
        profile: ['intense', 'acidulé'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: false,
        claims: ['vegan', 'halal', 'sans-allergenes'],
        dosage: 0.1,
        packs: [5, 25, 200],
        moq: 5,
        price: 27,
        lead: 7,
        color: '#9E1B32',
        rank: 19,
      },

      /* ---- Agrumes ---- */
      {
        id: 'SYN-AG-201',
        s: [1, 4, 3, 5, 4, 0],
        name: 'Citron zesté',
        family: 'agrumes',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel citron vif, aux notes de zeste frais, pour les poudres à diluer.',
        notes: ['citron', 'zeste', 'citron vert'],
        usages: [EN, EA, TI],
        labelMention: 'Arôme naturel de citron',
        profile: ['frais', 'acidulé'],
        targets: ['sportifs', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.9,
        packs: [1, 5, 25],
        moq: 1,
        price: 36,
        lead: 6,
        color: '#F4D738',
        rank: 9,
      },
      {
        id: 'SYN-AG-202',
        s: [4, 4, 2, 2, 2, 3],
        name: 'Orange douce',
        family: 'agrumes',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel orange ronde et juteuse, qui adoucit les poudres protéinées.',
        notes: ['orange', 'mandarine', 'sucré'],
        usages: [PP, PL, EN],
        labelMention: "Arôme naturel d'orange",
        profile: ['rond', 'doux'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 1.1,
        packs: [1, 5, 25],
        moq: 1,
        price: 34,
        lead: 6,
        color: '#F6A12A',
        rank: 14,
      },
      {
        id: 'SYN-AG-203',
        s: [1, 3, 5, 4, 4, 0],
        name: 'Agrumes tonic',
        family: 'agrumes',
        format: 'poudre',
        natural: false,
        description:
          'Arôme agrumes pétillant, citron et pamplemousse, pour les boissons énergisantes en poudre.',
        notes: ['citron', 'pamplemousse', 'amertume légère'],
        usages: [EN, PP],
        profile: ['intense', 'acidulé'],
        targets: ['sportifs'],
        masksProtein: false,
        claims: ['vegan', 'halal', 'sans-allergenes', 'sans-sucre'],
        dosage: 0.7,
        packs: [5, 25],
        moq: 5,
        price: 26,
        lead: 5,
        color: '#DDE04A',
        rank: 24,
      },
      {
        id: 'SYN-AG-211',
        s: [1, 4, 3, 4, 5, 0],
        name: 'Citron de Sicile',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel citron frais et franc, pour les eaux aromatisées, les sodas et les thés glacés.',
        notes: ['citron jaune', 'zeste', 'frais'],
        usages: [EA, SO, TI],
        labelMention: 'Arôme naturel de citron',
        profile: ['frais', 'acidulé'],
        targets: ['grand-public', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.06,
        packs: [5, 25, 200],
        moq: 5,
        price: 38,
        lead: 8,
        color: '#FFE45C',
        rank: 1,
      },
      {
        id: 'SYN-AG-212',
        s: [1, 4, 2, 3, 4, 1],
        name: 'Yuzu et mandarine',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel yuzu délicat, relevé de mandarine, pour les boissons haut de gamme.',
        notes: ['yuzu', 'mandarine', 'floral'],
        usages: [EA, TI, SO],
        labelMention: "Arôme naturel d'agrumes",
        profile: ['subtil', 'frais'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.05,
        packs: [1, 5, 25],
        moq: 1,
        price: 72,
        lead: 14,
        color: '#FFC857',
        rank: 23,
      },
      {
        id: 'SYN-AG-213',
        s: [5, 3, 4, 2, 2, 3],
        name: 'Orange soda',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: false,
        description: 'Arôme orange franc et sucré, typé soda.',
        notes: ['orange', 'sucré', 'pétillant'],
        usages: [SO, EN],
        profile: ['intense', 'gourmand'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD,
        dosage: 0.12,
        packs: [5, 25, 200],
        moq: 5,
        price: 25,
        lead: 5,
        color: '#FF8A1F',
        rank: 5,
      },

      /* ---- Vanille ---- */
      {
        id: 'SYN-VA-301',
        s: [4, 0, 3, 0, 0, 4],
        name: 'Vanille bourbon',
        family: 'vanille',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel vanille bourbon rond et crémeux, formulé pour les poudres à reconstituer.',
        notes: ['vanille bourbon', 'crème', 'caramel léger'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de vanille',
        profile: ['rond', 'crémeux'],
        targets: ['sportifs', 'grand-public', 'premium'],
        masksProtein: true,
        claims: STD,
        dosage: 1.0,
        packs: [1, 5, 25],
        moq: 1,
        price: 118,
        lead: 10,
        color: '#E9CB7B',
        rank: 3,
      },
      {
        id: 'SYN-VA-302',
        s: [5, 0, 2, 0, 0, 5],
        name: 'Vanille douce',
        family: 'vanille',
        format: 'poudre',
        natural: false,
        description:
          'Arôme vanille doux et sucré, économique, pour les poudres à reconstituer.',
        notes: ['vanille', 'sucre glace', 'biscuit'],
        usages: [PP, PL],
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 0.8,
        packs: [1, 5, 25],
        moq: 1,
        price: 32,
        lead: 5,
        color: '#F5E6B3',
        rank: 8,
      },
      {
        id: 'SYN-VA-303',
        s: [1, 0, 3, 0, 0, 2],
        name: 'Vanille gousse',
        family: 'vanille',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel vanille aux notes de gousse, boisé et peu sucré, pour les poudres haut de gamme.',
        notes: ['gousse de vanille', 'boisé', 'épicé'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de vanille',
        profile: ['subtil', 'authentique'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['bio']),
        dosage: 0.9,
        packs: [1, 5],
        moq: 1,
        price: 126,
        lead: 12,
        color: '#D9B36A',
        rank: 27,
      },
      {
        id: 'SYN-VA-311',
        s: [3, 0, 3, 0, 0, 4],
        name: 'Vanille crème',
        family: 'vanille',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel vanille crémeux, pour les boissons lactées et végétales prêtes à boire.',
        notes: ['vanille', 'crème anglaise', 'biscuit'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de vanille',
        profile: ['rond', 'crémeux'],
        targets: ['grand-public', 'famille'],
        masksProtein: true,
        claims: STD,
        dosage: 0.1,
        packs: [1, 5, 25],
        moq: 1,
        price: 124,
        lead: 12,
        color: '#EFD9A0',
        rank: 11,
      },
      {
        id: 'SYN-VA-312',
        s: [5, 0, 2, 0, 0, 4],
        name: 'Vanille lactée',
        family: 'vanille',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme vanille doux, typé lait vanillé, pour les boissons prêtes à boire.',
        notes: ['vanille', 'lait sucré', 'caramel'],
        usages: [PL, BV, SO],
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: ['halal'],
        allergens: ['lait'],
        dosage: 0.12,
        packs: [5, 25],
        moq: 5,
        price: 35,
        lead: 6,
        color: '#FAEFC8',
        rank: 17,
      },
      {
        id: 'SYN-VA-313',
        s: [2, 1, 2, 0, 1, 2],
        name: 'Vanille florale',
        family: 'vanille',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel vanille délicat et floral, pour les infusions et les boissons légères.',
        notes: ['vanille', 'fleur', 'amande douce'],
        usages: [TI, EA, PL],
        labelMention: 'Arôme naturel de vanille',
        profile: ['subtil', 'authentique'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.07,
        packs: [1, 5],
        moq: 1,
        price: 132,
        lead: 14,
        color: '#E3C48D',
        rank: 31,
      },

      /* ---- Chocolat ---- */
      {
        id: 'SYN-CH-401',
        s: [2, 0, 5, 1, 0, 3],
        name: 'Chocolat noir intense',
        family: 'chocolat',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel cacao puissant et rond, formulé pour les poudres protéinées.',
        notes: ['cacao', 'chocolat noir', 'torréfié'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de cacao',
        profile: ['intense', 'rond'],
        targets: ['sportifs', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 1.8,
        packs: [1, 5, 25],
        moq: 1,
        price: 64,
        lead: 9,
        color: '#6B3F2A',
        rank: 4,
      },
      {
        id: 'SYN-CH-402',
        s: [4, 0, 2, 0, 0, 5],
        name: 'Chocolat au lait',
        family: 'chocolat',
        format: 'poudre',
        natural: false,
        description:
          'Arôme chocolat au lait doux et gourmand, pour les poudres à reconstituer.',
        notes: ['chocolat au lait', 'caramel', 'lacté'],
        usages: [PP, PL],
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: ['halal'],
        allergens: ['lait'],
        dosage: 1.5,
        packs: [1, 5, 25],
        moq: 1,
        price: 38,
        lead: 6,
        color: '#8B5A3C',
        rank: 12,
      },
      {
        id: 'SYN-CH-403',
        s: [3, 0, 3, 0, 0, 5],
        name: 'Chocolat noisette',
        family: 'chocolat',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel cacao et noisette grillée, gourmand, pour les poudres à reconstituer.',
        notes: ['cacao', 'noisette grillée', 'praliné'],
        usages: [PP, PL, BV],
        profile: ['gourmand', 'rond'],
        targets: ['grand-public', 'premium'],
        masksProtein: true,
        claims: ['vegan', 'halal'],
        allergens: ['fruits à coque'],
        dosage: 1.6,
        packs: [1, 5, 25],
        moq: 1,
        price: 71,
        lead: 10,
        color: '#7A4B32',
        rank: 25,
      },
      {
        id: 'SYN-CH-411',
        s: [1, 0, 5, 1, 0, 3],
        name: 'Cacao pur',
        family: 'chocolat',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel cacao franc, peu sucré, pour les boissons lactées et végétales prêtes à boire.',
        notes: ['cacao', 'chocolat noir', 'fève'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de cacao',
        profile: ['intense', 'rond'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: true,
        claims: STD.concat(['bio']),
        dosage: 0.18,
        packs: [5, 25],
        moq: 5,
        price: 68,
        lead: 12,
        color: '#5C3524',
        rank: 16,
      },
      {
        id: 'SYN-CH-412',
        s: [4, 0, 2, 0, 0, 4],
        name: 'Chocolat lacté',
        family: 'chocolat',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme chocolat au lait crémeux, pour les boissons lactées prêtes à boire.',
        notes: ['chocolat au lait', 'crème', 'vanille'],
        usages: [PL, BV],
        profile: ['doux', 'crémeux'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: ['halal'],
        allergens: ['lait'],
        dosage: 0.2,
        packs: [5, 25],
        moq: 5,
        price: 41,
        lead: 7,
        color: '#9C6B4A',
        rank: 28,
      },
      {
        id: 'SYN-CH-413',
        s: [3, 0, 3, 0, 0, 4],
        name: 'Cacao noisette',
        family: 'chocolat',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel cacao et noisette, rond et gourmand, pour les boissons végétales prêtes à boire.',
        notes: ['cacao', 'noisette', 'praliné'],
        usages: [BV, PL],
        profile: ['gourmand', 'rond'],
        targets: ['famille', 'premium'],
        masksProtein: false,
        claims: ['vegan', 'halal'],
        allergens: ['fruits à coque'],
        dosage: 0.16,
        packs: [5, 25],
        moq: 5,
        price: 76,
        lead: 12,
        color: '#80513A',
        rank: 33,
      },

      /* ---- Fruits tropicaux ---- */
      {
        id: 'SYN-TR-501',
        s: [4, 5, 3, 2, 2, 3],
        name: 'Mangue passion',
        family: 'fruits-tropicaux',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel mangue mûre et fruit de la passion, rond et ensoleillé, pour les poudres à reconstituer.',
        notes: ['mangue', 'fruit de la passion', 'pêche'],
        usages: [PP, EN, PL],
        profile: ['rond', 'gourmand'],
        targets: ['sportifs', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 1.0,
        packs: [1, 5, 25],
        moq: 1,
        price: 46,
        lead: 8,
        color: '#FFB238',
        rank: 22,
      },
      {
        id: 'SYN-TR-502',
        s: [4, 4, 2, 1, 1, 4],
        name: 'Ananas coco',
        family: 'fruits-tropicaux',
        format: 'poudre',
        natural: false,
        description:
          'Arôme ananas et noix de coco, doux et sucré, pour les poudres à diluer.',
        notes: ['ananas', 'noix de coco', 'vanille'],
        usages: [PP, EN, PL],
        profile: ['doux', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 0.9,
        packs: [1, 5, 25],
        moq: 1,
        price: 30,
        lead: 6,
        color: '#FFD166',
        rank: 35,
      },
      {
        id: 'SYN-TR-503',
        s: [1, 5, 4, 5, 3, 1],
        name: 'Fruit de la passion',
        family: 'fruits-tropicaux',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fruit de la passion vif et acidulé, pour les poudres à diluer.',
        notes: ['fruit de la passion', 'agrumes', 'acidulé'],
        usages: [EN, EA, TI],
        labelMention: 'Arôme naturel de fruit de la passion',
        profile: ['acidulé', 'intense'],
        targets: ['premium', 'sportifs'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.8,
        packs: [1, 5, 25],
        moq: 1,
        price: 57,
        lead: 10,
        color: '#F4A259',
        rank: 38,
      },
      {
        id: 'SYN-TR-511',
        s: [4, 5, 3, 1, 1, 3],
        name: 'Mangue mûre',
        family: 'fruits-tropicaux',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel mangue juteuse et sucrée, pour les boissons prêtes à boire.',
        notes: ['mangue', 'pêche', 'sucré'],
        usages: [SO, BV, PL],
        labelMention: 'Arôme naturel de mangue',
        profile: ['rond', 'gourmand'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD,
        dosage: 0.1,
        packs: [5, 25],
        moq: 5,
        price: 49,
        lead: 9,
        color: '#FFA94D',
        rank: 41,
      },
      {
        id: 'SYN-TR-512',
        s: [2, 4, 3, 3, 4, 1],
        name: 'Passion litchi',
        family: 'fruits-tropicaux',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel fruit de la passion et litchi, frais et parfumé, pour les eaux aromatisées et les thés glacés.',
        notes: ['fruit de la passion', 'litchi', 'rose'],
        usages: [EA, TI, SO],
        profile: ['frais', 'acidulé'],
        targets: ['premium', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.06,
        packs: [1, 5, 25],
        moq: 1,
        price: 63,
        lead: 12,
        color: '#F7A1B5',
        rank: 46,
      },
      {
        id: 'SYN-TR-513',
        s: [5, 4, 4, 2, 1, 3],
        name: 'Punch tropical',
        family: 'fruits-tropicaux',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme mangue, ananas et orange, franc et sucré, pour les sodas et les boissons énergisantes.',
        notes: ['mangue', 'ananas', 'orange'],
        usages: [SO, EN],
        profile: ['intense', 'gourmand'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: false,
        claims: STD,
        dosage: 0.12,
        packs: [5, 25, 200],
        moq: 5,
        price: 26,
        lead: 5,
        color: '#FF6B4A',
        rank: 42,
      },

      /* ---- Fruits du verger ---- */
      {
        id: 'SYN-VE-601',
        s: [2, 4, 3, 4, 4, 0],
        name: 'Pomme verte',
        family: 'fruits-du-verger',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel pomme verte croquante et acidulée, pour les poudres à diluer.',
        notes: ['pomme verte', 'citron vert', 'frais'],
        usages: [EN, EA, PP],
        labelMention: 'Arôme naturel de pomme',
        profile: ['frais', 'acidulé'],
        targets: ['sportifs', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.9,
        packs: [1, 5, 25],
        moq: 1,
        price: 39,
        lead: 7,
        color: '#A8D45A',
        rank: 44,
      },
      {
        id: 'SYN-VE-602',
        s: [3, 4, 2, 1, 1, 3],
        name: 'Pêche abricot',
        family: 'fruits-du-verger',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel pêche et abricot, rond et velouté, pour les poudres à reconstituer.',
        notes: ['pêche', 'abricot', 'miel'],
        usages: [PP, PL, TI],
        profile: ['rond', 'doux'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 1.1,
        packs: [1, 5, 25],
        moq: 1,
        price: 44,
        lead: 8,
        color: '#FFB088',
        rank: 45,
      },
      {
        id: 'SYN-VE-611',
        s: [3, 5, 2, 1, 3, 2],
        name: 'Pêche blanche',
        family: 'fruits-du-verger',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel pêche blanche juteuse, pensé pour les thés glacés et les eaux aromatisées.',
        notes: ['pêche blanche', 'abricot', 'fleur'],
        usages: [TI, EA, SO],
        labelMention: 'Arôme naturel de pêche',
        profile: ['doux', 'juteux'],
        targets: ['grand-public', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.07,
        packs: [5, 25, 200],
        moq: 5,
        price: 47,
        lead: 9,
        color: '#FFC9A3',
        rank: 6,
      },
      {
        id: 'SYN-VE-612',
        s: [2, 4, 2, 1, 3, 1],
        name: 'Pomme poire',
        family: 'fruits-du-verger',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel pomme et poire, doux et délicat, pour les eaux aromatisées et les boissons végétales.',
        notes: ['pomme', 'poire', 'fleur de sureau'],
        usages: [EA, BV, PL],
        profile: ['doux', 'subtil'],
        targets: ['famille', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.08,
        packs: [5, 25],
        moq: 5,
        price: 51,
        lead: 10,
        color: '#D8E27A',
        rank: 47,
      },
      {
        id: 'SYN-VE-613',
        s: [4, 3, 4, 3, 4, 1],
        name: 'Pomme pétillante',
        family: 'fruits-du-verger',
        format: 'pret-a-boire',
        natural: false,
        description: 'Arôme pomme verte franc et sucré, typé soda.',
        notes: ['pomme verte', 'bonbon', 'pétillant'],
        usages: [SO, EN],
        profile: ['frais', 'intense'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD,
        dosage: 0.1,
        packs: [5, 25, 200],
        moq: 5,
        price: 28,
        lead: 5,
        color: '#8FD14F',
        rank: 43,
      },

      /* ---- Café et caramel ---- */
      {
        id: 'SYN-CC-701',
        s: [1, 0, 5, 1, 0, 2],
        name: 'Café arabica',
        family: 'cafe-caramel',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel café torréfié, intense et net, pour les poudres à reconstituer.',
        notes: ['café', 'torréfié', 'cacao léger'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de café',
        profile: ['intense', 'authentique'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: true,
        claims: STD,
        dosage: 1.4,
        packs: [1, 5, 25],
        moq: 1,
        price: 78,
        lead: 10,
        color: '#4A2C1A',
        rank: 18,
      },
      {
        id: 'SYN-CC-702',
        s: [5, 0, 3, 0, 0, 5],
        name: 'Caramel beurre salé',
        family: 'cafe-caramel',
        format: 'poudre',
        natural: false,
        description:
          'Arôme caramel gourmand, pointe de beurre salé, pour les poudres à reconstituer.',
        notes: ['caramel', 'beurre', 'fleur de sel'],
        usages: [PP, PL],
        profile: ['gourmand', 'doux'],
        targets: ['famille', 'grand-public'],
        masksProtein: true,
        claims: ['halal'],
        allergens: ['lait'],
        dosage: 1.2,
        packs: [1, 5, 25],
        moq: 1,
        price: 36,
        lead: 6,
        color: '#C8842B',
        rank: 20,
      },
      {
        id: 'SYN-CC-703',
        s: [4, 0, 2, 0, 0, 4],
        name: 'Caramel doré',
        family: 'cafe-caramel',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel caramel blond et rond, pour les poudres lactées et végétales.',
        notes: ['caramel', 'sucre roux', 'vanille'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de caramel',
        profile: ['rond', 'gourmand'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD,
        dosage: 1.3,
        packs: [1, 5, 25],
        moq: 1,
        price: 62,
        lead: 10,
        color: '#D99A3C',
        rank: 30,
      },
      {
        id: 'SYN-CC-711',
        s: [3, 0, 3, 0, 0, 4],
        name: 'Café latte',
        family: 'cafe-caramel',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel café doux et crémeux, pour les boissons lactées prêtes à boire.',
        notes: ['café', 'crème', 'caramel'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de café',
        profile: ['rond', 'crémeux'],
        targets: ['grand-public', 'premium'],
        masksProtein: true,
        claims: STD,
        dosage: 0.15,
        packs: [5, 25],
        moq: 5,
        price: 82,
        lead: 12,
        color: '#A67B5B',
        rank: 21,
      },
      {
        id: 'SYN-CC-712',
        s: [5, 0, 3, 0, 0, 5],
        name: 'Caramel toffee',
        family: 'cafe-caramel',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme caramel sucré, typé toffee, pour les boissons prêtes à boire.',
        notes: ['caramel', 'toffee', 'vanille'],
        usages: [PL, SO, BV],
        profile: ['gourmand', 'doux'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: ['vegan', 'halal', 'sans-allergenes'],
        dosage: 0.14,
        packs: [5, 25],
        moq: 5,
        price: 39,
        lead: 7,
        color: '#B9722D',
        rank: 34,
      },
      {
        id: 'SYN-CC-713',
        s: [1, 1, 4, 1, 1, 1],
        name: 'Café infusé à froid',
        family: 'cafe-caramel',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel café infusé à froid, peu amer, pour les boissons prêtes à boire.',
        notes: ['café', 'fruit sec', 'cacao'],
        usages: [TI, BV, PL],
        labelMention: 'Arôme naturel de café',
        profile: ['intense', 'authentique'],
        targets: ['premium', 'sportifs'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.12,
        packs: [1, 5, 25],
        moq: 1,
        price: 88,
        lead: 14,
        color: '#6F4E37',
        rank: 29,
      },

      /* ---- Menthe et plantes ---- */
      {
        id: 'SYN-MP-801',
        s: [1, 0, 4, 0, 5, 0],
        name: 'Menthe fraîche',
        family: 'menthe-plantes',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel menthe verte, fraîche et nette, pour les poudres à diluer.',
        notes: ['menthe verte', 'chlorophylle', 'frais'],
        usages: [EN, EA, TI],
        labelMention: 'Arôme naturel de menthe',
        profile: ['frais', 'intense'],
        targets: ['sportifs', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.6,
        packs: [1, 5, 25],
        moq: 1,
        price: 42,
        lead: 8,
        color: '#5FCF9A',
        rank: 32,
      },
      {
        id: 'SYN-MP-802',
        s: [1, 0, 5, 0, 5, 0],
        name: 'Menthe glaciale',
        family: 'menthe-plantes',
        format: 'poudre',
        natural: false,
        description:
          'Arôme menthe très fraîche, effet glacé, pour les poudres énergisantes et protéinées.',
        notes: ['menthe poivrée', 'menthol', 'eucalyptus'],
        usages: [EN, PP],
        profile: ['intense', 'frais'],
        targets: ['sportifs'],
        masksProtein: true,
        claims: ['vegan', 'halal', 'sans-allergenes', 'sans-sucre'],
        dosage: 0.5,
        packs: [1, 5, 25],
        moq: 1,
        price: 28,
        lead: 5,
        color: '#3FBFAD',
        rank: 37,
      },
      {
        id: 'SYN-MP-803',
        s: [2, 1, 2, 1, 3, 1],
        name: 'Verveine douce',
        family: 'menthe-plantes',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel verveine citronnée, doux et apaisant, pour les infusions instantanées.',
        notes: ['verveine', 'citronnelle', 'miel'],
        usages: [TI, EA, PL],
        labelMention: 'Arôme naturel de verveine',
        profile: ['subtil', 'doux'],
        targets: ['premium', 'famille'],
        masksProtein: false,
        claims: STD.concat(['bio']),
        dosage: 0.7,
        packs: [1, 5],
        moq: 1,
        price: 66,
        lead: 14,
        color: '#B5D56A',
        rank: 40,
      },
      {
        id: 'SYN-MP-811',
        s: [1, 1, 2, 1, 5, 0],
        name: 'Menthe verveine',
        family: 'menthe-plantes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel menthe et verveine, frais et léger, pour les thés glacés et les eaux aromatisées.',
        notes: ['menthe', 'verveine', 'citron'],
        usages: [TI, EA, SO],
        profile: ['frais', 'subtil'],
        targets: ['grand-public', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.05,
        packs: [5, 25],
        moq: 5,
        price: 54,
        lead: 10,
        color: '#7EDC8C',
        rank: 26,
      },
      {
        id: 'SYN-MP-812',
        s: [1, 3, 3, 4, 3, 0],
        name: "Fleur d'hibiscus",
        family: 'menthe-plantes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel hibiscus, floral et acidulé, pour les infusions et les eaux aromatisées.',
        notes: ['hibiscus', 'fruits rouges', 'floral'],
        usages: [TI, EA, BV],
        labelMention: "Arôme naturel d'hibiscus",
        profile: ['acidulé', 'authentique'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.06,
        packs: [1, 5, 25],
        moq: 1,
        price: 69,
        lead: 14,
        color: '#B03A6E',
        rank: 36,
      },
      {
        id: 'SYN-MP-813',
        s: [2, 0, 5, 0, 5, 0],
        name: 'Menthe givrée',
        family: 'menthe-plantes',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme menthe glacée, très rafraîchissant, pour les sodas et les boissons énergisantes.',
        notes: ['menthe', 'menthol', 'citron vert'],
        usages: [SO, EN, EA],
        profile: ['intense', 'frais'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: false,
        claims: ['vegan', 'halal', 'sans-allergenes', 'sans-sucre'],
        dosage: 0.04,
        packs: [5, 25, 200],
        moq: 5,
        price: 26,
        lead: 5,
        color: '#2FB7C4',
        rank: 39,
      },
      /* ---- V3: accord references (two notes that complete each other) ---- */
      {
        id: 'SYN-FR-121',
        s: [2, 4, 3, 2, 4, 1],
        name: 'Fraise basilic',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel fraise juteuse relevée de basilic frais, pour les boissons pétillantes et les eaux aromatisées.',
        notes: ['fraise', 'basilic', 'note verte'],
        usages: [EA, SO, TI],
        labelMention: 'Arôme naturel de fraise et basilic',
        profile: ['frais', 'juteux'],
        targets: ['premium', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.08,
        packs: [1, 5, 25],
        moq: 1,
        price: 64,
        lead: 12,
        color: '#D4475A',
        rank: 48,
      },
      {
        id: 'SYN-FR-122',
        s: [4, 3, 3, 1, 1, 5],
        name: 'Fraise vanille',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fraise et vanille, rond et crémeux, esprit milk-shake, pour les poudres lactées et végétales.',
        notes: ['fraise', 'vanille', 'crème'],
        usages: [PL, BV],
        labelMention: 'Arôme naturel de fraise et vanille',
        profile: ['rond', 'crémeux'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: STD,
        dosage: 1.1,
        packs: [1, 5, 25],
        moq: 1,
        price: 56,
        lead: 9,
        color: '#E98A9A',
        rank: 49,
      },
      {
        id: 'SYN-FR-123',
        s: [2, 4, 2, 2, 4, 1],
        name: 'Framboise rose',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel framboise et pétale de rose, délicat et parfumé, pour les eaux aromatisées et les thés glacés.',
        notes: ['framboise', 'rose', 'litchi léger'],
        usages: [EA, TI, SO],
        labelMention: 'Arôme naturel de framboise et rose',
        profile: ['subtil', 'frais'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.06,
        packs: [1, 5, 25],
        moq: 1,
        price: 74,
        lead: 14,
        color: '#C93C72',
        rank: 50,
      },
      {
        id: 'SYN-FR-124',
        s: [3, 4, 4, 3, 2, 2],
        name: 'Cassis violette',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel cassis et violette, profond et floral, pour les sodas artisanaux et les eaux aromatisées.',
        notes: ['cassis', 'violette', 'floral'],
        usages: [SO, EA, TI],
        labelMention: 'Arôme naturel de cassis et violette',
        profile: ['intense', 'authentique'],
        targets: ['premium', 'grand-public'],
        masksProtein: false,
        claims: STD,
        dosage: 0.09,
        packs: [1, 5, 25],
        moq: 1,
        price: 69,
        lead: 12,
        color: '#5E2A5C',
        rank: 51,
      },
      {
        id: 'SYN-FR-125',
        s: [3, 4, 3, 4, 3, 2],
        name: 'Fraise rhubarbe',
        family: 'fruits-rouges',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel fraise et rhubarbe, acidulé et fruité, pour les sodas et les eaux aromatisées.',
        notes: ['fraise', 'rhubarbe', 'acidulé'],
        usages: [SO, EA, BV],
        labelMention: 'Arôme naturel de fraise et rhubarbe',
        profile: ['acidulé', 'juteux'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.09,
        packs: [5, 25],
        moq: 5,
        price: 52,
        lead: 9,
        color: '#E0607A',
        rank: 52,
      },
      {
        id: 'SYN-AG-221',
        s: [1, 3, 5, 4, 4, 0],
        name: 'Citron gingembre',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel citron et gingembre frais, vif et piquant, pour les boissons énergisantes, les sodas et les infusions.',
        notes: ['citron', 'gingembre', 'zeste'],
        usages: [EN, SO, TI],
        labelMention: 'Arôme naturel de citron et gingembre',
        profile: ['intense', 'frais'],
        targets: ['sportifs', 'premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.07,
        packs: [1, 5, 25],
        moq: 1,
        price: 58,
        lead: 10,
        color: '#E6C84F',
        rank: 53,
      },
      {
        id: 'SYN-AG-222',
        s: [2, 3, 3, 4, 5, 0],
        name: 'Citron vert menthe',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel citron vert et menthe, esprit mojito sans alcool, pour les sodas et les eaux aromatisées.',
        notes: ['citron vert', 'menthe', 'frais'],
        usages: [SO, EA, EN],
        labelMention: 'Arôme naturel de citron vert et menthe',
        profile: ['frais', 'acidulé'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.06,
        packs: [5, 25, 200],
        moq: 5,
        price: 46,
        lead: 8,
        color: '#8DBF4F',
        rank: 54,
      },
      {
        id: 'SYN-AG-223',
        s: [1, 3, 2, 3, 4, 0],
        name: 'Yuzu thé vert',
        family: 'agrumes',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel yuzu zesté sur une note de thé vert, fin et désaltérant, pour les thés glacés haut de gamme.',
        notes: ['yuzu', 'thé vert', 'zeste'],
        usages: [TI, EA],
        labelMention: 'Arôme naturel de yuzu et thé vert',
        profile: ['subtil', 'frais'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.05,
        packs: [1, 5, 25],
        moq: 1,
        price: 78,
        lead: 14,
        color: '#D9CF6A',
        rank: 55,
      },
      {
        id: 'SYN-VE-621',
        s: [2, 4, 2, 1, 3, 1],
        name: 'Pêche thé vert',
        family: 'fruits-du-verger',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel pêche blanche sur une note de thé vert, pour les thés glacés et les eaux aromatisées.',
        notes: ['pêche', 'thé vert', 'fleur'],
        usages: [TI, EA],
        labelMention: 'Arôme naturel de pêche et thé vert',
        profile: ['subtil', 'juteux'],
        targets: ['premium', 'grand-public'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre', 'bio']),
        dosage: 0.06,
        packs: [5, 25],
        moq: 5,
        price: 57,
        lead: 10,
        color: '#F3B79A',
        rank: 56,
      },
      {
        id: 'SYN-VE-622',
        s: [3, 4, 3, 1, 1, 4],
        name: 'Pomme cannelle',
        family: 'fruits-du-verger',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel pomme cuite et cannelle, chaleureux, pour les infusions instantanées et les boissons végétales.',
        notes: ['pomme', 'cannelle', 'caramel léger'],
        usages: [TI, BV, PL],
        labelMention: 'Arôme naturel de pomme et cannelle',
        profile: ['rond', 'gourmand'],
        targets: ['famille', 'grand-public'],
        masksProtein: false,
        claims: STD,
        dosage: 0.9,
        packs: [1, 5, 25],
        moq: 1,
        price: 41,
        lead: 8,
        color: '#C98A55',
        rank: 57,
      },
      {
        id: 'SYN-CC-721',
        s: [4, 0, 4, 0, 0, 5],
        name: 'Café caramel',
        family: 'cafe-caramel',
        format: 'pret-a-boire',
        natural: true,
        description:
          'Arôme naturel café torréfié et caramel blond, rond et gourmand, pour les boissons lactées et végétales prêtes à boire.',
        notes: ['café', 'caramel', 'crème'],
        usages: [PL, BV, PP],
        labelMention: 'Arôme naturel de café et caramel',
        profile: ['rond', 'gourmand'],
        targets: ['grand-public', 'premium'],
        masksProtein: true,
        claims: STD,
        dosage: 0.14,
        packs: [5, 25],
        moq: 5,
        price: 79,
        lead: 12,
        color: '#8A5A3B',
        rank: 58,
      },
      {
        id: 'SYN-CC-722',
        s: [2, 0, 4, 0, 0, 4],
        name: 'Café noisette',
        family: 'cafe-caramel',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel café et noisette grillée, rond et torréfié, pour les poudres à reconstituer.',
        notes: ['café', 'noisette grillée', 'praliné'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de café et noisette',
        profile: ['rond', 'authentique'],
        targets: ['grand-public', 'sportifs'],
        masksProtein: true,
        claims: ['vegan', 'halal'],
        allergens: ['fruits à coque'],
        dosage: 1.3,
        packs: [1, 5, 25],
        moq: 1,
        price: 74,
        lead: 10,
        color: '#7B5236',
        rank: 59,
      },
      {
        id: 'SYN-TR-522',
        s: [4, 4, 2, 1, 1, 4],
        name: 'Coco ananas',
        family: 'fruits-tropicaux',
        format: 'pret-a-boire',
        natural: false,
        description:
          'Arôme noix de coco et ananas, doux et exotique, esprit cocktail des îles, pour les sodas et les boissons végétales.',
        notes: ['noix de coco', 'ananas', 'vanille'],
        usages: [SO, BV, PL],
        profile: ['doux', 'gourmand'],
        targets: ['grand-public', 'famille'],
        masksProtein: false,
        claims: STD,
        dosage: 0.12,
        packs: [5, 25, 200],
        moq: 5,
        price: 33,
        lead: 6,
        color: '#F1E4C3',
        rank: 60,
      },
      {
        id: 'SYN-TR-523',
        s: [3, 5, 4, 2, 2, 2],
        name: 'Mangue piment doux',
        family: 'fruits-tropicaux',
        format: 'pret-a-boire',
        natural: true,
        description:
          "Arôme naturel mangue mûre relevée d'une pointe de piment doux, pour les sodas et les boissons énergisantes.",
        notes: ['mangue', 'piment doux', 'agrumes'],
        usages: [SO, EN],
        labelMention: 'Arôme naturel de mangue et piment',
        profile: ['intense', 'juteux'],
        targets: ['premium', 'sportifs'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 0.09,
        packs: [1, 5, 25],
        moq: 1,
        price: 61,
        lead: 12,
        color: '#EE8F3A',
        rank: 61,
      },

      /* ---- V3: history neighbours (same family, format and use as a past order, shifted on one sensory axis) ---- */
      {
        id: 'SYN-VA-304',
        s: [2, 0, 3, 0, 1, 3],
        name: 'Vanille légère',
        family: 'vanille',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel vanille bourbon plus sèche, moins sucrée en bouche, pour les poudres à reconstituer.',
        notes: ['vanille bourbon', 'crème légère', 'boisé'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de vanille',
        profile: ['rond', 'subtil'],
        targets: ['sportifs', 'premium'],
        masksProtein: true,
        claims: STD,
        dosage: 1.0,
        packs: [1, 5, 25],
        moq: 1,
        price: 112,
        lead: 10,
        color: '#EAD9A6',
        rank: 62,
      },
      {
        id: 'SYN-VA-305',
        s: [3, 0, 5, 0, 0, 3],
        name: 'Vanille de Madagascar',
        family: 'vanille',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel vanille de Madagascar, intense et profonde, aux notes boisées, pour les poudres à reconstituer.',
        notes: ['vanille de Madagascar', 'boisé', 'cacao léger'],
        usages: [PP, PL, BV],
        labelMention: 'Arôme naturel de vanille',
        profile: ['intense', 'authentique'],
        targets: ['premium', 'grand-public'],
        masksProtein: true,
        claims: STD,
        dosage: 0.9,
        packs: [1, 5, 25],
        moq: 1,
        price: 136,
        lead: 12,
        color: '#C9A15A',
        rank: 63,
      },
      {
        id: 'SYN-FR-104',
        s: [3, 5, 5, 2, 2, 2],
        name: 'Fruits rouges intense',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fruits rouges concentré, plus fruité et plus intense, pour les poudres à reconstituer.',
        notes: ['fraise', 'framboise', 'mûre', 'cassis'],
        usages: [PP, EN],
        labelMention: 'Arôme naturel de fruits rouges',
        profile: ['intense', 'juteux'],
        targets: ['sportifs', 'premium'],
        masksProtein: false,
        claims: STD,
        dosage: 1.2,
        packs: [1, 5, 25],
        moq: 1,
        price: 54,
        lead: 8,
        color: '#A3213F',
        rank: 64,
      },
      {
        id: 'SYN-FR-105',
        s: [2, 4, 2, 2, 3, 2],
        name: 'Fruits rouges léger',
        family: 'fruits-rouges',
        format: 'poudre',
        natural: true,
        description:
          'Arôme naturel fruits rouges plus léger et moins sucré en bouche, pour les poudres à reconstituer.',
        notes: ['fraise', 'framboise', 'groseille'],
        usages: [PP, PL],
        labelMention: 'Arôme naturel de fruits rouges',
        profile: ['frais', 'juteux'],
        targets: ['premium'],
        masksProtein: false,
        claims: STD.concat(['sans-sucre']),
        dosage: 1.0,
        packs: [1, 5, 25],
        moq: 1,
        price: 50,
        lead: 7,
        color: '#E8798D',
        rank: 65,
      },
    ]
  ).map(makeRef);

  var REF_BY_ID = dict();
  CATALOG.forEach(function (r) {
    REF_BY_ID[r.id] = r;
  });

  /* V6.4 — references outside the 65-reference catalogue (the scent variants and the scent accords of
     src/accords.js) are resolved by registered sources, so orders, samples and the sales view treat them like any
     catalogue reference. A source is a function id → reference | null. */
  var REF_SOURCES = [];
  function extRef(id) {
    for (var i = 0; i < REF_SOURCES.length; i++) {
      var r;
      try {
        r = REF_SOURCES[i](id);
      } catch {
        r = null;
      }
      if (r) return r;
    }
    return null;
  }
  function addRefSource(fn) {
    if (typeof fn === 'function' && REF_SOURCES.indexOf(fn) < 0)
      REF_SOURCES.push(fn);
  }
  function getRef(idOrRef) {
    if (!idOrRef) return null;
    if (typeof idOrRef === 'string')
      return REF_BY_ID[idOrRef] || extRef(idOrRef);
    if (typeof idOrRef === 'object' && idOrRef.id)
      return REF_BY_ID[idOrRef.id] || extRef(idOrRef.id);
    return null;
  }

  /* ---- simulated company registry ---- */
  var SRC_COMPANIES = {};
  function makeCompany(c) {
    SRC_COMPANIES[c.id] = c.activity;
    var o = { id: c.id, name: fr(c.name), city: c.city };
    getters(o, {
      activity: function () {
        return T('companies.' + c.id);
      },
    });
    o.headcount = c.headcount;
    getters(o, {
      headcountLabel: function () {
        return T(
          c.headcount > 1 ? 'msg.headcount.other' : 'msg.headcount.one',
          { n: nf(c.headcount) },
        );
      },
    });
    o.since = c.since;
    o.fictional = true;
    return o;
  }
  var COMPANIES = [
    {
      id: 'pme-boissons',
      name: 'PME Boissons',
      city: 'Lyon',
      activity: 'Fabrication de boissons',
      headcount: 8,
      since: 2017,
    },
    {
      id: 'kinea-nutrition',
      name: 'Kinéa Nutrition',
      city: 'Bordeaux',
      activity: 'Nutrition sportive',
      headcount: 46,
      since: 2020,
    },
    {
      id: 'laiterie-val-fleuri',
      name: 'Laiterie du Val Fleuri',
      city: 'Annecy',
      activity: 'Fabrication de produits laitiers',
      headcount: 85,
      since: 1968,
    },
    {
      id: 'atelier-the-clair',
      name: 'Atelier Thé Clair',
      city: 'Nantes',
      activity: 'Boissons au thé biologiques',
      headcount: 4,
      since: 2024,
    },
    {
      id: 'sources-reunies',
      name: 'Embouteillage des Sources Réunies',
      city: 'Lille',
      activity: 'Embouteillage pour marques de distributeur',
      headcount: 620,
      since: 1991,
    },
    {
      id: 'brasserie-quai-nord',
      name: 'Brasserie du Quai Nord',
      city: 'Strasbourg',
      activity: 'Brasserie et limonaderie artisanales',
      headcount: 14,
      since: 2012,
    },
    {
      id: 'avena-vegetal',
      name: 'Avena Végétal',
      city: 'Rennes',
      activity: 'Fabrication de boissons végétales',
      headcount: 27,
      since: 2019,
    },
    {
      id: 'maison-solene',
      name: 'Maison Solène',
      city: 'Aix-en-Provence',
      activity: 'Sirops et infusions',
      headcount: 11,
      since: 2008,
    },
    {
      id: 'pulpe-et-zeste',
      name: 'Pulpe et Zeste',
      city: 'Toulouse',
      activity: 'Jus et boissons aux fruits',
      headcount: 32,
      since: 2015,
    },
    {
      id: 'biscuiterie-moulin-vert',
      name: 'Biscuiterie du Moulin Vert',
      city: 'Dijon',
      activity: 'Biscuiterie',
      headcount: 19,
      since: 2003,
    },
    {
      id: 'nectars-des-alpes',
      name: 'Nectars des Alpes',
      city: 'Grenoble',
      activity: 'Jus et nectars de fruits',
      headcount: 54,
      since: 1996,
    },
    {
      id: 'cidrerie-du-bocage',
      name: 'Cidrerie du Bocage',
      city: 'Caen',
      activity: 'Cidres et boissons pétillantes',
      headcount: 23,
      since: 1982,
    },
    {
      id: 'vitalis-boissons',
      name: 'Vitalis Boissons',
      city: 'Marseille',
      activity: 'Boissons fonctionnelles',
      headcount: 120,
      since: 2011,
    },
    {
      id: 'fermente-et-cie',
      name: 'Fermenté & Cie',
      city: 'Paris',
      activity: 'Kombucha et boissons fermentées',
      headcount: 12,
      since: 2021,
    },
  ].map(makeCompany);

  function registryLine(company) {
    if (!company) return T('msg.registry.none');
    return T('msg.registry.line', {
      activity: company.activity,
      headcount: company.headcountLabel,
      city: company.city,
    });
  }

  /* ====================================================================== *
   * 3. Text normalisation (keeps exact offsets into the original string)
   * ====================================================================== */

  function foldChar(ch) {
    if (ch === 'œ' || ch === 'Œ') return 'oe';
    if (ch === 'ß' || ch === 'ẞ') return 'ss';
    if (ch === 'æ' || ch === 'Æ') return 'ae';
    if (
      ch === '\u2019' ||
      ch === '\u2018' ||
      ch === '\u02bc' ||
      ch === '`' ||
      ch === '\u00b4'
    )
      return "'";
    if (ch === '\n') return '\n';
    if (/\s/.test(ch)) return ' ';
    return ch
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
  function fold(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) out += foldChar(s[i]);
    return out;
  }
  /** Light French stemmer: plural s/x, then feminine e (twice: "protéinées" → "protein"). */
  function stem(w) {
    if (/^\d/.test(w)) return w;
    var s = w;
    if (s.length >= 4 && /[sx]$/.test(s)) s = s.slice(0, -1);
    if (s.length >= 5 && s.charAt(s.length - 1) === 'e') s = s.slice(0, -1);
    if (s.length >= 5 && s.charAt(s.length - 1) === 'e') s = s.slice(0, -1);
    return s;
  }
  /** Tokens are runs of [a-z0-9] in the folded string; start/end are offsets in the ORIGINAL text. */
  function tokenize(text, stemFn) {
    stemFn = stemFn || stem;
    var norm = '';
    var map = [];
    for (var i = 0; i < text.length; i++) {
      var f = foldChar(text[i]);
      for (var k = 0; k < f.length; k++) {
        norm += f[k];
        map.push(i);
      }
    }
    var tokens = [];
    var re = /[a-z0-9]+/g;
    var m;
    while ((m = re.exec(norm))) {
      var start = map[m.index];
      var end = map[m.index + m[0].length - 1] + 1;
      while (end < text.length && /[\u0300-\u036f]/.test(text[end])) end++; // decomposed accents
      tokens.push({
        raw: m[0],
        stem: stemFn(m[0]),
        start: start,
        end: end,
        ns: m.index,
        ne: m.index + m[0].length,
        claimed: false,
      });
    }
    return { norm: norm, tokens: tokens };
  }
  /** Optimal-string-alignment distance, capped use (short words only). */
  function editDistance(a, b) {
    var al = a.length,
      bl = b.length;
    if (Math.abs(al - bl) > 1) return 2;
    var prev2 = null,
      prev = [],
      cur,
      i,
      j;
    for (j = 0; j <= bl; j++) prev[j] = j;
    for (i = 1; i <= al; i++) {
      cur = [i];
      for (j = 1; j <= bl; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (
          prev2 &&
          i > 1 &&
          j > 1 &&
          a.charAt(i - 1) === b.charAt(j - 2) &&
          a.charAt(i - 2) === b.charAt(j - 1)
        ) {
          cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
        }
      }
      prev2 = prev;
      prev = cur;
    }
    return prev[bl];
  }

  /* ====================================================================== *
   * 4. Lexicon
   * ====================================================================== */

  var LEXICON = [];
  var LEX_INDEX = dict(); // first stem → entries
  var LEX_FUZZY = []; // entries whose first word is long enough for typo tolerance

  /** phrases: "a|b c|d" (accents allowed). opts: {weight, note, implies, guard, claim, protein} */
  function lex(slot, value, kind, phrases, opts) {
    opts = opts || {};
    phrases.split('|').forEach(function (p) {
      var toks = tokenize(p).tokens.map(function (t) {
        return { raw: t.raw, stem: t.stem };
      });
      if (!toks.length) return;
      var e = {
        slot: slot,
        value: value,
        kind: kind,
        toks: toks,
        weight: opts.weight != null ? opts.weight : 3,
        note: opts.note,
        implies: opts.implies,
        guard: opts.guard,
        claim: opts.claim,
        protein: !!opts.protein,
      };
      LEXICON.push(e);
      (LEX_INDEX[toks[0].stem] = LEX_INDEX[toks[0].stem] || []).push(e);
      if (toks[0].raw.length >= 7) LEX_FUZZY.push(e);
    });
  }

  // -- everyday words for "arôme" (the jury's point: understand how clients really talk)
  lex('term', 'arome', 'synonym', 'parfum|parfumé', { note: 'parfum' });
  lex('term', 'arome', 'synonym', 'goût|saveur|flaveur', { note: 'gout' });
  lex('term', 'arome', 'synonym', 'truc|machin|quelque chose', {
    note: 'truc',
  });

  // -- families
  lex(
    'family',
    'fruits-rouges',
    'direct',
    'fruits rouges|fruit rouge|fruits des bois|baies rouges|fraise|framboise|cassis|cerise|griotte|groseille|myrtille|cranberry|canneberge|fraize|fraisse|cerize|strawberry|raspberry|cherry',
  );
  lex(
    'family',
    'agrumes',
    'direct',
    'agrumes|agrume|citron|citron vert|citron jaune|citronné|orange|orange sanguine|yuzu|pamplemousse|mandarine|clémentine|bergamote|lime|kumquat|citon|citrron|lemon',
  );
  lex(
    'family',
    'fruits-tropicaux',
    'direct',
    'fruits tropicaux|fruit tropical|fruits exotiques|fruit exotique|tropical|tropicaux|exotique|mangue|fruit de la passion|fruits de la passion|maracuja|ananas|noix de coco|lait de coco|coco|litchi|goyave|banane|papaye|kiwi|mango|pineapple',
  );
  lex('family', 'fruits-tropicaux', 'direct', 'passion', {
    guard: 'possessive',
  });
  lex(
    'family',
    'fruits-du-verger',
    'direct',
    'fruits du verger|fruit du verger|verger|pomme|pomme verte|poire|pêche|pêche blanche|abricot|prune|mirabelle|nectarine|coing|raisin|pome|peach|apple',
  );
  lex('family', 'vanille', 'direct', 'vanille|vanille bourbon|vanilla|vanile');
  lex(
    'family',
    'chocolat',
    'direct',
    'chocolat|chocolat noir|chocolat au lait|chocolat noisette|cacao|choco|chocolate',
  );
  lex(
    'family',
    'cafe-caramel',
    'direct',
    'café|café au lait|café latte|caramel|caramel beurre salé|caramélisé|cappuccino|moka|mocha|expresso|espresso|latte|toffee|caffé|coffee',
  );
  lex(
    'family',
    'menthe-plantes',
    'direct',
    'menthe|menthe poivrée|menthe verte|mentholé|verveine|hibiscus|basilic|camomille|tilleul|fleur de sureau|sureau|lavande|romarin|eucalyptus|gingembre|citronnelle|aux plantes|aux herbes|botanique|floral|mint',
  );
  lex(
    'family',
    'fruite',
    'generic',
    'fruité|fruit|multifruits|multifruit|tutti frutti',
    { weight: 1 },
  );
  // V3: words of the new flavour notes
  lex(
    'family',
    'fruits-rouges',
    'direct',
    'rhubarbe|blueberry|blackcurrant|bleuet|mélange fruits rouges|mélange de fruits rouges|mix fruits rouges|fruits rouges mélangés',
  );
  lex('family', 'fruits-rouges', 'direct', 'mûre|mûres|blackberry', {
    guard: 'ripe',
  });
  lex(
    'family',
    'agrumes',
    'direct',
    'limette|pomelo|grapefruit|pamplemousse rose|orange sanguine|oranges sanguines|sanguine|tarocco|bergamotes',
  );
  lex(
    'family',
    'fruits-tropicaux',
    'direct',
    'lychee|litchis|tamarin|tamarins|tamarind|tamarindo',
  );
  lex('family', 'chocolat', 'direct', 'noisette|noisettes|praliné|hazelnut');
  lex(
    'family',
    'menthe-plantes',
    'direct',
    'cannelle|cardamome|piment|piment doux|paprika|matcha|bissap|ginger|concombre|concombres',
  );
  lex(
    'family',
    'menthe-plantes',
    'direct',
    'rose|roses|eau de rose|pétale de rose|pétales de rose|violette|violettes',
    { guard: 'flower' },
  );

  // -- products
  lex(
    'product',
    'boisson-proteinee',
    'direct',
    'boisson protéinée|protéinée|protéine|whey|gainer|isolat',
    { protein: true },
  );
  lex('product', 'boisson-proteinee', 'signal', 'shaker', {
    weight: 2,
    implies: { format: 'poudre' },
    protein: true,
  });
  lex(
    'product',
    'eau-aromatisee',
    'direct',
    'eau aromatisée|eau infusée|eau parfumée|eau fruitée|eau vitaminée|eau détox',
  );
  lex(
    'product',
    'eau-aromatisee',
    'direct',
    'eau pétillante|eau gazeuse|eau pétillante aromatisée|eau gazeuse aromatisée',
    { implies: { format: 'pret-a-boire' } },
  );
  lex('product', 'eau-aromatisee', 'signal', 'eau', {
    weight: 2,
    guard: 'mix',
  });
  lex(
    'product',
    'soda',
    'direct',
    'soda|limonade|cola|boisson gazeuse|tonic|soft drink',
  );
  lex(
    'product',
    'boisson-energisante',
    'direct',
    'boisson énergisante|énergisante|energy drink|energy|boisson énergétique|énergétique|boisson énergie|pré workout|preworkout',
  );
  lex(
    'product',
    'produit-laitier',
    'direct',
    'produit laitier|laitier|laitière|yaourt|yaourt à boire|yogourt|yoghourt|yahourt|yogurt|yoghurt|lait aromatisé|boisson lactée|lacté|milkshake|milk shake|kéfir|skyr|fromage blanc|lait fermenté',
  );
  lex('product', 'produit-laitier', 'signal', 'lait', {
    weight: 2,
    guard: 'mix',
  });
  lex(
    'product',
    'boisson-vegetale',
    'direct',
    "boisson végétale|végétal|végétaux|lait végétal|avoine|lait d'avoine|boisson avoine|lait d'amande|boisson amande|lait de soja|boisson soja|soja|lait de riz|à base de plantes",
  );
  lex(
    'product',
    'the-infusion',
    'direct',
    'thé|thé glacé|thé froid|thé vert|thé noir|ice tea|iced tea|icetea|infusion|tisane|kombucha|maté|rooibos',
  );
  lex(
    'product',
    'boisson',
    'generic',
    'boisson|drink|breuvage|jus|jus de fruits|jus de fruit|smoothie|cocktail|mocktail|sirop',
    { weight: 1 },
  );

  // -- formats
  lex(
    'format',
    'poudre',
    'direct',
    'poudre|en poudre|poudre à mélanger|poudre à diluer|poudre à reconstituer|à reconstituer|à mélanger|à diluer|instantané|lyophilisé',
  );
  lex('format', 'poudre', 'signal', 'sachet|stick|dosette', { weight: 2 });
  lex(
    'format',
    'pret-a-boire',
    'direct',
    'prêt à boire|prête à boire|rtd|ready to drink',
  );
  lex(
    'format',
    'pret-a-boire',
    'signal',
    'bouteille|canette|cannette|brique|gourde|liquide',
    { weight: 2 },
  );
  lex(
    'format',
    'pret-a-boire',
    'signal',
    'pétillant|pétillante|pétillants|pétillantes|gazeux|gazeuse|bulles',
    { weight: 1 },
  ); // a sparkling drink is ready to drink

  // -- natural
  lex(
    'natural',
    'exige',
    'direct',
    'naturel|naturelle|100 % naturel|arôme naturel|origine naturelle|naturalité',
  );
  lex(
    'natural',
    'exige',
    'signal',
    'clean label|sans arôme artificiel|sans additif|sans artificiel',
    { weight: 2 },
  );
  lex('natural', 'exige', 'signal', 'bio|biologique|agriculture biologique', {
    weight: 2,
    claim: 'bio',
  });

  // -- targets
  lex(
    'target',
    'sportifs',
    'direct',
    'sportifs|sportif|sportive|athlète|sport|fitness|musculation|crossfit|running|coureurs|nutrition sportive|salle de sport|endurance',
  );
  lex(
    'target',
    'famille',
    'direct',
    'famille|familial|enfant|kids|tout-petits|bébé|écoliers|junior',
  );
  lex(
    'target',
    'grand-public',
    'direct',
    'grand public|tout public|tous publics|tout le monde|grande distribution|grande surface|supermarché|gms|marque de distributeur|marques de distributeur|mdd',
  );
  lex(
    'target',
    'grand-public',
    'signal',
    'ados|ado|adolescents|jeunes|étudiants',
    { weight: 2, note: 'ados' },
  );
  lex(
    'target',
    'premium',
    'direct',
    'premium|haut de gamme|bien-être|luxe|épicerie fine|gastronomique|gastronomie|wellness|santé|healthy',
  );

  // -- project stage
  lex(
    'stage',
    'lancement',
    'signal',
    'nouvelle|nouveau|nouvel|nouveauté|sortir|sortie|créer|création|développer',
    { weight: 2 },
  );
  lex(
    'stage',
    'lancement',
    'signal',
    'lancer|lance|lançons|lancement|mise sur le marché',
    { weight: 3 },
  );
  lex(
    'stage',
    'test',
    'signal',
    'teste|tester|testons|idée|essai|essayer|essaie|prototype|pilote|petite série|preuve de concept|poc|expérimenter|explorer|pour voir',
    { weight: 3 },
  );
  lex(
    'stage',
    'production',
    'signal',
    'production|produis|produisons|produit déjà|fabriquons|déjà lancé|déjà en vente|déjà commercialisé|commercialisé|commercialisons|vendons déjà|gamme existante|gamme actuelle|recette existante|recette actuelle|produit existant|produit actuel|reformuler|reformulation|réassort',
    { weight: 3 },
  );
  lex('stage', 'production', 'signal', 'déjà', { weight: 1 });

  // -- taste profile wishes (soft preference)
  lex('profile', 'gourmand', 'direct', 'gourmand', { weight: 1 });
  lex('profile', 'acidulé', 'direct', 'acidulé|acide|piquant', { weight: 1 });
  lex(
    'profile',
    'frais',
    'direct',
    'frais|fraîche|fraîcheur|rafraîchissant|désaltérant',
    { weight: 1 },
  );
  lex('profile', 'doux', 'direct', 'doux|douce|douceur', { weight: 1 });
  lex('profile', 'intense', 'direct', 'intense|puissant|prononcé|corsé', {
    weight: 1,
  });
  lex('profile', 'crémeux', 'direct', 'crémeux|crémeuse|onctueux|onctueuse', {
    weight: 1,
  });
  lex('profile', 'subtil', 'direct', 'subtil|léger|légère|délicat|discret', {
    weight: 1,
  });
  lex('profile', 'rond', 'direct', 'rond|ronde', { weight: 1 });
  lex('profile', 'authentique', 'direct', 'authentique', { weight: 1 });
  lex('profile', 'juteux', 'direct', 'juteux|juteuse', { weight: 1 });

  // -- claims the client states about his own product
  lex(
    'claim',
    'sans-sucre',
    'direct',
    'sans sucre|zéro sucre|0 sucre|sans sucres ajoutés|sans sucre ajouté|sugar free|sugarfree',
  );
  lex('claim', 'vegan', 'direct', 'vegan|végan|végane|végétalien|végétalienne');
  lex('claim', 'halal', 'direct', 'halal');
  lex('claim', 'casher', 'direct', 'casher|kasher|kosher');
  lex('claim', 'sans-allergenes', 'direct', 'sans allergène|hypoallergénique');
  lex('claim', 'sans-gluten', 'direct', 'sans gluten|gluten free');
  lex('claim', 'sans-lactose', 'direct', 'sans lactose');

  /** Words that must never be "corrected" into a lexicon word. */
  var FUZZY_STOP = dict({
    nature: 1,
    natures: 1,
    existent: 1,
    cadette: 1,
    cadettes: 1,
    erotique: 1,
    produits: 1,
    produire: 1,
    passons: 1,
    familier: 1,
    premiere: 1,
    premier: 1,
  });

  function fuzzyOk(tok, lt) {
    if (lt.raw.length < 7 || tok.raw.length < 7) return false;
    if (/\d/.test(tok.raw) || LP.FUZZY_STOP[tok.raw]) return false;
    if (tok.raw.charAt(0) !== lt.raw.charAt(0)) return false;
    if (LP.LEX_INDEX[tok.stem]) return false; // already a known word, never re-interpret it
    return editDistance(tok.stem, lt.stem) <= 1;
  }

  var CLAUSE_BREAK = /[.,;:!?()\n]/;

  function matchAt(tokens, norm, i) {
    var best = null;
    function consider(e) {
      var approx = false;
      for (var k = 0; k < e.toks.length; k++) {
        var t = tokens[i + k];
        if (!t || t.claimed) return;
        if (k > 0 && CLAUSE_BREAK.test(norm.slice(tokens[i + k - 1].ne, t.ns)))
          return;
        if (t.stem === e.toks[k].stem) continue;
        if (fuzzyOk(t, e.toks[k])) {
          approx = true;
          continue;
        }
        return;
      }
      var len = e.toks.length;
      if (
        !best ||
        len > best.len ||
        (len === best.len && best.approx && !approx) ||
        (len === best.len &&
          best.approx === approx &&
          e.weight > best.entry.weight)
      ) {
        best = { entry: e, len: len, approx: approx };
      }
    }
    (LP.LEX_INDEX[tokens[i].stem] || []).forEach(consider);
    if (!best)
      LP.LEX_FUZZY.forEach(function (e) {
        if (fuzzyOk(tokens[i], e.toks[0])) consider(e);
      });
    return best;
  }

  var MIX_WORDS = dict({ dans: 1, avec: 1, au: 1 });
  var POSSESSIVES = dict({
    ma: 1,
    notre: 1,
    sa: 1,
    ta: 1,
    votre: 1,
    leur: 1,
    par: 1,
    avec: 1,
    cette: 1,
    une: 1,
  });
  function guardRejects(guard, tokens, i) {
    var p1 = tokens[i - 1] ? tokens[i - 1].raw : '';
    var p2 = tokens[i - 2] ? tokens[i - 2].raw : '';
    var p3 = tokens[i - 3] ? tokens[i - 3].raw : '';
    if (guard === 'mix') {
      // "à diluer dans de l'eau", "avec du lait", "à l'eau" describe usage, not the product
      if (LP.MIX_WORDS[p1] || LP.MIX_WORDS[p2] || LP.MIX_WORDS[p3]) return true;
      if (LP.lang === 'fr' && p1 === 'l' && p2 === 'a') return true;
      return false;
    }
    if (guard === 'possessive') {
      // "ma passion" is not a fruit
      if (LP.POSSESSIVES[p1]) return true;
      if (LP.lang === 'fr' && p1 === 'la' && p2 !== 'a') return true;
      return false;
    }
    if (guard === 'ripe') {
      // "mangue mûre", "bien mûre": ripe, not blackberry
      if (tokens[i - 1] && tokens[i - 1].fam) return true;
      return !!LP.RIPE_BEFORE[p1];
    }
    if (guard === 'flower') {
      // "un soda rose" is a colour; "à la rose", "framboise rose", "rose et litchi" are flavours
      if (tokens[i - 1] && tokens[i - 1].fam) return false;
      if (
        LP.FLOWER_BEFORE[p1] ||
        (LP.lang === 'fr' && p1 === 'la' && p2 === 'a')
      )
        return false;
      var n1 = tokens[i + 1],
        n2 = tokens[i + 2];
      if (n1 && LP.NOTE_HEADS[n1.raw]) return false;
      if (n1 && LP.AND[n1.raw] && n2 && LP.NOTE_HEADS[n2.raw]) return false;
      return true;
    }
    return false;
  }
  var RIPE_BEFORE = dict({
    bien: 1,
    tres: 1,
    trop: 1,
    plus: 1,
    pas: 1,
    peu: 1,
  });
  var FLOWER_BEFORE = dict({
    de: 1,
    d: 1,
    arome: 1,
    gout: 1,
    saveur: 1,
    parfum: 1,
    note: 1,
    notes: 1,
    et: 1,
    eau: 1,
    petale: 1,
    petales: 1,
    fleur: 1,
    fleurs: 1,
    aux: 1,
  });
  var NOTE_HEADS = dict();
  NOTE_DATA.forEach(function (n) {
    n.x.split('|').forEach(function (a) {
      var t = tokenize(a).tokens[0];
      if (t) NOTE_HEADS[t.raw] = 1;
    });
  });

  /* ---- negation ---- */
  var NEGATORS = dict({
    pas: 1,
    sans: 1,
    ni: 1,
    sauf: 1,
    hors: 1,
    aucun: 1,
    aucune: 1,
    jamais: 1,
    non: 1,
  });
  var NEG_FILLERS = dict({
    de: 1,
    d: 1,
    du: 1,
    des: 1,
    en: 1,
    un: 1,
    une: 1,
    le: 1,
    la: 1,
    les: 1,
    l: 1,
    au: 1,
    aux: 1,
    a: 1,
    trop: 1,
    que: 1,
    ce: 1,
    soit: 1,
    forcement: 1,
    vraiment: 1,
    specialement: 1,
    necessairement: 1,
    obligatoirement: 1,
    besoin: 1,
    oblige: 1,
    obligatoire: 1,
    gout: 1,
    arome: 1,
    saveur: 1,
    parfum: 1,
  });
  var NEGATABLE = dict({
    family: 1,
    product: 1,
    format: 1,
    target: 1,
    profile: 1,
    natural: 1,
  });

  /** Returns the index of the negator token governing the token at `i`, or -1. */
  function negatorBefore(tokens, norm, i) {
    var j = i - 1,
      steps = 0;
    while (j >= 0 && steps <= 4) {
      var t = tokens[j];
      if (
        CLAUSE_BREAK.test(norm.slice(t.ne, tokens[j + 1].ns)) ||
        (t.claimed && !t.term)
      )
        return -1;
      if (LP.NEGATORS[t.raw]) return j;
      if (
        LP.lang === 'fr' &&
        t.raw === 'importe' &&
        tokens[j - 1] &&
        tokens[j - 1].raw === 'peu'
      )
        return j - 1;
      if (!LP.NEG_FILLERS[t.raw]) return -1;
      j--;
      steps++;
    }
    return -1;
  }

  /* ---- quantities: "5 000 bouteilles", "20k sachets par an", "2 millions de canettes" ---- */
  var MULTIPLIERS = dict({
    k: 1e3,
    mille: 1e3,
    millier: 1e3,
    milliers: 1e3,
    million: 1e6,
    millions: 1e6,
    mio: 1e6,
    m: 1e6,
  });
  var NUMBER_WORDS = dict({
    un: 1,
    une: 1,
    deux: 2,
    trois: 3,
    quatre: 4,
    cinq: 5,
    six: 6,
    sept: 7,
    huit: 8,
    neuf: 9,
    dix: 10,
    quinze: 15,
    vingt: 20,
    trente: 30,
    quarante: 40,
    cinquante: 50,
    cent: 100,
    cents: 100,
  });
  /** Unit nouns (singular · plural) of the client's own units, keyed by a stable id. */
  var SRC_UNIT_NOUNS = {
    sachet: { s: 'sachet', p: 'sachets' },
    pot: { s: 'pot', p: 'pots' },
    canette: { s: 'canette', p: 'canettes' },
    bouteille: { s: 'bouteille', p: 'bouteilles' },
    brique: { s: 'brique', p: 'briques' },
    gourde: { s: 'gourde', p: 'gourdes' },
    stick: { s: 'stick', p: 'sticks' },
    dosette: { s: 'dosette', p: 'dosettes' },
    shaker: { s: 'shaker', p: 'shakers' },
    boite: { s: 'boîte', p: 'boîtes' },
    unite: { s: 'unité', p: 'unités' },
    piece: { s: 'pièce', p: 'pièces' },
    dose: { s: 'dose', p: 'doses' },
    portion: { s: 'portion', p: 'portions' },
    litre: { s: 'litre', p: 'litres' },
    hectolitre: { s: 'hectolitre', p: 'hectolitres' },
  };
  var UNIT_NOUNS = dict();
  [
    ['bouteille', 'bouteilles', 'pret-a-boire'],
    ['canette', 'canettes', 'pret-a-boire'],
    ['cannette', 'canettes', 'pret-a-boire'],
    ['brique', 'briques', 'pret-a-boire'],
    ['gourde', 'gourdes', 'pret-a-boire'],
    ['sachet', 'sachets', 'poudre'],
    ['stick', 'sticks', 'poudre'],
    ['dosette', 'dosettes', 'poudre'],
    ['shaker', 'shakers', 'poudre'],
    ['pot', 'pots', null],
    ['boite', 'boîtes', null],
    ['unite', 'unités', null],
    ['piece', 'pièces', null],
    ['dose', 'doses', null],
    ['portion', 'portions', null],
    ['litre', 'litres', 'pret-a-boire', 1000],
    ['hectolitre', 'hectolitres', 'pret-a-boire', 100000],
    ['hl', 'hectolitres', 'pret-a-boire', 100000],
  ].forEach(function (u) {
    UNIT_NOUNS[stem(u[0])] = {
      label: u[1],
      key: unitKeyOf(u[1]),
      format: u[2],
      grams: u[3] || null,
    };
  });
  var MEASURES = dict({
    cl: 10,
    ml: 1,
    l: 1000,
    litre: 1000,
    litres: 1000,
    g: 1,
    gr: 1,
    gramme: 1,
    grammes: 1,
    kg: 1000,
    kilo: 1000,
    kilos: 1000,
  });
  var PERIODS = dict({
    an: 1,
    ans: 1,
    annee: 1,
    mois: 12,
    semaine: 52,
    semaines: 52,
    jour: 365,
    jours: 365,
    trimestre: 4,
  });
  var PERIOD_ADJ = dict({
    annuel: 1,
    annuelle: 1,
    annuels: 1,
    annuelles: 1,
    annuellement: 1,
    mensuel: 12,
    mensuelle: 12,
    mensuels: 12,
    mensuelles: 12,
    hebdomadaire: 52,
    hebdomadaires: 52,
  });
  var PERIOD_LABEL = {
    1: 'an',
    12: 'mois',
    52: 'semaine',
    365: 'jour',
    4: 'trimestre',
  };

  function sepOf(norm, a, b) {
    return norm.slice(a.ne, b.ns);
  }

  /** Parses a number starting at token i. Returns {value, next} (next = index after the number) or null. */
  function parseNumber(tokens, norm, i) {
    var t = tokens[i];
    if (!t || t.claimed) return null;
    var j, value, m;
    if ((m = /^(\d+)(k|m)$/.exec(t.raw))) {
      return {
        value: Number(m[1]) * LP.MULTIPLIERS[m[2]],
        next: i + 1,
        compactM: m[2] === 'm',
      };
    }
    if (/^\d+$/.test(t.raw)) {
      var digits = t.raw;
      j = i + 1;
      if (digits.length <= 3) {
        while (
          tokens[j] &&
          /^\d{3}$/.test(tokens[j].raw) &&
          LP.GROUP.test(sepOf(norm, tokens[j - 1], tokens[j]))
        ) {
          digits += tokens[j].raw;
          j++;
        }
      }
      value = Number(digits);
      if (
        j === i + 1 &&
        tokens[j] &&
        /^[.,]$/.test(sepOf(norm, t, tokens[j]))
      ) {
        var dm = /^(\d{1,2})(k|m)?$/.exec(tokens[j].raw);
        if (dm) {
          value = Number(digits + '.' + dm[1]);
          j++;
          if (dm[2])
            return {
              value: value * LP.MULTIPLIERS[dm[2]],
              next: j,
              compactM: dm[2] === 'm',
            };
        }
      }
    } else if (LP.NUMBER_WORDS[t.raw] != null || LP.THOUSAND_ALONE[t.raw]) {
      if (LP.THOUSAND_ALONE[t.raw]) {
        return { value: 1000, next: i + 1 };
      }
      value = LP.NUMBER_WORDS[t.raw];
      j = i + 1;
      if (tokens[j] && LP.HUNDRED[tokens[j].raw] && value < 10) {
        value *= 100;
        j++;
      }
      if (!tokens[j] || !LP.BIG[tokens[j].raw]) return null; // "un sachet" is not a volume
    } else {
      return null;
    }
    if (
      tokens[j] &&
      LP.MULTIPLIERS[tokens[j].raw] &&
      /^ ?$/.test(sepOf(norm, tokens[j - 1], tokens[j]))
    ) {
      var isM = tokens[j].raw === 'm';
      value *= LP.MULTIPLIERS[tokens[j].raw];
      j++;
      return { value: value, next: j, compactM: isM };
    }
    return { value: value, next: j };
  }

  /** Parses "33 cl", "500g", "1,5 L" at token i → {grams, next} or null. */
  function parseSize(tokens, norm, i) {
    var t = tokens[i];
    if (!t || t.claimed) return null;
    var m = /^(\d+)(cl|ml|l|g|gr|kg)$/.exec(t.raw);
    if (m) return { grams: Number(m[1]) * MEASURES[m[2]], next: i + 1 };
    if (!/^\d+$/.test(t.raw)) return null;
    var value = Number(t.raw),
      j = i + 1;
    if (tokens[j] && /^[.,]$/.test(sepOf(norm, t, tokens[j]))) {
      var dm = /^(\d{1,2})(cl|ml|l|g|gr|kg)?$/.exec(tokens[j].raw);
      if (dm) {
        value = Number(t.raw + '.' + dm[1]);
        j++;
        if (dm[2]) return { grams: value * MEASURES[dm[2]], next: j };
      }
    }
    if (
      tokens[j] &&
      MEASURES[tokens[j].raw] &&
      /^ ?$/.test(sepOf(norm, tokens[j - 1], tokens[j]))
    ) {
      return { grams: value * MEASURES[tokens[j].raw], next: j + 1 };
    }
    return null;
  }

  function parsePeriod(tokens, norm, i) {
    var t = tokens[i];
    if (!t || t.claimed) return null;
    if (LP.PERIOD_ADJ[t.raw])
      return { factor: LP.PERIOD_ADJ[t.raw], next: i + 1 };
    var prevSep = i > 0 ? sepOf(norm, tokens[i - 1], t) : '';
    if (LP.PERIODS[t.raw] && prevSep.indexOf('/') !== -1)
      return { factor: LP.PERIODS[t.raw], next: i + 1 };
    if (LP.PER[t.raw] && tokens[i + 1] && LP.PERIODS[tokens[i + 1].raw])
      return { factor: LP.PERIODS[tokens[i + 1].raw], next: i + 2 };
    if (
      LP.PER[t.raw] &&
      tokens[i + 1] &&
      LP.PER_ART[tokens[i + 1].raw] &&
      tokens[i + 2] &&
      LP.PERIODS[tokens[i + 2].raw]
    )
      return { factor: LP.PERIODS[tokens[i + 2].raw], next: i + 3 };
    if (LP.OVER[t.raw] && tokens[i + 1]) {
      // "sur 12 mois", "sur un an", "sur l'année", "over 12 months"
      var a = tokens[i + 1],
        b = tokens[i + 2];
      if (a.raw === '12' && b && LP.MONTH_WORD[b.raw])
        return { factor: 1, next: i + 3 };
      if (LP.ONE[a.raw] && b && LP.YEAR_WORD[b.raw])
        return { factor: 1, next: i + 3 };
    }
    return null;
  }

  function scanQuantities(text, tokens, norm, found, hints) {
    for (var i = 0; i < tokens.length; i++) {
      var num = parseNumber(tokens, norm, i);
      if (!num) continue;
      var j = num.next;
      if (tokens[j] && LP.UNIT_CONN[tokens[j].raw]) j++;
      var unitTok = tokens[j];
      var unit = unitTok ? LP.UNIT_NOUNS[unitTok.stem] : null;
      if (!unit || num.value < 100) continue;
      var last = j;
      j++;
      var grams = unit.grams,
        factor = null,
        guardLoop = 0;
      while (guardLoop++ < 2) {
        var k = j;
        if (tokens[k] && LP.UNIT_CONN[tokens[k].raw]) k++;
        var size = grams == null ? parseSize(tokens, norm, k) : null;
        if (size) {
          grams = size.grams;
          j = size.next;
          last = j - 1;
          continue;
        }
        var period = factor == null ? parsePeriod(tokens, norm, j) : null;
        if (period) {
          factor = period.factor;
          j = period.next;
          last = j - 1;
          continue;
        }
        break;
      }
      var units = Math.round(num.value * (factor || 1));
      var start = tokens[i].start,
        end = tokens[last].end;
      for (var c = i; c <= last; c++) tokens[c].claimed = true;
      if (hints.unitsPerYear == null) {
        hints.unitsPerYear = units;
        hints.unitKey = unit.key;
        hints.unitLabel = unitNoun(unit.key, true);
        if (grams) hints.unitGrams = grams;
        hints.period = factor ? PERIOD_LABEL[factor] : null;
        hints.stated = Math.round(num.value);
        if (unit.format) hints.format = unit.format;
        hints.label = volumeLabel(hints);
        found.push({
          slot: 'volume',
          value: units,
          kind: 'signal',
          start: start,
          end: end,
          word: text.slice(start, end),
          label: hints.label,
          weight: 2,
          keep: true,
          unitWord: text.slice(unitTok.start, unitTok.end),
          implies: unit.format ? { format: unit.format } : null,
        });
      }
      i = last;
    }
  }

  /* ====================================================================== *
   * 5. Knowledge → understood / deductions / missing / precision
   * ====================================================================== */

  var GENERIC_FACTOR = 0.4; // "fruité" or "boisson" alone: partial knowledge
  var STATUS_THRESHOLDS = { mid: 50, high: 85 };

  function statusOf(precision) {
    return precision >= STATUS_THRESHOLDS.high
      ? LABELS.status.high
      : precision >= STATUS_THRESHOLDS.mid
        ? LABELS.status.mid
        : LABELS.status.low;
  }
  function hasChoices(slots) {
    return (
      !slots.family && slots.familyChoices && slots.familyChoices.length > 0
    );
  }
  function isKnown(slots, slot) {
    return !!slots[slot];
  }
  function isProtein(slots) {
    return slots.product === 'boisson-proteinee' || !!slots.protein;
  }

  function claimOk(ref, claim) {
    if (claim === 'sans-lactose') return ref.allergens.indexOf('lait') === -1;
    if (claim === 'sans-gluten') return ref.allergens.indexOf('gluten') === -1;
    if (claim === 'sans-allergenes') return ref.allergens.length === 0;
    return ref.claims.indexOf(claim) !== -1;
  }

  /** Hard compatibility of a reference with the known slots. `ignore` relaxes product and/or claims. */
  function compatible(ref, slots, ignore) {
    ignore = ignore || {};
    if (slots.family) {
      if (ref.family !== slots.family) return false;
    } else if (
      hasChoices(slots) &&
      slots.familyChoices.indexOf(ref.family) === -1
    )
      return false;
    if (
      !slots.family &&
      slots.excludedFamilies &&
      slots.excludedFamilies.indexOf(ref.family) !== -1
    )
      return false;
    if (slots.format && ref.formats.indexOf(slots.format) === -1) return false;
    if (slots.natural === 'exige' && !ref.natural) return false;
    if (
      !ignore.product &&
      slots.product &&
      ref.usages.indexOf(slots.product) === -1
    )
      return false;
    if (
      !ignore.claims &&
      slots.claims &&
      slots.claims.some(function (c) {
        return !claimOk(ref, c);
      })
    )
      return false;
    return true;
  }
  function candidatesFor(slots, ignore) {
    return CATALOG.filter(function (r) {
      return compatible(r, slots, ignore);
    });
  }

  function optionValues(slots, slot) {
    if (slot === 'family') {
      var base = hasChoices(slots)
        ? FAMILIES.filter(function (f) {
            return slots.familyChoices.indexOf(f) !== -1;
          })
        : FAMILIES.slice();
      var excluded = slots.excludedFamilies || [];
      var kept = base.filter(function (f) {
        return excluded.indexOf(f) === -1;
      });
      return kept.length ? kept : base;
    }
    return VOCAB[slot].slice();
  }
  function fitsOption(ref, slot, value) {
    if (slot === 'family') return ref.family === value;
    if (slot === 'product') return ref.usages.indexOf(value) !== -1;
    if (slot === 'format') return ref.formats.indexOf(value) !== -1;
    if (slot === 'natural') return value === 'indifferent' ? true : ref.natural;
    if (slot === 'target') return ref.targets.indexOf(value) !== -1;
    return true;
  }

  /**
   * Impact of asking `slot` now = expected share of the remaining compatible references that the answer
   * eliminates. Each option is weighted by the share of references it keeps (an option that keeps nothing is
   * not a likely answer). 0 = the answer cannot separate anything, 1 = the answer isolates one reference.
   */
  function slotImpact(slots, slot) {
    var pool = candidatesFor(slots);
    if (!pool.length)
      pool = candidatesFor(slots, { product: true, claims: true });
    if (!pool.length) pool = CATALOG;
    var base = slots.taste && slots.taste.notes && slots.taste.notes[0];
    if (base) {
      // once a note is chosen, the references that carry it are the ones the answers must separate
      var held = pool.filter(function (r) {
        return r.noteIds.indexOf(base) !== -1;
      });
      if (held.length >= 2) pool = held;
    }
    var options = optionValues(slots, slot);
    var counts = options.map(function (o) {
      return pool.filter(function (r) {
        return fitsOption(r, slot, o);
      }).length;
    });
    var total = counts.reduce(function (s, n) {
      return s + n;
    }, 0);
    if (!total)
      return { impact: 0, pool: pool.length, counts: counts, options: options };
    var expectedLeft =
      counts.reduce(function (s, n) {
        return s + n * n;
      }, 0) / total;
    var impact = Math.max(0, 1 - expectedLeft / pool.length);
    return {
      impact: Math.round(impact * 1000) / 1000,
      pool: pool.length,
      counts: counts,
      options: options,
    };
  }

  /**
   * Open slots, best question first. V3: the slots that filter the catalogue (family, product, format, natural) come by
   * impact; the target only re-ranks references (it never removes one), so it is asked after them.
   */
  var SOFT_SLOTS = { target: 1 };
  function rankOpenSlots(slots, skipped) {
    skipped = skipped || [];
    return QUESTION_SLOTS.filter(function (s) {
      return !isKnown(slots, s) && skipped.indexOf(s) === -1;
    })
      .map(function (s) {
        var r = slotImpact(slots, s);
        r.slot = s;
        r.order = QUESTION_SLOTS.indexOf(s);
        r.soft = !!SOFT_SLOTS[s];
        return r;
      })
      .sort(function (a, b) {
        return a.soft - b.soft || b.impact - a.impact || a.order - b.order;
      });
  }
  function missingSlots(slots) {
    // Skipped questions stay "missing": the information is still not known.
    return rankOpenSlots(slots, []).map(function (r) {
      return r.slot;
    });
  }

  /** Quotes of the current locale around the client's words: « … » · “…” · „…“ · «…». */
  function q(word) {
    if (LANG === 'fr') return '« ' + word + ' »';
    if (LANG === 'en') return '\u201c' + word + '\u201d';
    if (LANG === 'de' && LOCALE !== 'de-CH') return '\u201e' + word + '\u201c';
    return '«' + word + '»';
  }
  function first(list) {
    return list && list.length ? list[0] : null;
  }

  function buildUnderstood(slots, sources, kinds, answers, hints) {
    sources = sources || {};
    kinds = kinds || {};
    answers = answers || {};
    var chips = [];
    function push(slot, value, label, from, kind, extra) {
      var chip = {
        slot: slot,
        value: value,
        label: label,
        from: uniq(from || []),
        kind: kind,
        source:
          Object.prototype.hasOwnProperty.call(answers, slot) &&
          answers[slot] === value
            ? 'answer'
            : 'text',
      };
      if (extra)
        Object.keys(extra).forEach(function (k) {
          chip[k] = extra[k];
        });
      chips.push(chip);
    }
    if (sources.term && sources.term.length)
      push('term', 'arome', LABELS.chip.term.arome, sources.term, 'synonym', {
        note: sources.termNoteKey
          ? T('msg.termNote.' + sources.termNoteKey)
          : sources.termNote,
      });
    if (slots.family) {
      push(
        'family',
        slots.family,
        LABELS.family[slots.family],
        (sources.family || []).concat(sources.familyGeneric || []),
        kinds.family || 'direct',
      );
    } else if (hasChoices(slots)) {
      if (
        slots.familyGroup === 'fruite' &&
        slots.familyChoices.length === FRUIT_FAMILIES.length
      ) {
        push(
          'family',
          'fruite',
          LABELS.chip.familyGroup.fruite,
          sources.familyGeneric || [],
          'generic',
          { choices: slots.familyChoices.slice() },
        );
      } else {
        var names = slots.familyChoices.map(function (f) {
          return LABELS.family[f];
        });
        var chain =
          names[0] +
          (names.length > 1
            ? ' ' +
              S('msg.word.or') +
              ' ' +
              names
                .slice(1)
                .map(lc)
                .join(' ' + S('msg.word.or') + ' ')
            : '');
        push(
          'family',
          'choix',
          T('msg.understood.choices', { list: chain }),
          (sources.family || []).concat(sources.familyGeneric || []),
          'generic',
          { choices: slots.familyChoices.slice() },
        );
      }
    }
    if (slots.excludedFamilies && slots.excludedFamilies.length) {
      slots.excludedFamilies.forEach(function (f) {
        push(
          'family',
          f,
          T('msg.understood.without', { family: lc(LABELS.family[f]) }),
          (sources.excluded && sources.excluded[f]) || [],
          'direct',
          { negated: true },
        );
      });
    }
    if (slots.product)
      push(
        'product',
        slots.product,
        LABELS.product[slots.product],
        (sources.product || []).concat(sources.productGeneric || []),
        kinds.product || 'direct',
      );
    else if (slots.productGroup)
      push(
        'product',
        'boisson',
        LABELS.chip.productGroup.boisson,
        sources.productGeneric || [],
        'generic',
      );
    if (slots.protein && slots.product !== 'boisson-proteinee')
      push(
        'protein',
        true,
        LABELS.chip.protein,
        sources.protein || [],
        'signal',
      );
    if (slots.format)
      push(
        'format',
        slots.format,
        LABELS.format[slots.format],
        sources.format || [],
        kinds.format || 'direct',
      );
    if (slots.natural)
      push(
        'natural',
        slots.natural,
        LABELS.chip.natural[slots.natural],
        sources.natural || [],
        kinds.natural || 'direct',
      );
    if (slots.target)
      push(
        'target',
        slots.target,
        LABELS.target[slots.target],
        sources.target || [],
        kinds.target || 'direct',
      );
    (slots.profile || []).forEach(function (p) {
      push(
        'profile',
        p,
        T('msg.understood.profile', { profile: lc(LABELS.profile[p] || p) }),
        (sources.profile && sources.profile[p]) || [],
        'direct',
      );
    });
    (slots.claims || []).forEach(function (c) {
      push(
        'claim',
        c,
        LABELS.chip.claims[c] || c,
        (sources.claims && sources.claims[c]) || [],
        'direct',
      );
    });
    if (slots.stage)
      push(
        'stage',
        slots.stage,
        LABELS.stage[slots.stage],
        sources.stage || [],
        'signal',
      );
    if (hints && hints.unitsPerYear != null)
      push(
        'volume',
        hints.unitsPerYear,
        volumeLabel(hints),
        sources.volume || [],
        'signal',
      );
    return chips;
  }

  /** « 5 000 bouteilles par an » in the current language, from the numbers of the hint (never from a stored sentence). */
  function volumeLabel(h) {
    if (!h || h.unitsPerYear == null) return null;
    var key = h.unitKey || unitKeyOf(h.unitLabel) || 'unite';
    var unit = unitNoun(key, true);
    var period = h.period && h.period !== 'an' ? h.period : null;
    if (period && h.stated != null)
      return T('msg.volume.perPeriod', {
        stated: nf(h.stated),
        unit: unit,
        period: S('msg.period.' + period),
        units: nf(h.unitsPerYear),
      });
    return T(h.period === 'an' ? 'msg.volume.perYear' : 'msg.volume.plain', {
      units: nf(h.unitsPerYear),
      unit: unit,
    });
  }

  /** Bare note name inside a label mention: « fraise et basilic » · « strawberry and basil » · « Erdbeer-Basilikum » (German compound). */
  function mentionSubject(ids) {
    if (LANG === 'de')
      return ids
        .map(function (id) {
          return FLAT['notes.' + id + '.c'] || noteForm(id, 'l');
        })
        .join('-');
    var names = ids.map(function (id) {
      return id === 'fruits-rouges-melange'
        ? lc(LABELS.family['fruits-rouges'])
        : lower(noteForm(id, 'l'));
    });
    var x = names.join(' ' + S('msg.word.and') + ' ');
    if (LANG === 'es') x = x.replace(/ y (?=h?i(?![aeou]))/g, ' e ');
    if (LANG === 'fr') x = (/^[aeiouhàâéèêîôû]/i.test(x) ? "d'" : 'de ') + x;
    return x;
  }

  /** Rule-based deductions. Every rule is listed here; each returns a true statement and its plain reason (msg.deduce.*). */
  function deduce(slots, sources, kinds, hints) {
    sources = sources || {};
    kinds = kinds || {};
    hints = hints || {};
    var out = [];
    function push(id, key, v, from, becauseKey, prefixKey) {
      var because = fill(
        S('msg.deduce.' + (becauseKey || key) + '.because'),
        v,
      );
      if (prefixKey) because = fill(S('msg.deduce.' + prefixKey), v) + because;
      out.push({
        id: id,
        label: T('msg.deduce.' + key + '.label', v),
        because: ty(because),
        from: from,
      });
    }
    var w;
    var famLc = slots.family ? lc(LABELS.family[slots.family]) : '';

    if ((w = first(sources.term)))
      push('terme-arome', 'termeArome', { w: q(w) }, ['term']);
    if (
      slots.family &&
      slots.familyGroup &&
      first(sources.familyGeneric) &&
      first(sources.family)
    ) {
      push(
        'famille-precisee',
        'famillePrecisee',
        {
          family: famLc,
          generic: q(first(sources.familyGeneric)),
          specific: q(first(sources.family)),
          n: candidatesFor({ family: slots.family }).length,
        },
        ['family'],
      );
    } else if (
      hasChoices(slots) &&
      slots.familyGroup === 'fruite' &&
      slots.familyChoices.length === FRUIT_FAMILIES.length
    ) {
      push(
        'famille-fruitee',
        'familleFruitee',
        { w: q(first(sources.familyGeneric) || S('msg.word.fruity')) },
        ['family'],
      );
    } else if (hasChoices(slots)) {
      push(
        'famille-a-choisir',
        'familleAChoisir',
        {
          list: joinOr(
            slots.familyChoices.map(function (f) {
              return lc(LABELS.family[f]);
            }),
          ),
        },
        ['family'],
      );
    }
    if (slots.excludedFamilies && slots.excludedFamilies.length) {
      push(
        'famille-ecartee',
        'familleEcartee',
        {
          list: joinAnd(
            slots.excludedFamilies.map(function (f) {
              return lc(LABELS.family[f]);
            }),
          ),
        },
        ['family'],
      );
    }
    if (isProtein(slots))
      push('masquer-proteines', 'masquerProteines', {}, ['product']);
    if (slots.format === 'poudre') {
      w = kinds.format === 'signal' ? first(sources.format) : null;
      push(
        'format-poudre',
        'formatPoudre',
        { w: w ? q(w) : '' },
        ['format'],
        null,
        w ? 'formatPoudre.said' : 'formatPoudre.plain',
      );
    } else if (slots.format === 'pret-a-boire') {
      w = kinds.format === 'signal' ? first(sources.format) : null;
      push(
        'format-pret-a-boire',
        'formatPab',
        { w: w ? q(w) : '' },
        ['format'],
        null,
        w ? 'formatPab.said' : 'formatPab.plain',
      );
    }
    if (slots.claims && slots.claims.indexOf('bio') !== -1) {
      push(
        'bio-naturel',
        'bioNaturel',
        { w: q(first(sources.claims && sources.claims.bio) || 'bio') },
        ['natural', 'claim'],
      );
    }
    if (slots.natural === 'exige') {
      var mIds =
        slots.taste && slots.taste.notes && slots.taste.notes.length
          ? slots.taste.notes.slice(0, 2)
          : slots.family === 'fruits-rouges'
            ? ['fruits-rouges-melange']
            : slots.family && FAMILY_META[slots.family].notes.length === 1
              ? FAMILY_META[slots.family].notes
              : [];
      if (mIds.length)
        push(
          'mention-naturel',
          'mentionNaturel',
          { mention: fill(S('msg.mentionOf'), { x: mentionSubject(mIds) }) },
          ['natural'],
        );
      else
        push(
          'mention-naturel',
          'mentionNaturelGeneric',
          {},
          ['natural'],
          'mentionNaturel',
        );
    } else if (slots.natural === 'indifferent') {
      push('naturel-libre', 'naturelLibre', {}, ['natural']);
    }
    if (slots.target === 'famille')
      push('cible-famille', 'cibleFamille', {}, ['target']);
    else if (slots.target === 'sportifs')
      push('cible-sportifs', 'cibleSportifs', {}, ['target']);
    else if (slots.target === 'grand-public') {
      w = kinds.target === 'signal' ? first(sources.target) : null;
      push(
        'cible-grand-public',
        'cibleGrandPublic',
        { w: w ? q(w) : '' },
        ['target'],
        null,
        w ? 'cibleGrandPublic.said' : null,
      );
    } else if (slots.target === 'premium')
      push('cible-premium', 'ciblePremium', {}, ['target']);
    (slots.profile || []).forEach(function (p) {
      var pl = lc(LABELS.profile[p] || p);
      push(
        'profil-' + fold(p),
        'profil',
        {
          profile: pl,
          w: q(first(sources.profile && sources.profile[p]) || pl),
        },
        ['profile'],
      );
    });
    (slots.claims || []).forEach(function (c) {
      if (c === 'bio') return;
      var cl = lc(LABELS.chip.claims[c] || c);
      push(
        'critere-' + c,
        'critere',
        { claim: cl, w: q(first(sources.claims && sources.claims[c]) || cl) },
        ['claim'],
      );
    });
    if (slots.stage) {
      w = first(sources.stage);
      push(
        'stade-' + slots.stage,
        slots.stage === 'lancement'
          ? 'stadeLancement'
          : slots.stage === 'test'
            ? 'stadeTest'
            : 'stadeProduction',
        { w: w ? q(w) : '' },
        ['stage'],
        null,
        w ? 'youSay' : null,
      );
    }
    if (hints.unitsPerYear != null)
      push(
        'volume-annonce',
        'volumeAnnonce',
        { volume: plain(volumeLabel(hints)) },
        ['volume'],
      );
    if (slots.family || hasChoices(slots) || slots.product || slots.format) {
      var n = candidatesFor(slots).length;
      push(
        'candidats',
        n > 1 ? 'candidats' : n === 1 ? 'candidatsOne' : 'candidatsNone',
        { n: n, total: CATALOG.length },
        ['catalogue'],
      );
    }
    return out;
  }

  /* ---- V3: taste status, precision with the project, missing items ---- */
  var PRECISION_V3 = {
    taste: 25,
    product: 15,
    format: 15,
    natural: 10,
    target: 10,
    company: 5,
    stage: 5,
    volume: 15,
  };
  var TASTE_POINTS = {
    complete: 25,
    custom: 20,
    base: 20,
    family: 12,
    generic: 5,
    none: 0,
  };
  var CUSTOM_FACTOR = 0.8;

  function noteLabelList(ids) {
    var w = ids.map(function (id, i) {
      return i ? lc(NOTE_BY_ID[id].label) : NOTE_BY_ID[id].label;
    });
    var x =
      w.length > 2
        ? w.slice(0, -1).join(', ') +
          ' ' +
          S('msg.word.and') +
          ' ' +
          w[w.length - 1]
        : w.join(' ' + S('msg.word.and') + ' ');
    return LANG === 'es' ? x.replace(/ y (?=h?i(?![aeou]))/gi, ' e ') : x;
  }

  /** Where the taste block stands: what is known, what the next taste questions are, a label for chips. */
  function tasteInfo(slots, skipped) {
    skipped = skipped || [];
    var t = slots.taste || { mode: null, notes: [] };
    var notes = (t.notes || []).filter(function (id) {
      return !!NOTE_BY_ID[id];
    });
    var custom = t.custom || null;
    var mode = t.mode || null;
    var pending = [];
    var needNote = !notes.length && !custom && skipped.indexOf('note') === -1;
    if (!mode && skipped.indexOf('tasteMode') === -1 && needNote)
      pending.push('tasteMode');
    if (needNote) pending.push('note');
    if (
      mode === 'accord' &&
      notes.length < 2 &&
      !(notes.length === 1 && custom) &&
      skipped.indexOf('pairing') === -1 &&
      skipped.indexOf('note') === -1
    )
      pending.push('pairing');
    var complete =
      !pending.length &&
      (notes.length > 0 || !!custom) &&
      !(
        mode === 'accord' &&
        notes.length === 1 &&
        !custom &&
        skipped.indexOf('pairing') === -1
      );
    var level = complete
      ? custom
        ? 'custom'
        : 'complete'
      : mode === 'accord' && notes.length === 1
        ? 'base'
        : slots.family || t.choices
          ? 'family'
          : hasChoices(slots) || slots.familyGroup
            ? 'generic'
            : 'none';
    if (!complete && notes.length === 1 && mode !== 'accord')
      level = 'complete'; // defensive: one note is a taste
    var label = null;
    if (notes.length >= 2) label = noteLabelList(notes.slice(0, 6));
    else if (notes.length === 1 && custom)
      label = T('msg.taste.withCustom', {
        note: NOTE_BY_ID[notes[0]].label,
        custom: custom,
      });
    else if (notes.length === 1) label = NOTE_BY_ID[notes[0]].label;
    else if (custom) label = T('msg.understood.custom', { text: custom });
    else if (slots.family) label = LABELS.family[slots.family];
    var base = notes.length ? NOTE_BY_ID[notes[0]] : null;
    return {
      mode: mode,
      notes: notes.slice(),
      custom: custom,
      choices: t.choices ? t.choices.slice() : null,
      complete: complete,
      pending: pending,
      level: level,
      label: label,
      colors: notes.map(function (id) {
        return NOTE_BY_ID[id].color;
      }),
      color: base
        ? base.color
        : slots.family
          ? FAMILY_META[slots.family].color
          : null,
      ink: base
        ? base.ink
        : slots.family
          ? FAMILY_META[slots.family].ink
          : null,
      icon: base ? base.icon : slots.family || null,
    };
  }

  function validProject(p) {
    return p && typeof p === 'object' ? p : null;
  }
  /** Facts of the « Votre projet » panel. Without a project, stage and volume come from the text. */
  function projectFacts(project, slots, hints) {
    var p = validProject(project);
    hints = hints || {};
    var company = !!(
      p &&
      (p.company || p.companyName) &&
      (p.contact || p.contactName || p.email)
    );
    var stage = !!(p && STAGES.indexOf(p.stage) !== -1) || !!slots.stage;
    var units =
      p && p.unitsPerYear != null && p.unitsPerYear !== ''
        ? Number(p.unitsPerYear)
        : hints.unitsPerYear || 0;
    var volume = !(p && p.volumeUnknown) && isNum(units) && units > 0;
    return {
      company: company,
      stage: stage,
      volume: volume,
      volumeUnknown: !!(p && p.volumeUnknown),
    };
  }

  function precisionV3(slots, hints, project, taste, custom) {
    custom = custom || {};
    var facts = projectFacts(project, slots, hints);
    var W = PRECISION_V3,
      parts = [];
    function part(slot, earned, state, group) {
      parts.push({
        slot: slot,
        label: LABELS.slot[slot],
        weight: W[slot],
        earned: Math.round(earned * 10) / 10,
        state: state,
        group: group,
      });
    }
    var tp = TASTE_POINTS[taste.level] || 0;
    part(
      'taste',
      tp,
      taste.level === 'complete'
        ? 'known'
        : taste.level === 'none'
          ? 'missing'
          : taste.level === 'generic'
            ? 'generic'
            : 'partial',
      'produit',
    );
    part(
      'product',
      slots.product
        ? W.product
        : custom.product
          ? W.product * CUSTOM_FACTOR
          : slots.productGroup
            ? W.product * GENERIC_FACTOR
            : 0,
      slots.product
        ? 'known'
        : custom.product
          ? 'partial'
          : slots.productGroup
            ? 'generic'
            : 'missing',
      'produit',
    );
    part(
      'format',
      slots.format ? W.format : 0,
      slots.format ? 'known' : 'missing',
      'produit',
    );
    part(
      'natural',
      slots.natural ? W.natural : 0,
      slots.natural ? 'known' : 'missing',
      'produit',
    );
    part(
      'target',
      slots.target ? W.target : custom.target ? W.target * CUSTOM_FACTOR : 0,
      slots.target ? 'known' : custom.target ? 'partial' : 'missing',
      'produit',
    );
    part(
      'company',
      facts.company ? W.company : 0,
      facts.company ? 'known' : 'missing',
      'projet',
    );
    part(
      'stage',
      facts.stage ? W.stage : 0,
      facts.stage ? 'known' : 'missing',
      'projet',
    );
    part(
      'volume',
      facts.volume ? W.volume : 0,
      facts.volume ? 'known' : facts.volumeUnknown ? 'unknown' : 'missing',
      'projet',
    );
    var total = Math.round(
      parts.reduce(function (s, p) {
        return s + p.earned;
      }, 0),
    );
    return {
      precision: Math.max(0, Math.min(100, total)),
      parts: parts,
      facts: facts,
    };
  }

  function missingV3(slots, taste, facts, custom) {
    custom = custom || {};
    var out = [];
    if (!taste.complete)
      out.push(slots.family || taste.choices ? 'taste' : 'family');
    rankOpenSlots(slots, []).forEach(function (r) {
      if (r.slot === 'family' || custom[r.slot]) return;
      out.push(r.slot);
    });
    if (!facts.company) out.push('company');
    if (!facts.stage) out.push('stage');
    if (!facts.volume) out.push('volume');
    return out;
  }
  function missingDetailOf(slot, taste) {
    var group =
      slot === 'company' || slot === 'stage' || slot === 'volume'
        ? 'projet'
        : 'produit';
    var label =
      slot === 'taste' &&
      taste.pending.indexOf('pairing') !== -1 &&
      taste.notes.length
        ? LABELS.missing.tastePairing
        : LABELS.missing[slot];
    var question = QUESTIONS[slot]
      ? QUESTIONS[slot].title
      : slot === 'taste'
        ? taste.pending.indexOf('pairing') !== -1 && taste.notes.length
          ? pairingTitle(taste.notes[0])
          : QUESTIONS.note.title
        : COPY.projectTitle;
    return { slot: slot, label: label, question: question, group: group };
  }
  function pairingTitle(noteId) {
    return ty(
      fill(S('questions.pairing.title'), {
        phrase: noteForm(noteId, 'p'),
        dat: noteForm(noteId, 'd'),
        a: noteForm(noteId, 'a'),
      }),
    );
  }
  /** Grammatical gender of a reference name in the current language ('f' | 'm' | 'n'), for agreement. */
  function refGender(ref) {
    if (!ref) return 'm';
    if (LANG === 'fr') return ref.gender;
    return FLAT['refs.' + ref.id + '.g'] || 'm';
  }
  /** « votre » · « your » · « Ihre/Ihr » · « su » · « della Sua / del Suo » before a reference name. */
  function possVars(ref) {
    var g = refGender(ref),
      k = g === 'f' ? 'f' : g === 'p' && FLAT['msg.poss.p'] != null ? 'p' : 'm'; // 'p': plural names (« ai Suoi Frutti rossi »)
    return {
      poss: S('msg.poss.' + k),
      possNear: S('msg.possNear.' + k),
      name: ref ? ref.name : S('msg.poss.reference'),
    };
  }
  /** The words of a modifier: the client's own words when they wrote in the current language, else the canonical label. */
  function modWords(m, gender) {
    if (m.label && (!m.lang || m.lang === LANG)) return m.label;
    return lc(modifierLabel(m, gender));
  }
  /** Anchor order with its labels in the current language (they are recomputed, never stored). */
  function anchorView(anchor) {
    if (!anchor) return null;
    var a = clone(anchor),
      d = anchor.createdAt ? new Date(anchor.createdAt) : null,
      now = today();
    a.label = orderLabel({
      id: anchor.orderId,
      number: anchor.number,
      refId: anchor.refId,
    });
    if (d) {
      a.agoLabel = agoLabel(d, now);
      a.dateLabel = dateLabel(d, now);
    }
    return a;
  }

  /** V3 chips and deductions added on top of the V2 ones (taste, custom answers, anchor order, modifiers). */
  function decorateUnderstood(
    chips,
    slots,
    sources,
    kinds,
    answers,
    taste,
    ctx,
  ) {
    var out = chips.slice();
    var hasTaste = taste.notes.length || taste.custom;
    if (hasTaste) {
      var idx = -1;
      out.forEach(function (c, i) {
        if (idx === -1 && c.slot === 'family' && !c.negated) idx = i;
      });
      var fromAnswer =
        own(answers, 'note') ||
        own(answers, 'pairing') ||
        own(answers, 'tasteMode') ||
        own(ctx.custom || {}, 'note') ||
        own(ctx.custom || {}, 'pairing');
      var chip = {
        slot: 'taste',
        value: taste.notes.length ? taste.notes.join('+') : 'custom',
        label:
          taste.custom && !taste.notes.length
            ? taste.label
            : taste.mode === 'accord' && taste.notes.length >= 1
              ? T('msg.understood.accord', { taste: lc(taste.label) })
              : taste.label,
        from: uniq((sources.taste || []).concat([])),
        kind: kinds.taste === 'history' ? 'history' : 'direct',
        source:
          kinds.taste === 'history' && !fromAnswer
            ? 'order'
            : fromAnswer
              ? 'answer'
              : 'text',
        mode: taste.mode,
        notes: taste.notes.slice(),
        color: taste.color,
        ink: taste.ink,
        icon: taste.icon,
        colors: taste.colors.slice(),
      };
      if (taste.custom) chip.custom = taste.custom;
      if (fromAnswer) chip.from = [];
      if (idx === -1)
        out.splice(sources.term && sources.term.length ? 1 : 0, 0, chip);
      else out[idx] = chip;
    }
    var cust = ctx.custom || {};
    ['product', 'target'].forEach(function (slot) {
      if (!cust[slot] || slots[slot]) return;
      out.push({
        slot: slot,
        value: 'custom',
        label: T('msg.understood.custom', { text: cust[slot] }),
        from: [],
        kind: 'direct',
        source: 'answer',
        custom: cust[slot],
      });
    });
    out.forEach(function (c) {
      if (kinds[c.slot] === 'history' && c.source === 'text') {
        c.source = 'order';
        c.from = [];
      }
    });
    var anchor = anchorView(ctx.anchor);
    if (anchor)
      out.unshift({
        slot: 'anchor',
        value: anchor.orderId,
        label: anchor.label,
        from: [],
        kind: 'history',
        source: 'order',
      });
    var ar = anchor ? getRef(anchor.refId) : null;
    (ctx.modifiers || []).forEach(function (m) {
      var ml = modWords(m, refGender(ar));
      out.push({
        slot: 'modifier',
        value: m.attr,
        label: ty(ml.charAt(0).toUpperCase() + ml.slice(1)),
        from: m.label ? [m.label] : [],
        kind: 'modifier',
        source: 'text',
        dir: m.dir,
        strength: m.strength,
      });
    });
    return out;
  }

  function tasteDeductions(slots, sources, answers, taste, ctx) {
    var out = [];
    function push(id, key, v, from, prefix) {
      var because = fill(S('msg.taste.' + key + '.because'), v);
      if (prefix) because = fill(S('msg.taste.' + prefix), v) + because;
      out.push({
        id: id,
        label: T('msg.taste.' + key + '.label', v),
        because: ty(because),
        from: from,
      });
    }
    var said =
      sources.taste &&
      sources.taste.length &&
      !own(answers, 'note') &&
      !own(answers, 'pairing')
        ? first(sources.taste)
        : null;
    if (taste.notes.length >= 2) {
      var a = NOTE_BY_ID[taste.notes[0]],
        b = NOTE_BY_ID[taste.notes[1]];
      push(
        'saveur-accord',
        'accord',
        { taste: lc(taste.label), a: a.phrase, b: b.phrase, base: lc(a.label) },
        ['taste'],
        said ? 'accordSaid' : 'accordPlain',
      );
    } else if (taste.notes.length === 1 && taste.mode === 'accord') {
      var n = NOTE_BY_ID[taste.notes[0]];
      if (taste.custom)
        push(
          'saveur-accord',
          'accordCustom',
          { note: lc(n.label), custom: taste.custom, q: q(taste.custom) },
          ['taste'],
        );
      else
        push(
          'saveur-accord-a-choisir',
          'accordOpen',
          {
            phrase: n.phrase,
            dat: noteForm(n.id, 'd'),
            a: noteForm(n.id, 'a'),
          },
          ['taste'],
        );
    } else if (taste.notes.length === 1) {
      var u = NOTE_BY_ID[taste.notes[0]];
      if (u.id === 'fruits-rouges-melange')
        push('saveur-unique', 'blend', {}, ['taste']);
      else
        push(
          'saveur-unique',
          said ? 'uniqueSaid' : 'unique',
          { note: lc(u.label), phrase: u.phrase, w: said ? q(said) : '' },
          ['taste'],
        );
    } else if (taste.custom) {
      push(
        'saveur-personnalisee',
        slots.family ? 'customFamily' : 'custom',
        {
          custom: taste.custom,
          q: q(taste.custom),
          family: slots.family ? lc(LABELS.family[slots.family]) : '',
        },
        ['taste'],
      );
    }
    var anchor = anchorView(ctx.anchor);
    if (anchor) {
      var ar = getRef(anchor.refId);
      push(
        'ancre-commande',
        anchor.qtyKg ? 'anchor' : 'anchorNoQty',
        {
          date: anchor.dateLabel,
          number: anchor.number,
          name: ar ? ar.name : '',
          qty: anchor.qtyKg ? nfKg(anchor.qtyKg) : '',
        },
        ['anchor'],
      );
      (ctx.modifiers || []).forEach(function (m) {
        if (m.attr === 'naturel') return;
        var g = refGender(ar),
          pv = possVars(ar);
        push(
          'modificateur-' + m.attr,
          m.strength > 1 ? 'modifierStrong' : 'modifier',
          {
            delta: modifierLabel(m, g),
            poss: pv.poss,
            name: pv.name,
            w: q(modWords(m, g)),
            deltaFp: lc(modifierLabel(m, 'fp')),
          },
          ['modifier'],
        );
      });
    }
    return out;
  }

  function summarise(slots, sources, kinds, answers, hints, ctx) {
    ctx = ctx || {};
    answers = answers || {};
    var taste = tasteInfo(slots, ctx.skipped || []);
    var p = precisionV3(slots, hints, ctx.project, taste, ctx.custom);
    var missing = missingV3(slots, taste, p.facts, ctx.custom);
    var deductions = deduce(slots, sources, kinds, hints);
    if (taste.notes.length)
      deductions = deductions.filter(function (d) {
        return d.id !== 'famille-a-choisir';
      });
    var extra = tasteDeductions(slots, sources || {}, answers, taste, ctx);
    var at = deductions.length && deductions[0].id === 'terme-arome' ? 1 : 0;
    deductions = deductions.slice(0, at).concat(extra, deductions.slice(at));
    return {
      understood: decorateUnderstood(
        buildUnderstood(slots, sources, kinds, answers, hints),
        slots,
        sources || {},
        kinds || {},
        answers,
        taste,
        ctx,
      ),
      deductions: deductions,
      missing: missing,
      missingDetail: missing.map(function (s) {
        return missingDetailOf(s, taste);
      }),
      precision: p.precision,
      precisionParts: p.parts,
      status: statusOf(p.precision),
      taste: taste,
    };
  }

  /* ====================================================================== *
   * 5b. V3 — modifiers (« un peu moins sucrée »), history cues, taste extraction
   * ====================================================================== */

  var MOD_INTENSIFIERS = dict({
    legerement: 1,
    encore: 1,
    beaucoup: 2,
    bien: 2,
    nettement: 2,
    vraiment: 2,
    franchement: 2,
    nettemment: 2,
  });
  var MOD_ADJ = [
    { attr: 'sucre', re: /^sucre(e|s|es)?$/ },
    { attr: 'fruite', re: /^fruite(e|s|es)?$/ },
    {
      attr: 'intensite',
      re: /^(intense|intenses|fort|forte|forts|fortes|puissant|puissante|corse|corsee|prononce|prononcee|marque|marquee)$/,
    },
    {
      attr: 'acidite',
      re: /^(acide|acides|acidule|acidulee|acidules|acidulees|vif|vive)$/,
    },
    {
      attr: 'fraicheur',
      re: /^(frais|fraiche|fraiches|rafraichissant|rafraichissante)$/,
    },
    {
      attr: 'gourmand',
      re: /^(gourmand|gourmande|gourmands|gourmandes|rond|ronde|cremeux|cremeuse)$/,
    },
    {
      attr: 'intensite',
      invert: true,
      re: /^(doux|douce|douces|leger|legere|legers|legeres|subtil|subtile|discret|discrete)$/,
    },
    { attr: 'naturel', re: /^(naturel|naturelle|naturels|naturelles)$/ },
  ];
  var MOD_NOUNS = dict({
    sucre: 'sucre',
    sucres: 'sucre',
    fruit: 'fruite',
    intensite: 'intensite',
    gout: 'intensite',
    puissance: 'intensite',
    acidite: 'acidite',
    peps: 'acidite',
    fraicheur: 'fraicheur',
    gourmandise: 'gourmand',
    rondeur: 'gourmand',
  });

  /** « (un peu|beaucoup|bien) plus|moins + adjectif », « moins de sucre », « plus de fraîcheur » → modifier spans (claimed). */
  function scanModifiers(text, tokens, norm, found) {
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (t.claimed) continue;
      var dir,
        attr = null,
        last = i,
        nx = tokens[i + 1];
      var comp = LP.COMPARATIVES[t.raw];
      if (comp) {
        dir = comp.dir;
        attr = comp.attr;
        last = i;
      } // « sweeter », « süßer »
      else {
        if (!LP.MORE[t.raw] && !LP.LESS[t.raw]) continue;
        dir = LP.MORE[t.raw] ? 1 : -1;
        if (!nx || nx.claimed || CLAUSE_BREAK.test(sepOf(norm, t, nx)))
          continue;
        if (
          LP.MOD_CONN[nx.raw] &&
          tokens[i + 2] &&
          LP.MOD_NOUNS[tokens[i + 2].raw] &&
          !CLAUSE_BREAK.test(sepOf(norm, nx, tokens[i + 2]))
        ) {
          attr = LP.MOD_NOUNS[tokens[i + 2].raw];
          last = i + 2;
        } else if (LP.lang !== 'fr' && LP.MOD_NOUNS[nx.raw]) {
          // « less sugar », « weniger Zucker », « menos azúcar »
          attr = LP.MOD_NOUNS[nx.raw];
          last = i + 1;
        } else {
          for (var k = 0; k < LP.MOD_ADJ.length; k++) {
            if (LP.MOD_ADJ[k].re.test(nx.raw)) {
              attr = LP.MOD_ADJ[k].attr;
              if (LP.MOD_ADJ[k].invert) dir = -dir;
              last = i + 1;
              break;
            }
          }
        }
      }
      if (!attr) continue;
      var first = i,
        strength = 1;
      var p1 = tokens[i - 1],
        p2 = tokens[i - 2];
      var pre2 =
        p1 && p2 && !p1.claimed && !p2.claimed
          ? LP.PRE2[p2.raw + ' ' + p1.raw]
          : null;
      if (pre2) {
        first = i - 2;
        strength = pre2;
      } else if (p1 && !p1.claimed && LP.MOD_INTENSIFIERS[p1.raw]) {
        first = i - 1;
        strength = LP.MOD_INTENSIFIERS[p1.raw];
      }
      if (p1 && LP.MOD_NEG[p1.raw]) continue; // « pas plus sucré » is not a request to change
      var start = tokens[first].start,
        end = tokens[last].end;
      for (var c = first; c <= last; c++) tokens[c].claimed = true;
      var words = text.slice(start, end);
      found.push({
        slot: 'modifier',
        value: attr,
        kind: 'modifier',
        weight: 3,
        start: start,
        end: end,
        word: words,
        keep: true,
        mod: {
          attr: attr,
          dir: dir,
          strength: strength,
          label: ty(lower(words.replace(/\s+/g, ' '))),
          lang: LP.lang,
        },
      });
      i = last;
    }
  }

  var MONTHS = dict({
    janvier: 0,
    fevrier: 1,
    mars: 2,
    avril: 3,
    mai: 4,
    juin: 5,
    juillet: 6,
    aout: 7,
    septembre: 8,
    octobre: 9,
    novembre: 10,
    decembre: 11,
  });
  var MONTH_LABELS = [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ];
  var SRC_MONTHS = MONTH_LABELS;
  var POSSESSIVE = dict({ ma: 1, mon: 1, mes: 1, notre: 1, nos: 1 });
  var LAST_WORDS = dict({
    derniere: 1,
    dernier: 1,
    derniers: 1,
    dernieres: 1,
    precedente: 1,
    precedent: 1,
  });
  var REFERENCE_WORDS = dict({
    commande: 1,
    commandes: 1,
    reference: 1,
    references: 1,
    arome: 1,
    aromes: 1,
    parfum: 1,
    gout: 1,
    habitude: 1,
    derniere: 1,
    dernier: 1,
    precedente: 1,
  });
  /** Cue labels in the current language (msg.hist.*): comme, habitual, same, last, inProgress, order. */
  function histLabel(type) {
    return S('msg.hist.' + type);
  }
  function numberAt(tok) {
    if (!tok) return null;
    if (/^\d{1,4}$/.test(tok.raw)) return Number(tok.raw);
    if (LP.NUMBER_WORDS[tok.raw] != null) return LP.NUMBER_WORDS[tok.raw];
    return null;
  }

  /** History cues ("comme ma …", "habituelle", "ma dernière commande", "il y a 3 mois", "commande n° 412"…) → spans (claimed). */
  function scanHistoryCues(text, tokens, norm, found) {
    function push(type, a, b, label, extra) {
      for (var c = a; c <= b; c++) tokens[c].claimed = true;
      var f = {
        slot: 'history',
        value: type,
        kind: 'history',
        weight: 3,
        start: tokens[a].start,
        end: tokens[b].end,
        keep: true,
        label: ty(label),
        cue: { type: type },
      };
      if (extra)
        Object.keys(extra).forEach(function (k) {
          f.cue[k] = extra[k];
        });
      f.word = text.slice(f.start, f.end);
      found.push(f);
    }
    function raw(j) {
      return tokens[j] ? tokens[j].raw : '';
    }
    function free(j) {
      return tokens[j] && !tokens[j].claimed;
    }
    for (var i = 0; i < tokens.length; i++) {
      if (!free(i)) continue;
      var r = raw(i);
      // « il y a 3 mois », « il y a six semaines », « il y a quelques mois »
      if (r === 'il' && raw(i + 1) === 'y' && raw(i + 2) === 'a') {
        var n = numberAt(tokens[i + 3]),
          unitIdx = i + 4,
          vague = false;
        if (n == null && raw(i + 3) === 'quelques') {
          vague = true;
          n = 3;
        }
        var unit = raw(unitIdx);
        var days = /^jours?$/.test(unit)
          ? 1
          : /^semaines?$/.test(unit)
            ? 7
            : unit === 'mois'
              ? 30.44
              : /^ans?$|^annees?$/.test(unit)
                ? 365
                : 0;
        if (n != null && days) {
          var center = n * days;
          var tol =
            unit === 'mois'
              ? 21
              : days === 7
                ? 4
                : days === 365
                  ? 45
                  : Math.max(2, Math.round(n * 0.2));
          if (vague) tol = center;
          push(
            'date',
            i,
            unitIdx,
            LANG === 'fr'
              ? fill(S('msg.hist.ago'), {
                  x: text.slice(tokens[i + 3].start, tokens[unitIdx].end),
                })
              : agoCueLabel(n, days),
            { days: Math.round(center), tolerance: tol },
          );
          i = unitIdx;
          continue;
        }
      }
      // « le mois dernier », « la semaine dernière »
      if (
        (r === 'le' && raw(i + 1) === 'mois' && /^dernier$/.test(raw(i + 2))) ||
        (r === 'la' &&
          raw(i + 1) === 'semaine' &&
          /^derniere$/.test(raw(i + 2)))
      ) {
        var isMonth = raw(i + 1) === 'mois';
        push(
          'date',
          i,
          i + 2,
          S(isMonth ? 'msg.hist.lastMonth' : 'msg.hist.lastWeek'),
          { days: isMonth ? 30 : 7, tolerance: isMonth ? 16 : 4 },
        );
        i += 2;
        continue;
      }
      // « en septembre », « de mars », « du mois de mai »
      if (
        (r === 'en' || r === 'de' || r === 'd') &&
        MONTHS[raw(i + 1)] != null
      ) {
        push(
          'month',
          i,
          i + 1,
          monthCueLabel(MONTHS[raw(i + 1)], r === 'en' ? 'in' : 'from'),
          { month: MONTHS[raw(i + 1)] },
        );
        i += 1;
        continue;
      }
      // « commande n° 412 », « n° 412 », « commande numéro 412 »
      if (
        (r === 'n' || r === 'no' || r === 'numero') &&
        /^\d{2,5}$/.test(raw(i + 1))
      ) {
        var a0 = raw(i - 1) === 'commande' && free(i - 1) ? i - 1 : i;
        push(
          'number',
          a0,
          i + 1,
          S('msg.order.labelNoRef').replace('{number}', raw(i + 1)),
          { number: Number(raw(i + 1)) },
        );
        i += 1;
        continue;
      }
      if (r === 'commande' && /^\d{2,5}$/.test(raw(i + 1))) {
        push(
          'number',
          i,
          i + 1,
          S('msg.order.labelNoRef').replace('{number}', raw(i + 1)),
          { number: Number(raw(i + 1)) },
        );
        i += 1;
        continue;
      }
      // « habituel(le) », « d'habitude », « comme d'habitude »
      if (/^habituel(le)?s?$/.test(r)) {
        push('habitual', i, i, histLabel('habitual'));
        continue;
      }
      if (r === 'd' && raw(i + 1) === 'habitude') {
        var h0 = raw(i - 1) === 'comme' && free(i - 1) ? i - 1 : i;
        push('habitual', h0, i + 1, histLabel('habitual'));
        i += 1;
        continue;
      }
      // « la même chose », « le même », « identique », « à l'identique », « pareil »
      if (
        (r === 'la' || r === 'le' || r === 'les') &&
        /^memes?$/.test(raw(i + 1))
      ) {
        var e0 = raw(i + 2) === 'chose' ? i + 2 : i + 1;
        push('same', i, e0, histLabel('same'));
        i = e0;
        continue;
      }
      if (r === 'meme' && raw(i + 1) === 'chose') {
        push('same', i, i + 1, histLabel('same'));
        i += 1;
        continue;
      }
      if (r === 'identique' || r === 'pareil' || r === 'pareille') {
        var s0 =
          raw(i - 1) === 'l' && raw(i - 2) === 'a' && free(i - 2) ? i - 2 : i;
        push('same', s0, i, histLabel('same'));
        continue;
      }
      // « ma dernière commande », « la précédente », « la dernière fois »
      if (
        (POSSESSIVE[r] || r === 'la' || r === 'le') &&
        LAST_WORDS[raw(i + 1)]
      ) {
        var l1 = /^commandes?$|^fois$/.test(raw(i + 2)) ? i + 2 : i + 1;
        if (
          l1 === i + 1 &&
          !POSSESSIVE[r] &&
          !/^precedente?$/.test(raw(i + 1))
        ) {
          continue;
        } // « la dernière vanille » is not a cue
        push('last', i, l1, histLabel('last'));
        i = l1;
        continue;
      }
      // « ma commande en cours », « mes commandes »
      if (POSSESSIVE[r] && /^commandes?$/.test(raw(i + 1))) {
        if (raw(i + 2) === 'en' && raw(i + 3) === 'cours') {
          push('inProgress', i, i + 3, histLabel('inProgress'));
          i += 3;
          continue;
        }
        push('order', i, i + 1, histLabel('order'));
        i += 1;
        continue;
      }
      if (
        r === 'en' &&
        raw(i + 1) === 'cours' &&
        /^commandes?$/.test(raw(i - 1))
      ) {
        push('inProgress', i, i + 1, histLabel('inProgress'));
        i += 1;
        continue;
      }
      // « comme ma vanille », « comme mon arôme habituel », « comme la dernière fois » (strong only when it points at a flavour or an order)
      if (r === 'comme') {
        var nx = raw(i + 1);
        var pointsBack =
          (POSSESSIVE[nx] ||
            nx === 'la' ||
            nx === 'le' ||
            nx === 'les' ||
            nx === 'celle' ||
            nx === 'celui') &&
          [2, 3, 4].some(function (k) {
            var w = raw(i + k);
            return (
              REFERENCE_WORDS[w] ||
              LAST_WORDS[w] ||
              NOTE_HEADS[w] ||
              /^habituel/.test(w) ||
              /^memes?$/.test(w)
            );
          });
        if (
          pointsBack &&
          (POSSESSIVE[nx] ||
            LAST_WORDS[raw(i + 2)] ||
            /^memes?$/.test(raw(i + 2)))
        ) {
          push('comme', i, i, histLabel('comme'));
          continue;
        }
      }
    }
  }

  /** Words that name a family without naming a note (they leave the note open). */
  var GENERIC_TASTE = dict();
  [
    'fruits rouges',
    'fruit rouge',
    'fruits rouge',
    'fruit rouges',
    'fruits des bois',
    'baies rouges',
    'agrumes',
    'agrume',
    'fruits tropicaux',
    'fruit tropical',
    'fruits exotiques',
    'fruit exotique',
    'tropical',
    'tropicaux',
    'exotique',
    'fruits du verger',
    'fruit du verger',
    'verger',
    'aux plantes',
    'aux herbes',
    'botanique',
    'floral',
  ].forEach(function (w) {
    GENERIC_TASTE[
      tokenize(w)
        .tokens.map(function (t) {
          return t.raw;
        })
        .join(' ')
    ] = 1;
  });

  /** Note ids named by a recognised phrase: one ("fraise des bois"), two ("chocolat noisette") or none ("fruits rouges"). */
  function notesOfPhrase(phrase) {
    var whole = noteFromPhrase(phrase);
    if (whole) return [whole];
    var words = tokenize(phrase).tokens.map(function (t) {
      return t.raw;
    });
    var out = [];
    for (var a = 0; a < words.length; a++) {
      for (var b = words.length; b > a; b--) {
        var hit = noteFromPhrase(words.slice(a, b).join(' '));
        if (hit && !(b - a === words.length)) {
          if (out.indexOf(hit) === -1) out.push(hit);
          a = b - 1;
          break;
        }
      }
    }
    return out;
  }

  var AVEC_NEXT = dict({
    quelque: 1,
    autre: 1,
    touche: 1,
    note: 1,
    twist: 1,
    accord: 1,
    zeste: 1,
    soupcon: 1,
  });

  /**
   * Taste from the recognised words: two notes ⇒ accord, one note ⇒ unique (accord if « avec quelque chose »),
   * a family word only ⇒ mode and note still open, a specific word without a note (« banane ») ⇒ custom taste.
   */
  function extractTaste(found, tokens, norm, text) {
    var famSpans = found.filter(function (x) {
      return (
        x.slot === 'family' && x.keep && !x.negated && x.value !== 'fruite'
      );
    });
    var seq = [],
      custom = null,
      from = [],
      alternatives = false;
    famSpans.forEach(function (x) {
      var key = tokenize(x.phrase || x.word)
        .tokens.map(function (t) {
          return t.raw;
        })
        .join(' ');
      var ids = notesOfPhrase(x.phrase || x.word);
      if (ids.length) {
        x.noteIds = ids;
        ids.forEach(function (id) {
          seq.push({ id: id, start: x.start, end: x.end, word: x.word });
        });
        from.push(x.word);
      } else if (!LP.GENERIC_TASTE[key] && !custom) {
        custom = { word: x.word, family: x.value };
        from.push(x.word);
      }
    });
    // « thé vert »: a product word, but a note when another product is named or another note sits right next to it
    found.forEach(function (x) {
      if (
        x.slot !== 'product' ||
        x.negated ||
        !LP.TEA_VERT[
          fold(x.word)
            .replace(/[^a-z]+/g, ' ')
            .trim()
        ]
      )
        return;
      var otherProduct = found.some(function (y) {
        return (
          y !== x &&
          y.slot === 'product' &&
          y.keep &&
          y.value !== 'boisson' &&
          y.value !== x.value
        );
      });
      // « pêche thé vert », « pêche et thé vert », « pêche au thé vert »: a note right before it makes an accord
      var adjacent = seq.some(function (n) {
        if (n.end > x.start) return false;
        var gap = fold(text.slice(n.end, x.start))
          .replace(/[^a-z]+/g, ' ')
          .trim();
        return gap === '' || !!LP.TEA_JOIN[gap];
      });
      if (otherProduct || adjacent) {
        seq.push({ id: 'the-vert', start: x.start, end: x.end, word: x.word });
        if (otherProduct) {
          x.slot = 'family';
          x.value = 'menthe-plantes';
          x.kind = 'direct';
          x.keep = true;
          x.noteIds = ['the-vert'];
          x.theVert = true;
        }
        from.push(x.word);
      }
    });
    seq.sort(function (a, b) {
      return a.start - b.start;
    });
    var notes = uniq(
      seq.map(function (n) {
        return n.id;
      }),
    );
    // « fraise ou framboise »: alternatives, not an accord
    if (notes.length === 2) {
      var a = seq.filter(function (n) {
          return n.id === notes[0];
        })[0],
        b = seq.filter(function (n) {
          return n.id === notes[1];
        })[0];
      var between = fold(
        text.slice(Math.min(a.end, b.end), Math.max(a.start, b.start)),
      );
      if (
        between.split(/[^a-z]+/).some(function (w) {
          return !!LP.OR[w];
        })
      )
        alternatives = true;
    }
    var accordCue = tokens.some(function (t, i) {
      if (LP.ACCORD_WORDS[t.raw] === 1) return true;
      if (!LP.WITH[t.raw] || !seq.length || t.start < seq[0].end) return false;
      var n1 = tokens[i + 1],
        n2 = tokens[i + 2];
      if (!n1) return false;
      if (LP.AVEC_NEXT[n1.raw]) return true;
      return (
        !!LP.WITH_ART[n1.raw] &&
        n2 &&
        (!!LP.AVEC_NEXT[n2.raw] || !!LP.WITH_ART[n2.raw])
      );
    });
    var taste = { mode: null, notes: [] };
    if (alternatives) {
      taste.mode = 'unique';
      taste.choices = notes.slice(0, 2);
    } else if (
      notes.length >= 3 &&
      notes.every(function (id) {
        return NOTE_BY_ID[id].family === 'fruits-rouges';
      })
    ) {
      taste.mode = 'unique';
      taste.notes = ['fruits-rouges-melange'];
    } else if (notes.length >= 2) {
      taste.mode = 'accord';
      taste.notes = notes.slice(0, 4);
    } else if (notes.length === 1) {
      taste.mode = accordCue || custom ? 'accord' : 'unique';
      taste.notes = notes.slice();
      if (custom) taste.custom = custom.word;
    } else if (custom) {
      taste.mode = 'unique';
      taste.custom = custom.word;
      taste.customFamily = custom.family;
    }
    if (accordCue) taste.accordCue = true;
    taste.from = uniq(from);
    return taste;
  }

  /**
   * ADR 0005 — fusionne les critères du modèle dans une analyse par règles.
   * ai = { slots: { family, product, format, natural, target, stage, notes[], claims[], profile[], unitsPerYear,
   *        universe }, — universe n'est pas un critère du moteur : l'écran le lit lui-même (accords.js, v2)
   *        evidence: { slot: mots exacts de la demande }, model }.
   * Seuls les critères vides côté règles sont remplis ; chaque valeur est revalidée contre les vocabulaires.
   * Les mots cités sont soulignés dans la demande comme ceux des règles (span marqué ai: true).
   */
  function applyAi(ai, text, slots, sources, kinds, spans, hints) {
    var filled = [];
    var given = (ai && ai.slots) || {};
    var evidence = (ai && ai.evidence) || {};
    function mark(slot, value, label) {
      var quote = String(evidence[slot] || '');
      if (quote) {
        var at = plain(text).toLowerCase().indexOf(plain(quote).toLowerCase());
        if (at !== -1)
          spans.push({
            start: at,
            end: at + quote.length,
            word: text.slice(at, at + quote.length),
            slot: slot === 'notes' || slot === 'custom' ? 'family' : slot,
            value: value,
            label: label,
            kind: 'direct',
            ai: true,
          });
      }
      sources[slot === 'notes' || slot === 'custom' ? 'taste' : slot] = quote
        ? [quote]
        : [];
      filled.push(slot);
    }
    ['product', 'format', 'natural', 'target', 'stage'].forEach(
      function (slot) {
        var v = given[slot];
        if (slots[slot] !== undefined || !v || VOCAB[slot].indexOf(v) === -1)
          return;
        slots[slot] = v;
        kinds[slot] = 'direct';
        mark(slot, v, LABELS[slot][v]);
      },
    );
    var notes = (Array.isArray(given.notes) ? given.notes : []).filter(
      function (id, i, all) {
        return !!NOTE_BY_ID[id] && all.indexOf(id) === i;
      },
    );
    if (notes.length && !(slots.taste && (slots.taste.notes || []).length)) {
      notes = notes.slice(0, 4); // v2 : comme les règles (extractTaste), jusqu'à 4 notes ; accords.js en garde 3
      slots.taste = {
        mode: notes.length > 1 ? 'accord' : 'unique',
        notes: notes,
      };
      kinds.taste = 'direct';
      var fams = uniq(
        notes.map(function (id) {
          return NOTE_BY_ID[id].family;
        }),
      );
      if (fams.length === 1) {
        slots.family = fams[0];
        delete slots.familyChoices;
        kinds.family = 'direct';
      }
      mark(
        'notes',
        notes[0],
        notes
          .map(function (id) {
            return NOTE_BY_ID[id].label;
          })
          .join(' · '),
      );
    } else if (
      given.family &&
      VOCAB.family.indexOf(given.family) !== -1 &&
      slots.family === undefined &&
      !slots.familyChoices &&
      !(slots.taste && (slots.taste.notes || []).length)
    ) {
      slots.family = given.family;
      kinds.family = 'direct';
      mark('family', given.family, LABELS.family[given.family]);
    }
    // Saveur hors catalogue (whisky, bacon…) : gardée telle quelle, comme le font les règles, pour l'expert
    var custom = typeof given.custom === 'string' ? given.custom.trim() : '';
    if (
      custom &&
      !notes.length &&
      !(slots.taste && ((slots.taste.notes || []).length || slots.taste.custom))
    ) {
      slots.taste = { mode: 'unique', notes: [], custom: custom.slice(0, 60) };
      kinds.taste = 'direct';
      mark('custom', custom, custom);
    }
    ['claims', 'profile'].forEach(function (slot) {
      var known = LABELS[slot] || {};
      var add = (Array.isArray(given[slot]) ? given[slot] : []).filter(
        function (v) {
          return Object.prototype.hasOwnProperty.call(known, v);
        },
      );
      var current = slots[slot] || [];
      add = add.filter(function (v) {
        return current.indexOf(v) === -1;
      });
      if (!add.length) return;
      slots[slot] = current.concat(add);
      mark(
        slot,
        add[0],
        add
          .map(function (v) {
            return known[v];
          })
          .join(' · '),
      );
    });
    var units = Number(given.unitsPerYear);
    if (!hints.unitsPerYear && isFinite(units) && units > 0) {
      hints.unitsPerYear = Math.round(units);
      filled.push('volume');
    }
    if (filled.length) sources.ai = filled.slice();
    return filled;
  }

  /** « de mangue » / « d'orange » in French; the bare word elsewhere (templates carry the preposition). */
  function cueOf(word) {
    var w = lower(word);
    if (LANG !== 'fr') return w;
    return (/^[aeiouhàâéèêîôû]/i.test(w) ? "d'" : 'de ') + w;
  }

  /* ---- relative dates ---- */
  var DAY_MS = 86400000;
  function daysBetween(a, b) {
    return Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
  }
  function startOfDay(d) {
    var x = new Date(d instanceof Date ? d.getTime() : d);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  }
  /** « il y a 6 jours », « il y a 3 mois » (relative to `now`). */
  /** « 3 months ago » / « Vor 3 Monaten » for a history cue (non-French scanners); French keeps the client's words. */
  function agoCueLabel(n, unitDays) {
    var unit =
      unitDays === 1
        ? 'day'
        : unitDays === 7
          ? 'week'
          : unitDays === 365
            ? 'year'
            : 'month';
    var s0;
    try {
      s0 = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' }).format(
        -n,
        unit,
      );
    } catch {
      s0 = n + ' ' + unit;
    }
    return s0.charAt(0).toUpperCase() + s0.slice(1);
  }
  function monthName(m) {
    if (LANG === 'fr') return MONTH_LABELS[m];
    var v = FLAT['months.' + m];
    return v != null ? v : MONTH_LABELS[m];
  }
  function monthCueLabel(m, how) {
    return fill(S(how === 'from' ? 'msg.hist.fromMonth' : 'msg.hist.inMonth'), {
      month: monthName(m),
    });
  }
  function agoLabel(date, now) {
    if (LANG !== 'fr') {
      var dd = daysBetween(date, now || today()),
        unit = 'day',
        v,
        numeric = 'always';
      if (dd <= 1) {
        numeric = 'auto';
        v = Math.max(0, dd);
      } else if (dd < 14) v = dd;
      else if (dd < 45) {
        unit = 'week';
        v = Math.round(dd / 7);
      } else if (dd < 365) {
        unit = 'month';
        v = Math.max(1, Math.round(dd / 30.44));
      } else {
        unit = 'year';
        v = Math.round(dd / 365);
      }
      try {
        return ty(
          new Intl.RelativeTimeFormat(LOCALE, { numeric: numeric }).format(
            -v,
            unit,
          ),
        );
      } catch {
        /* fall back to French */
      }
    }
    var d = daysBetween(date, now || today());
    if (d <= 0) return fr("aujourd'hui");
    if (d === 1) return 'hier';
    if (d < 14) return fr('il y a ' + d + ' jours');
    if (d < 45) {
      var w = Math.round(d / 7);
      return fr('il y a ' + w + (w > 1 ? ' semaines' : ' semaine'));
    }
    if (d < 365) {
      var m = Math.max(1, Math.round(d / 30.44));
      return fr('il y a ' + m + ' mois');
    }
    var y = Math.round(d / 365);
    return fr('il y a ' + y + (y > 1 ? ' ans' : ' an'));
  }
  var DATE_FMT = (function () {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'short',
      });
    } catch {
      return null;
    }
  })();
  /** « 2 sept. » (the year is added when it is not the current one). */
  function dateLabel(date, now) {
    var d = new Date(date instanceof Date ? date.getTime() : date),
      n = now || today();
    if (LANG !== 'fr' || LOCALE !== 'fr-FR') {
      try {
        var o = { day: 'numeric', month: 'short' };
        if (d.getFullYear() !== n.getFullYear()) o.year = 'numeric';
        return ty(new Intl.DateTimeFormat(LOCALE, o).format(d));
      } catch {
        /* fall back to French */
      }
    }
    var base = DATE_FMT
      ? DATE_FMT.format(d)
      : d.getDate() + ' ' + MONTH_LABELS[d.getMonth()].slice(0, 4) + '.';
    return fr(
      base + (d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : ''),
    );
  }

  var STRONG_CUES = dict({
    comme: 1,
    habitual: 1,
    same: 1,
    last: 1,
    inProgress: 1,
    order: 1,
    number: 1,
  });
  /** « Moins sucré », « Plus intense » (gender 'f' → « Moins sucrée », 'fp' → « Moins sucrées »). */
  function modifierLabel(m, gender) {
    var up = m.dir > 0,
      g = gender === 'fp' ? 'p' : gender === 'f' ? 'f' : 'm';
    var o = FLAT['msg.mod' + (up ? 'Up' : 'Down') + '.' + m.attr]; // languages with comparatives (« Sweeter », « Süßer »)
    if (o != null) return ty(o);
    var adj = FLAT['msg.modAdj.' + m.attr + '.' + g];
    return T(up ? 'msg.mod.more' : 'msg.mod.less', {
      adj: adj == null ? m.attr : adj,
    });
  }
  function isFinalOrder(o) {
    return o.isFinal != null ? !!o.isFinal : o.status === 'livree';
  }
  function orderRef(o) {
    return getRef(o && (o.ref || o.refId));
  }
  function orderDate(o) {
    var d = o && (o.createdAt || o.date);
    return d ? new Date(d instanceof Date ? d.getTime() : d) : null;
  }
  function orderLabel(o) {
    var r = orderRef(o);
    return T(r ? 'msg.order.label' : 'msg.order.labelNoRef', {
      number: o.number != null ? o.number : o.id,
      name: r ? r.name : '',
    });
  }
  function matchDetail(o, now) {
    var r = orderRef(o),
      d = orderDate(o);
    return {
      orderId: o.id,
      number: o.number != null ? o.number : null,
      refId: r ? r.id : o.refId || null,
      name: r ? r.name : o.title || '',
      color: r ? r.color : null,
      ink: r ? r.ink : null,
      icon: r ? r.icon : null,
      iconFallback:
        r && NOTE_BY_ID[r.icon]
          ? NOTE_BY_ID[r.icon].iconFallback
          : r
            ? r.icon
            : null,
      createdAt: d,
      agoLabel: d ? agoLabel(d, now) : '',
      dateLabel: d ? dateLabel(d, now) : '',
      qtyKg: o.qtyKg != null ? o.qtyKg : null,
      status: o.status || null,
      statusLabel: o.statusLabel || null,
      label: orderLabel(o),
    };
  }

  /**
   * History reference: which past order(s) the sentence points at. Strong cues alone make it a history request;
   * a date (« il y a 3 mois », « en mars ») only counts next to an order word. Pure given `orders` and `now`.
   */
  function buildHistory(
    text,
    tokens,
    found,
    slots,
    cues,
    modifiers,
    orders,
    now,
  ) {
    var types = cues.map(function (c) {
      return c.cue.type;
    });
    var possessive = [];
    tokens.forEach(function (t, i) {
      if (!LP.POSSESSIVE[t.raw] || !tokens[i + 1]) return;
      var nx = tokens[i + 1];
      if (
        LP.lang !== 'fr' &&
        nx.claimed &&
        tokens[i + 2] &&
        found.some(function (h) {
          return h.slot === 'history' && h.start === nx.start;
        })
      )
        nx = tokens[i + 2]; // « my usual vanilla »
      var rest = fold(text.slice(nx.start));
      var refs = CATALOG.filter(function (r) {
        return refNamesIn(r, LP.lang).some(function (n0) {
          var n = fold(n0);
          return (
            rest.indexOf(n) === 0 && !/[a-z0-9]/.test(rest.charAt(n.length))
          );
        });
      });
      var span = found.filter(function (x) {
        return (
          x.slot === 'family' && x.keep && !x.negated && x.start === nx.start
        );
      })[0];
      if (!span && !refs.length) return;
      possessive.push({
        start: t.start,
        end: span ? span.end : nx.end,
        word: text.slice(t.start, span ? span.end : nx.end),
        refIds: refs.map(function (r) {
          return r.id;
        }),
        noteIds: span && span.noteIds ? span.noteIds.slice() : [],
        family: span && span.value !== 'fruite' ? span.value : null,
      });
    });
    var orderWord = tokens.some(function (t) {
      return LP.ORDER_WORD.test(t.raw);
    });
    var strong =
      types.some(function (t) {
        return STRONG_CUES[t];
      }) || possessive.length > 0;
    var mentioned =
      strong ||
      (orderWord &&
        types.some(function (t) {
          return t === 'date' || t === 'month';
        }));
    var q = {
      noteIds: [],
      families: [],
      refIds: [],
      number: null,
      window: null,
      inProgress: false,
      last: false,
      habitual: false,
      label: '',
    };
    var labelParts = [];
    possessive.forEach(function (p) {
      if (p.refIds.length) q.refIds = uniq(q.refIds.concat(p.refIds));
      else if (p.noteIds.length) q.noteIds = uniq(q.noteIds.concat(p.noteIds));
      else if (p.family) q.families = uniq(q.families.concat([p.family]));
    });
    var generic = types.some(function (t) {
      return t === 'habitual' || t === 'same' || t === 'comme';
    });
    var tasteNotes = (slots.taste && slots.taste.notes) || [];
    if (
      mentioned &&
      generic &&
      !q.noteIds.length &&
      !q.families.length &&
      !q.refIds.length
    ) {
      if (tasteNotes.length) q.noteIds = tasteNotes.slice();
      else if (slots.family) q.families = [slots.family];
    }
    cues.forEach(function (c) {
      var cue = c.cue;
      if (cue.type === 'number') q.number = cue.number;
      if (cue.type === 'last') q.last = true;
      if (cue.type === 'inProgress') q.inProgress = true;
      if (cue.type === 'habitual') q.habitual = true;
      if (cue.type === 'date') {
        var center = new Date(startOfDay(now) - cue.days * DAY_MS);
        q.window = {
          from: new Date(center.getTime() - cue.tolerance * DAY_MS),
          to: new Date(center.getTime() + cue.tolerance * DAY_MS + DAY_MS - 1),
          label: c.label,
        };
      }
      if (cue.type === 'month') {
        var y = now.getFullYear() - (cue.month > now.getMonth() ? 1 : 0);
        q.window = {
          from: new Date(y, cue.month, 1),
          to: new Date(y, cue.month + 1, 1, 0, 0, 0, -1),
          label: c.label,
        };
      }
    });
    q.noteIds.forEach(function (id) {
      labelParts.push(NOTE_BY_ID[id].label);
    });
    q.families.forEach(function (f) {
      labelParts.push(LABELS.family[f]);
    });
    q.refIds.forEach(function (id) {
      labelParts.push(REF_BY_ID[id].name);
    });
    cues.forEach(function (c) {
      if (
        c.cue.type !== 'comme' &&
        c.cue.type !== 'same' &&
        c.cue.type !== 'order'
      )
        labelParts.push(lowerFirst(c.label));
    });
    q.label = ty(labelParts.join(' · '));

    var matches = [],
      resolved = Array.isArray(orders);
    if (mentioned && resolved) {
      var cand = orders.filter(function (o) {
        return o && orderRef(o) && orderDate(o);
      });
      var tasteFilter =
        q.noteIds.length || q.families.length || q.refIds.length;
      if (q.number != null)
        cand = cand.filter(function (o) {
          return (
            Number(o.number) === q.number || String(o.id) === String(q.number)
          );
        });
      if (tasteFilter) {
        cand = cand.filter(function (o) {
          var r = orderRef(o);
          return (
            q.refIds.indexOf(r.id) !== -1 ||
            r.noteIds.some(function (n) {
              return q.noteIds.indexOf(n) !== -1;
            }) ||
            q.families.indexOf(r.family) !== -1
          );
        });
      }
      if (q.window)
        cand = cand.filter(function (o) {
          var d = orderDate(o);
          return d >= q.window.from && d <= q.window.to;
        });
      if (q.inProgress)
        cand = cand.filter(function (o) {
          return !isFinalOrder(o);
        });
      cand.sort(function (a, b) {
        return orderDate(b) - orderDate(a);
      });
      if (q.habitual && !tasteFilter && q.number == null && cand.length) {
        // the most ordered reference (ties → the most recent)
        var count = {};
        cand.forEach(function (o) {
          var id = orderRef(o).id;
          count[id] = (count[id] || 0) + 1;
        });
        var best = cand
          .map(function (o) {
            return orderRef(o).id;
          })
          .sort(function (a, b) {
            return count[b] - count[a];
          })[0];
        cand = cand.filter(function (o) {
          return orderRef(o).id === best;
        });
      }
      if (
        q.last ||
        (!tasteFilter &&
          !q.window &&
          !q.inProgress &&
          q.number == null &&
          !q.habitual)
      )
        cand = cand.slice(0, 1);
      matches = cand;
    }
    var spansOut = cues.map(function (c) {
      return {
        start: c.start,
        end: c.end,
        word: c.word,
        slot: 'history',
        value: c.cue.type,
        label: c.label,
        kind: 'history',
        cue: clone(c.cue),
      };
    });
    var out = {
      mentioned: !!mentioned,
      cues: spansOut,
      possessive: possessive.map(function (p) {
        return {
          word: p.word,
          noteIds: p.noteIds,
          family: p.family,
          refIds: p.refIds,
        };
      }),
      query: q,
      matches: matches.map(function (o) {
        return o.id;
      }),
      matchDetails: matches.map(function (o) {
        return matchDetail(o, now);
      }),
      ambiguous: matches.length >= 2,
      modifiers: modifiers.map(clone),
      resolved: resolved,
    };
    if (mentioned && resolved && !matches.length) {
      out.message = COPY.historyNone;
      out.noMatch = true; // QA M3: never list unrelated orders
      var named = found.filter(function (x) {
        return (
          x.slot === 'family' && x.keep && !x.negated && x.value !== 'fruite'
        );
      })[0];
      if (named && (q.noteIds.length || q.families.length || q.refIds.length)) {
        out.missingCue = named.word;
        out.message = T('msg.hist.noMatchCue', { cue: cueOf(named.word) });
      }
    }
    var lastTok = tokens.length ? tokens[tokens.length - 1] : null;
    if (
      mentioned &&
      lastTok &&
      LP.DANGLING[lastTok.raw] &&
      /[a-z]$/i.test(text.replace(/\s+$/, ''))
    )
      out.incomplete = true; // « comme ma commande de »
    return out;
  }

  /* ====================================================================== *
   * 5c. V4 — French language pack (the tables above) and language detection
   * ====================================================================== */

  /** Builds a language pack: lexicon index + every word table the analysis reads (all languages share the code). */
  function makePack(o) {
    var lp = {
      lang: o.lang,
      stem: o.stem || stem,
      LEXICON: [],
      LEX_INDEX: dict(),
      LEX_FUZZY: [],
      NOTE_BY_ALIAS: dict(),
      NOTE_HEADS: dict(),
      GENERIC_TASTE: dict(),
    };
    [
      'FUZZY_STOP',
      'MIX_WORDS',
      'POSSESSIVES',
      'RIPE_BEFORE',
      'FLOWER_BEFORE',
      'AND',
      'NEGATORS',
      'NEG_FILLERS',
      'MULTIPLIERS',
      'NUMBER_WORDS',
      'THOUSAND_ALONE',
      'HUNDRED',
      'BIG',
      'UNIT_NOUNS',
      'PERIODS',
      'PERIOD_ADJ',
      'PER',
      'PER_ART',
      'OVER',
      'ONE',
      'MONTH_WORD',
      'YEAR_WORD',
      'UNIT_CONN',
      'MORE',
      'LESS',
      'MOD_CONN',
      'MOD_NOUNS',
      'MOD_INTENSIFIERS',
      'PRE2',
      'MOD_NEG',
      'COMPARATIVES',
      'POSSESSIVE',
      'OR',
      'NOT',
      'WITH',
      'WITH_ART',
      'AVEC_NEXT',
      'ACCORD_WORDS',
      'TEA_VERT',
      'TEA_JOIN',
      'STOP',
      'MONTHS',
      'DANGLING',
    ].forEach(function (k) {
      lp[k] = o[k] ? (o[k] instanceof RegExp ? o[k] : dict(o[k])) : dict();
    });
    lp.GROUP = o.GROUP || /^[ .]$/;
    lp.MOD_ADJ = o.MOD_ADJ || [];
    lp.ORDER_WORD = o.ORDER_WORD || /^$/;
    lp.scanHistory = o.scanHistory || null;
    lp.cues = o.cues || null;
    return lp;
  }
  /** Adds lexicon phrases to a language pack (same entry shape as lex()). */
  function lexInto(lp, slot, value, kind, phrases, opts) {
    opts = opts || {};
    phrases.split('|').forEach(function (p) {
      var toks = tokenize(p, lp.stem).tokens.map(function (t) {
        return { raw: t.raw, stem: t.stem };
      });
      if (!toks.length) return;
      var e = {
        slot: slot,
        value: value,
        kind: kind,
        toks: toks,
        weight: opts.weight != null ? opts.weight : 3,
        note: opts.note,
        implies: opts.implies,
        guard: opts.guard,
        claim: opts.claim,
        protein: !!opts.protein,
      };
      lp.LEXICON.push(e);
      (lp.LEX_INDEX[toks[0].stem] = lp.LEX_INDEX[toks[0].stem] || []).push(e);
      if (toks[0].raw.length >= 7) lp.LEX_FUZZY.push(e);
    });
  }

  var LP_FR = makePack({
    lang: 'fr',
    stem: stem,
    FUZZY_STOP: FUZZY_STOP,
    MIX_WORDS: MIX_WORDS,
    POSSESSIVES: POSSESSIVES,
    RIPE_BEFORE: RIPE_BEFORE,
    FLOWER_BEFORE: FLOWER_BEFORE,
    AND: { et: 1 },
    NEGATORS: NEGATORS,
    NEG_FILLERS: NEG_FILLERS,
    MULTIPLIERS: MULTIPLIERS,
    NUMBER_WORDS: NUMBER_WORDS,
    THOUSAND_ALONE: { mille: 1 },
    HUNDRED: { cent: 1, cents: 1 },
    BIG: { mille: 1, millier: 1, milliers: 1, million: 1, millions: 1 },
    UNIT_NOUNS: UNIT_NOUNS,
    PERIODS: PERIODS,
    PERIOD_ADJ: PERIOD_ADJ,
    PER: { par: 1, chaque: 1 },
    OVER: { sur: 1 },
    ONE: { un: 1, l: 1, 1: 1 },
    MONTH_WORD: { mois: 1 },
    YEAR_WORD: { an: 1, annee: 1 },
    UNIT_CONN: { de: 1, d: 1 },
    MORE: { plus: 1 },
    LESS: { moins: 1 },
    MOD_CONN: { de: 1, d: 1 },
    MOD_NOUNS: MOD_NOUNS,
    MOD_INTENSIFIERS: MOD_INTENSIFIERS,
    PRE2: { 'un peu': 1 },
    MOD_NEG: { pas: 1, ne: 1 },
    MOD_ADJ: MOD_ADJ,
    POSSESSIVE: POSSESSIVE,
    OR: { ou: 1 },
    NOT: { pas: 1, non: 1 },
    WITH: { avec: 1 },
    WITH_ART: { un: 1, une: 1, petit: 1, petite: 1 },
    AVEC_NEXT: AVEC_NEXT,
    ACCORD_WORDS: {
      accord: 1,
      accords: 1,
      associe: 1,
      associee: 1,
      associer: 1,
      marier: 1,
      mariage: 1,
      twist: 1,
      touche: 2,
    },
    TEA_VERT: { 'the vert': 1 },
    TEA_JOIN: { et: 1, au: 1 },
    ORDER_WORD: /^(command|reassort|recommand)/,
    MONTHS: MONTHS,
    DANGLING: {
      de: 1,
      d: 1,
      du: 1,
      des: 1,
      ma: 1,
      mon: 1,
      mes: 1,
      la: 1,
      le: 1,
      comme: 1,
    },
    STOP: {
      le: 1,
      la: 1,
      les: 1,
      pour: 1,
      avec: 1,
      du: 1,
      des: 1,
      de: 1,
      d: 1,
      l: 1,
      un: 1,
      en: 1,
      par: 1,
      sur: 1,
      an: 1,
      qu: 1,
      c: 1,
      j: 1,
      mon: 1,
      ma: 1,
      mes: 1,
      une: 1,
      et: 1,
      que: 1,
      plus: 1,
      moins: 1,
      comme: 1,
      nouvelle: 1,
      nouveau: 1,
      commande: 1,
      pas: 1,
      mais: 1,
      peu: 1,
      je: 1,
      nous: 1,
      au: 1,
      aux: 1,
      dans: 1,
      sans: 1,
      cette: 1,
      est: 1,
      notre: 1,
      boisson: 1,
      sucre: 1,
      sucree: 1,
      ou: 1,
      il: 1,
      y: 1,
      chose: 1,
      meme: 1,
    },
    scanHistory: scanHistoryCues,
  });
  LP_FR.LEXICON = LEXICON;
  LP_FR.LEX_INDEX = LEX_INDEX;
  LP_FR.LEX_FUZZY = LEX_FUZZY;
  LP_FR.NOTE_BY_ALIAS = NOTE_BY_ALIAS;
  LP_FR.NOTE_HEADS = NOTE_HEADS;
  LP_FR.GENERIC_TASTE = GENERIC_TASTE;
  LP = LP_FR;
  var PACKS = { fr: LP_FR };

  /** Names of a reference a client may type: the French name and the name in the language of the text. */
  function refNamesIn(r, lang) {
    var out = [SRC_REFS[r.id].n];
    var t = TR[lang] && TR[lang].refs && TR[lang].refs[r.id];
    if (t && t.n) out.push(t.n);
    return out;
  }

  /**
   * Language of a text: function words count double, lexicon words once; the active language gets +1 and wins ties.
   * Lets a French sentence typed in the English UI (or the reverse) be understood. Deterministic.
   */
  function detectLang(text) {
    var best = LANG,
      bestScore = -1;
    LANGS.forEach(function (l) {
      var lp = packOf(l);
      if (!lp) return;
      var toks = tokenize(String(text || ''), lp.stem).tokens,
        sc = l === LANG ? 1 : 0;
      toks.forEach(function (t) {
        if (lp.STOP[t.raw]) sc += 2;
        else if (lp.LEX_INDEX[t.stem]) sc += 1;
      });
      if (sc > bestScore) {
        best = l;
        bestScore = sc;
      }
    });
    return best;
  }

  /* ====================================================================== *
   * 5d. V4 — en / de / es / it language packs: lexicon, quantities, modifiers, history cues
   * Same pipeline as French; only the words change. Note words feed both the lexicon (family slot) and the note lookup.
   * ====================================================================== */

  function stemEn(w) {
    if (/^\d/.test(w)) return w;
    if (w.length >= 5 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length >= 5 && /(ches|shes|sses|xes|oes)$/.test(w))
      return w.slice(0, -2);
    if (w.length >= 4 && /s$/.test(w) && !/(ss|us|is)$/.test(w))
      return w.slice(0, -1);
    return w;
  }
  function stemDe(w) {
    if (/^\d/.test(w)) return w;
    if (w.length >= 5 && /(en|er|es|em)$/.test(w)) return w.slice(0, -2);
    if (w.length >= 4 && /[ens]$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function stemRomance(w) {
    // es / it: plural s, then the gender vowel (« fresas » → fres, « fragole » → fragol)
    if (/^\d/.test(w)) return w;
    var s0 = w;
    if (s0.length >= 4 && /s$/.test(s0)) s0 = s0.slice(0, -1);
    if (s0.length >= 5 && /[aeio]$/.test(s0)) s0 = s0.slice(0, -1);
    return s0;
  }

  /** Builds a pack from its data: tables, lexicon entries, note words (lexicon + note lookup), generic family words. */
  function buildPack(d) {
    var lp = makePack(d);
    function key(p) {
      return tokenize(p, lp.stem)
        .tokens.map(function (t) {
          return t.raw;
        })
        .join(' ');
    }
    Object.keys(d.notes).forEach(function (id) {
      var fam = NOTE_BY_ID[id].family;
      d.notes[id].split('|').forEach(function (w) {
        lp.NOTE_BY_ALIAS[key(w)] = id;
        var t0 = tokenize(w, lp.stem).tokens[0];
        if (t0) lp.NOTE_HEADS[t0.raw] = 1;
      });
      var guarded = (d.guards || {})[id];
      var plain = d.notes[id].split('|').filter(function (w) {
        return !guarded || guarded.words.indexOf(w) === -1;
      });
      if (plain.length) lexInto(lp, 'family', fam, 'direct', plain.join('|'));
      if (guarded)
        lexInto(lp, 'family', fam, 'direct', guarded.words.join('|'), {
          guard: guarded.guard,
        });
    });
    Object.keys(d.generic || {}).forEach(function (fam) {
      lexInto(lp, 'family', fam, 'direct', d.generic[fam]);
      d.generic[fam].split('|').forEach(function (w) {
        lp.GENERIC_TASTE[key(w)] = 1;
      });
    });
    Object.keys(d.custom || {}).forEach(function (fam) {
      lexInto(lp, 'family', fam, 'direct', d.custom[fam]);
    });
    lexInto(lp, 'family', 'fruite', 'generic', d.fruity, { weight: 1 });
    (d.lex || []).forEach(function (e) {
      lexInto(lp, e[0], e[1], e[2], e[3], e[4]);
    });
    var units = dict();
    (d.units || []).forEach(function (u) {
      var info = {
        label: SRC_UNIT_NOUNS[u[1]].p,
        key: u[1],
        format: u[2] || null,
        grams: u[3] || null,
      };
      u[0].split('|').forEach(function (w) {
        units[lp.stem(fold(w))] = info;
      });
    });
    lp.UNIT_NOUNS = units;
    lp.suggest = d.suggest || { product: {}, target: {}, note: {} };
    return lp;
  }

  /** Data-driven history cues for en/de/es/it (the French scanner, scanHistoryCues, stays as it was). */
  function scanCues(text, tokens, norm, found) {
    var C = LP.cues;
    if (!C) return;
    function raw(j) {
      return tokens[j] ? tokens[j].raw : '';
    }
    function free(j) {
      return tokens[j] && !tokens[j].claimed;
    }
    function push(type, a, b, label, extra) {
      for (var c = a; c <= b; c++) tokens[c].claimed = true;
      var f = {
        slot: 'history',
        value: type,
        kind: 'history',
        weight: 3,
        start: tokens[a].start,
        end: tokens[b].end,
        keep: true,
        label: ty(label),
        cue: { type: type },
      };
      if (extra)
        Object.keys(extra).forEach(function (k) {
          f.cue[k] = extra[k];
        });
      f.word = text.slice(f.start, f.end);
      found.push(f);
    }
    function tolOf(n, days) {
      return days > 25 && days < 40
        ? 21
        : days === 7
          ? 4
          : days === 365
            ? 45
            : Math.max(2, Math.round(n * 0.2));
    }
    function seqAt(i, seq) {
      // seq: array of alternatives ('a|b'); returns the last index or -1
      for (var k = 0; k < seq.length; k++) {
        if (!free(i + k)) return -1;
        if (seq[k].split('|').indexOf(raw(i + k)) === -1) return -1;
      }
      return i + seq.length - 1;
    }
    var phrases = (C.phrases || [])
      .map(function (p) {
        return { type: p[0], seq: p[1].split(' '), extra: p[2] || null };
      })
      .sort(function (a, b) {
        return b.seq.length - a.seq.length;
      });
    for (var i = 0; i < tokens.length; i++) {
      if (!free(i)) continue;
      var r = raw(i);
      // « vor 3 Monaten », « hace 3 meses » (pre) · « 3 months ago », « 3 mesi fa » (post) · « a few months ago »
      if (C.agoPre && C.agoPre[r]) {
        var n1 = numberAt(tokens[i + 1]),
          u1 = i + 2,
          vague1 = false;
        if (n1 == null && C.few[raw(i + 1)]) {
          vague1 = true;
          n1 = 3;
          if (C.few[raw(i + 2)]) u1 = i + 3;
        }
        var d1 = C.units[raw(u1)];
        if (n1 != null && d1) {
          push(
            'date',
            i,
            u1,
            agoCueLabel(n1, d1 > 25 && d1 < 40 ? 30.44 : d1),
            {
              days: Math.round(n1 * d1),
              tolerance: vague1 ? Math.round(n1 * d1) : tolOf(n1, d1),
            },
          );
          i = u1;
          continue;
        }
      }
      if (C.agoPost) {
        var s0 = i,
          n2 = numberAt(tokens[i]),
          vague2 = false;
        if (
          n2 == null &&
          (C.few[r] || (C.fewArt && C.fewArt[r] && C.few[raw(i + 1)]))
        ) {
          vague2 = true;
          n2 = 3;
        }
        var uIdx = vague2 ? (C.few[r] ? i + 1 : i + 2) : i + 1;
        if (vague2 && raw(uIdx) === 'of') uIdx++;
        var d2 = C.units[raw(uIdx)];
        if (
          n2 != null &&
          d2 &&
          C.agoPost[raw(uIdx + 1)] &&
          free(uIdx) &&
          free(uIdx + 1)
        ) {
          push(
            'date',
            s0,
            uIdx + 1,
            agoCueLabel(n2, d2 > 25 && d2 < 40 ? 30.44 : d2),
            {
              days: Math.round(n2 * d2),
              tolerance: vague2 ? Math.round(n2 * d2) : tolOf(n2, d2),
            },
          );
          i = uIdx + 1;
          continue;
        }
      }
      // fixed phrases: last month, the same, my last order, as usual…
      var hit = null;
      for (var p = 0; p < phrases.length && !hit; p++) {
        var end = seqAt(i, phrases[p].seq);
        if (end !== -1) hit = { p: phrases[p], end: end };
      }
      if (hit) {
        var t = hit.p.type,
          ex = hit.p.extra || {};
        if (!ex.needPoss || LP.POSSESSIVE[raw(i - 1)]) {
          var a0 = i;
          if (
            LP.POSSESSIVE[raw(i - 1)] &&
            free(i - 1) &&
            (t === 'last' || t === 'inProgress' || t === 'order')
          )
            a0 = i - 1;
          if (
            a0 > 0 &&
            C.likeArt &&
            C.likeArt[raw(a0 - 1)] &&
            LP.POSSESSIVE[raw(a0)] &&
            free(a0 - 1)
          )
            a0 = a0 - 1; // « il mio ultimo ordine »
          if (t === 'date')
            push(
              'date',
              a0,
              hit.end,
              S(
                ex.label === 'lastWeek'
                  ? 'msg.hist.lastWeek'
                  : 'msg.hist.lastMonth',
              ),
              { days: ex.days, tolerance: ex.tol },
            );
          else push(t, a0, hit.end, histLabel(t));
          i = hit.end;
          continue;
        }
      }
      // « in September », « im März », « en marzo », « a settembre »
      if (
        C.monthPre &&
        C.monthPre[r] &&
        LP.MONTHS[raw(i + 1)] != null &&
        free(i + 1)
      ) {
        push(
          'month',
          i,
          i + 1,
          monthCueLabel(LP.MONTHS[raw(i + 1)], C.monthPre[r]),
          { month: LP.MONTHS[raw(i + 1)] },
        );
        i += 1;
        continue;
      }
      // « order no. 412 », « Bestellung Nr. 412 », « pedido n.º 412 », « ordine n. 412 »
      if (
        (C.numberNouns[r] || C.orderNoun[r]) &&
        /^\d{2,5}$/.test(raw(i + 1))
      ) {
        push(
          'number',
          i,
          i + 1,
          S('msg.order.labelNoRef').replace('{number}', raw(i + 1)),
          { number: Number(raw(i + 1)) },
        );
        i += 1;
        continue;
      }
      if (
        C.orderNoun[r] &&
        C.numberNouns[raw(i + 1)] &&
        /^\d{2,5}$/.test(raw(i + 2))
      ) {
        push(
          'number',
          i,
          i + 2,
          S('msg.order.labelNoRef').replace('{number}', raw(i + 2)),
          { number: Number(raw(i + 2)) },
        );
        i += 2;
        continue;
      }
      // « like my vanilla », « wie meine Vanille », « como mi pedido », « come il mio ordine »
      if (C.like && C.like[r]) {
        var nx = raw(i + 1);
        if (
          LP.POSSESSIVE[nx] ||
          (C.likeArt && C.likeArt[nx] && LP.POSSESSIVE[raw(i + 2)])
        ) {
          push('comme', i, i, histLabel('comme'));
          continue;
        }
      }
    }
  }

  var MONTH_WORDS = {
    en: 'january|february|march|april|may|june|july|august|september|october|november|december',
    de: 'januar|februar|marz|april|mai|juni|juli|august|september|oktober|november|dezember',
    es: 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre',
    it: 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre',
  };
  function monthTable(lang, extra) {
    var o = {};
    MONTH_WORDS[lang].split('|').forEach(function (m, i) {
      o[m] = i;
    });
    Object.keys(extra || {}).forEach(function (k) {
      o[k] = extra[k];
    });
    return o;
  }

  var PACK_DATA = {};

  PACK_DATA.en = {
    lang: 'en',
    stem: stemEn,
    GROUP: /^[ ,.]$/,
    notes: {
      fraise: 'strawberry|wild strawberry',
      framboise: 'raspberry',
      cassis: 'blackcurrant|black currant|cassis',
      cerise: 'cherry|sour cherry|morello cherry|black cherry',
      groseille: 'redcurrant|red currant',
      mure: 'blackberry|bramble',
      myrtille: 'blueberry|bilberry',
      rhubarbe: 'rhubarb',
      'fruits-rouges-melange':
        'mixed berries|mixed red berries|berry blend|red berry blend|summer berries|summer fruits|forest fruits|fruits of the forest',
      citron: 'lemon|lemony|lemon zest|sicilian lemon',
      'citron-vert': 'lime|key lime',
      orange: 'orange|mandarin|tangerine|clementine',
      'orange-sanguine': 'blood orange|blood oranges',
      bergamote: 'bergamot|earl grey',
      tamarin: 'tamarind',
      concombre: 'cucumber|cucumbers',
      pamplemousse: 'grapefruit|pink grapefruit|pomelo',
      yuzu: 'yuzu',
      mangue: 'mango',
      passion: 'passion fruit|passionfruit|maracuja|passion',
      ananas: 'pineapple',
      coco: 'coconut|coconut milk|coco',
      litchi: 'lychee|litchi',
      peche: 'peach|white peach|nectarine',
      abricot: 'apricot',
      pomme: 'apple|green apple',
      poire: 'pear|williams pear',
      vanille: 'vanilla|bourbon vanilla|madagascar vanilla|vanilla bean',
      chocolat: 'chocolate|dark chocolate|milk chocolate|choc',
      cacao: 'cocoa|cacao',
      noisette: 'hazelnut|praline',
      cafe: 'coffee|espresso|latte|cappuccino|mocha|cold brew|iced coffee',
      caramel: 'caramel|salted caramel|toffee|butterscotch',
      menthe: 'mint|peppermint|spearmint|minty',
      basilic: 'basil',
      gingembre: 'ginger',
      rose: 'rose|rose petal|rosewater|rose water',
      'the-vert': 'matcha',
      cannelle: 'cinnamon',
      violette: 'violet',
      hibiscus: 'hibiscus|sorrel',
      verveine: 'verbena|lemon verbena',
      sureau: 'elderflower|elder flower',
      cardamome: 'cardamom',
      'piment-doux':
        'chilli|chili|chile|mild chilli|mild chili|sweet chilli|paprika',
    },
    guards: {
      passion: { words: ['passion'], guard: 'possessive' },
      rose: { words: ['rose'], guard: 'flower' },
    },
    generic: {
      'fruits-rouges':
        'red berries|red berry|red fruits|red fruit|berries|berry|forest berries',
      agrumes: 'citrus|citrus fruits|citrusy',
      'fruits-tropicaux':
        'tropical|tropical fruits|tropical fruit|exotic|exotic fruits',
      'fruits-du-verger':
        'orchard fruits|orchard fruit|stone fruit|stone fruits',
      'menthe-plantes':
        'herbal|herbs|botanical|botanicals|floral|spices|spiced',
    },
    custom: {
      'fruits-tropicaux': 'banana|papaya|guava|kiwi|watermelon',
      'fruits-du-verger': 'plum|grape|quince|cherry plum',
      'fruits-rouges': 'cranberry',
      agrumes: 'bergamot|kumquat',
      'menthe-plantes':
        'chamomile|lavender|rosemary|lemongrass|eucalyptus|turmeric',
    },
    fruity: 'fruity|fruit|multifruit|tutti frutti',
    lex: [
      ['term', 'arome', 'synonym', 'taste|tasting', { note: 'gout' }],
      [
        'term',
        'arome',
        'synonym',
        'scent|perfume|fragrance',
        { note: 'parfum' },
      ],
      ['term', 'arome', 'synonym', 'something|stuff', { note: 'truc' }],
      [
        'product',
        'boisson-proteinee',
        'direct',
        'protein drink|protein shake|protein powder|protein|whey|gainer|isolate|recovery shake',
        { protein: true },
      ],
      [
        'product',
        'boisson-proteinee',
        'signal',
        'shaker',
        { weight: 2, implies: { format: 'poudre' }, protein: true },
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'flavoured water|flavored water|infused water|fruit water|vitamin water|enhanced water',
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'sparkling water|fizzy water|seltzer',
        { implies: { format: 'pret-a-boire' } },
      ],
      [
        'product',
        'eau-aromatisee',
        'signal',
        'water',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'soda',
        'direct',
        'soda|soft drink|fizzy drink|lemonade|cola|tonic|pop|carbonated drink|ginger beer|ginger ale|sparkling drink|spritz',
      ],
      [
        'product',
        'boisson-energisante',
        'direct',
        'energy drink|energy|energy shot|pre workout|preworkout',
      ],
      [
        'product',
        'produit-laitier',
        'direct',
        'dairy|dairy drink|yoghurt|yogurt|drinking yoghurt|drinking yogurt|flavoured milk|flavored milk|milk drink|milkshake|milk shake|kefir|skyr',
      ],
      [
        'product',
        'produit-laitier',
        'signal',
        'milk',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'boisson-vegetale',
        'direct',
        'plant based|plant-based|plant milk|oat milk|oat drink|oat|almond milk|almond drink|soy milk|soya milk|soya|soy|rice milk|rice drink|horchata',
      ],
      [
        'product',
        'the-infusion',
        'direct',
        'tea|iced tea|ice tea|cold tea|green tea|black tea|herbal tea|infusion|kombucha|mate|rooibos|tisane',
      ],
      [
        'product',
        'boisson',
        'generic',
        'drink|beverage|juice|smoothie|cocktail|mocktail|syrup|nectar',
        { weight: 1 },
      ],
      [
        'format',
        'poudre',
        'direct',
        'powder|powdered|in powder|dry mix|drink mix|to dilute|instant|freeze dried',
      ],
      [
        'format',
        'poudre',
        'signal',
        'sachet|stick|stick pack|pod',
        { weight: 2 },
      ],
      ['format', 'pret-a-boire', 'direct', 'ready to drink|ready-to-drink|rtd'],
      [
        'format',
        'pret-a-boire',
        'signal',
        'bottle|can|carton|liquid|bottled|canned',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'sparkling|carbonated|fizzy|bubbles',
        { weight: 1 },
      ],
      [
        'natural',
        'exige',
        'direct',
        'natural|natural flavour|natural flavouring|natural flavor|natural flavoring|all natural|100 % natural|naturally|naturalness',
      ],
      [
        'natural',
        'exige',
        'signal',
        'clean label|no artificial|no artificial flavours|no artificial flavors|no additives',
        { weight: 2 },
      ],
      [
        'natural',
        'exige',
        'signal',
        'organic|bio',
        { weight: 2, claim: 'bio' },
      ],
      [
        'target',
        'sportifs',
        'direct',
        'athletes|athlete|sport|sports|sporty|fitness|gym|gym goers|bodybuilding|crossfit|running|runners|sports nutrition|endurance|active people',
      ],
      [
        'target',
        'famille',
        'direct',
        'family|families|kids|children|child|toddlers|baby|babies|junior|school',
      ],
      [
        'target',
        'grand-public',
        'direct',
        'mass market|general public|everyone|mainstream|supermarket|retail|private label|grocery',
      ],
      [
        'target',
        'grand-public',
        'signal',
        'teens|teenagers|young people|students|young adults',
        { weight: 2, note: 'ados' },
      ],
      [
        'target',
        'premium',
        'direct',
        'premium|high end|high-end|luxury|wellness|well-being|wellbeing|healthy|health|gourmet|upmarket|fine food',
      ],
      [
        'stage',
        'lancement',
        'signal',
        'new|create|develop|release|innovation',
        { weight: 2 },
      ],
      [
        'stage',
        'lancement',
        'signal',
        'launch|launching|launches|new product',
        { weight: 3 },
      ],
      [
        'stage',
        'test',
        'signal',
        'test|testing|trial|pilot|prototype|idea|proof of concept|explore|small batch|try out',
        { weight: 3 },
      ],
      [
        'stage',
        'production',
        'signal',
        'already in production|in production|we produce|existing product|existing range|current range|current recipe|reformulate|reformulation|restock|already selling',
        { weight: 3 },
      ],
      ['stage', 'production', 'signal', 'already', { weight: 1 }],
      [
        'profile',
        'gourmand',
        'direct',
        'indulgent|gourmand|decadent',
        { weight: 1 },
      ],
      [
        'profile',
        'acidulé',
        'direct',
        'tangy|tart|sour|zesty|sharp|acidic',
        { weight: 1 },
      ],
      [
        'profile',
        'frais',
        'direct',
        'fresh|refreshing|thirst quenching|crisp',
        { weight: 1 },
      ],
      ['profile', 'doux', 'direct', 'mild|gentle|smooth|soft', { weight: 1 }],
      [
        'profile',
        'intense',
        'direct',
        'intense|bold|strong|powerful|punchy',
        { weight: 1 },
      ],
      ['profile', 'crémeux', 'direct', 'creamy|velvety', { weight: 1 }],
      [
        'profile',
        'subtil',
        'direct',
        'subtle|light|delicate|discreet',
        { weight: 1 },
      ],
      [
        'profile',
        'rond',
        'direct',
        'rounded|round|well rounded',
        { weight: 1 },
      ],
      [
        'profile',
        'authentique',
        'direct',
        'authentic|true to fruit',
        { weight: 1 },
      ],
      ['profile', 'juteux', 'direct', 'juicy', { weight: 1 }],
      [
        'claim',
        'sans-sucre',
        'direct',
        'sugar free|sugar-free|no sugar|zero sugar|no added sugar|unsweetened',
      ],
      ['claim', 'vegan', 'direct', 'vegan'],
      ['claim', 'halal', 'direct', 'halal'],
      ['claim', 'casher', 'direct', 'kosher'],
      [
        'claim',
        'sans-allergenes',
        'direct',
        'allergen free|allergen-free|hypoallergenic',
      ],
      ['claim', 'sans-gluten', 'direct', 'gluten free|gluten-free'],
      ['claim', 'sans-lactose', 'direct', 'lactose free|lactose-free'],
    ],
    MIX_WORDS: { with: 1, in: 1, into: 1 },
    POSSESSIVES: { my: 1, our: 1, your: 1, his: 1, her: 1, their: 1 },
    RIPE_BEFORE: {},
    FLOWER_BEFORE: {
      of: 1,
      with: 1,
      and: 1,
      flavour: 1,
      flavor: 1,
      note: 1,
      notes: 1,
      water: 1,
      petal: 1,
      petals: 1,
      hint: 1,
      touch: 1,
    },
    AND: { and: 1 },
    NEGATORS: {
      not: 1,
      no: 1,
      without: 1,
      never: 1,
      nor: 1,
      non: 1,
      don: 1,
      doesn: 1,
      isn: 1,
      needn: 1,
    },
    NEG_FILLERS: {
      t: 1,
      s: 1,
      have: 1,
      has: 1,
      need: 1,
      needs: 1,
      to: 1,
      be: 1,
      necessarily: 1,
      really: 1,
      particularly: 1,
      strictly: 1,
      required: 1,
      a: 1,
      an: 1,
      the: 1,
      any: 1,
      too: 1,
      must: 1,
      it: 1,
      essential: 1,
      so: 1,
    },
    MULTIPLIERS: {
      k: 1e3,
      thousand: 1e3,
      thousands: 1e3,
      million: 1e6,
      millions: 1e6,
      m: 1e6,
      mn: 1e6,
    },
    NUMBER_WORDS: {
      a: 1,
      an: 1,
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      fifteen: 15,
      twenty: 20,
      thirty: 30,
      forty: 40,
      fifty: 50,
      hundred: 100,
    },
    THOUSAND_ALONE: {},
    HUNDRED: { hundred: 1 },
    BIG: { thousand: 1, thousands: 1, million: 1, millions: 1 },
    units: [
      ['bottle', 'bouteille', 'pret-a-boire'],
      ['can', 'canette', 'pret-a-boire'],
      ['carton', 'brique', 'pret-a-boire'],
      ['pouch', 'gourde', 'pret-a-boire'],
      ['sachet', 'sachet', 'poudre'],
      ['stick|stick pack', 'stick', 'poudre'],
      ['pod', 'dosette', 'poudre'],
      ['shaker', 'shaker', 'poudre'],
      ['tub|jar|pot', 'pot'],
      ['box', 'boite'],
      ['unit', 'unite'],
      ['piece', 'piece'],
      ['dose', 'dose'],
      ['serving|portion', 'portion'],
      ['litre|liter', 'litre', 'pret-a-boire', 1000],
      ['hectolitre|hectoliter|hl', 'hectolitre', 'pret-a-boire', 100000],
    ],
    PERIODS: {
      year: 1,
      years: 1,
      annum: 1,
      month: 12,
      months: 12,
      week: 52,
      weeks: 52,
      day: 365,
      days: 365,
      quarter: 4,
    },
    PERIOD_ADJ: {
      yearly: 1,
      annually: 1,
      annual: 1,
      monthly: 12,
      weekly: 52,
      daily: 365,
      quarterly: 4,
    },
    PER: { per: 1, a: 1, an: 1, each: 1, every: 1 },
    OVER: { over: 1, in: 1 },
    ONE: { a: 1, one: 1, 1: 1 },
    MONTH_WORD: { months: 1 },
    YEAR_WORD: { year: 1 },
    UNIT_CONN: { of: 1 },
    MORE: { more: 1 },
    LESS: { less: 1 },
    MOD_NOUNS: {
      sugar: 'sucre',
      sweetness: 'sucre',
      fruit: 'fruite',
      fruitiness: 'fruite',
      intensity: 'intensite',
      strength: 'intensite',
      punch: 'intensite',
      flavour: 'intensite',
      flavor: 'intensite',
      acidity: 'acidite',
      tang: 'acidite',
      zing: 'acidite',
      freshness: 'fraicheur',
      creaminess: 'gourmand',
      richness: 'gourmand',
      indulgence: 'gourmand',
    },
    MOD_INTENSIFIERS: {
      slightly: 1,
      somewhat: 1,
      bit: 1,
      little: 1,
      even: 1,
      much: 2,
      way: 2,
      far: 2,
      significantly: 2,
      noticeably: 2,
      clearly: 2,
      really: 2,
      considerably: 2,
    },
    PRE2: {
      'a bit': 1,
      'a little': 1,
      'a touch': 1,
      'a tad': 1,
      'a lot': 2,
      'a little bit': 1,
      'little bit': 1,
    },
    MOD_NEG: { not: 1, no: 1 },
    MOD_ADJ: [
      { attr: 'sucre', re: /^(sweet|sugary)$/ },
      { attr: 'fruite', re: /^(fruity)$/ },
      {
        attr: 'intensite',
        re: /^(intense|strong|bold|powerful|pronounced|punchy)$/,
      },
      { attr: 'acidite', re: /^(acidic|acid|sour|tangy|tart|zesty|sharp)$/ },
      { attr: 'fraicheur', re: /^(fresh|refreshing)$/ },
      {
        attr: 'gourmand',
        re: /^(indulgent|rich|creamy|gourmand|rounded|round)$/,
      },
      {
        attr: 'intensite',
        invert: true,
        re: /^(mild|light|subtle|soft|delicate|gentle)$/,
      },
      { attr: 'naturel', re: /^(natural)$/ },
    ],
    COMPARATIVES: {
      sweeter: { attr: 'sucre', dir: 1 },
      fruitier: { attr: 'fruite', dir: 1 },
      stronger: { attr: 'intensite', dir: 1 },
      bolder: { attr: 'intensite', dir: 1 },
      punchier: { attr: 'intensite', dir: 1 },
      milder: { attr: 'intensite', dir: -1 },
      lighter: { attr: 'intensite', dir: -1 },
      softer: { attr: 'intensite', dir: -1 },
      subtler: { attr: 'intensite', dir: -1 },
      tangier: { attr: 'acidite', dir: 1 },
      sharper: { attr: 'acidite', dir: 1 },
      zestier: { attr: 'acidite', dir: 1 },
      sourer: { attr: 'acidite', dir: 1 },
      fresher: { attr: 'fraicheur', dir: 1 },
      crisper: { attr: 'fraicheur', dir: 1 },
      richer: { attr: 'gourmand', dir: 1 },
      creamier: { attr: 'gourmand', dir: 1 },
    },
    POSSESSIVE: { my: 1, our: 1 },
    OR: { or: 1 },
    NOT: { not: 1 },
    WITH: { with: 1 },
    WITH_ART: { a: 1, an: 1, little: 1, slight: 1, some: 1 },
    AVEC_NEXT: {
      something: 1,
      another: 1,
      hint: 1,
      touch: 1,
      twist: 1,
      note: 1,
      splash: 1,
      dash: 1,
      zest: 1,
    },
    ACCORD_WORDS: {
      pairing: 1,
      pairings: 1,
      paired: 1,
      pair: 1,
      combination: 1,
      combined: 1,
      combine: 1,
      twist: 1,
      touch: 2,
      hint: 2,
    },
    TEA_VERT: { 'green tea': 1 },
    TEA_JOIN: { and: 1, with: 1 },
    ORDER_WORD: /^(order|reorder|purchase)/,
    MONTHS: monthTable('en', {
      jan: 0,
      feb: 1,
      mar: 2,
      apr: 3,
      jun: 5,
      jul: 6,
      aug: 7,
      sep: 8,
      sept: 8,
      oct: 9,
      nov: 10,
      dec: 11,
    }),
    DANGLING: { of: 1, my: 1, the: 1, from: 1, like: 1, as: 1, a: 1, our: 1 },
    STOP: {
      the: 1,
      for: 1,
      my: 1,
      with: 1,
      and: 1,
      of: 1,
      to: 1,
      but: 1,
      like: 1,
      our: 1,
      we: 1,
      i: 1,
      is: 1,
      it: 1,
      not: 1,
      less: 1,
      more: 1,
      bit: 1,
      same: 1,
      order: 1,
      from: 1,
      ago: 1,
      as: 1,
      usual: 1,
      new: 1,
      drink: 1,
      want: 1,
      need: 1,
      looking: 1,
      please: 1,
      sweet: 1,
      last: 1,
      time: 1,
      some: 1,
      flavour: 1,
      flavor: 1,
      without: 1,
      per: 1,
      year: 1,
    },
    cues: {
      agoPost: { ago: 1 },
      few: { few: 1, couple: 1 },
      fewArt: { a: 1 },
      units: {
        day: 1,
        days: 1,
        week: 7,
        weeks: 7,
        month: 30.44,
        months: 30.44,
        year: 365,
        years: 365,
      },
      phrases: [
        ['date', 'last month', { days: 30, tol: 16 }],
        ['date', 'last week', { days: 7, tol: 4, label: 'lastWeek' }],
        ['habitual', 'as usual|as always'],
        ['habitual', 'usual|regular|habitual'],
        ['same', 'the same thing'],
        ['same', 'exactly the same'],
        ['same', 'the same'],
        ['same', 'same thing'],
        ['same', 'same|identical'],
        ['last', 'last order|previous order|latest order|last orders'],
        ['last', 'last time'],
        ['last', 'previous one|last one'],
        ['inProgress', 'current order|ongoing order|pending order|open order'],
        ['inProgress', 'order in progress'],
        ['order', 'order|orders', { needPoss: true }],
      ],
      monthPre: { in: 'in', from: 'from', since: 'from' },
      numberNouns: { no: 1, number: 1, nr: 1, n: 1 },
      orderNoun: { order: 1 },
      like: { like: 1, as: 1 },
    },
    suggest: {
      product: {
        'boisson-proteinee':
          'protein shake|protein|whey|shaker|sports nutrition',
        'eau-aromatisee':
          'flavoured water|sparkling water|infused water|juice|nectar',
        soda: 'soft drink|lemonade|cola|tonic|ginger beer|fizzy drink',
        'boisson-energisante': 'energy drink|energy|pre workout',
        'produit-laitier': 'yoghurt|yogurt|milkshake|smoothie|kefir|milk',
        'boisson-vegetale': 'oat milk|oat|almond|soy|plant based|rice drink',
        'the-infusion': 'iced tea|tea|kombucha|infusion|herbal tea|mate',
      },
      target: {
        sportifs: 'sport|athletes|fitness|gym|running',
        famille: 'family|kids|children|junior',
        'grand-public': 'mass market|supermarket|retail|teens|students',
        premium: 'high end|luxury|wellness|healthy|gourmet|vegan',
      },
    },
  };

  PACK_DATA.de = {
    lang: 'de',
    stem: stemDe,
    notes: {
      fraise: 'erdbeere|erdbeeren|walderdbeere|erdbeer',
      framboise: 'himbeere|himbeeren|himbeer',
      cassis: 'schwarze johannisbeere|schwarzer johannisbeere|cassis',
      cerise: 'kirsche|kirschen|sauerkirsche|kirsch',
      groseille: 'rote johannisbeere|roter johannisbeere|johannisbeere|ribisel',
      mure: 'brombeere|brombeeren',
      myrtille: 'heidelbeere|heidelbeeren|blaubeere|blaubeeren',
      rhubarbe: 'rhabarber',
      'fruits-rouges-melange':
        'beerenmischung|beerenmix|waldfrüchte|beerenfrüchte mix',
      citron: 'zitrone|zitronen|zitronig|zitronenschale|sizilianische zitrone',
      'citron-vert': 'limette|limetten|limone',
      orange: 'orange|orangen|mandarine|clementine',
      'orange-sanguine': 'blutorange|blutorangen',
      bergamote: 'bergamotte|earl grey',
      tamarin: 'tamarinde',
      concombre: 'gurke|gurken|salatgurke',
      pamplemousse: 'grapefruit|pampelmuse|pink grapefruit',
      yuzu: 'yuzu',
      mangue: 'mango|mangos',
      passion: 'maracuja|passionsfrucht|passionsfrüchte',
      ananas: 'ananas',
      coco: 'kokos|kokosnuss|kokosmilch',
      litchi: 'litschi|lychee',
      peche: 'pfirsich|pfirsiche|weißer pfirsich|nektarine',
      abricot: 'aprikose|aprikosen|marille|marillen',
      pomme: 'apfel|äpfel|grüner apfel',
      poire: 'birne|birnen|williamsbirne|williams birne',
      vanille: 'vanille|bourbon vanille|bourbon-vanille|vanilleschote',
      chocolat:
        'schokolade|schoko|zartbitterschokolade|milchschokolade|zartbitter',
      cacao: 'kakao',
      noisette: 'haselnuss|haselnüsse|nougat|praliné',
      cafe: 'kaffee|espresso|latte|cappuccino|mokka|cold brew|eiskaffee',
      caramel: 'karamell|karamel|salzkaramell|toffee',
      menthe: 'minze|pfefferminze|pfefferminz|minzig',
      basilic: 'basilikum',
      gingembre: 'ingwer',
      rose: 'rose|rosen|rosenblüte|rosenwasser',
      'the-vert': 'matcha',
      cannelle: 'zimt',
      violette: 'veilchen',
      hibiscus: 'hibiskus',
      verveine: 'verbene|zitronenverbene|eisenkraut',
      sureau: 'holunderblüte|holunderblüten|holunder',
      cardamome: 'kardamom',
      'piment-doux': 'chili|milder chili|paprika',
    },
    guards: { rose: { words: ['rose', 'rosen'], guard: 'flower' } },
    generic: {
      'fruits-rouges':
        'rote früchte|roten früchten|rote beeren|beeren|beerenfrüchte|beerig',
      agrumes: 'zitrusfrüchte|zitrus|zitrusfrucht|zitrusnoten',
      'fruits-tropicaux':
        'tropische früchte|tropisch|tropischen|exotisch|exotische früchte|tropenfrüchte',
      'fruits-du-verger': 'steinobst|kernobst|obstgarten',
      'menthe-plantes':
        'kräuter|kräuterig|botanisch|blumig|floral|gewürze|würzig',
    },
    custom: {
      'fruits-tropicaux': 'banane|papaya|guave|kiwi|wassermelone',
      'fruits-du-verger': 'pflaume|traube|quitte|zwetschge',
      'fruits-rouges': 'cranberry|preiselbeere',
      agrumes: 'bergamotte|kumquat',
      'menthe-plantes':
        'kamille|lavendel|rosmarin|zitronengras|eukalyptus|kurkuma|waldmeister',
    },
    fruity:
      'fruchtig|fruchtige|fruchtiges|fruchtigen|frucht|früchte|multifrucht|mehrfrucht',
    lex: [
      [
        'term',
        'arome',
        'synonym',
        'geschmack|geschmacksrichtung',
        { note: 'gout' },
      ],
      ['term', 'arome', 'synonym', 'duft|parfüm|parfum', { note: 'parfum' }],
      ['term', 'arome', 'synonym', 'ding|zeug|irgendwas', { note: 'truc' }],
      [
        'product',
        'boisson-proteinee',
        'direct',
        'proteingetränk|proteingetränke|eiweißgetränk|proteindrink|proteinshake|protein shake|eiweißshake|eiweißdrink|proteinpulver|protein|eiweiß|whey|isolat',
        { protein: true },
      ],
      [
        'product',
        'boisson-proteinee',
        'signal',
        'shaker',
        { weight: 2, implies: { format: 'poudre' }, protein: true },
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'aromatisiertes wasser|wasser mit geschmack|infused water|fruchtwasser|vitaminwasser|near water|mineralwasser mit geschmack',
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'sprudelwasser|mineralwasser',
        { implies: { format: 'pret-a-boire' } },
      ],
      [
        'product',
        'eau-aromatisee',
        'signal',
        'wasser',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'soda',
        'direct',
        'limonade|limo|softdrink|soft drink|cola|tonic|erfrischungsgetränk|brause|schorle|spritz|ginger beer',
      ],
      [
        'product',
        'boisson-energisante',
        'direct',
        'energydrink|energy drink|energy|energiegetränk|pre workout|preworkout',
      ],
      [
        'product',
        'produit-laitier',
        'direct',
        'milchprodukt|molkereiprodukt|joghurt|trinkjoghurt|joghurtdrink|milchgetränk|milchmischgetränk|milchshake|kefir|skyr|buttermilch',
      ],
      [
        'product',
        'produit-laitier',
        'signal',
        'milch',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'boisson-vegetale',
        'direct',
        'pflanzendrink|pflanzlich|pflanzlicher drink|haferdrink|hafermilch|hafer|mandeldrink|mandelmilch|sojadrink|sojamilch|soja|reisdrink',
      ],
      [
        'product',
        'the-infusion',
        'direct',
        'tee|eistee|grüner tee|grüntee|schwarzer tee|kräutertee|früchtetee|aufguss|kombucha|mate|rooibos',
      ],
      [
        'product',
        'boisson',
        'generic',
        'getränk|drink|saft|säfte|fruchtsaft|smoothie|cocktail|mocktail|sirup|nektar',
        { weight: 1 },
      ],
      [
        'format',
        'poudre',
        'direct',
        'in pulverform|pulverform|pulver|pulverförmig|als pulver|instant|trockenmischung|zum anrühren|zum auflösen|gefriergetrocknet',
      ],
      [
        'format',
        'poudre',
        'signal',
        'sachet|beutel|stick|portionsbeutel|tütchen',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'direct',
        'trinkfertig|ready to drink|rtd|fertiggetränk',
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'flasche|dose|getränkedose|tetrapak|flüssig',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'sprudelnd|kohlensäure|spritzig|perlend',
        { weight: 1 },
      ],
      [
        'natural',
        'exige',
        'direct',
        'natürlich|natürliches aroma|natürliche aromen|100 % natürlich|naturrein|natürlichkeit',
      ],
      [
        'natural',
        'exige',
        'signal',
        'clean label|ohne künstliche aromen|ohne zusatzstoffe',
        { weight: 2 },
      ],
      [
        'natural',
        'exige',
        'signal',
        'bio|biologisch|öko',
        { weight: 2, claim: 'bio' },
      ],
      [
        'target',
        'sportifs',
        'direct',
        'sportler|sportlerinnen|sportlern|sport|fitness|athleten|sporternährung|bodybuilding|crossfit|läufer|ausdauer|fitnessstudio',
      ],
      [
        'target',
        'famille',
        'direct',
        'familie|familien|kinder|kids|kleinkinder|baby|junior|schule',
      ],
      [
        'target',
        'grand-public',
        'direct',
        'breite masse|massenmarkt|einzelhandel|supermarkt|discounter|handelsmarke|handelsmarken|eigenmarke|mainstream',
      ],
      [
        'target',
        'grand-public',
        'signal',
        'jugendliche|teenager|junge leute|studenten',
        { weight: 2, note: 'ados' },
      ],
      [
        'target',
        'premium',
        'direct',
        'premium|hochwertig|luxus|wellness|gesund|gesundheit|feinkost|gehoben',
      ],
      [
        'stage',
        'lancement',
        'signal',
        'neu|neue|neuen|neues|neuer|neuheit|entwickeln|entwicklung',
        { weight: 2 },
      ],
      [
        'stage',
        'lancement',
        'signal',
        'einführen|einführung|launch|lancieren|markteinführung|auf den markt bringen',
        { weight: 3 },
      ],
      [
        'stage',
        'test',
        'signal',
        'test|testen|idee|versuch|pilot|prototyp|kleinserie|ausprobieren',
        { weight: 3 },
      ],
      [
        'stage',
        'production',
        'signal',
        'in produktion|produzieren bereits|bestehendes produkt|bestehende rezeptur|reformulierung|nachschub|schon auf dem markt',
        { weight: 3 },
      ],
      ['stage', 'production', 'signal', 'bereits|schon', { weight: 1 }],
      [
        'profile',
        'gourmand',
        'direct',
        'genussvoll|verführerisch|üppig',
        { weight: 1 },
      ],
      [
        'profile',
        'acidulé',
        'direct',
        'säuerlich|sauer|spritzig',
        { weight: 1 },
      ],
      [
        'profile',
        'frais',
        'direct',
        'frisch|erfrischend|durstlöschend',
        { weight: 1 },
      ],
      ['profile', 'doux', 'direct', 'mild|sanft|weich', { weight: 1 }],
      ['profile', 'intense', 'direct', 'intensiv|kräftig|stark', { weight: 1 }],
      ['profile', 'crémeux', 'direct', 'cremig|sahnig', { weight: 1 }],
      [
        'profile',
        'subtil',
        'direct',
        'dezent|subtil|leicht|zart|fein',
        { weight: 1 },
      ],
      ['profile', 'rond', 'direct', 'rund|ausgewogen', { weight: 1 }],
      [
        'profile',
        'authentique',
        'direct',
        'authentisch|naturgetreu',
        { weight: 1 },
      ],
      ['profile', 'juteux', 'direct', 'saftig', { weight: 1 }],
      [
        'claim',
        'sans-sucre',
        'direct',
        'zuckerfrei|ohne zucker|ohne zuckerzusatz|zero zucker',
      ],
      ['claim', 'vegan', 'direct', 'vegan|vegane|veganer|veganes'],
      ['claim', 'halal', 'direct', 'halal'],
      ['claim', 'casher', 'direct', 'koscher'],
      ['claim', 'sans-allergenes', 'direct', 'allergenfrei|ohne allergene'],
      ['claim', 'sans-gluten', 'direct', 'glutenfrei'],
      ['claim', 'sans-lactose', 'direct', 'laktosefrei|lactosefrei'],
    ],
    MIX_WORDS: { mit: 1, in: 1, im: 1, zum: 1 },
    POSSESSIVES: {
      mein: 1,
      meine: 1,
      unser: 1,
      unsere: 1,
      ihr: 1,
      ihre: 1,
      dein: 1,
      deine: 1,
    },
    RIPE_BEFORE: {},
    FLOWER_BEFORE: {
      mit: 1,
      und: 1,
      note: 1,
      hauch: 1,
      aroma: 1,
      geschmack: 1,
    },
    AND: { und: 1 },
    NEGATORS: {
      nicht: 1,
      kein: 1,
      keine: 1,
      keinen: 1,
      keiner: 1,
      ohne: 1,
      nie: 1,
      weder: 1,
    },
    NEG_FILLERS: {
      unbedingt: 1,
      zwingend: 1,
      notwendigerweise: 1,
      muss: 1,
      mussen: 1,
      sein: 1,
      ein: 1,
      eine: 1,
      das: 1,
      der: 1,
      die: 1,
      zu: 1,
      sehr: 1,
      so: 1,
      es: 1,
      gerne: 1,
    },
    MULTIPLIERS: {
      k: 1e3,
      tausend: 1e3,
      million: 1e6,
      millionen: 1e6,
      mio: 1e6,
      m: 1e6,
    },
    NUMBER_WORDS: {
      ein: 1,
      eine: 1,
      eins: 1,
      zwei: 2,
      drei: 3,
      vier: 4,
      funf: 5,
      sechs: 6,
      sieben: 7,
      acht: 8,
      neun: 9,
      zehn: 10,
      zwanzig: 20,
      dreissig: 30,
      funfzig: 50,
      hundert: 100,
    },
    THOUSAND_ALONE: { tausend: 1 },
    HUNDRED: { hundert: 1 },
    BIG: { tausend: 1, million: 1, millionen: 1, mio: 1 },
    units: [
      ['flasche', 'bouteille', 'pret-a-boire'],
      ['dose|getränkedose', 'canette', 'pret-a-boire'],
      ['tetrapak|packung', 'brique', 'pret-a-boire'],
      ['sachet|beutel|tütchen|portionsbeutel', 'sachet', 'poudre'],
      ['stick', 'stick', 'poudre'],
      ['kapsel', 'dosette', 'poudre'],
      ['shaker', 'shaker', 'poudre'],
      ['becher|glas', 'pot'],
      ['schachtel', 'boite'],
      ['einheit', 'unite'],
      ['stück', 'piece'],
      ['portion', 'portion'],
      ['liter', 'litre', 'pret-a-boire', 1000],
      ['hektoliter|hl', 'hectolitre', 'pret-a-boire', 100000],
    ],
    PERIODS: {
      jahr: 1,
      jahre: 1,
      jahres: 1,
      monat: 12,
      monate: 12,
      monats: 12,
      woche: 52,
      wochen: 52,
      tag: 365,
      tage: 365,
      quartal: 4,
    },
    PERIOD_ADJ: {
      jahrlich: 1,
      jahrliche: 1,
      jahrlichen: 1,
      monatlich: 12,
      monatliche: 12,
      wochentlich: 52,
      taglich: 365,
    },
    PER: { pro: 1, je: 1, im: 1, jeden: 1, jedes: 1 },
    OVER: { uber: 1, auf: 1, in: 1 },
    ONE: { ein: 1, einem: 1, 1: 1 },
    MONTH_WORD: { monate: 1, monaten: 1 },
    YEAR_WORD: { jahr: 1 },
    UNIT_CONN: {},
    MORE: { mehr: 1 },
    LESS: { weniger: 1 },
    MOD_NOUNS: {
      zucker: 'sucre',
      susse: 'sucre',
      frucht: 'fruite',
      fruchtigkeit: 'fruite',
      intensitat: 'intensite',
      geschmack: 'intensite',
      saure: 'acidite',
      frische: 'fraicheur',
      cremigkeit: 'gourmand',
    },
    MOD_INTENSIFIERS: {
      etwas: 1,
      leicht: 1,
      bisschen: 1,
      noch: 1,
      deutlich: 2,
      viel: 2,
      wesentlich: 2,
      spurbar: 2,
      klar: 2,
      merklich: 2,
    },
    PRE2: { 'ein bisschen': 1, 'ein wenig': 1, 'ein klein': 1, 'ein tick': 1 },
    MOD_NEG: { nicht: 1, kein: 1 },
    MOD_ADJ: [
      { attr: 'sucre', re: /^(suss|susse|sussen|gesusst|zuckrig)$/ },
      { attr: 'fruite', re: /^(fruchtig|fruchtige)$/ },
      {
        attr: 'intensite',
        re: /^(intensiv|intensive|kraftig|kraftige|stark|starke)$/,
      },
      { attr: 'acidite', re: /^(sauer|saure|sauerlich|spritzig)$/ },
      { attr: 'fraicheur', re: /^(frisch|frische|erfrischend)$/ },
      {
        attr: 'gourmand',
        re: /^(cremig|cremige|rund|runde|vollmundig|gehaltvoll)$/,
      },
      {
        attr: 'intensite',
        invert: true,
        re: /^(mild|milde|leicht|leichte|dezent|sanft)$/,
      },
      { attr: 'naturel', re: /^(naturlich|naturliche)$/ },
    ],
    COMPARATIVES: {
      susser: { attr: 'sucre', dir: 1 },
      fruchtiger: { attr: 'fruite', dir: 1 },
      intensiver: { attr: 'intensite', dir: 1 },
      starker: { attr: 'intensite', dir: 1 },
      kraftiger: { attr: 'intensite', dir: 1 },
      milder: { attr: 'intensite', dir: -1 },
      leichter: { attr: 'intensite', dir: -1 },
      dezenter: { attr: 'intensite', dir: -1 },
      sanfter: { attr: 'intensite', dir: -1 },
      saurer: { attr: 'acidite', dir: 1 },
      sauerlicher: { attr: 'acidite', dir: 1 },
      spritziger: { attr: 'acidite', dir: 1 },
      frischer: { attr: 'fraicheur', dir: 1 },
      cremiger: { attr: 'gourmand', dir: 1 },
      runder: { attr: 'gourmand', dir: 1 },
      vollmundiger: { attr: 'gourmand', dir: 1 },
      naturlicher: { attr: 'naturel', dir: 1 },
    },
    POSSESSIVE: {
      mein: 1,
      meine: 1,
      meinen: 1,
      meinem: 1,
      meiner: 1,
      unser: 1,
      unsere: 1,
      unseren: 1,
      unserem: 1,
      unserer: 1,
    },
    OR: { oder: 1 },
    NOT: { nicht: 1 },
    WITH: { mit: 1 },
    WITH_ART: { einer: 1, einem: 1, ein: 1, etwas: 1 },
    AVEC_NEXT: {
      etwas: 1,
      note: 1,
      hauch: 1,
      touch: 1,
      twist: 1,
      spur: 1,
      schuss: 1,
      anderem: 1,
    },
    ACCORD_WORDS: {
      kombination: 1,
      kombiniert: 1,
      kombinieren: 1,
      duo: 1,
      paarung: 1,
      twist: 1,
      hauch: 2,
      note: 2,
    },
    TEA_VERT: { 'gruner tee': 1, 'grunen tee': 1, 'grunem tee': 1, gruntee: 1 },
    TEA_JOIN: { und: 1, mit: 1 },
    ORDER_WORD: /^(bestell|nachbestell|auftrag)/,
    MONTHS: monthTable('de', { janner: 0, feber: 1 }),
    DANGLING: {
      von: 1,
      wie: 1,
      meine: 1,
      meiner: 1,
      der: 1,
      die: 1,
      das: 1,
      mit: 1,
    },
    STOP: {
      der: 1,
      die: 1,
      das: 1,
      fur: 1,
      mit: 1,
      und: 1,
      mein: 1,
      meine: 1,
      meinen: 1,
      ich: 1,
      wie: 1,
      mehr: 1,
      weniger: 1,
      ein: 1,
      eine: 1,
      einen: 1,
      neue: 1,
      neues: 1,
      neuen: 1,
      bestellung: 1,
      nicht: 1,
      aber: 1,
      etwas: 1,
      zu: 1,
      vor: 1,
      wir: 1,
      unser: 1,
      unsere: 1,
      ist: 1,
      ohne: 1,
      auch: 1,
      getrank: 1,
      letzte: 1,
      letzten: 1,
      bitte: 1,
      von: 1,
      im: 1,
      suss: 1,
    },
    cues: {
      agoPre: { vor: 1 },
      few: { einigen: 1, paar: 1, wenigen: 1 },
      units: {
        tag: 1,
        tagen: 1,
        tage: 1,
        woche: 7,
        wochen: 7,
        monat: 30.44,
        monaten: 30.44,
        monate: 30.44,
        jahr: 365,
        jahren: 365,
        jahre: 365,
      },
      phrases: [
        [
          'date',
          'letzten monat|vorigen monat|vergangenen monat|letzter monat',
          { days: 30, tol: 16 },
        ],
        [
          'date',
          'letzte woche|vorige woche|vergangene woche|letzter woche',
          { days: 7, tol: 4, label: 'lastWeek' },
        ],
        ['habitual', 'wie immer|wie gewohnt|wie ublich'],
        [
          'habitual',
          'ubliche|ublichen|ublicher|ubliches|gewohnte|gewohnten|gewohntes',
        ],
        ['same', 'genau das gleiche'],
        ['same', 'das gleiche|das selbe|die gleiche|den gleichen'],
        [
          'same',
          'dasselbe|dieselbe|denselben|dieselben|identisch|genauso|gleiche',
        ],
        [
          'last',
          'letzte bestellung|letzten bestellung|vorige bestellung|vorigen bestellung|letztes mal|letzte mal',
        ],
        ['last', 'beim letzten mal'],
        [
          'inProgress',
          'laufende bestellung|laufenden bestellung|aktuelle bestellung|aktuellen bestellung|offene bestellung|offenen bestellung',
        ],
        ['order', 'bestellung|bestellungen', { needPoss: true }],
      ],
      monthPre: { im: 'in', vom: 'from', von: 'from', ab: 'from' },
      numberNouns: { nr: 1, nummer: 1, no: 1 },
      orderNoun: { bestellung: 1, auftrag: 1 },
      like: { wie: 1 },
    },
    suggest: {
      product: {
        'boisson-proteinee':
          'proteinshake|protein|eiweiß|whey|shaker|sporternährung',
        'eau-aromatisee':
          'aromatisiertes wasser|sprudelwasser|fruchtwasser|saft|nektar',
        soda: 'limonade|softdrink|cola|schorle|tonic',
        'boisson-energisante': 'energydrink|energy|pre workout',
        'produit-laitier':
          'joghurt|trinkjoghurt|milchshake|smoothie|kefir|milch',
        'boisson-vegetale':
          'haferdrink|hafer|mandel|soja|pflanzendrink|reisdrink',
        'the-infusion': 'eistee|tee|kombucha|kräutertee|aufguss|mate',
      },
      target: {
        sportifs: 'sport|sportler|fitness|athleten|läufer',
        famille: 'familie|kinder|kids|junior',
        'grand-public':
          'massenmarkt|supermarkt|handelsmarke|jugendliche|studenten',
        premium: 'hochwertig|luxus|wellness|gesund|feinkost|vegan',
      },
    },
  };

  PACK_DATA.es = {
    lang: 'es',
    stem: stemRomance,
    notes: {
      fraise: 'fresa|frutilla|fresón',
      framboise: 'frambuesa',
      cassis: 'grosella negra|casis|cassis',
      cerise: 'cereza|guinda',
      groseille: 'grosella|grosella roja',
      mure: 'mora|zarzamora',
      myrtille: 'arándano|mirtilo',
      rhubarbe: 'ruibarbo',
      'fruits-rouges-melange':
        'mezcla de frutos rojos|frutos del bosque|mix de frutos rojos',
      citron: 'limón|limón amarillo|limón de sicilia|ralladura de limón',
      'citron-vert': 'lima|lima ácida|limón verde',
      orange: 'naranja|mandarina|clementina',
      'orange-sanguine': 'naranja sanguina|naranjas sanguinas|naranja roja',
      bergamote: 'bergamota',
      tamarin: 'tamarindo',
      concombre: 'pepino|pepinos',
      pamplemousse: 'pomelo|toronja|pomelo rosa',
      yuzu: 'yuzu',
      mangue: 'mango',
      passion: 'maracuyá|fruta de la pasión|parchita',
      ananas: 'piña|ananá',
      coco: 'coco|leche de coco',
      litchi: 'lichi|litchi',
      peche: 'melocotón|durazno|nectarina',
      abricot: 'albaricoque|chabacano|damasco',
      pomme: 'manzana|manzana verde',
      poire: 'pera',
      vanille: 'vainilla|vainilla bourbon|vainilla de madagascar',
      chocolat: 'chocolate|chocolate negro|chocolate con leche|choco',
      cacao: 'cacao',
      noisette: 'avellana|praliné',
      cafe: 'café|espresso|expreso|latte|capuchino|cappuccino|moca|cold brew|café frío|café bombón',
      caramel: 'caramelo|caramelo salado|toffee|dulce de leche|cajeta',
      menthe: 'menta|hierbabuena|menta piperita|mentolado',
      basilic: 'albahaca',
      gingembre: 'jengibre',
      rose: 'rosa|pétalos de rosa|agua de rosas',
      'the-vert': 'matcha',
      cannelle: 'canela',
      violette: 'violeta',
      hibiscus: 'hibisco|jamaica|flor de jamaica',
      verveine: 'verbena|hierbaluisa|hierba luisa',
      sureau: 'flor de saúco|saúco',
      cardamome: 'cardamomo',
      'piment-doux': 'chile|ají|pimentón|chile suave|guindilla',
    },
    guards: { rose: { words: ['rosa'], guard: 'flower' } },
    generic: {
      'fruits-rouges': 'frutos rojos|fruto rojo|frutas rojas|bayas|frutos rojo',
      agrumes: 'cítricos|cítrico|citrus',
      'fruits-tropicaux':
        'tropical|tropicales|frutas tropicales|fruta tropical|exótico|exótica|frutas exóticas',
      'fruits-du-verger': 'fruta de hueso|frutas de hueso|fruta de huerto',
      'menthe-plantes': 'hierbas|botánico|botánica|floral|especias|especiado',
    },
    custom: {
      'fruits-tropicaux': 'plátano|banana|papaya|guayaba|kiwi|sandía',
      'fruits-du-verger': 'ciruela|uva|membrillo',
      'fruits-rouges': 'arándano rojo',
      agrumes: 'bergamota|kumquat',
      'menthe-plantes':
        'manzanilla|lavanda|romero|hierba limón|eucalipto|cúrcuma',
    },
    fruity: 'afrutado|afrutada|fruta|frutal|multifrutas',
    lex: [
      ['term', 'arome', 'synonym', 'sabor|gusto', { note: 'gout' }],
      [
        'term',
        'arome',
        'synonym',
        'perfume|olor|fragancia',
        { note: 'parfum' },
      ],
      ['term', 'arome', 'synonym', 'cosa|cosita', { note: 'truc' }],
      [
        'product',
        'boisson-proteinee',
        'direct',
        'bebida proteica|batido de proteínas|batido proteico|proteína|proteico|proteica|whey|aislado',
        { protein: true },
      ],
      [
        'product',
        'boisson-proteinee',
        'signal',
        'shaker|coctelera',
        { weight: 2, implies: { format: 'poudre' }, protein: true },
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'agua saborizada|agua aromatizada|agua con sabor|agua infusionada|agua vitaminada|agua mineral con sabor',
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'agua con gas|agua gasificada',
        { implies: { format: 'pret-a-boire' } },
      ],
      [
        'product',
        'eau-aromatisee',
        'signal',
        'agua',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'soda',
        'direct',
        'refresco|gaseosa|soda|limonada|cola|tónica|bebida gaseosa|bebida carbonatada|ginger beer',
      ],
      [
        'product',
        'boisson-energisante',
        'direct',
        'bebida energética|energética|energy drink|energizante|bebida energizante|pre entreno|preentreno',
      ],
      [
        'product',
        'produit-laitier',
        'direct',
        'lácteo|láctea|yogur|yogurt|yogur bebible|bebida láctea|leche saborizada|leche aromatizada|batido|malteada|kéfir|skyr',
      ],
      [
        'product',
        'produit-laitier',
        'signal',
        'leche',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'boisson-vegetale',
        'direct',
        'bebida vegetal|vegetal|leche vegetal|bebida de avena|avena|leche de avena|bebida de almendra|almendra|leche de soja|soja|soya|bebida de arroz|horchata',
      ],
      [
        'product',
        'the-infusion',
        'direct',
        'té|té helado|té frío|té verde|té negro|infusión|tisana|kombucha|mate|rooibos',
      ],
      [
        'product',
        'boisson',
        'generic',
        'bebida|zumo|jugo|néctar|smoothie|cóctel|coctel|mocktail|sirope|jarabe|agua fresca',
        { weight: 1 },
      ],
      [
        'format',
        'poudre',
        'direct',
        'polvo|en polvo|polvo para mezclar|para diluir|para reconstituir|instantáneo|instantánea|liofilizado',
      ],
      [
        'format',
        'poudre',
        'signal',
        'sobre|sachet|stick|monodosis',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'direct',
        'listo para beber|lista para beber|rtd|ready to drink',
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'botella|lata|brik|tetra brik|líquido|líquida',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'con gas|gasificado|gasificada|burbujas|espumoso|carbonatado|carbonatada',
        { weight: 1 },
      ],
      [
        'natural',
        'exige',
        'direct',
        'natural|aroma natural|100 % natural|naturalidad|de origen natural',
      ],
      [
        'natural',
        'exige',
        'signal',
        'clean label|sin aromas artificiales|sin aditivos|sin artificiales',
        { weight: 2 },
      ],
      [
        'natural',
        'exige',
        'signal',
        'bio|ecológico|ecológica|orgánico|orgánica|biológico',
        { weight: 2, claim: 'bio' },
      ],
      [
        'target',
        'sportifs',
        'direct',
        'deportistas|deportista|deporte|deportivo|fitness|gimnasio|atletas|nutrición deportiva|culturismo|crossfit|corredores|running|resistencia',
      ],
      [
        'target',
        'famille',
        'direct',
        'familia|familias|niños|niñas|infantil|bebés|junior|escolares|familiar',
      ],
      [
        'target',
        'grand-public',
        'direct',
        'gran público|todo el mundo|gran consumo|supermercado|marca blanca|marca propia|gran distribución|retail',
      ],
      [
        'target',
        'grand-public',
        'signal',
        'adolescentes|jóvenes|estudiantes',
        { weight: 2, note: 'ados' },
      ],
      [
        'target',
        'premium',
        'direct',
        'premium|alta gama|lujo|bienestar|saludable|salud|gourmet|delicatessen',
      ],
      [
        'stage',
        'lancement',
        'signal',
        'nuevo|nueva|novedad|crear|desarrollar',
        { weight: 2 },
      ],
      [
        'stage',
        'lancement',
        'signal',
        'lanzar|lanzamiento|lanzamos|sacar al mercado',
        { weight: 3 },
      ],
      [
        'stage',
        'test',
        'signal',
        'probar|prueba|test|testear|idea|piloto|prototipo|serie corta|explorar',
        { weight: 3 },
      ],
      [
        'stage',
        'production',
        'signal',
        'ya en producción|en producción|producimos|fabricamos|producto existente|receta actual|reformular|reformulación|reposición|ya vendemos',
        { weight: 3 },
      ],
      ['stage', 'production', 'signal', 'ya', { weight: 1 }],
      [
        'profile',
        'gourmand',
        'direct',
        'goloso|golosa|indulgente',
        { weight: 1 },
      ],
      [
        'profile',
        'acidulé',
        'direct',
        'ácido|ácida|acidulado|acidulada|agrio',
        { weight: 1 },
      ],
      [
        'profile',
        'frais',
        'direct',
        'fresco|fresca|frescor|refrescante|frescura',
        { weight: 1 },
      ],
      ['profile', 'doux', 'direct', 'suave', { weight: 1 }],
      [
        'profile',
        'intense',
        'direct',
        'intenso|intensa|potente|fuerte',
        { weight: 1 },
      ],
      [
        'profile',
        'crémeux',
        'direct',
        'cremoso|cremosa|untuoso',
        { weight: 1 },
      ],
      [
        'profile',
        'subtil',
        'direct',
        'sutil|ligero|ligera|delicado|delicada|discreto',
        { weight: 1 },
      ],
      ['profile', 'rond', 'direct', 'redondo|redonda', { weight: 1 }],
      [
        'profile',
        'authentique',
        'direct',
        'auténtico|auténtica',
        { weight: 1 },
      ],
      ['profile', 'juteux', 'direct', 'jugoso|jugosa', { weight: 1 }],
      [
        'claim',
        'sans-sucre',
        'direct',
        'sin azúcar|sin azúcares añadidos|sin azúcar añadido|cero azúcar|0 azúcar',
      ],
      ['claim', 'vegan', 'direct', 'vegano|vegana'],
      ['claim', 'halal', 'direct', 'halal'],
      ['claim', 'casher', 'direct', 'kosher|kasher'],
      ['claim', 'sans-allergenes', 'direct', 'sin alérgenos|hipoalergénico'],
      ['claim', 'sans-gluten', 'direct', 'sin gluten'],
      ['claim', 'sans-lactose', 'direct', 'sin lactosa'],
    ],
    MIX_WORDS: { con: 1, en: 1 },
    POSSESSIVES: {
      mi: 1,
      mis: 1,
      su: 1,
      sus: 1,
      tu: 1,
      nuestra: 1,
      nuestro: 1,
    },
    RIPE_BEFORE: { bien: 1, muy: 1 },
    FLOWER_BEFORE: {
      de: 1,
      con: 1,
      y: 1,
      nota: 1,
      notas: 1,
      toque: 1,
      aroma: 1,
      sabor: 1,
      agua: 1,
      petalos: 1,
    },
    AND: { y: 1, e: 1 },
    NEGATORS: {
      no: 1,
      sin: 1,
      ni: 1,
      nunca: 1,
      ningun: 1,
      ninguna: 1,
      tampoco: 1,
    },
    NEG_FILLERS: {
      necesariamente: 1,
      obligatoriamente: 1,
      tiene: 1,
      tienen: 1,
      que: 1,
      ser: 1,
      de: 1,
      el: 1,
      la: 1,
      un: 1,
      una: 1,
      muy: 1,
      demasiado: 1,
      hace: 1,
      falta: 1,
      imprescindible: 1,
      por: 1,
      fuerza: 1,
      es: 1,
    },
    MULTIPLIERS: { k: 1e3, mil: 1e3, millon: 1e6, millones: 1e6, m: 1e6 },
    NUMBER_WORDS: {
      un: 1,
      una: 1,
      uno: 1,
      dos: 2,
      tres: 3,
      cuatro: 4,
      cinco: 5,
      seis: 6,
      siete: 7,
      ocho: 8,
      nueve: 9,
      diez: 10,
      veinte: 20,
      treinta: 30,
      cincuenta: 50,
      cien: 100,
    },
    THOUSAND_ALONE: { mil: 1 },
    HUNDRED: { cien: 1, cientos: 1 },
    BIG: { mil: 1, millon: 1, millones: 1 },
    units: [
      ['botella', 'bouteille', 'pret-a-boire'],
      ['lata', 'canette', 'pret-a-boire'],
      ['brik', 'brique', 'pret-a-boire'],
      ['sobre|sachet', 'sachet', 'poudre'],
      ['stick', 'stick', 'poudre'],
      ['monodosis|cápsula', 'dosette', 'poudre'],
      ['shaker', 'shaker', 'poudre'],
      ['bote|tarro', 'pot'],
      ['caja', 'boite'],
      ['unidad|envase', 'unite'],
      ['pieza', 'piece'],
      ['dosis', 'dose'],
      ['porción|ración', 'portion'],
      ['litro', 'litre', 'pret-a-boire', 1000],
      ['hectolitro|hl', 'hectolitre', 'pret-a-boire', 100000],
    ],
    PERIODS: {
      ano: 1,
      anos: 1,
      mes: 12,
      meses: 12,
      semana: 52,
      semanas: 52,
      dia: 365,
      dias: 365,
      trimestre: 4,
    },
    PERIOD_ADJ: {
      anual: 1,
      anuales: 1,
      anualmente: 1,
      mensual: 12,
      mensuales: 12,
      mensualmente: 12,
      semanal: 52,
      semanales: 52,
      diario: 365,
      diarios: 365,
    },
    PER: { por: 1, al: 1, cada: 1, a: 1 },
    PER_ART: { la: 1, el: 1 },
    OVER: { en: 1, sobre: 1 },
    ONE: { un: 1, 1: 1 },
    MONTH_WORD: { meses: 1 },
    YEAR_WORD: { ano: 1 },
    UNIT_CONN: { de: 1 },
    MORE: { mas: 1 },
    LESS: { menos: 1 },
    MOD_NOUNS: {
      azucar: 'sucre',
      dulzor: 'sucre',
      fruta: 'fruite',
      intensidad: 'intensite',
      sabor: 'intensite',
      potencia: 'intensite',
      acidez: 'acidite',
      frescor: 'fraicheur',
      frescura: 'fraicheur',
      cremosidad: 'gourmand',
    },
    MOD_INTENSIFIERS: {
      algo: 1,
      ligeramente: 1,
      aun: 1,
      todavia: 1,
      mucho: 2,
      bastante: 2,
      claramente: 2,
      notablemente: 2,
    },
    PRE2: { 'un poco': 1, 'un poquito': 1, 'un pelin': 1 },
    MOD_NEG: { no: 1 },
    MOD_ADJ: [
      { attr: 'sucre', re: /^(dulce|dulces|azucarado|azucarada)$/ },
      { attr: 'fruite', re: /^(afrutado|afrutada|frutal)$/ },
      {
        attr: 'intensite',
        re: /^(intenso|intensa|fuerte|potente|marcado|marcada)$/,
      },
      {
        attr: 'acidite',
        re: /^(acido|acida|acidulado|acidulada|agrio|agria)$/,
      },
      { attr: 'fraicheur', re: /^(fresco|fresca|refrescante)$/ },
      {
        attr: 'gourmand',
        re: /^(goloso|golosa|cremoso|cremosa|redondo|redonda)$/,
      },
      {
        attr: 'intensite',
        invert: true,
        re: /^(suave|ligero|ligera|sutil|delicado|delicada)$/,
      },
      { attr: 'naturel', re: /^(natural|naturales)$/ },
    ],
    COMPARATIVES: {},
    POSSESSIVE: {
      mi: 1,
      mis: 1,
      nuestro: 1,
      nuestra: 1,
      nuestros: 1,
      nuestras: 1,
    },
    OR: { o: 1, u: 1 },
    NOT: { no: 1 },
    WITH: { con: 1 },
    WITH_ART: { un: 1, una: 1, algo: 1 },
    AVEC_NEXT: {
      algo: 1,
      toque: 1,
      nota: 1,
      punto: 1,
      twist: 1,
      otro: 1,
      otra: 1,
    },
    ACCORD_WORDS: {
      combinacion: 1,
      combinado: 1,
      combinada: 1,
      maridaje: 1,
      maridar: 1,
      twist: 1,
      toque: 2,
      nota: 2,
    },
    TEA_VERT: { 'te verde': 1 },
    TEA_JOIN: { y: 1, con: 1, e: 1 },
    ORDER_WORD: /^(pedid|pedi|encarg|orden)/,
    MONTHS: monthTable('es', { setiembre: 8 }),
    DANGLING: { de: 1, mi: 1, mis: 1, el: 1, la: 1, como: 1, del: 1 },
    STOP: {
      un: 1,
      de: 1,
      y: 1,
      en: 1,
      al: 1,
      por: 1,
      sin: 1,
      muy: 1,
      su: 1,
      sus: 1,
      la: 1,
      el: 1,
      los: 1,
      las: 1,
      para: 1,
      con: 1,
      del: 1,
      mi: 1,
      mis: 1,
      que: 1,
      mas: 1,
      menos: 1,
      como: 1,
      una: 1,
      uno: 1,
      nuevo: 1,
      nueva: 1,
      pedido: 1,
      pero: 1,
      poco: 1,
      es: 1,
      quiero: 1,
      busco: 1,
      necesito: 1,
      sabor: 1,
      bebida: 1,
      mismo: 1,
      misma: 1,
      ultimo: 1,
      hace: 1,
      dulce: 1,
    },
    cues: {
      agoPre: { hace: 1 },
      few: { unos: 1, algunos: 1, varios: 1 },
      units: {
        dia: 1,
        dias: 1,
        semana: 7,
        semanas: 7,
        mes: 30.44,
        meses: 30.44,
        ano: 365,
        anos: 365,
      },
      phrases: [
        ['date', 'el mes pasado|mes pasado', { days: 30, tol: 16 }],
        [
          'date',
          'la semana pasada|semana pasada',
          { days: 7, tol: 4, label: 'lastWeek' },
        ],
        ['habitual', 'de siempre|como siempre|como de costumbre|de costumbre'],
        ['habitual', 'habitual|habituales'],
        ['same', 'lo mismo|el mismo|la misma|los mismos|las mismas'],
        ['same', 'identico|identica|igual|igualito'],
        ['last', 'ultimo pedido|pedido anterior|ultimo encargo'],
        ['last', 'la ultima vez|ultima vez'],
        ['inProgress', 'pedido en curso|pedido actual|pedido pendiente'],
        ['order', 'pedido|pedidos', { needPoss: true }],
      ],
      monthPre: { en: 'in', de: 'from', desde: 'from' },
      numberNouns: { n: 1, no: 1, numero: 1, nro: 1 },
      orderNoun: { pedido: 1 },
      like: { como: 1 },
    },
    suggest: {
      product: {
        'boisson-proteinee':
          'batido de proteínas|proteína|whey|shaker|nutrición deportiva',
        'eau-aromatisee': 'agua saborizada|agua con gas|zumo|jugo|néctar',
        soda: 'refresco|gaseosa|limonada|cola|tónica',
        'boisson-energisante': 'bebida energética|energy drink|pre entreno',
        'produit-laitier': 'yogur|batido|smoothie|kéfir|leche',
        'boisson-vegetale':
          'bebida de avena|avena|almendra|soja|horchata|vegetal',
        'the-infusion': 'té helado|té|kombucha|infusión|mate',
      },
      target: {
        sportifs: 'deporte|deportistas|fitness|gimnasio|running',
        famille: 'familia|niños|infantil|junior',
        'grand-public':
          'gran consumo|supermercado|marca blanca|jóvenes|estudiantes',
        premium: 'alta gama|lujo|bienestar|saludable|gourmet|vegano',
      },
    },
  };

  PACK_DATA.it = {
    lang: 'it',
    stem: stemRomance,
    notes: {
      fraise: 'fragola|fragoline di bosco',
      framboise: 'lampone',
      cassis: 'ribes nero|cassis',
      cerise: 'ciliegia|amarena|visciola',
      groseille: 'ribes rosso|ribes',
      mure: 'mora|more|mora di rovo',
      myrtille: 'mirtillo',
      rhubarbe: 'rabarbaro',
      'fruits-rouges-melange':
        'frutti di bosco|mix di frutti rossi|misto frutti rossi|frutti rossi misti',
      citron: 'limone|limone di sicilia|scorza di limone',
      'citron-vert': 'lime|limetta',
      orange: 'arancia|mandarino|clementina',
      'orange-sanguine':
        'arancia rossa|arance rosse|arancia sanguinella|tarocco',
      bergamote: 'bergamotto',
      tamarin: 'tamarindo',
      concombre: 'cetriolo|cetrioli',
      pamplemousse: 'pompelmo|pompelmo rosa',
      yuzu: 'yuzu',
      mangue: 'mango|manghi',
      passion: 'frutto della passione|maracuja|passion fruit',
      ananas: 'ananas',
      coco: 'cocco|latte di cocco',
      litchi: 'litchi|lychee',
      peche: 'pesca|pesche|pesca bianca|nettarina|pesca noce',
      abricot: 'albicocca',
      pomme: 'mela|mele|mela verde',
      poire: 'pera|pere|pera williams',
      vanille:
        'vaniglia|vaniglia bourbon|vaniglia del madagascar|bacca di vaniglia',
      chocolat:
        'cioccolato|cioccolata|cioccolato fondente|fondente|cioccolato al latte',
      cacao: 'cacao',
      noisette: 'nocciola|gianduia|pralinato',
      cafe: 'caffè|espresso|cappuccino|moka|caffè freddo|cold brew',
      caramel: 'caramello|caramello salato|mou|toffee',
      menthe: 'menta|menta piperita|mentolato',
      basilic: 'basilico',
      gingembre: 'zenzero',
      rose: 'rosa|petali di rosa|acqua di rose',
      'the-vert': 'matcha',
      cannelle: 'cannella',
      violette: 'violetta',
      hibiscus: 'ibisco|carcadè|karkadè',
      verveine: 'verbena|cedrina|erba luigia',
      sureau: 'fiori di sambuco|fiore di sambuco|sambuco',
      cardamome: 'cardamomo',
      'piment-doux': 'peperoncino|peperoncino dolce|paprica|paprika',
    },
    guards: { rose: { words: ['rosa'], guard: 'flower' } },
    generic: {
      'fruits-rouges': 'frutti rossi|frutto rosso|bacche',
      agrumes: 'agrumi|agrume|agrumato|agrumata',
      'fruits-tropicaux':
        'frutti tropicali|tropicale|tropicali|esotico|esotica|frutti esotici',
      'fruits-du-verger': 'frutti del frutteto|drupacee',
      'menthe-plantes':
        'erbe|erbe aromatiche|botanico|botanica|floreale|spezie|speziato',
    },
    custom: {
      'fruits-tropicaux': 'banana|papaya|guava|kiwi|anguria',
      'fruits-du-verger': 'prugna|uva|mela cotogna|susina',
      'fruits-rouges': 'mirtillo rosso',
      agrumes: 'bergamotto|chinotto|cedro',
      'menthe-plantes':
        'camomilla|lavanda|rosmarino|citronella|eucalipto|curcuma',
    },
    fruity: 'fruttato|fruttata|frutta|multifrutti|multifrutta',
    lex: [
      ['term', 'arome', 'synonym', 'gusto|sapore', { note: 'gout' }],
      ['term', 'arome', 'synonym', 'profumo|fragranza', { note: 'parfum' }],
      ['term', 'arome', 'synonym', 'roba|cosa', { note: 'truc' }],
      [
        'product',
        'boisson-proteinee',
        'direct',
        'bevanda proteica|frullato proteico|shake proteico|proteine|proteico|proteica|whey|isolato',
        { protein: true },
      ],
      [
        'product',
        'boisson-proteinee',
        'signal',
        'shaker',
        { weight: 2, implies: { format: 'poudre' }, protein: true },
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'acqua aromatizzata|acqua vitaminica|acqua infusa|acqua con aroma',
      ],
      [
        'product',
        'eau-aromatisee',
        'direct',
        'acqua frizzante|acqua gassata',
        { implies: { format: 'pret-a-boire' } },
      ],
      [
        'product',
        'eau-aromatisee',
        'signal',
        'acqua',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'soda',
        'direct',
        'bibita|bibita gassata|soda|gassosa|aranciata|limonata|chinotto|cola|tonica|acqua tonica|soft drink|bevanda gassata|spritz analcolico',
      ],
      [
        'product',
        'boisson-energisante',
        'direct',
        'energy drink|bevanda energetica|energetica|energy|pre workout|preworkout',
      ],
      [
        'product',
        'produit-laitier',
        'direct',
        'latticino|latticini|lattiero|yogurt|yogurt da bere|bevanda al latte|latte aromatizzato|frappè|frappe|milkshake|kefir|skyr',
      ],
      [
        'product',
        'produit-laitier',
        'signal',
        'latte',
        { weight: 2, guard: 'mix' },
      ],
      [
        'product',
        'boisson-vegetale',
        'direct',
        "bevanda vegetale|vegetale|latte vegetale|bevanda all'avena|avena|latte d'avena|bevanda di mandorla|mandorla|latte di soia|soia|bevanda di riso",
      ],
      [
        'product',
        'the-infusion',
        'direct',
        'tè|te|the|tè freddo|the freddo|te freddo|tè verde|tè nero|infuso|infusione|tisana|kombucha|mate|rooibos',
      ],
      [
        'product',
        'boisson',
        'generic',
        'bevanda|drink|succo|succhi|succo di frutta|nettare|smoothie|frullato|cocktail|mocktail|sciroppo',
        { weight: 1 },
      ],
      [
        'format',
        'poudre',
        'direct',
        'polvere|in polvere|polvere da miscelare|da sciogliere|da diluire|solubile|istantaneo|istantanea|liofilizzato',
      ],
      [
        'format',
        'poudre',
        'signal',
        'bustina|stick|sachet|monodose',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'direct',
        'pronto da bere|pronta da bere|ready to drink|rtd',
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'bottiglia|lattina|brick|liquido|liquida',
        { weight: 2 },
      ],
      [
        'format',
        'pret-a-boire',
        'signal',
        'frizzante|gassato|gassata|bollicine|effervescente',
        { weight: 1 },
      ],
      [
        'natural',
        'exige',
        'direct',
        'naturale|aroma naturale|100 % naturale|naturalità|di origine naturale',
      ],
      [
        'natural',
        'exige',
        'signal',
        'clean label|senza aromi artificiali|senza additivi',
        { weight: 2 },
      ],
      [
        'natural',
        'exige',
        'signal',
        'bio|biologico|biologica',
        { weight: 2, claim: 'bio' },
      ],
      [
        'target',
        'sportifs',
        'direct',
        'sportivi|sportive|sportivo|sport|fitness|palestra|atleti|nutrizione sportiva|bodybuilding|crossfit|running|corridori|resistenza',
      ],
      [
        'target',
        'famille',
        'direct',
        'famiglia|famiglie|bambini|bimbi|neonati|junior|scuola|familiare',
      ],
      [
        'target',
        'grand-public',
        'direct',
        'grande pubblico|largo consumo|grande distribuzione|gdo|supermercato|marca del distributore|private label|mainstream',
      ],
      [
        'target',
        'grand-public',
        'signal',
        'adolescenti|ragazzi|giovani|studenti',
        { weight: 2, note: 'ados' },
      ],
      [
        'target',
        'premium',
        'direct',
        'premium|alta gamma|di alta gamma|lusso|benessere|salutare|salute|gourmet|gastronomia',
      ],
      [
        'stage',
        'lancement',
        'signal',
        'nuovo|nuova|nuovi|nuove|novità|creare|sviluppare',
        { weight: 2 },
      ],
      [
        'stage',
        'lancement',
        'signal',
        'lanciare|lancio|lanciamo|immettere sul mercato',
        { weight: 3 },
      ],
      [
        'stage',
        'test',
        'signal',
        'provare|prova|test|testare|idea|pilota|prototipo|piccola serie|esplorare',
        { weight: 3 },
      ],
      [
        'stage',
        'production',
        'signal',
        'già in produzione|in produzione|produciamo|prodotto esistente|ricetta attuale|riformulare|riformulazione|riassortimento|già in vendita',
        { weight: 3 },
      ],
      ['stage', 'production', 'signal', 'già', { weight: 1 }],
      [
        'profile',
        'gourmand',
        'direct',
        'goloso|golosa|avvolgente',
        { weight: 1 },
      ],
      [
        'profile',
        'acidulé',
        'direct',
        'acidulo|acidula|aspro|aspra|acido|acida',
        { weight: 1 },
      ],
      [
        'profile',
        'frais',
        'direct',
        'fresco|fresca|freschezza|rinfrescante|dissetante',
        { weight: 1 },
      ],
      ['profile', 'doux', 'direct', 'morbido|morbida|vellutato', { weight: 1 }],
      [
        'profile',
        'intense',
        'direct',
        'intenso|intensa|deciso|decisa|forte|corposo',
        { weight: 1 },
      ],
      ['profile', 'crémeux', 'direct', 'cremoso|cremosa', { weight: 1 }],
      [
        'profile',
        'subtil',
        'direct',
        'delicato|delicata|sottile|leggero|leggera|discreto',
        { weight: 1 },
      ],
      [
        'profile',
        'rond',
        'direct',
        'rotondo|rotonda|equilibrato',
        { weight: 1 },
      ],
      [
        'profile',
        'authentique',
        'direct',
        'autentico|autentica',
        { weight: 1 },
      ],
      ['profile', 'juteux', 'direct', 'succoso|succosa', { weight: 1 }],
      [
        'claim',
        'sans-sucre',
        'direct',
        'senza zucchero|senza zuccheri|senza zuccheri aggiunti|zero zuccheri|zero zucchero',
      ],
      ['claim', 'vegan', 'direct', 'vegano|vegana|vegan'],
      ['claim', 'halal', 'direct', 'halal'],
      ['claim', 'casher', 'direct', 'kosher|kasher'],
      ['claim', 'sans-allergenes', 'direct', 'senza allergeni|anallergico'],
      ['claim', 'sans-gluten', 'direct', 'senza glutine'],
      ['claim', 'sans-lactose', 'direct', 'senza lattosio'],
    ],
    MIX_WORDS: { con: 1, in: 1, nel: 1, nell: 1 },
    POSSESSIVES: {
      mio: 1,
      mia: 1,
      suo: 1,
      sua: 1,
      tuo: 1,
      tua: 1,
      nostro: 1,
      nostra: 1,
    },
    RIPE_BEFORE: { ben: 1, molto: 1 },
    FLOWER_BEFORE: {
      di: 1,
      con: 1,
      e: 1,
      nota: 1,
      note: 1,
      tocco: 1,
      aroma: 1,
      gusto: 1,
      acqua: 1,
      petali: 1,
      alla: 1,
    },
    AND: { e: 1, ed: 1 },
    NEGATORS: {
      non: 1,
      senza: 1,
      ne: 1,
      mai: 1,
      nessun: 1,
      nessuno: 1,
      nessuna: 1,
    },
    NEG_FILLERS: {
      necessariamente: 1,
      per: 1,
      forza: 1,
      obbligatoriamente: 1,
      deve: 1,
      devono: 1,
      essere: 1,
      di: 1,
      il: 1,
      la: 1,
      un: 1,
      una: 1,
      troppo: 1,
      molto: 1,
      serve: 1,
      bisogno: 1,
    },
    MULTIPLIERS: {
      k: 1e3,
      mila: 1e3,
      mille: 1e3,
      milione: 1e6,
      milioni: 1e6,
      mln: 1e6,
      m: 1e6,
    },
    NUMBER_WORDS: {
      un: 1,
      uno: 1,
      una: 1,
      due: 2,
      tre: 3,
      quattro: 4,
      cinque: 5,
      sei: 6,
      sette: 7,
      otto: 8,
      nove: 9,
      dieci: 10,
      venti: 20,
      trenta: 30,
      cinquanta: 50,
      cento: 100,
    },
    THOUSAND_ALONE: { mille: 1 },
    HUNDRED: { cento: 1 },
    BIG: { mila: 1, mille: 1, milione: 1, milioni: 1, mln: 1 },
    units: [
      ['bottiglia', 'bouteille', 'pret-a-boire'],
      ['lattina', 'canette', 'pret-a-boire'],
      ['brick', 'brique', 'pret-a-boire'],
      ['bustina|sachet', 'sachet', 'poudre'],
      ['stick', 'stick', 'poudre'],
      ['monodose|capsula', 'dosette', 'poudre'],
      ['shaker', 'shaker', 'poudre'],
      ['vasetto|barattolo', 'pot'],
      ['scatola', 'boite'],
      ['confezione|unità', 'unite'],
      ['pezzo', 'piece'],
      ['dose', 'dose'],
      ['porzione', 'portion'],
      ['litro', 'litre', 'pret-a-boire', 1000],
      ['ettolitro|hl', 'hectolitre', 'pret-a-boire', 100000],
    ],
    PERIODS: {
      anno: 1,
      anni: 1,
      mese: 12,
      mesi: 12,
      settimana: 52,
      settimane: 52,
      giorno: 365,
      giorni: 365,
      trimestre: 4,
    },
    PERIOD_ADJ: {
      annuo: 1,
      annui: 1,
      annue: 1,
      annuale: 1,
      annuali: 1,
      mensile: 12,
      mensili: 12,
      settimanale: 52,
      settimanali: 52,
      giornaliero: 365,
    },
    PER: { al: 1, all: 1, alla: 1, per: 1, ogni: 1, l: 1, a: 1 },
    PER_ART: { l: 1 },
    OVER: { in: 1, su: 1 },
    ONE: { un: 1, uno: 1, 1: 1 },
    MONTH_WORD: { mesi: 1 },
    YEAR_WORD: { anno: 1 },
    UNIT_CONN: { di: 1 },
    MORE: { piu: 1 },
    LESS: { meno: 1 },
    MOD_NOUNS: {
      zucchero: 'sucre',
      zuccheri: 'sucre',
      dolcezza: 'sucre',
      frutta: 'fruite',
      intensita: 'intensite',
      gusto: 'intensite',
      sapore: 'intensite',
      acidita: 'acidite',
      freschezza: 'fraicheur',
      cremosita: 'gourmand',
    },
    MOD_INTENSIFIERS: {
      leggermente: 1,
      appena: 1,
      ancora: 1,
      molto: 2,
      decisamente: 2,
      nettamente: 2,
      parecchio: 2,
      assai: 2,
      ben: 2,
    },
    PRE2: { 'un po': 1, 'un poco': 1, 'un pochino': 1, 'un pelo': 1 },
    MOD_NEG: { non: 1 },
    MOD_ADJ: [
      { attr: 'sucre', re: /^(dolce|dolci|zuccherato|zuccherata)$/ },
      { attr: 'fruite', re: /^(fruttato|fruttata|fruttati|fruttate)$/ },
      {
        attr: 'intensite',
        re: /^(intenso|intensa|forte|deciso|decisa|marcato|marcata)$/,
      },
      { attr: 'acidite', re: /^(acido|acida|acidulo|acidula|aspro|aspra)$/ },
      { attr: 'fraicheur', re: /^(fresco|fresca|rinfrescante)$/ },
      {
        attr: 'gourmand',
        re: /^(goloso|golosa|cremoso|cremosa|rotondo|rotonda)$/,
      },
      {
        attr: 'intensite',
        invert: true,
        re: /^(delicato|delicata|leggero|leggera|morbido|morbida|sottile)$/,
      },
      { attr: 'naturel', re: /^(naturale|naturali)$/ },
    ],
    COMPARATIVES: {},
    POSSESSIVE: {
      mio: 1,
      mia: 1,
      miei: 1,
      mie: 1,
      nostro: 1,
      nostra: 1,
      nostri: 1,
      nostre: 1,
    },
    OR: { o: 1, oppure: 1 },
    NOT: { no: 1, non: 1 },
    WITH: { con: 1 },
    WITH_ART: { un: 1, una: 1, uno: 1, qualche: 1 },
    AVEC_NEXT: {
      qualcosa: 1,
      tocco: 1,
      nota: 1,
      punta: 1,
      twist: 1,
      altro: 1,
      pizzico: 1,
    },
    ACCORD_WORDS: {
      abbinamento: 1,
      abbinato: 1,
      abbinata: 1,
      abbinare: 1,
      accostamento: 1,
      twist: 1,
      tocco: 2,
      nota: 2,
    },
    TEA_VERT: { 'te verde': 1, 'the verde': 1 },
    TEA_JOIN: { e: 1, con: 1, al: 1 },
    ORDER_WORD: /^(ordin|riordin)/,
    MONTHS: monthTable('it', {}),
    DANGLING: { di: 1, mio: 1, mia: 1, il: 1, la: 1, come: 1, del: 1, dell: 1 },
    STOP: {
      un: 1,
      e: 1,
      la: 1,
      le: 1,
      al: 1,
      alla: 1,
      ai: 1,
      senza: 1,
      molto: 1,
      nostro: 1,
      nostra: 1,
      il: 1,
      lo: 1,
      gli: 1,
      per: 1,
      con: 1,
      di: 1,
      del: 1,
      della: 1,
      mio: 1,
      mia: 1,
      che: 1,
      piu: 1,
      meno: 1,
      come: 1,
      uno: 1,
      nuovo: 1,
      nuova: 1,
      ordine: 1,
      non: 1,
      ma: 1,
      po: 1,
      sono: 1,
      vorrei: 1,
      cerco: 1,
      bevanda: 1,
      stesso: 1,
      stessa: 1,
      ultimo: 1,
      fa: 1,
      dolce: 1,
      gusto: 1,
    },
    cues: {
      agoPost: { fa: 1 },
      few: { qualche: 1, alcuni: 1, alcune: 1 },
      units: {
        giorno: 1,
        giorni: 1,
        settimana: 7,
        settimane: 7,
        mese: 30.44,
        mesi: 30.44,
        anno: 365,
        anni: 365,
      },
      phrases: [
        [
          'date',
          'il mese scorso|mese scorso|lo scorso mese',
          { days: 30, tol: 16 },
        ],
        [
          'date',
          'la settimana scorsa|settimana scorsa|la scorsa settimana',
          { days: 7, tol: 4, label: 'lastWeek' },
        ],
        ['habitual', 'come al solito|come sempre|al solito|di sempre'],
        ['habitual', 'solito|solita|soliti|solite|abituale|abituali'],
        ['same', 'la stessa cosa|stessa cosa'],
        ['same', 'lo stesso|la stessa|gli stessi|le stesse'],
        ['same', 'identico|identica|uguale'],
        ['last', 'ultimo ordine|ordine precedente|ultimo acquisto'],
        ['last', 'l ultima volta|ultima volta'],
        ['inProgress', 'ordine in corso|ordine attuale|ordine aperto'],
        ['order', 'ordine|ordini', { needPoss: true }],
      ],
      monthPre: { a: 'in', ad: 'in', in: 'in', di: 'from', da: 'from' },
      numberNouns: { n: 1, numero: 1, nr: 1 },
      orderNoun: { ordine: 1 },
      like: { come: 1 },
      likeArt: { il: 1, la: 1, lo: 1, i: 1, le: 1, gli: 1 },
    },
    suggest: {
      product: {
        'boisson-proteinee':
          'frullato proteico|proteine|whey|shaker|nutrizione sportiva',
        'eau-aromatisee': 'acqua aromatizzata|acqua frizzante|succo|nettare',
        soda: 'bibita|aranciata|limonata|chinotto|cola|tonica',
        'boisson-energisante': 'energy drink|bevanda energetica|pre workout',
        'produit-laitier': 'yogurt|frappè|smoothie|frullato|kefir|latte',
        'boisson-vegetale': 'avena|mandorla|soia|bevanda vegetale|riso',
        'the-infusion': 'tè freddo|tè|kombucha|tisana|infuso|mate',
      },
      target: {
        sportifs: 'sport|sportivi|fitness|palestra|running',
        famille: 'famiglia|bambini|junior',
        'grand-public': 'largo consumo|supermercato|gdo|giovani|studenti',
        premium: 'alta gamma|lusso|benessere|salutare|gourmet|vegano',
      },
    },
  };

  ['en', 'de', 'es', 'it'].forEach(function (l) {
    PACKS[l] = buildPack(PACK_DATA[l]);
  });
  // es-MX: « limón » is the green lime in Mexico; « limón amarillo » the lemon (the label table follows, TR_REGION['es-MX'])
  PACK_DATA['es-MX'] = Object.create(PACK_DATA.es);
  PACK_DATA['es-MX'].notes = (function () {
    var n = {};
    Object.keys(PACK_DATA.es.notes).forEach(function (k) {
      n[k] = PACK_DATA.es.notes[k];
    });
    n.citron = 'limón amarillo|limón de sicilia|ralladura de limón';
    n['citron-vert'] = 'limón|limón verde|lima|lima ácida';
    return n;
  })();
  PACKS['es-MX'] = buildPack(PACK_DATA['es-MX']);
  PACK_DATA.fr = { suggest: { product: {}, target: {} } };
  LP_FR.suggest = PACK_DATA.fr.suggest;

  /** Pack of a language in the current region (es-MX has its own lime/lemon words). */
  function packOf(lang) {
    return lang === 'es' && LOCALE === 'es-MX' ? PACKS['es-MX'] : PACKS[lang];
  }

  /* ====================================================================== *
   * 6. analyze(text)
   * ====================================================================== */

  var STAGE_TIE = { test: 3, lancement: 2, production: 1 };
  /** Product types that fix the format (QA m11): a soda is never a powder. */
  var PRODUCT_FORMAT = { soda: 'pret-a-boire' };

  function spanLabel(f) {
    switch (f.slot) {
      case 'term':
        return LABELS.chip.term.arome;
      case 'family':
        return f.value === 'fruite'
          ? LABELS.familyGroup.fruite
          : LABELS.family[f.value];
      case 'product':
        return f.value === 'boisson'
          ? LABELS.productGroup.boisson
          : LABELS.product[f.value];
      case 'format':
        return LABELS.format[f.value];
      case 'natural':
        return LABELS.chip.natural[f.value];
      case 'target':
        return LABELS.target[f.value];
      case 'stage':
        return LABELS.stage[f.value];
      case 'profile':
        return T('msg.understood.profile', {
          profile: lc(LABELS.profile[f.value] || f.value),
        });
      case 'claim':
        return LABELS.chip.claims[f.value] || f.value;
      case 'protein':
        return LABELS.chip.protein;
      default:
        return f.label || String(f.value);
    }
  }

  /**
   * analyze(text, {orders?, today?, project?}) — V2 understanding + V3 taste, history references and modifiers.
   * `orders`: the client's orders (NotaStore.orders()) to resolve « comme ma dernière commande »; `today` pins the clock.
   */
  function analyze(input, opts) {
    var text =
      typeof input === 'string' ? input : input == null ? '' : String(input);
    var o = opts && typeof opts === 'object' ? opts : {};
    var textLang =
      o.lang && PACKS[String(o.lang).slice(0, 2)]
        ? String(o.lang).slice(0, 2)
        : detectLang(text);
    var prevLP = LP;
    LP = packOf(textLang) || LP_FR;
    try {
      // V5: « orangeet vanille », « fraiseand basil »: a conjunction glued to a note is split, offsets kept (same length)
      var fixed = text.replace(
        /([A-Za-zÀ-ÿ]{3,}?)(et|and|und|y)(?=[\s,.;!?]|$)/g,
        function (m, w, c) {
          return noteFromPhrase(w) && !noteFromPhrase(m)
            ? w + new Array(c.length + 1).join(' ')
            : m;
        },
      );
      var res = analyzeWith(fixed, o, textLang);
      if (
        fixed !== text &&
        res &&
        typeof res === 'object' &&
        res.text === fixed
      )
        res.text = text;
      return res;
    } finally {
      LP = prevLP;
    }
  }

  function analyzeWith(text, o, textLang) {
    var tk = tokenize(text, LP.stem);
    var tokens = tk.tokens,
      norm = tk.norm;
    var found = [];
    var hints = {};

    scanQuantities(text, tokens, norm, found, hints);
    if (LP.scanHistory) LP.scanHistory(text, tokens, norm, found);
    else scanCues(text, tokens, norm, found);
    scanModifiers(text, tokens, norm, found);

    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].claimed) continue;
      var m = matchAt(tokens, norm, i);
      if (!m) continue;
      var e = m.entry;
      if (e.guard && guardRejects(e.guard, tokens, i)) continue;
      var lastIdx = i + m.len - 1;
      var f = {
        slot: e.slot,
        value: e.value,
        kind: e.kind,
        weight: e.weight,
        start: tokens[i].start,
        end: tokens[lastIdx].end,
        note: e.note,
        implies: e.implies,
        claim: e.claim,
        protein: e.protein,
        approx: m.approx,
        keep: true,
        negated: false,
        phrase: e.toks
          .map(function (t) {
            return t.raw;
          })
          .join(' '),
      };
      var firstIdx = i;
      if (NEGATABLE[e.slot]) {
        var neg = negatorBefore(tokens, norm, i);
        if (neg !== -1) {
          f.negated = true;
          if (e.slot === 'natural') {
            firstIdx = neg;
            f.start = tokens[neg].start;
          }
        }
        if (
          e.slot === 'natural' &&
          !f.negated &&
          tokens[lastIdx + 1] &&
          tokens[lastIdx + 2] &&
          LP.OR[tokens[lastIdx + 1].raw] &&
          LP.NOT[tokens[lastIdx + 2].raw] &&
          !tokens[lastIdx + 1].claimed &&
          !tokens[lastIdx + 2].claimed
        ) {
          f.negated = true;
          lastIdx += 2;
          f.end = tokens[lastIdx].end; // "naturel ou pas"
        }
      }
      for (var c = firstIdx; c <= lastIdx; c++) {
        tokens[c].claimed = true;
        if (e.slot === 'term') tokens[c].term = true;
        if (e.slot === 'family' && !f.negated) tokens[c].fam = true;
      }
      f.word = text.slice(f.start, f.end);
      found.push(f);
      i = lastIdx;
    }
    found.sort(function (a, b) {
      return a.start - b.start;
    });

    /* ---- resolve slots ---- */
    var slots = { claims: [] };
    var sources = {};
    var kinds = {};
    function words(list) {
      return uniq(
        list.map(function (x) {
          return x.word;
        }),
      );
    }
    function bySlot(slot) {
      return found.filter(function (x) {
        return x.slot === slot;
      });
    }

    // family
    var fam = bySlot('family');
    var negFam = fam.filter(function (x) {
      return x.negated && x.value !== 'fruite';
    });
    fam
      .filter(function (x) {
        return x.negated;
      })
      .forEach(function (x) {
        x.keep = x.value !== 'fruite';
      });
    var directFam = fam.filter(function (x) {
      return !x.negated && x.value !== 'fruite';
    });
    var genericFam = fam.filter(function (x) {
      return !x.negated && x.value === 'fruite';
    });
    var directValues = uniq(
      directFam.map(function (x) {
        return x.value;
      }),
    );
    if (genericFam.length) {
      slots.familyGroup = 'fruite';
      sources.familyGeneric = words(genericFam);
    }
    if (
      directValues.length === 1 &&
      (!genericFam.length || FRUIT_FAMILIES.indexOf(directValues[0]) !== -1)
    ) {
      slots.family = directValues[0];
      kinds.family = 'direct';
    } else if (directValues.length >= 1) {
      var allFruit = directValues.every(function (v) {
        return FRUIT_FAMILIES.indexOf(v) !== -1;
      });
      var set =
        genericFam.length && !allFruit
          ? uniq(FRUIT_FAMILIES.concat(directValues))
          : directValues;
      slots.familyChoices = FAMILIES.filter(function (x) {
        return set.indexOf(x) !== -1;
      });
    } else if (genericFam.length) {
      slots.familyChoices = FRUIT_FAMILIES.slice();
    }
    if (directFam.length) {
      sources.family = words(directFam);
      sources.familyWords = {};
      directValues.forEach(function (v) {
        sources.familyWords[v] = words(
          directFam.filter(function (x) {
            return x.value === v;
          }),
        );
      });
    }
    if (negFam.length) {
      var excl = uniq(
        negFam.map(function (x) {
          return x.value;
        }),
      ).filter(function (v) {
        return v !== slots.family;
      });
      if (excl.length) {
        slots.excludedFamilies = excl;
        sources.excluded = {};
        excl.forEach(function (v) {
          sources.excluded[v] = words(
            negFam.filter(function (x) {
              return x.value === v;
            }),
          );
        });
        if (slots.familyChoices) {
          var left = slots.familyChoices.filter(function (v) {
            return excl.indexOf(v) === -1;
          });
          if (left.length === 1) {
            slots.family = left[0];
            delete slots.familyChoices;
            kinds.family = 'generic';
          } else if (left.length) slots.familyChoices = left;
        }
      }
      negFam.forEach(function (x) {
        x.keep = excl.indexOf(x.value) !== -1;
      });
    }

    // product
    var prod = bySlot('product').filter(function (x) {
      return !x.negated;
    });
    bySlot('product').forEach(function (x) {
      if (x.negated) x.keep = false;
    });
    var genericProd = prod.filter(function (x) {
      return x.value === 'boisson';
    });
    var specificProd = prod.filter(function (x) {
      return x.value !== 'boisson';
    });
    if (genericProd.length) {
      slots.productGroup = 'boisson';
      sources.productGeneric = words(genericProd);
    }
    if (specificProd.length) {
      var bestProd = specificProd.slice().sort(function (a, b) {
        return b.weight - a.weight || a.start - b.start;
      })[0];
      slots.product = bestProd.value;
      kinds.product = bestProd.kind;
      sources.product = words(
        specificProd.filter(function (x) {
          return x.value === bestProd.value;
        }),
      );
      specificProd.forEach(function (x) {
        if (x.value === bestProd.value) return;
        if (x.protein) {
          x.slot = 'protein';
          x.value = true;
          x.kind = 'signal';
        } // "yaourt protéiné": dairy product, protein context kept
        else x.keep = false;
      });
    }
    var proteinSpans = found.filter(function (x) {
      return (
        x.keep && (x.slot === 'protein' || (x.slot === 'product' && x.protein))
      );
    });
    if (proteinSpans.length && slots.product !== 'boisson-proteinee') {
      slots.protein = true;
      sources.protein = words(proteinSpans);
    }

    // format (explicit words, then units and "shaker")
    var fmt = bySlot('format');
    fmt.forEach(function (x) {
      if (x.negated) x.keep = false;
    });
    var fmtCand = fmt
      .filter(function (x) {
        return !x.negated;
      })
      .map(function (x) {
        return {
          value: x.value,
          weight: x.weight,
          start: x.start,
          kind: x.kind,
          word: x.word,
          span: x,
        };
      });
    found.forEach(function (x) {
      if (x.keep && x.implies && x.implies.format && x.slot !== 'format') {
        fmtCand.push({
          value: x.implies.format,
          weight: x.slot === 'volume' ? 2 : 1,
          start: x.start,
          kind: 'signal',
          word: x.unitWord || x.word,
          span: null,
        });
      }
    });
    if (!fmtCand.length && slots.product && PRODUCT_FORMAT[slots.product]) {
      // QA m11: a soda is always ready to drink
      fmtCand.push({
        value: PRODUCT_FORMAT[slots.product],
        weight: 1,
        start: 0,
        kind: 'signal',
        word: (sources.product || [])[0] || '',
        span: null,
      });
    }
    if (fmtCand.length) {
      var bestFmt = fmtCand.slice().sort(function (a, b) {
        return b.weight - a.weight || a.start - b.start;
      })[0];
      slots.format = bestFmt.value;
      kinds.format = bestFmt.kind;
      sources.format = uniq(
        fmtCand
          .filter(function (x) {
            return x.value === bestFmt.value;
          })
          .map(function (x) {
            return x.word;
          }),
      );
      fmtCand.forEach(function (x) {
        if (x.span && x.value !== bestFmt.value) x.span.keep = false;
      });
    }

    // natural (a negated mention means "not required")
    var nat = bySlot('natural');
    nat.forEach(function (x) {
      if (x.negated) {
        x.value = 'indifferent';
        x.claim = null;
      }
    });
    if (nat.length) {
      var bestNat = nat[0];
      slots.natural = bestNat.value;
      kinds.natural = bestNat.kind;
      sources.natural = words(
        nat.filter(function (x) {
          return x.value === bestNat.value;
        }),
      );
      nat.forEach(function (x) {
        if (x.value !== bestNat.value) x.keep = false;
      });
    }

    // target, stage
    var tgt = bySlot('target');
    tgt.forEach(function (x) {
      if (x.negated) x.keep = false;
    });
    tgt = tgt.filter(function (x) {
      return !x.negated;
    });
    if (tgt.length) {
      var bestTgt = tgt.slice().sort(function (a, b) {
        return b.weight - a.weight || a.start - b.start;
      })[0];
      slots.target = bestTgt.value;
      kinds.target = bestTgt.kind;
      sources.target = words(
        tgt.filter(function (x) {
          return x.value === bestTgt.value;
        }),
      );
      tgt.forEach(function (x) {
        if (x.value !== bestTgt.value) x.keep = false;
      });
    }
    var stg = bySlot('stage');
    if (stg.length) {
      var bestStg = stg.slice().sort(function (a, b) {
        return (
          b.weight - a.weight ||
          STAGE_TIE[b.value] - STAGE_TIE[a.value] ||
          a.start - b.start
        );
      })[0];
      slots.stage = bestStg.value;
      sources.stage = words(
        stg.filter(function (x) {
          return x.value === bestStg.value;
        }),
      );
      stg.forEach(function (x) {
        if (x.value !== bestStg.value) x.keep = false;
      });
    }

    // profile wishes, claims, everyday terms, volume
    var prof = bySlot('profile');
    prof.forEach(function (x) {
      if (x.negated) x.keep = false;
    });
    prof = prof.filter(function (x) {
      return !x.negated;
    });
    if (prof.length) {
      slots.profile = uniq(
        prof.map(function (x) {
          return x.value;
        }),
      ).slice(0, 3);
      sources.profile = {};
      slots.profile.forEach(function (p) {
        sources.profile[p] = words(
          prof.filter(function (x) {
            return x.value === p;
          }),
        );
      });
      prof.forEach(function (x) {
        if (slots.profile.indexOf(x.value) === -1) x.keep = false;
      });
    }
    var claimSpans = bySlot('claim').concat(
      found.filter(function (x) {
        return x.keep && x.slot === 'natural' && x.claim;
      }),
    );
    if (claimSpans.length) {
      sources.claims = {};
      claimSpans.forEach(function (x) {
        var id = x.slot === 'claim' ? x.value : x.claim;
        if (slots.claims.indexOf(id) === -1) slots.claims.push(id);
        (sources.claims[id] = sources.claims[id] || []).push(x.word);
      });
    }
    var terms = bySlot('term');
    if (terms.length) {
      sources.term = words(terms);
      sources.termNoteKey = terms[0].note;
      sources.termNote = T('msg.termNote.' + terms[0].note);
    }
    var vol = bySlot('volume');
    if (vol.length) sources.volume = words(vol);

    /* ---- V3: taste (notes, accord), modifiers, history ---- */
    var taste = extractTaste(found, tokens, norm, text);
    if (taste.notes.length) {
      var fams = uniq(
        taste.notes.map(function (id) {
          return NOTE_BY_ID[id].family;
        }),
      );
      if (fams.length === 1) {
        slots.family = fams[0];
        delete slots.familyChoices;
      } else {
        delete slots.family;
        slots.familyChoices = FAMILIES.filter(function (f) {
          return fams.indexOf(f) !== -1;
        });
      }
      if (slots.excludedFamilies) {
        slots.excludedFamilies = slots.excludedFamilies.filter(function (f) {
          return fams.indexOf(f) === -1;
        });
        if (!slots.excludedFamilies.length) delete slots.excludedFamilies;
      }
      kinds.family = 'direct';
      sources.familyWords = sources.familyWords || {};
    } else if (taste.choices) {
      var cf = uniq(
        taste.choices.map(function (id) {
          return NOTE_BY_ID[id].family;
        }),
      );
      if (cf.length === 1) {
        slots.family = cf[0];
        delete slots.familyChoices;
      }
    } else if (
      taste.custom &&
      !slots.family &&
      !hasChoices(slots) &&
      taste.customFamily
    ) {
      slots.family = taste.customFamily;
    }
    if (taste.mode || taste.notes.length || taste.custom || taste.choices) {
      slots.taste = { mode: taste.mode, notes: taste.notes.slice() };
      if (taste.custom) slots.taste.custom = taste.custom;
      if (taste.choices) slots.taste.choices = taste.choices.slice();
      sources.taste = taste.from.slice();
      kinds.taste = 'direct';
    }
    if (taste.accordCue) sources.accordCue = true;
    var modifiers = bySlot('modifier').map(function (x) {
      return clone(x.mod);
    });
    var historyCues = bySlot('history');
    var history = buildHistory(
      text,
      tokens,
      found,
      slots,
      historyCues,
      modifiers,
      o.orders,
      o.today ? new Date(o.today) : today(),
    );
    if (
      modifiers.some(function (m) {
        return m.attr === 'naturel' && m.dir > 0;
      }) &&
      !slots.natural
    ) {
      slots.natural = 'exige';
      kinds.natural = 'signal';
      sources.natural = [
        first(
          bySlot('modifier').filter(function (x) {
            return x.mod.attr === 'naturel';
          }),
        ).word,
      ];
    }
    if (!history.mentioned && modifiers.length) {
      // without an anchor, a relative wish is read as a taste profile wish
      var MOD_PROFILE = {
        intensite: { 1: 'intense', '-1': 'subtil' },
        fraicheur: { 1: 'frais' },
        acidite: { 1: 'acidulé' },
        gourmand: { 1: 'gourmand' },
      };
      modifiers.forEach(function (m) {
        var p = MOD_PROFILE[m.attr] && MOD_PROFILE[m.attr][String(m.dir)];
        if (!p) return;
        slots.profile = slots.profile || [];
        sources.profile = sources.profile || {};
        if (slots.profile.indexOf(p) === -1 && slots.profile.length < 3)
          slots.profile.push(p);
        sources.profile[p] = (sources.profile[p] || []).concat([
          first(
            bySlot('modifier').filter(function (x) {
              return (
                x.mod === m || (x.mod.attr === m.attr && x.mod.dir === m.dir)
              );
            }),
          ).word,
        ]);
      });
    }

    /* ---- public spans: kept, sorted, non-overlapping, exact offsets ---- */
    var spans = found
      .filter(function (x) {
        return x.keep;
      })
      .map(function (x) {
        var span = {
          start: x.start,
          end: x.end,
          word: x.word,
          slot: x.slot,
          value: x.value,
          label: spanLabel(x),
          kind: x.kind,
        };
        if (x.slot === 'family' && x.negated) {
          span.label = T('msg.understood.without', {
            family: lc(LABELS.family[x.value]),
          });
          span.negated = true;
        }
        if (x.slot === 'family' && x.value === 'fruite' && !slots.family)
          span.label = LABELS.chip.familyGroup.fruite;
        if (x.slot === 'product' && x.value === 'boisson' && slots.product)
          span.label = T('msg.understood.boisson');
        if (x.noteIds && x.noteIds.length && !x.negated) {
          span.noteId = x.noteIds[0];
          span.label = noteLabelList(x.noteIds);
          if (x.noteIds.length > 1) span.noteIds = x.noteIds.slice();
          span.color = NOTE_BY_ID[x.noteIds[0]].color;
          span.ink = NOTE_BY_ID[x.noteIds[0]].ink;
          span.icon = NOTE_BY_ID[x.noteIds[0]].icon;
        }
        if (x.slot === 'history') span.cue = clone(x.cue);
        if (x.slot === 'modifier') {
          span.label = ty(
            x.mod.label.charAt(0).toUpperCase() + x.mod.label.slice(1),
          );
          span.modifier = clone(x.mod);
        }
        if (x.note) span.note = T('msg.termNote.' + x.note);
        if (x.approx) span.approx = true;
        if (x.implies) span.implies = clone(x.implies);
        return span;
      });

    var publicHints = {};
    if (hints.unitsPerYear != null) {
      publicHints.unitsPerYear = hints.unitsPerYear;
      publicHints.unitLabel = hints.unitLabel;
      publicHints.unitKey = hints.unitKey;
      if (hints.unitGrams) publicHints.unitGrams = hints.unitGrams;
      publicHints.period = hints.period;
      publicHints.stated = hints.stated;
      publicHints.label = hints.label;
      var uf = matchUnitFormat(
        hints.unitKey || hints.unitLabel,
        hints.unitGrams,
      );
      if (uf) publicHints.unitId = uf.id;
    }

    // ADR 0005 : critères compris par le modèle (Qwen), déjà vérifiés par l'API. Ils ne complètent que ce
    // que les règles n'ont pas trouvé : un mot reconnu par les règles garde toujours la priorité.
    var aiFilled = o.ai
      ? applyAi(o.ai, text, slots, sources, kinds, spans, publicHints)
      : [];
    if (aiFilled.length)
      spans.sort(function (x, y) {
        return x.start - y.start || y.end - x.end;
      });

    // canonical key order (readability of logs and docs)
    var ordered = {};
    [
      'family',
      'familyGroup',
      'familyChoices',
      'excludedFamilies',
      'taste',
      'product',
      'productGroup',
      'protein',
      'format',
      'natural',
      'target',
      'stage',
      'profile',
      'claims',
    ].forEach(function (k) {
      if (slots[k] !== undefined) ordered[k] = slots[k];
    });
    slots = ordered;

    var s = summarise(slots, sources, kinds, {}, publicHints, {
      project: o.project,
      modifiers: history.mentioned ? modifiers : [],
    });
    var result = {
      text: text,
      spans: spans,
      slots: slots,
      understood: s.understood,
      deductions: s.deductions,
      missing: s.missing,
      missingDetail: s.missingDetail,
      hints: publicHints,
      precision: s.precision,
      precisionParts: s.precisionParts,
      status: s.status,
      sources: sources,
      kinds: kinds,
      taste: s.taste,
      history: history,
      lang: textLang,
    };
    if (aiFilled.length)
      result.ai = { filled: aiFilled, model: o.ai.model || null };
    // QA M4: a resolved history reference is the knowledge of that order — report the precision the anchored brief will show
    if (
      history.mentioned &&
      history.matches.length === 1 &&
      Array.isArray(o.orders)
    ) {
      var ord = o.orders.filter(function (x) {
        return x && x.id === history.matches[0];
      })[0];
      if (ord && orderRef(ord)) {
        var st = createStateFromOrder(ord, history.modifiers, result);
        var as = summary(st, o.project);
        result.anchored = {
          orderId: ord.id,
          precision: as.precision,
          status: as.status,
        };
        Object.defineProperty(result.anchored, 'state', {
          value: st,
          enumerable: false,
        });
        result.precision = as.precision;
        result.status = as.status;
        result.missing = as.missing;
        result.missingDetail = as.missingDetail;
        result.precisionParts = as.precisionParts;
      }
    }
    return result;
  }

  /* ====================================================================== *
   * 7. Conversation state: createState / nextQuestion / answer / summary
   * ====================================================================== */

  function emptyAnalysis() {
    return analyze('');
  }

  var STATE_KEYS = [
    'slots',
    'answers',
    'skipped',
    'text',
    'base',
    'sources',
    'kinds',
    'hints',
    'custom',
    'anchor',
    'modifiers',
    'anchorProject',
  ];

  /**
   * createState(analysis) → {slots, answers, skipped, text, base, sources, kinds, hints, custom, anchor, modifiers, anchorProject, taste}.
   * `state.taste` mirrors the taste block ({mode, notes, custom?, complete, label, …}) for the UI.
   */
  function createState(analysis) {
    var a =
      typeof analysis === 'string'
        ? analyze(analysis)
        : analysis && analysis.slots
          ? analysis
          : emptyAnalysis();
    var st = {
      slots: clone(a.slots),
      answers: {},
      skipped: [],
      text: a.text || '',
      base: clone(a.slots),
      sources: clone(a.sources || {}),
      kinds: clone(a.kinds || {}),
      hints: clone(a.hints || {}),
      custom: {},
      anchor: null,
      modifiers:
        a.history && a.history.mentioned
          ? clone(a.history.modifiers || [])
          : [],
      anchorProject: null,
    };
    st.taste = tasteInfo(st.slots, []);
    return st;
  }

  function normaliseState(state) {
    if (state && state.slots && state.answers && state.skipped && state.custom)
      return state;
    if (state && state.slots) {
      var st = {
        slots: clone(state.slots),
        answers: clone(state.answers || {}),
        skipped: (state.skipped || []).slice(),
        text: state.text || '',
        base: clone(state.base || state.slots),
        sources: clone(state.sources || {}),
        kinds: clone(state.kinds || {}),
        hints: clone(state.hints || {}),
        custom: clone(state.custom || {}),
        anchor: clone(state.anchor || null),
        modifiers: clone(state.modifiers || []),
        anchorProject: clone(state.anchorProject || null),
      };
      st.taste = tasteInfo(st.slots, st.skipped);
      return st;
    }
    return createState(null);
  }

  var TASTE_SLOTS = ['tasteMode', 'note', 'pairing'];
  var CUSTOM_SLOTS = ['note', 'pairing', 'product', 'target'];
  function isValid(slot, value) {
    if (slot === 'tasteMode') return value === 'unique' || value === 'accord';
    if (slot === 'note')
      return typeof value === 'string' && !!NOTE_BY_ID[value];
    if (slot === 'pairing')
      return (
        typeof value === 'string' &&
        pairIds(value).length > 0 &&
        pairIds(value).length === String(value).split('+').length
      );
    return own(VOCAB, slot) && VOCAB[slot].indexOf(value) !== -1;
  }

  /** V5: a pairing answer may hold several notes, « basilic+menthe » — order kept, duplicates and unknown ids dropped. */
  function pairIds(v) {
    return uniq(
      String(v || '')
        .split('+')
        .filter(function (id) {
          return !!NOTE_BY_ID[id];
        }),
    ).slice(0, 6);
  }
  /** Merges the analysed base with the answers (and the « Autre… » texts) into the current knowledge. */
  function mergeSlots(base, answers, custom) {
    var slots = clone(base);
    custom = custom || {};
    if (!slots.claims) slots.claims = [];
    var t = slots.taste ? clone(slots.taste) : { mode: null, notes: [] };
    t.notes = t.notes || [];
    Object.keys(answers).forEach(function (slot) {
      if (TASTE_SLOTS.indexOf(slot) !== -1) return;
      var v = answers[slot];
      slots[slot] = v;
      if (slot === 'family') {
        delete slots.familyChoices;
        if (slots.excludedFamilies) {
          slots.excludedFamilies = slots.excludedFamilies.filter(function (f) {
            return f !== v;
          });
          if (!slots.excludedFamilies.length) delete slots.excludedFamilies;
        }
        // a family answer keeps only the notes of that family
        t.notes = t.notes.filter(function (id) {
          return NOTE_BY_ID[id].family === v;
        });
        if (!t.notes.length) {
          t = { mode: null, notes: [] };
        } else if (t.notes.length === 1) t.mode = 'unique';
      }
    });
    if (own(answers, 'tasteMode')) {
      t.mode = answers.tasteMode;
      if (t.mode === 'unique' && t.notes.length > 1)
        t.notes = t.notes.slice(0, 1);
    }
    if (own(answers, 'note')) {
      var rest =
        t.mode === 'accord'
          ? t.notes.slice(1).filter(function (id) {
              return id !== answers.note;
            })
          : [];
      t.notes = [answers.note].concat(rest);
      delete t.custom;
      delete t.choices;
      if (!t.mode) t.mode = 'unique';
    }
    if (custom.note && !own(answers, 'note')) {
      t.notes = [];
      t.custom = custom.note;
      delete t.choices;
      if (!t.mode) t.mode = 'unique';
    }
    if (
      own(answers, 'pairing') &&
      t.notes.length &&
      answers.pairing !== t.notes[0]
    ) {
      var pids = pairIds(answers.pairing).filter(function (id) {
        return id !== t.notes[0];
      });
      if (pids.length) {
        t.notes = [t.notes[0]].concat(pids);
        t.mode = 'accord';
        delete t.custom;
      }
    }
    if (custom.pairing && !own(answers, 'pairing') && t.notes.length) {
      t.notes = [t.notes[0]];
      t.mode = 'accord';
      t.custom = custom.pairing;
    }
    // the family follows the notes
    if (t.notes.length) {
      var fams = uniq(
        t.notes.map(function (id) {
          return NOTE_BY_ID[id].family;
        }),
      );
      if (fams.length === 1) {
        slots.family = fams[0];
        delete slots.familyChoices;
      } else {
        delete slots.family;
        slots.familyChoices = FAMILIES.filter(function (f) {
          return fams.indexOf(f) !== -1;
        });
      }
      if (slots.excludedFamilies) {
        slots.excludedFamilies = slots.excludedFamilies.filter(function (f) {
          return fams.indexOf(f) === -1;
        });
        if (!slots.excludedFamilies.length) delete slots.excludedFamilies;
      }
    } else if (t.custom && custom.note && !slots.family) {
      var ca = analyze(custom.note);
      if (ca.slots.family) slots.family = ca.slots.family;
    }
    if (t.mode || t.notes.length || t.custom || t.choices) slots.taste = t;
    else delete slots.taste;
    if (slots.product && PRODUCT_FORMAT[slots.product] && !slots.format)
      slots.format = PRODUCT_FORMAT[slots.product]; // answered « Soda » ⇒ no format question
    if (custom.product || custom.target) {
      slots.custom = {};
      if (custom.product && !slots.product)
        slots.custom.product = custom.product;
      if (custom.target && !slots.target) slots.custom.target = custom.target;
      if (!Object.keys(slots.custom).length) delete slots.custom;
    } else delete slots.custom;
    return slots;
  }

  function copyState(s) {
    var next = {};
    STATE_KEYS.forEach(function (k) {
      next[k] = Array.isArray(s[k]) ? s[k].slice() : clone(s[k]);
    });
    return next;
  }
  function finish(next) {
    next.slots = mergeSlots(next.base, next.answers, next.custom);
    next.taste = tasteInfo(next.slots, next.skipped);
    return next;
  }

  /**
   * answer(state, slot, value) → new state (the input is never mutated).
   * Slots: tasteMode ('unique'|'accord'), note (noteId), pairing (noteId), family, product, format, natural, target, stage.
   * value === null marks the question as skipped (« Ignorer cette question »).
   * Unknown slot or value: returns an equivalent state, unchanged (never throws in front of a jury).
   */
  function answer(state, slot, value) {
    var s = normaliseState(state);
    var next = copyState(s);
    var askable =
      QUESTION_SLOTS.indexOf(slot) !== -1 ||
      TASTE_SLOTS.indexOf(slot) !== -1 ||
      slot === 'stage';
    if (askable && (value === null || value === undefined)) {
      delete next.answers[slot];
      delete next.custom[slot];
      if (next.skipped.indexOf(slot) === -1 && slot !== 'stage')
        next.skipped.push(slot);
    } else if (
      askable &&
      isValid(slot, value) &&
      !(
        slot === 'pairing' &&
        s.slots.taste &&
        s.slots.taste.notes &&
        s.slots.taste.notes[0] === value
      )
    ) {
      next.answers[slot] = value;
      delete next.custom[slot];
      next.skipped = next.skipped.filter(function (x) {
        return x !== slot;
      });
      if (
        slot === 'note' &&
        s.slots.taste &&
        s.slots.taste.mode === 'accord' &&
        next.answers.pairing === value
      )
        delete next.answers.pairing;
    }
    return finish(next);
  }

  function optionCountsFor(slots, test) {
    var probe = clone(slots);
    delete probe.family;
    delete probe.familyChoices;
    delete probe.excludedFamilies;
    return candidatesFor(probe, { claims: true }).filter(test).length;
  }
  function noteOption(n, slots) {
    return {
      value: n.id,
      label: n.label,
      color: n.color,
      ink: n.ink,
      icon: n.icon,
      iconFallback: n.iconFallback,
      family: n.family,
      familyLabel: n.familyLabel,
      count: optionCountsFor(slots, function (r) {
        return r.noteIds.indexOf(n.id) !== -1;
      }),
    };
  }
  /** Notes offered by the note question: the family's notes (blend first), the fruit notes for « fruité », else all notes. */
  function noteChoices(slots) {
    var t = slots.taste || {};
    var fams = slots.family
      ? [slots.family]
      : hasChoices(slots)
        ? slots.familyChoices.slice()
        : FAMILIES.slice();
    if (slots.excludedFamilies)
      fams =
        fams.filter(function (f) {
          return slots.excludedFamilies.indexOf(f) === -1;
        }) || fams;
    var ids = [];
    fams.forEach(function (f) {
      FAMILY_META[f].notes.forEach(function (id) {
        ids.push(id);
      });
    });
    if (t.choices)
      ids = t.choices.concat(
        ids.filter(function (id) {
          return t.choices.indexOf(id) === -1;
        }),
      );
    return { ids: ids, families: fams };
  }

  function stepIndex(s) {
    var done = Object.keys(s.answers).filter(function (k) {
      return k !== 'stage' && k !== 'family';
    }).length;
    var custom = Object.keys(s.custom || {}).filter(function (k) {
      return !own(s.answers, k);
    }).length;
    return done + custom + s.skipped.length + 1;
  }

  /**
   * nextQuestion(state) — taste block first (tasteMode → note → pairing when accord), then product, format, natural,
   * target by impact (V2). Max 7 screens. `remaining` counts this question and every question still to come.
   */
  function nextQuestion(state) {
    var s = normaliseState(state);
    var taste = tasteInfo(s.slots, s.skipped);
    var custom = s.custom || {};
    var ranked = rankOpenSlots(s.slots, s.skipped).filter(function (r) {
      return r.slot !== 'family' && !custom[r.slot];
    });
    var remaining = taste.pending.length + ranked.length;
    if (!remaining) return null;
    var eyebrow =
      remaining === 1 ? COPY.eyebrowLast : T('msg.eyebrow', { n: remaining });
    var common = {
      remaining: remaining,
      isLast: remaining === 1,
      eyebrow: eyebrow,
      step: stepIndex(s),
      order: taste.pending
        .map(function (p) {
          return { slot: p, impact: null };
        })
        .concat(
          ranked.map(function (r) {
            return { slot: r.slot, impact: r.impact };
          }),
        ),
    };
    function out(o) {
      Object.keys(common).forEach(function (k) {
        o[k] = common[k];
      });
      return o;
    }

    if (taste.pending.length) {
      var slot = taste.pending[0];
      var pool = candidatesFor(s.slots);
      if (slot === 'tasteMode') {
        var fam = s.slots.family ? FAMILY_META[s.slots.family] : null;
        var c1 = fam ? fam.color : NOTE_BY_ID.fraise.color;
        var pair =
          fam && fam.blend
            ? PAIRINGS[fam.blend][0]
            : fam
              ? (PAIRINGS[fam.notes[0]] || [])[0]
              : PAIRINGS.fraise[3];
        return out({
          slot: 'tasteMode',
          kind: 'mode',
          title: QUESTIONS.tasteMode.title,
          help: QUESTIONS.tasteMode.help,
          allowCustom: false,
          options: [
            {
              value: 'unique',
              label: LABELS.tasteMode.unique,
              sub: LABELS.sub.tasteMode.unique,
              colors: [c1],
              icon: 'saveur-unique',
            },
            {
              value: 'accord',
              label: LABELS.tasteMode.accord,
              sub: LABELS.sub.tasteMode.accord,
              colors: [c1, pair ? pair.color : NOTE_BY_ID.basilic.color],
              icon: 'accord',
            },
          ],
          impact: null,
          candidates: pool.length,
        });
      }
      if (slot === 'note') {
        var nc = noteChoices(s.slots);
        var accord = taste.mode === 'accord';
        var key =
          s.slots.family ||
          (hasChoices(s.slots) &&
          s.slots.familyChoices.length === FRUIT_FAMILIES.length &&
          s.slots.familyChoices.every(function (f) {
            return FRUIT_FAMILIES.indexOf(f) !== -1;
          })
            ? 'fruite'
            : null);
        var title = accord
          ? QUESTIONS.noteBase.title
          : key && NOTE_TITLES[key]
            ? NOTE_TITLES[key]
            : QUESTIONS.note.title;
        var options = nc.ids.map(function (id) {
          return noteOption(NOTE_BY_ID[id], s.slots);
        });
        return out({
          slot: 'note',
          kind: 'grid',
          title: title,
          help: accord ? QUESTIONS.noteBase.help : QUESTIONS.note.help,
          allowCustom: true,
          options: options,
          groups: nc.families.map(function (f) {
            return {
              family: f,
              label: LABELS.family[f],
              color: FAMILY_META[f].color,
              values: FAMILY_META[f].notes.filter(function (id) {
                return nc.ids.indexOf(id) !== -1;
              }),
            };
          }),
          impact: null,
          candidates: pool.length,
        });
      }
      // pairing
      var baseNote = NOTE_BY_ID[taste.notes[0]];
      var pOptions = pairings(baseNote.id).map(function (p) {
        p.count = optionCountsFor(s.slots, function (r) {
          return (
            r.noteIds.indexOf(baseNote.id) !== -1 &&
            r.noteIds.indexOf(p.value) !== -1
          );
        });
        return p;
      });
      return out({
        slot: 'pairing',
        kind: 'pairing',
        base: baseNote.id,
        title: pairingTitle(baseNote.id),
        help: QUESTIONS.pairing.help,
        allowCustom: true,
        center: {
          value: baseNote.id,
          label: baseNote.label,
          color: baseNote.color,
          ink: baseNote.ink,
          icon: baseNote.icon,
          iconFallback: baseNote.iconFallback,
        },
        options: pOptions,
        impact: null,
        candidates: pool.length,
      });
    }

    var top = ranked[0];
    var qslot = top.slot;
    var subs = LABELS.sub[qslot] || {};
    var meta =
      qslot === 'product'
        ? PRODUCT_META
        : qslot === 'target'
          ? TARGET_META
          : qslot === 'format'
            ? FORMAT_META
            : null;
    var opts = top.options.map(function (value, i) {
      var o = { value: value, label: LABELS[qslot][value] };
      if (subs[value]) o.sub = subs[value];
      o.count = top.counts[i];
      if (meta && meta[value]) {
        o.icon = meta[value].icon;
        if (meta[value].need) o.need = meta[value].need;
      }
      return o;
    });
    return out({
      slot: qslot,
      kind: 'cards',
      title: QUESTIONS[qslot].title,
      help: QUESTIONS[qslot].help,
      options: opts,
      allowCustom: qslot === 'product' || qslot === 'target',
      impact: top.impact,
      candidates: top.pool,
    });
  }

  /**
   * Words of the original sentence may only be quoted for what they still support: when an answer replaced
   * what the text said, the source words of that slot are dropped (chips and deductions stay truthful).
   */
  function effectiveSources(s) {
    var src = clone(s.sources || {}),
      kinds = clone(s.kinds || {}),
      base = s.base || {},
      slots = s.slots;
    ['format', 'natural', 'target', 'stage'].forEach(function (slot) {
      if (base[slot] !== slots[slot]) {
        delete src[slot];
        delete kinds[slot];
      }
    });
    if (base.product !== slots.product) {
      delete src.product;
      delete kinds.product;
    }
    if (base.family !== slots.family) {
      src.family =
        (src.familyWords && slots.family && src.familyWords[slots.family]) ||
        [];
      kinds.family = 'direct';
      if (slots.family && FRUIT_FAMILIES.indexOf(slots.family) === -1)
        delete src.familyGeneric;
    }
    if (
      JSON.stringify((base.taste || {}).notes || []) !==
      JSON.stringify((slots.taste || {}).notes || [])
    ) {
      // keep only the words that still name a chosen note
      var keep = (slots.taste && slots.taste.notes) || [];
      src.taste = (src.taste || []).filter(function (w) {
        var ids = notesOfPhrase(w);
        return (
          ids.length &&
          ids.every(function (id) {
            return keep.indexOf(id) !== -1;
          })
        );
      });
      if (!src.taste.length && kinds.taste !== 'history') delete kinds.taste;
    }
    return { sources: src, kinds: kinds };
  }

  /** The project used for precision: the anchor order's project, then what the caller passes (account contact, panel answers) wins. */
  function mergeProject(anchorProject, project) {
    if (!anchorProject) return project || null;
    if (!project) return anchorProject;
    var out = clone(anchorProject);
    Object.keys(project).forEach(function (k) {
      if (project[k] != null && project[k] !== '') out[k] = project[k];
    });
    return out;
  }
  /**
   * precisionOf(stateOrAnalysis, project?) → 0–100: THE precision (QA M4). summary(state, project).precision for a state;
   * for an analysis, the same number its state would show (anchored on the order when the history reference resolved to one order).
   */
  function precisionOf(x, project) {
    if (!x || typeof x !== 'object') return 0;
    if (x.answers && x.slots) return summary(x, project).precision;
    if (x.slots) {
      if (x.anchored && x.anchored.state)
        return summary(x.anchored.state, project).precision;
      return summary(createState(x), project).precision;
    }
    return 0;
  }

  /** summary(state, project?) — V2 shape + V3 precision (project included), taste, anchor and modifiers. */
  function summary(state, project) {
    var s = normaliseState(state);
    var eff = effectiveSources(s);
    var out = summarise(s.slots, eff.sources, eff.kinds, s.answers, s.hints, {
      project: mergeProject(s.anchorProject, project),
      skipped: s.skipped,
      custom: s.custom,
      anchor: s.anchor,
      modifiers: s.modifiers,
    });
    out.skipped = s.skipped.slice();
    if (s.anchor) out.anchor = anchorView(s.anchor);
    if (s.modifiers && s.modifiers.length) out.modifiers = clone(s.modifiers);
    return out;
  }

  /* ====================================================================== *
   * 8. recommend(state)
   * ====================================================================== */

  var SCORE_WEIGHTS = {
    family: 30,
    product: 20,
    format: 15,
    natural: 15,
    protein: 15,
    profileWish: 18,
    target: 8,
    profileFit: 4,
    allergenFree: 4,
    claim: 4,
  };
  var TARGET_PROFILES = {
    sportifs: ['frais', 'intense', 'acidulé'],
    famille: ['doux', 'gourmand', 'rond'],
    'grand-public': ['rond', 'gourmand', 'frais'],
    premium: ['subtil', 'authentique', 'crémeux'],
  };
  var MAX_REASONS = 6;

  /**
   * Reason rules: every sentence shown under "Pourquoi cette référence" is produced by one rule, from one
   * catalogue field of the reference. Nothing else can appear in `reasons`.
   */
  var REASON_RULES = [
    {
      id: 'family',
      field: 'family',
      core: true,
      when: function (ref, slots) {
        return !!(slots.family || hasChoices(slots));
      },
      text: function (ref) {
        return T('msg.reason.family', {
          family: lc(LABELS.family[ref.family]),
          Family: LABELS.family[ref.family],
        });
      },
    },
    {
      id: 'format',
      field: 'formats',
      core: true,
      when: function (ref, slots) {
        return !!slots.format && ref.formats.indexOf(slots.format) !== -1;
      },
      text: function (ref, slots) {
        return T(
          'msg.reason.format.' +
            (slots.format === 'poudre' ? 'poudre' : 'pret-a-boire'),
        );
      },
    },
    {
      id: 'natural',
      field: 'natural',
      core: true,
      when: function (ref, slots) {
        return ref.natural && slots.natural !== 'indifferent';
      },
      text: function () {
        return T('msg.reason.natural');
      },
    },
    {
      id: 'usage',
      field: 'usages',
      core: true,
      when: function (ref, slots) {
        return (
          PRODUCTS.indexOf(slots.product) !== -1 &&
          ref.usages.indexOf(slots.product) !== -1
        );
      },
      text: function (ref, slots) {
        return T('msg.reason.usage', {
          product: lc(LABELS.product[slots.product]),
        });
      },
      value: function (ref, slots) {
        return slots.product;
      },
    },
    {
      id: 'masksProtein',
      field: 'masksProtein',
      core: true,
      when: function (ref, slots) {
        return isProtein(slots) && ref.masksProtein;
      },
      text: function () {
        return T('msg.reason.masksProtein');
      },
    },
    {
      id: 'profile',
      field: 'profile',
      core: false, // distinguishing trait: fills the list up to five reasons, or answers an explicit wish
      when: function (ref, slots, count) {
        var wished = (slots.profile || []).some(function (p) {
          return ref.profile.indexOf(p) !== -1;
        });
        return ref.profile.length > 0 && (wished || count < 5);
      },
      text: function (ref) {
        return T('msg.reason.profile', {
          list: ref.profile
            .map(function (p) {
              return lc(LABELS.profile[p] || p);
            })
            .join(' ' + S('msg.word.and') + ' '),
        });
      },
    },
    {
      id: 'target',
      field: 'targets',
      core: true,
      when: function (ref, slots) {
        return (
          TARGETS.indexOf(slots.target) !== -1 &&
          ref.targets.indexOf(slots.target) !== -1
        );
      },
      text: function (ref, slots) {
        return T('msg.reason.target', {
          target: lc(LABELS.target[slots.target]).replace(
            ' & ',
            ' ' + S('msg.word.and') + ' ',
          ),
        });
      },
      value: function (ref, slots) {
        return slots.target;
      },
    },
    {
      id: 'allergens',
      field: 'allergens',
      core: true,
      when: function (ref, slots) {
        return (
          ref.allergens.length === 0 &&
          (slots.target === 'famille' ||
            (slots.claims || []).indexOf('sans-allergenes') !== -1)
        );
      },
      text: function () {
        return T('msg.reason.noAllergen');
      },
    },
    {
      id: 'claims',
      field: 'claims',
      core: true,
      multi: true,
      list: function (ref, slots) {
        return (slots.claims || []).filter(function (c) {
          return (
            c !== 'sans-allergenes' &&
            c !== 'sans-lactose' &&
            c !== 'sans-gluten' &&
            ref.claims.indexOf(c) !== -1
          );
        });
      },
      text: function (ref, slots, claim) {
        return T('msg.reason.claim', { claim: lc(LABELS.claims[claim]) });
      },
    },
  ];

  function buildReasons(ref, slots) {
    var reasons = [],
      sources = [];
    function add(rule, text, value) {
      if (reasons.length >= MAX_REASONS) return;
      var t = ty(text);
      reasons.push(t);
      sources.push({
        reason: t,
        rule: rule.id,
        field: rule.field,
        value: clone(value),
        fiche: ref.id,
      });
    }
    REASON_RULES.forEach(function (rule) {
      if (rule.multi) {
        rule.list(ref, slots).forEach(function (item) {
          add(rule, rule.text(ref, slots, item), item);
        });
      } else if (rule.when(ref, slots, reasons.length)) {
        add(
          rule,
          rule.text(ref, slots),
          rule.value ? rule.value(ref, slots) : ref[rule.field],
        );
      }
    });
    return { reasons: reasons, sources: sources };
  }

  function scoreRef(ref, slots) {
    var earned = 0,
      possible = 0,
      parts = [];
    function add(key, max, ok) {
      possible += max;
      if (ok) earned += max;
      parts.push({ key: key, max: max, points: ok ? max : 0 });
    }
    if (slots.family || hasChoices(slots))
      add(
        'family',
        SCORE_WEIGHTS.family,
        slots.family
          ? ref.family === slots.family
          : slots.familyChoices.indexOf(ref.family) !== -1,
      );
    if (slots.format)
      add(
        'format',
        SCORE_WEIGHTS.format,
        ref.formats.indexOf(slots.format) !== -1,
      );
    if (slots.natural === 'exige')
      add('natural', SCORE_WEIGHTS.natural, ref.natural);
    if (slots.product)
      add(
        'product',
        SCORE_WEIGHTS.product,
        ref.usages.indexOf(slots.product) !== -1,
      );
    if (isProtein(slots))
      add('protein', SCORE_WEIGHTS.protein, ref.masksProtein);
    if (slots.profile && slots.profile.length)
      add(
        'profileWish',
        SCORE_WEIGHTS.profileWish,
        slots.profile.some(function (p) {
          return ref.profile.indexOf(p) !== -1;
        }),
      );
    if (slots.target) {
      add(
        'target',
        SCORE_WEIGHTS.target,
        ref.targets.indexOf(slots.target) !== -1,
      );
      add(
        'profileFit',
        SCORE_WEIGHTS.profileFit,
        ref.profile.some(function (p) {
          return (
            (own(TARGET_PROFILES, slots.target)
              ? TARGET_PROFILES[slots.target]
              : []
            ).indexOf(p) !== -1
          );
        }),
      );
      if (slots.target === 'famille')
        add(
          'allergenFree',
          SCORE_WEIGHTS.allergenFree,
          ref.allergens.length === 0,
        );
    }
    (slots.claims || []).forEach(function (c) {
      add('claim:' + c, SCORE_WEIGHTS.claim, claimOk(ref, c));
    });
    return {
      score: possible ? Math.round((100 * earned) / possible) : 0,
      raw: possible ? earned / possible : 0,
      parts: parts,
    };
  }

  /* ---- V3: notes, accords and anchors in the recommendation ---- */
  var NOTE_WEIGHT = 20;
  /** How a reference holds the chosen notes: 'both' (accord), 'base', 'pairing', or null. */
  function noteMatch(ref, taste) {
    if (!taste || !taste.notes || !taste.notes.length) return null;
    var hasBase = ref.noteIds.indexOf(taste.notes[0]) !== -1;
    var hasPair = taste.notes.slice(1).some(function (id) {
      return ref.noteIds.indexOf(id) !== -1;
    });
    if (taste.notes.length >= 2)
      return hasBase && hasPair
        ? 'both'
        : hasBase
          ? 'base'
          : hasPair
            ? 'pairing'
            : null;
    return hasBase ? 'base' : null;
  }
  var MATCH_TIER = { both: 3, base: 2, pairing: 1 };

  function noteReason(ref, taste, match, accordFound) {
    if (!match) return null;
    var base = NOTE_BY_ID[taste.notes[0]];
    if (taste.notes.length >= 2) {
      if (match === 'both')
        return {
          text: T('msg.understood.accord', {
            taste: lc(
              noteLabelList(
                taste.notes.filter(function (id, i) {
                  return !i || ref.noteIds.indexOf(id) !== -1;
                }),
              ),
            ),
          }),
          rule: 'note',
        };
      if (!accordFound) return { text: COPY.accordExpert, rule: 'accord' };
      if (match === 'base' && base.id !== 'fruits-rouges-melange')
        return {
          text: T('msg.reason.note', { note: lc(base.label) }),
          rule: 'note',
        };
      return null;
    }
    if (taste.custom && taste.mode === 'accord')
      return { text: COPY.accordExpert, rule: 'accord' };
    if (base.id === 'fruits-rouges-melange') return null; // the family reason already says it (V2 reasons kept for the demo path)
    return {
      text: T('msg.reason.note', { note: lc(base.label) }),
      rule: 'note',
    };
  }

  /** Signed shift on a sensory axis, how well it answers a modifier (0 = perfect, larger = worse, null = wrong way). */
  function shiftPenalty(diff, m) {
    if (!diff || (diff > 0 ? 1 : -1) !== m.dir) return null;
    var a = Math.abs(diff),
      lo = m.strength > 1 ? 2 : 1,
      hi = m.strength > 1 ? 3 : 2;
    return a < lo ? lo - a : a > hi ? a - hi : 0;
  }
  function deltaLabel(attr, from, to, gender) {
    return modifierLabel({ attr: attr, dir: to > from ? 1 : -1 }, gender);
  }
  function deltasOf(ref, anchorRef, modifiers) {
    var req = (modifiers || []).map(function (m) {
      return m.attr;
    });
    return SENSORY.filter(function (a) {
      return ref.sensory[a] !== anchorRef.sensory[a];
    })
      .sort(function (a, b) {
        return (
          (req.indexOf(b) !== -1) - (req.indexOf(a) !== -1) ||
          Math.abs(ref.sensory[b] - anchorRef.sensory[b]) -
            Math.abs(ref.sensory[a] - anchorRef.sensory[a]) ||
          SENSORY.indexOf(a) - SENSORY.indexOf(b)
        );
      })
      .map(function (a) {
        return {
          attr: a,
          from: anchorRef.sensory[a],
          to: ref.sensory[a],
          label: ty(
            deltaLabel(a, anchorRef.sensory[a], ref.sensory[a], refGender(ref)),
          ),
          requested: req.indexOf(a) !== -1,
        };
      });
  }

  /** Picks around a past order: the anchor itself (no modifier) or its neighbours shifted the requested way. */
  function recommendFromAnchor(s, out) {
    var slots = s.slots,
      anchor = s.anchor,
      aref = getRef(anchor.refId);
    var mods = (s.modifiers || []).filter(function (m) {
      return SENSORY.indexOf(m.attr) !== -1;
    });
    var now = today();
    var av = anchorView(anchor),
      pv = possVars(aref);
    out.anchor = {
      ref: aref,
      order: av,
      label: av.label,
      agoLabel: av.agoLabel,
      dateLabel: av.dateLabel,
    };
    out.modifiers = clone(mods);
    var fmt = aref.formats[0];
    var natural =
      slots.natural === 'exige' ||
      (aref.natural && slots.natural !== 'indifferent');
    var product = slots.product || null;
    var pool = CATALOG.filter(function (r) {
      return r.formats.indexOf(fmt) !== -1 && (!natural || r.natural);
    });
    function closeness(r) {
      // distance on the axes that were not asked to move
      return SENSORY.reduce(function (d, a) {
        return (
          d +
          (mods.some(function (m) {
            return m.attr === a;
          })
            ? 0
            : Math.abs(r.sensory[a] - aref.sensory[a]))
        );
      }, 0);
    }
    function grade(r) {
      var pen = 0,
        ok = true;
      mods.forEach(function (m) {
        var p = shiftPenalty(r.sensory[m.attr] - aref.sensory[m.attr], m);
        if (p === null) ok = false;
        else pen += p;
      });
      var score =
        100 -
        4 * closeness(r) -
        10 * pen -
        (r.family === aref.family ? 0 : 25) -
        (product && r.usages.indexOf(product) === -1 ? 12 : 0) -
        (isProtein(slots) && !r.masksProtein ? 12 : 0) -
        (slots.target && r.targets.indexOf(slots.target) === -1 ? 3 : 0);
      return {
        ref: r,
        ok: ok,
        score: Math.max(0, Math.min(100, Math.round(score))),
      };
    }
    // "the same thing, but…": stay in the anchor's family, and on its use (protein shake…) whenever the catalogue allows it
    var family = pool.filter(function (r) {
      return r.id !== aref.id && r.family === aref.family;
    });
    var sameUse = family.filter(function (r) {
      return !product || r.usages.indexOf(product) !== -1;
    });
    var graded = (sameUse.length ? sameUse : family)
      .map(grade)
      .sort(function (a, b) {
        return b.score - a.score || a.ref.reorderRank - b.ref.reorderRank;
      });
    if (
      mods.length &&
      !graded.some(function (g) {
        return g.ok;
      }) &&
      sameUse.length
    ) {
      graded = family.map(grade).sort(function (a, b) {
        return b.score - a.score || a.ref.reorderRank - b.ref.reorderRank;
      });
    }
    var anchorPick = function () {
      var r = buildReasons(aref, slots);
      var reasons = [
        T('msg.anchor.yours', { ago: av.agoLabel, number: anchor.number }),
      ]
        .concat(r.reasons)
        .slice(0, MAX_REASONS);
      var srcs = [
        {
          reason: reasons[0],
          rule: 'anchor',
          field: 'id',
          value: aref.id,
          fiche: aref.id,
        },
      ]
        .concat(r.sources)
        .slice(0, MAX_REASONS);
      return {
        ref: aref,
        score: 100,
        tag: LABELS.tag.anchor,
        isAnchor: true,
        reasons: reasons,
        reasonSources: srcs,
        scoreParts: [],
        misses: [],
        delta: [],
        source: aref.source,
      };
    };
    function shiftedPick(g, idx) {
      var d = deltasOf(g.ref, aref, mods);
      var lead = d
        .filter(function (x) {
          return x.requested;
        })
        .map(function (x) {
          return {
            text: T('msg.anchor.delta', {
              delta: x.label,
              poss: pv.poss,
              name: pv.name,
              to: x.to,
              from: x.from,
            }),
            x: x,
          };
        });
      if (!mods.length && d.length)
        lead = [
          {
            text: T('msg.anchor.near', {
              possNear: pv.possNear,
              name: pv.name,
              delta: lc(d[0].label),
              to: d[0].to,
              from: d[0].from,
            }),
            x: d[0],
          },
        ];
      var r = buildReasons(g.ref, slots);
      var reasons = lead
        .map(function (l) {
          return l.text;
        })
        .concat(r.reasons)
        .slice(0, MAX_REASONS);
      var srcs = lead
        .map(function (l) {
          return {
            reason: l.text,
            rule: 'delta',
            field: 'sensory',
            value: clone(g.ref.sensory),
            fiche: g.ref.id,
          };
        })
        .concat(r.sources)
        .slice(0, MAX_REASONS);
      return {
        ref: g.ref,
        score: g.score,
        tag: idx === 0 ? LABELS.tag.best : LABELS.tag.second,
        isAnchor: false,
        reasons: reasons,
        reasonSources: srcs,
        scoreParts: [],
        misses:
          product && g.ref.usages.indexOf(product) === -1 ? ['product'] : [],
        delta: d,
        source: g.ref.source,
      };
    }
    if (!mods.length) {
      out.picks = [anchorPick()];
      var near = graded[0];
      if (near) out.picks.push(shiftedPick(near, 1));
    } else {
      var ok = graded.filter(function (g) {
        return g.ok;
      });
      out.picks = ok.slice(0, 2).map(shiftedPick);
      if (out.picks.length < 2) out.picks.push(anchorPick());
      if (!ok.length) out.noShiftNote = T('msg.anchor.noShift');
    }
    out.compatible = graded.filter(function (g) {
      return g.ok;
    }).length;
    out.compatibleStrict = out.compatible;
    out.anchor.agoLabel = av.agoLabel || agoLabel(anchor.createdAt, now);
    return out;
  }

  /**
   * Hard filters: family, format, natural when required (never relaxed), product usage and stated claims
   * (relaxed in that order of cost — claims first — only if fewer than two references remain).
   */
  function recommend(state) {
    var s = normaliseState(state);
    var slots = s.slots;
    var out = {
      analyzed: CATALOG.length,
      compatible: 0,
      picks: [],
      relaxed: [],
      none: false,
    };
    if (s.anchor && getRef(s.anchor.refId)) return recommendFromAnchor(s, out);
    var taste = tasteInfo(slots, s.skipped);
    if (
      taste.custom &&
      !taste.notes.length &&
      !slots.family &&
      !hasChoices(slots)
    ) {
      out.none = true;
      out.noneReason = T('msg.rec.customNone', { q: q(taste.custom) });
      return out;
    }
    if (!slots.family && !hasChoices(slots) && !slots.product) {
      out.none = true;
      out.noneReason = T('msg.rec.unknown');
      return out;
    }
    var hasClaims = slots.claims && slots.claims.length > 0;
    var plans = [{}];
    if (hasClaims) plans.push({ claims: true });
    if (slots.product) plans.push({ product: true });
    if (hasClaims && slots.product) plans.push({ claims: true, product: true });
    var best = null,
      lists = [];
    for (var i = 0; i < plans.length; i++) {
      var list = candidatesFor(slots, plans[i]);
      lists.push({ plan: plans[i], list: list });
      if (i === 0) out.compatibleStrict = list.length;
      if (!best || list.length > best.list.length)
        best = { plan: plans[i], list: list };
      if (list.length >= 2) break;
    }
    if (taste.notes.length) {
      // a chosen note is worth relaxing the product usage: the base note must be in the picks if the catalogue has it
      var holds = function (l) {
        return l.list.some(function (r) {
          return r.noteIds.indexOf(taste.notes[0]) !== -1;
        });
      };
      if (!holds(best)) {
        for (var j = lists.length; j < plans.length; j++)
          lists.push({ plan: plans[j], list: candidatesFor(slots, plans[j]) });
        var better = lists.filter(function (l) {
          return holds(l) && l.list.length >= 2;
        })[0];
        if (better) best = better;
      }
    }
    out.compatible = best.list.length;
    out.relaxed = ['claims', 'product'].filter(function (k) {
      return best.plan[k];
    });
    if (!best.list.length) {
      out.none = true;
      out.noneReason = T('msg.rec.none');
      return out;
    }
    var withNotes = taste.notes.length > 0;
    var ranked = best.list
      .map(function (ref) {
        var sc = scoreRef(ref, slots);
        var match = noteMatch(ref, taste);
        var raw = sc.raw,
          score = sc.score,
          parts = sc.parts;
        if (withNotes) {
          // the chosen note(s) weigh in the score, and rank first
          var earned =
            match === 'both'
              ? NOTE_WEIGHT
              : match === 'base'
                ? taste.notes.length > 1
                  ? 12
                  : NOTE_WEIGHT
                : match === 'pairing'
                  ? 6
                  : 0;
          var possible = sc.parts.reduce(function (t, p) {
            return t + p.max;
          }, 0);
          var got = sc.parts.reduce(function (t, p) {
            return t + p.points;
          }, 0);
          parts = sc.parts.concat([
            { key: 'note', max: NOTE_WEIGHT, points: earned },
          ]);
          raw = (got + earned) / (possible + NOTE_WEIGHT);
          score = Math.round(100 * raw);
        }
        return {
          ref: ref,
          score: score,
          raw: raw,
          scoreParts: parts,
          match: match,
          tier: match ? MATCH_TIER[match] : 0,
        };
      })
      .sort(function (a, b) {
        return (
          b.tier - a.tier ||
          b.raw - a.raw ||
          a.ref.reorderRank - b.ref.reorderRank ||
          (a.ref.id < b.ref.id ? -1 : 1)
        );
      });
    var accordFound =
      taste.notes.length >= 2 &&
      ranked.some(function (p) {
        return p.match === 'both';
      });

    out.picks = ranked.slice(0, 2).map(function (p, idx) {
      var r = buildReasons(p.ref, slots);
      var nr = withNotes
        ? noteReason(p.ref, taste, p.match, accordFound)
        : null;
      if (nr) {
        if (
          nr.rule === 'note' &&
          r.sources.length &&
          r.sources[0].rule === 'family'
        ) {
          r.reasons.shift();
          r.sources.shift();
        }
        var text = ty(nr.text);
        r.reasons.unshift(text);
        r.sources.unshift({
          reason: text,
          rule: nr.rule,
          field: 'noteIds',
          value: clone(p.ref.noteIds),
          fiche: p.ref.id,
        });
        r.reasons = r.reasons.slice(0, MAX_REASONS);
        r.sources = r.sources.slice(0, MAX_REASONS);
      }
      var misses = [];
      if (
        best.plan.product &&
        slots.product &&
        p.ref.usages.indexOf(slots.product) === -1
      )
        misses.push('product');
      if (
        best.plan.claims &&
        (slots.claims || []).some(function (c) {
          return !claimOk(p.ref, c);
        })
      )
        misses.push('claims');
      var pick = {
        ref: p.ref,
        score: p.score,
        tag: idx === 0 ? LABELS.tag.best : LABELS.tag.second,
        reasons: r.reasons,
        reasonSources: r.sources,
        scoreParts: p.scoreParts,
        misses: misses,
        source: p.ref.source,
      };
      if (withNotes) pick.noteMatch = p.match;
      return pick;
    });
    if (withNotes || taste.custom) {
      out.taste = {
        mode: taste.mode,
        notes: taste.notes.slice(),
        label: taste.label,
        custom: taste.custom || null,
      };
      if (
        taste.notes.length >= 2 ||
        (taste.mode === 'accord' && taste.custom)
      ) {
        out.accord = {
          notes: taste.notes.slice(0, 6),
          label: taste.label,
          complete: accordFound,
          expert: !accordFound,
          note: accordFound
            ? null
            : T(
                'msg.rec.accordNote',
                taste.custom
                  ? { a: q(taste.custom), b: NOTE_BY_ID[taste.notes[0]].phrase }
                  : {
                      a: NOTE_BY_ID[taste.notes[0]].phrase,
                      b: NOTE_BY_ID[taste.notes[1]].phrase,
                    },
              ),
        };
      }
      if (taste.custom && !taste.notes.length)
        out.customNote = T('msg.rec.customNote', { q: q(taste.custom) });
    }
    if (out.relaxed.length) {
      var names = out.relaxed.map(function (k) {
        return S(
          k === 'product' ? 'msg.rec.relaxedProduct' : 'msg.rec.relaxedClaims',
        );
      });
      out.relaxedNote = T('msg.rec.relaxedNote', { list: joinAnd(names) });
    }
    return out;
  }

  /* ====================================================================== *
   * 9. Volume: the client's own units → kg of flavour
   * ====================================================================== */

  var UNIT_FORMATS = {
    poudre: [
      {
        id: 'sachet-30g',
        label: 'Sachet 30 g',
        grams: 30,
        noun: 'sachet',
        nounPlural: 'sachets',
        size: '30 g',
        format: 'poudre',
      },
      {
        id: 'pot-500g',
        label: 'Pot 500 g',
        grams: 500,
        noun: 'pot',
        nounPlural: 'pots',
        size: '500 g',
        format: 'poudre',
      },
      {
        id: 'pot-1kg',
        label: 'Pot 1 kg',
        grams: 1000,
        noun: 'pot',
        nounPlural: 'pots',
        size: '1 kg',
        format: 'poudre',
      },
    ],
    'pret-a-boire': [
      {
        id: 'canette-25cl',
        label: 'Canette 25 cl',
        grams: 250,
        noun: 'canette',
        nounPlural: 'canettes',
        size: '25 cl',
        format: 'pret-a-boire',
      },
      {
        id: 'bouteille-33cl',
        label: 'Bouteille 33 cl',
        grams: 330,
        noun: 'bouteille',
        nounPlural: 'bouteilles',
        size: '33 cl',
        format: 'pret-a-boire',
      },
      {
        id: 'bouteille-50cl',
        label: 'Bouteille 50 cl',
        grams: 500,
        noun: 'bouteille',
        nounPlural: 'bouteilles',
        size: '50 cl',
        format: 'pret-a-boire',
      },
      {
        id: 'bouteille-1l',
        label: 'Bouteille 1 L',
        grams: 1000,
        noun: 'bouteille',
        nounPlural: 'bouteilles',
        size: '1 L',
        format: 'pret-a-boire',
      },
    ],
  };
  Object.keys(UNIT_FORMATS).forEach(function (k) {
    UNIT_FORMATS[k] = UNIT_FORMATS[k].map(function (u) {
      u.label = fr(u.label);
      u.size = fr(u.size);
      return u;
    });
  });
  var ALL_UNITS = UNIT_FORMATS['poudre'].concat(UNIT_FORMATS['pret-a-boire']);
  var SRC_UNITS = ALL_UNITS;
  var STANDARD_PACKS = [1, 5, 25];
  /** Stable unit-noun id of a French plural (« bouteilles » → bouteille), for states saved before V4. */
  function unitKeyOf(label) {
    var k = null,
      f = fold(String(label || ''));
    Object.keys(SRC_UNIT_NOUNS).forEach(function (id) {
      if (
        !k &&
        (fold(SRC_UNIT_NOUNS[id].p) === f ||
          fold(SRC_UNIT_NOUNS[id].s) === f ||
          id === f)
      )
        k = id;
    });
    return k;
  }
  function unitNoun(key, plural) {
    var v = FLAT['unitNouns.' + key + '.' + (plural ? 'p' : 's')];
    return v == null ? key : ty(v);
  }
  /** A unit of UNIT_FORMATS in the current language. */
  function unitView(u) {
    return {
      id: u.id,
      label: T('units.' + u.id),
      grams: u.grams,
      noun: unitNoun(u.noun, false),
      nounPlural: unitNoun(u.noun, true),
      size: ty(u.size),
      format: u.format,
      nounKey: u.noun,
    };
  }

  /** Unit chips for the "Votre projet" panel. Unknown format → both lists (powder first). */
  function unitFormats(format) {
    var list =
      FORMATS.indexOf(format) !== -1 ? UNIT_FORMATS[format] : ALL_UNITS;
    return list.map(unitView);
  }
  function getUnit(id) {
    for (var i = 0; i < ALL_UNITS.length; i++)
      if (ALL_UNITS[i].id === id) return ALL_UNITS[i];
    return null;
  }
  function matchUnitFormat(unitLabel, grams) {
    if (!unitLabel || !grams) return null;
    var key = unitKeyOf(unitLabel) || unitLabel;
    for (var i = 0; i < ALL_UNITS.length; i++)
      if (ALL_UNITS[i].noun === key && ALL_UNITS[i].grams === grams)
        return ALL_UNITS[i];
    return null;
  }

  function roundKg(x) {
    return x < 1
      ? Math.round(x * 100) / 100
      : x < 10
        ? Math.round(x * 10) / 10
        : Math.round(x);
  }
  function round2sig(x) {
    if (!x) return 0;
    var mag = Math.pow(10, 1 - Math.floor(Math.log10(Math.abs(x)))); // two significant digits
    return Math.round(x * mag) / mag;
  }

  /**
   * Smallest orderable quantity ≥ need and ≥ MOQ made of whole packs of one size.
   * Ties are resolved in favour of the largest pack (fewer containers).
   */
  function suggestOrder(needKg, packs, moq) {
    var need = Math.max(Number(needKg) || 0, moq || 0, 1e-9);
    var best = null;
    packs.forEach(function (p) {
      var qty = Math.ceil(need / p - 1e-9) * p;
      qty = Math.round(qty * 1000) / 1000;
      if (
        !best ||
        qty < best.qty - 1e-9 ||
        (Math.abs(qty - best.qty) < 1e-9 && p > best.pack)
      )
        best = { qty: qty, pack: p };
    });
    return {
      qtyKg: best.qty,
      packKg: best.pack,
      packCount: Math.round(best.qty / best.pack),
    };
  }

  /**
   * kg/an = unités × grammes × dosage % / 100 / 1000.
   * With a reference: its dosage, price, packs ("fiche SYN-…"). Without: average of the compatible
   * references for that format ("moyenne catalogue"), narrowed by `state` when given.
   */
  function estimateVolume(input) {
    var o = input || {};
    var ref = getRef(o.ref);
    var format = FORMATS.indexOf(o.format) !== -1 ? o.format : null;
    if (ref && (!format || ref.formats.indexOf(format) === -1))
      format = ref.formats[0];
    var units =
      isNum(Number(o.unitsPerYear)) && Number(o.unitsPerYear) > 0
        ? Number(o.unitsPerYear)
        : 0;
    var grams =
      isNum(Number(o.unitGrams)) && Number(o.unitGrams) > 0
        ? Number(o.unitGrams)
        : 0;
    var dosage,
      price,
      packs,
      moq,
      basis,
      basisDetail,
      leadDays = null;

    if (ref) {
      dosage = ref.dosagePct[format];
      price = ref.pricePerKg;
      packs = ref.packsKg;
      moq = ref.moqKg;
      leadDays = ref.leadDays;
      basis = T('msg.vol.basisRef', { id: ref.id });
      basisDetail = T('msg.vol.basisDetail', {
        dosage: pctText(dosage),
        price: money(price) + '/kg',
        id: ref.id,
      });
    } else {
      var pool = [];
      if (format) {
        var slots = o.state && o.state.slots ? clone(o.state.slots) : {};
        slots.format = format;
        pool = candidatesFor(slots);
        if (!pool.length)
          pool = CATALOG.filter(function (r) {
            return r.formats.indexOf(format) !== -1;
          });
      }
      basis = T('msg.vol.basisAvg');
      if (!pool.length) {
        return {
          kgPerYear: 0,
          suggestedOrderKg: 0,
          packKg: 0,
          packCount: 0,
          eurPerYear: 0,
          eurPerUnit: 0,
          dosagePct: 0,
          pricePerKg: 0,
          basis: basis,
          basisDetail: T('msg.vol.noFormat'),
          incomplete: 'format',
          kgPerYearExact: 0,
          firstOrderEur: 0,
          leadDays: null,
        };
      }
      dosage =
        Math.round(
          (pool.reduce(function (s, r) {
            return s + r.dosagePct[format];
          }, 0) /
            pool.length) *
            1000,
        ) / 1000;
      price = Math.round(
        pool.reduce(function (s, r) {
          return s + r.pricePerKg;
        }, 0) / pool.length,
      );
      packs = STANDARD_PACKS;
      moq = 1;
      basisDetail = T(
        pool.length > 1 ? 'msg.vol.averageMany' : 'msg.vol.averageOne',
        { n: pool.length, format: lc(LABELS.format[format]) },
      );
    }

    var exact = (units * grams * dosage) / 100 / 1000;
    var order = suggestOrder(exact / 4, packs, moq);
    var out = {
      kgPerYear: roundKg(exact),
      suggestedOrderKg: order.qtyKg,
      packKg: order.packKg,
      packCount: order.packCount,
      eurPerYear: Math.round(exact * price),
      eurPerUnit: round2sig(((grams * dosage) / 100 / 1000) * price),
      dosagePct: dosage,
      pricePerKg: price,
      basis: basis,
      basisDetail: basisDetail,
      kgPerYearExact: Math.round(exact * 1000) / 1000,
      firstOrderEur: Math.round(order.qtyKg * price * 100) / 100,
      leadDays: leadDays,
    };
    if (!units || !grams) out.incomplete = 'volume';
    return out;
  }

  /* ====================================================================== *
   * 10. Potential score (brief track 02) — never shown to the client
   * ====================================================================== */

  var VALUE_ANCHORS = [
    [50, 0],
    [500, 5],
    [5000, 20],
    [50000, 40],
  ]; // € per year → points, log-linear between anchors
  function valuePoints(eur) {
    if (!(eur > VALUE_ANCHORS[0][0])) return 0;
    for (var i = 1; i < VALUE_ANCHORS.length; i++) {
      var a = VALUE_ANCHORS[i - 1],
        b = VALUE_ANCHORS[i];
      if (eur <= b[0])
        return (
          a[1] +
          ((b[1] - a[1]) * (Math.log10(eur) - Math.log10(a[0]))) /
            (Math.log10(b[0]) - Math.log10(a[0]))
        );
    }
    return VALUE_ANCHORS[VALUE_ANCHORS.length - 1][1];
  }
  function tierOf(score) {
    return score >= 65
      ? 'strategique'
      : score >= 35
        ? 'croissance'
        : 'decouverte';
  }
  var STAGE_POINTS = { test: 6, lancement: 14, production: 20 };
  var HORIZON_POINTS = dict({
    'moins-3-mois': 10,
    '3-6-mois': 6,
    'plus-6-mois': 3,
  });

  function historyCount(history) {
    if (Array.isArray(history)) return history.length;
    if (history && isNum(history.orders)) return history.orders;
    if (history && Array.isArray(history.orders)) return history.orders.length;
    return 0;
  }

  /** Resolves the declared volume of a project into kg and € (shared by scorePotential and buildDossier). */
  function projectVolume(project, state, ref) {
    project = project || {};
    var s = state ? normaliseState(state) : null;
    var hints = (s && s.hints) || {};
    var slots = (s && s.slots) || {};
    var unit = getUnit(project.unitId) || getUnit(hints.unitId);
    var declared =
      project.unitsPerYear == null || project.unitsPerYear === ''
        ? NaN
        : Number(project.unitsPerYear);
    var units = project.volumeUnknown
      ? null
      : isNum(declared) && declared > 0
        ? declared
        : hints.unitsPerYear || null;
    var format =
      slots.format || (ref && ref.formats[0]) || (unit && unit.format) || null;
    var declaredGrams =
      project.unitGrams == null || project.unitGrams === ''
        ? NaN
        : Number(project.unitGrams);
    var grams =
      isNum(declaredGrams) && declaredGrams > 0
        ? declaredGrams
        : unit
          ? unit.grams
          : hints.unitGrams || null;
    var assumed = false;
    if (units && !grams && format) {
      unit = UNIT_FORMATS[format][0];
      grams = unit.grams;
      assumed = true;
    } // smallest standard unit, said so in the detail
    var known = !!(units && grams && format);
    var est = known
      ? estimateVolume({
          unitsPerYear: units,
          unitGrams: grams,
          format: format,
          ref: ref,
          state: s,
        })
      : null;
    var nounKey = unit
      ? unit.noun
      : unitKeyOf(project.unitLabel) ||
        hints.unitKey ||
        unitKeyOf(hints.unitLabel) ||
        null;
    var noun = nounKey
      ? unitNoun(nounKey, true)
      : project.unitLabel || unitNoun('unite', true);
    var size = unit && unit.grams === grams ? ty(unit.size) : null;
    return {
      known: known,
      unitsPerYear: units,
      unitGrams: grams,
      unitId: unit && unit.grams === grams ? unit.id : null,
      unitLabel: noun,
      unitSize: size,
      format: format,
      assumedUnit: assumed,
      estimate: est,
      description: known
        ? T(size ? 'msg.vol.desc' : 'msg.vol.descNoSize', {
            units: nf(units),
            unit: noun,
            size: size ? plain(size) : '',
          })
        : COPY.volumeUnknown,
    };
  }

  function scorePotential(input) {
    var o = input || {};
    var project = o.project || {};
    var state = o.state ? normaliseState(o.state) : null;
    var slots = (state && state.slots) || {};
    var company = o.company || null;
    var ref = getRef(o.ref) || getRef(project.refId);
    if (!ref && state) {
      var rec = recommend(state);
      ref = rec.picks.length ? rec.picks[0].ref : null;
    }
    var stage =
      STAGES.indexOf(project.stage) !== -1
        ? project.stage
        : slots.stage || null;
    var vol = projectVolume(project, state, ref);
    var contributions = [];
    function add(key, label, points, max, detail, phrase) {
      contributions.push({
        key: key,
        label: ty(label),
        points: Math.max(0, Math.min(max, Math.round(points))),
        max: max,
        detail: ty(detail),
        phrase: ty(phrase || ''),
      });
    }
    function P(k, v) {
      return fill(S('msg.pot.' + k), v);
    }
    function L(k) {
      return S('msg.pot.label.' + k);
    }
    function hcText(n) {
      return fill(S(n > 1 ? 'msg.headcount.other' : 'msg.headcount.one'), {
        n: nf(n),
      });
    }

    // 1. estimated yearly value at catalogue price (0–40, log scale)
    if (vol.known) {
      var eur = vol.estimate.eurPerYear;
      add(
        'value',
        L('value'),
        valuePoints(eur),
        40,
        P('valueDetail', {
          eur: money(eur),
          description: plain(vol.description),
          assumed: vol.assumedUnit ? S('msg.pot.assumed') : '',
          kg: nfKg(vol.estimate.kgPerYear),
          basis: vol.estimate.basis,
        }),
        P('valuePhrase', { eur: money(eur) }),
      );
    } else {
      add('value', L('value'), 0, 40, P('valueUnknown'), '');
    }
    // 2. project stage (test 6 / lancement 14 / production 20)
    var hz = own(HORIZON_POINTS, project.horizon) ? project.horizon : null;
    add(
      'stage',
      L('stage'),
      stage ? STAGE_POINTS[stage] : 0,
      20,
      stage ? LABELS.stage[stage] : P('stageUnknown'),
      stage === 'lancement'
        ? hz
          ? P('stagePhrase.launchIn', { horizon: lc(LABELS.horizon[hz]) })
          : P('stagePhrase.launch')
        : stage === 'production'
          ? P('stagePhrase.production')
          : stage === 'test'
            ? P('stagePhrase.test')
            : '',
    );
    // 3. company size from the (simulated) registry (0–15)
    var hc = company && isNum(company.headcount) ? company.headcount : null;
    var sizePts =
      hc == null ? 0 : hc >= 250 ? 15 : hc >= 50 ? 11 : hc >= 10 ? 7 : 3;
    add(
      'company',
      L('company'),
      sizePts,
      15,
      hc == null
        ? P('companyNone')
        : P('companyDetail', { headcount: hcText(hc) }),
      hc == null ? '' : P('companyPhrase', { headcount: hcText(hc) }),
    );
    // 4. launch horizon (0–10)
    if (stage === 'production')
      add('horizon', L('horizon'), 10, 10, P('horizonProduction'), '');
    else if (hz)
      add(
        'horizon',
        L('horizon'),
        HORIZON_POINTS[hz],
        10,
        P('horizonDetail', { horizon: lc(LABELS.horizon[hz]) }),
        stage === 'lancement'
          ? ''
          : P('horizonPhrase', { horizon: lc(LABELS.horizon[hz]) }),
      );
    else add('horizon', L('horizon'), 0, 10, P('horizonNone'), '');
    // 5. category momentum from the catalogue reorder rank (0–10)
    if (ref) {
      var n = CATALOG.length;
      var catPts = (10 * (n - ref.reorderRank)) / (n - 1);
      add(
        'category',
        L('category'),
        catPts,
        10,
        P(ref.reorderRank === 1 ? 'categoryTop' : 'categoryRank', {
          id: ref.id,
          rank: ordinal(ref.reorderRank),
          r: ref.reorderRank,
          n: n,
        }),
        P(catPts >= 7 ? 'categoryPhraseTop' : 'categoryPhrase'),
      );
    } else {
      add('category', L('category'), 0, 10, P('categoryNone'), '');
    }
    // 6. order history (0–5)
    var orders = historyCount(o.history);
    var histPts =
      orders >= 4
        ? 5
        : orders === 3
          ? 4
          : orders === 2
            ? 3
            : orders === 1
              ? 2
              : 0;
    add(
      'history',
      L('history'),
      histPts,
      5,
      orders === 0
        ? P('historyNone')
        : orders === 1
          ? P('historyOne')
          : P('historyMany', { n: orders }),
      orders ? P('historyPhrase') : '',
    );

    var score = Math.min(
      100,
      contributions.reduce(function (sum, c) {
        return sum + c.points;
      }, 0),
    );
    var tier = tierOf(score);
    // One sentence a sales rep can read aloud: the strongest contributions (at least half of their maximum),
    // then what still holds the score back.
    var strengths = contributions
      .filter(function (c) {
        return c.phrase && c.points * 2 >= c.max;
      })
      .sort(function (a, b) {
        return b.points - a.points;
      })
      .slice(0, 3)
      .map(function (c) {
        return plain(c.phrase);
      });
    var brakes = [];
    if (stage === 'test') brakes.push(P('brakeTest'));
    if (!vol.known) brakes.push(P('brakeVolume'));
    else if (contributions[0].points < 10) brakes.push(P('brakeModest'));
    var body = strengths.length
      ? joinAnd(strengths) +
        (brakes.length ? P('but', { brakes: joinAnd(brakes) }) : '')
      : brakes.length
        ? joinAnd(brakes)
        : P('fewSignals');
    var sentence = P('sentence', {
      head: P('head.' + tier),
      score: score,
      body: body,
    });
    return {
      score: score,
      tier: tier,
      tierLabel: LABELS.tier[tier],
      contributions: contributions,
      summary: ty(sentence),
      followedByExpert: tier !== 'decouverte',
      refId: ref ? ref.id : null,
      eurPerYear: vol.known ? vol.estimate.eurPerYear : 0,
      volumeKnown: vol.known,
    };
  }

  /* ====================================================================== *
   * 11. Routing
   * ====================================================================== */

  var DEFAULT_THRESHOLD = 5000;

  /** Machine rule of each routing reason (SPEC_V4 QA B1): the UI shows the rule that actually fired. */
  var RULE_KIND = {
    'reference-inconnue': 'reference',
    'quantite-invalide': 'quantity',
    'montant-seuil': 'amount',
    'conditionnement-hors-fiche': 'pack',
    'quantite-non-multiple': 'pack',
    'sous-minimum': 'moq',
    standard: 'standard',
  };

  /**
   * bestPack(ref, qtyKg) → {packKg, packCount, qtyKg, roundedUp, requestedQtyKg}: the pack size of the fiche that covers the quantity
   * (and the minimum order) with the least waste; ties → the larger pack (fewer containers). Never below the requested quantity.
   */
  function bestPack(refOrId, qtyKg) {
    var ref = getRef(refOrId);
    var q0 = Number(qtyKg);
    if (!ref || !isNum(q0) || q0 <= 0) return null;
    var need = Math.max(q0, ref.moqKg || 0),
      best = null;
    ref.packsKg.forEach(function (p) {
      var qty = Math.round(Math.ceil(need / p - 1e-9) * p * 1000) / 1000;
      if (
        !best ||
        qty < best.qtyKg - 1e-9 ||
        (Math.abs(qty - best.qtyKg) < 1e-9 && p > best.packKg)
      )
        best = { packKg: p, packCount: Math.round(qty / p), qtyKg: qty };
    });
    best.roundedUp = best.qtyKg > q0 + 1e-9;
    best.requestedQtyKg = q0;
    return best;
  }

  function route(input) {
    var o = input || {};
    var ref = getRef(o.ref);
    var threshold =
      isNum(Number(o.thresholdEur)) && o.thresholdEur != null
        ? Number(o.thresholdEur)
        : DEFAULT_THRESHOLD;
    var now = o.today ? new Date(o.today) : today();
    var qty = Number(o.qtyKg),
      pack = o.packKg == null || o.packKg === '' ? NaN : Number(o.packKg);
    var reasons = [],
      rules = [],
      detail = [];
    function fire(id, key, v) {
      var t = T('msg.route.' + key, v);
      rules.push(id);
      reasons.push(t);
      detail.push({ id: id, rule: RULE_KIND[id], text: t });
    }
    function finish(out) {
      out.reasonsDetail = detail;
      out.primaryRule = detail.length ? detail[0].id : null; // precise rule id (montant-seuil, quantite-non-multiple…)
      out.primaryKind = detail.length ? detail[0].rule : null; // coarse kind (amount · pack · moq · quantity · reference · standard)
      out.primaryReason = detail.length ? detail[0].text : null;
      return out;
    }

    if (!ref) {
      fire('reference-inconnue', 'referenceUnknown');
      return finish({
        mode: 'review',
        amountEur: 0,
        reasons: reasons,
        leadDays: 0,
        deliveryDate: now,
        rule: rules[0],
        rules: rules,
        thresholdEur: threshold,
        clientMessage: COPY.routing.review,
        promise: COPY.routing.promise,
      });
    }
    var validQty = isNum(qty) && qty > 0;
    var packAuto = null;
    if (validQty && !isNum(pack)) {
      packAuto = bestPack(ref, qty);
      pack = packAuto.packKg;
    } // no pack given: the best pack of the fiche
    var amount = validQty ? Math.round(qty * ref.pricePerKg * 100) / 100 : 0;
    if (!validQty) fire('quantite-invalide', 'quantityInvalid');
    if (validQty && amount >= threshold)
      fire('montant-seuil', 'amountThreshold', {
        amount: money(amount),
        threshold: money(threshold),
      });
    var standardPack = isNum(pack) && ref.packsKg.indexOf(pack) !== -1;
    if (!standardPack) {
      fire(
        'conditionnement-hors-fiche',
        isNum(pack) && pack > 0 ? 'packOffSize' : 'packOff',
        {
          pack: nfKg(pack),
          id: ref.id,
          packs: joinOr(
            ref.packsKg.map(function (p) {
              return nfKg(p) + ' kg';
            }),
          ),
        },
      );
    } else if (
      validQty &&
      Math.abs(qty / pack - Math.round(qty / pack)) > 1e-9
    ) {
      fire('quantite-non-multiple', 'notMultiple', {
        qty: nfKg(qty),
        pack: nfKg(pack),
      });
    }
    if (validQty && qty < ref.moqKg)
      fire('sous-minimum', 'underMoq', { moq: nfKg(ref.moqKg) });
    var mode = rules.length ? 'review' : 'auto';
    if (mode === 'auto') {
      rules.push('standard');
      reasons.push(
        T('msg.route.autoAmount', {
          amount: money(amount),
          threshold: money(threshold),
        }),
      );
      reasons.push(T('msg.route.autoPack', { id: ref.id, pack: nfKg(pack) }));
      detail.push(
        { id: 'standard', rule: 'standard', text: reasons[0] },
        { id: 'standard', rule: 'standard', text: reasons[1] },
      );
    }
    var kind = detail.length ? detail[0].rule : null;
    var out = {
      mode: mode,
      amountEur: amount,
      reasons: reasons,
      leadDays: ref.leadDays,
      deliveryDate: addBusinessDays(now, ref.leadDays),
      rule: rules[0],
      rules: rules,
      thresholdEur: threshold,
      pricePerKg: ref.pricePerKg,
      refId: ref.id,
      clientMessage:
        mode === 'auto'
          ? COPY.routing.auto
          : kind === 'pack'
            ? COPY.routing.reviewPack
            : kind === 'moq'
              ? COPY.routing.reviewMoq
              : COPY.routing.review,
      promise: mode === 'review' ? COPY.routing.promise : null,
      packKg: isNum(pack) ? pack : null,
    };
    if (packAuto) out.packAuto = packAuto;
    if (kind === 'pack' || kind === 'moq') out.suggestion = bestPack(ref, qty); // « 15 kg (3 × 5 kg) » keeps the order direct when small
    return finish(out);
  }

  /* ====================================================================== *
   * 12. "Avant Nota": the e-mail the same need would have produced
   * ====================================================================== */

  var SRC_ASK_BACK = {
    family: 'Quel goût exactement ?',
    product: 'Pour quel type de produit ?',
    format: 'Produit en poudre ou prêt à boire ?',
    natural: 'Arôme naturel exigé ou non ?',
    target: 'Pour quels consommateurs ?',
    stage: 'Projet en test, en lancement ou déjà en production ?',
    volume: 'Quels volumes sur 12 mois ?',
  };
  var ASK_BACK = frMap(SRC_ASK_BACK);

  /** Runs fn with the engine switched to another locale (used for the « Avant » e-mail, written in the client's language). */
  function withLocale(locale, fn) {
    var loc = normLocale(locale);
    if (!loc || loc === LOCALE) return fn();
    var save = {
      lang: LANG,
      locale: LOCALE,
      flat: FLAT,
      labels: LABELS,
      questions: QUESTIONS,
      titles: NOTE_TITLES,
      copy: COPY,
      ask: ASK_BACK,
      fb: FEEDBACK_TAGS,
      gl: GLOSSARY,
    };
    LOCALE = loc;
    LANG = loc.slice(0, 2);
    FLAT = resolvedTable(loc);
    buildViews();
    try {
      return fn();
    } finally {
      LANG = save.lang;
      LOCALE = save.locale;
      FLAT = save.flat;
      LABELS = save.labels;
      QUESTIONS = save.questions;
      NOTE_TITLES = save.titles;
      COPY = save.copy;
      ASK_BACK = save.ask;
      FEEDBACK_TAGS = save.fb;
      GLOSSARY = save.gl;
    }
  }
  /** Sentence starters of a client's own e-mail, per language: [already a sentence, noun phrase → « Je cherche … »]. */
  var EMAIL_STARTS = {
    fr: [
      /^(je|j'|nous|on|il|bonjour|pouvez|avez|est-ce)\b/,
      /^(un|une|des|du|de|d'|le|la|les|l'|quelque|mon|ma|mes|notre|nos)\b/,
    ],
    en: [
      /^(i|i'm|we|we're|hello|hi|dear|can|could|do|does|is|are|please|looking)\b/,
      /^(a|an|the|some|my|our|something)\b/,
    ],
    de: [
      /^(ich|wir|hallo|guten|sehr|konnen|haben|bitte|gibt)\b/,
      /^(ein|eine|einen|einem|der|die|das|mein|meine|meinen|unser|unsere|unseren|etwas)\b/,
    ],
    es: [
      /^(yo|necesito|necesitamos|busco|buscamos|quiero|queremos|hola|buenos|buen|pueden|podrian|tienen|estamos)\b/,
      /^(un|una|unos|unas|el|la|los|las|mi|mis|nuestro|nuestra|nuestros|nuestras|algo)\b/,
    ],
    it: [
      /^(io|cerco|cerchiamo|vorrei|vorremmo|buongiorno|salve|ciao|potete|potreste|avete|abbiamo)\b/,
      /^(un|uno|una|un'|il|lo|la|l'|i|gli|le|mio|mia|miei|mie|nostro|nostra|nostri|nostre|qualcosa)\b/,
    ],
  };

  /**
   * emailBefore(draft) — the e-mail the same need would have produced « before Nota », written in the client's language
   * (`draft.lang`, else the language the text is written in, else the current language). Metadata (missing, labels) stay in
   * the current UI language. `lang` tells which language the e-mail is written in.
   */
  function emailBefore(draft) {
    var d = draft || {};
    var text = String(d.text == null ? '' : d.text)
      .replace(/\s+/g, ' ')
      .trim();
    var a = analyze(text);
    var contact = d.contact || {};
    var company = d.company || {};
    var reorderRef = d.reorder
      ? getRef(d.reorder.ref || d.reorder.refId)
      : null;
    var mailLang = normLocale(d.lang) || LOCALE; // the UI language (pass draft.lang to write it in the client's language)
    var from = {
      name: contact.name || null,
      email: contact.email || null,
      company: company.name || null,
    };
    if (reorderRef) {
      // a repeat order: nothing to clarify, but price and date still travelled by e-mail
      var sign = [contact.name, company.name].filter(Boolean);
      var mail = withLocale(mailLang, function () {
        return {
          subject: T('msg.email.reorderSubject', { name: reorderRef.name }),
          body: ty(
            [
              S('msg.email.hello'),
              '',
              fill(
                S(
                  d.reorder.qtyKg
                    ? 'msg.email.reorderQty'
                    : 'msg.email.reorder',
                ),
                {
                  qty: d.reorder.qtyKg ? nfKg(d.reorder.qtyKg) : '',
                  name: reorderRef.name,
                  id: reorderRef.id,
                },
              ),
              S('msg.email.confirm'),
              '',
              S('msg.email.thanks'),
            ]
              .concat(sign)
              .join('\n'),
          ),
        };
      });
      return {
        subject: mail.subject,
        body: mail.body,
        lang: mailLang.slice(0, 2),
        from: from,
        missing: [T('msg.email.reorderMissing')],
        missingSlots: ['confirmation'],
        estimatedRoundTrips: 1,
        estimate: true,
        estimateLabel: S('msg.email.estimate'),
        estimateBasis: T('msg.email.reorderBasis'),
        roundTripsLabel: T('msg.email.reorderTrips'),
      };
    }
    var core = text
      .replace(/^[«"“„\s]+/, '')
      .replace(/[»"”“\s]+$/, '')
      .replace(/[.!?…\s]+$/, '');
    var low = fold(core);
    var missingSlotsList = missingSlots(a.slots).slice(); // V2 product slots: the « Avant » e-mail is the V2 proof of value
    if (!a.slots.stage) missingSlotsList.push('stage');
    if (a.hints.unitsPerYear == null) missingSlotsList.push('volume');
    var signature = [contact.name, company.name].filter(Boolean);
    var mailed = withLocale(mailLang, function () {
      var st = EMAIL_STARTS[LANG] || EMAIL_STARTS.fr,
        sentence;
      if (!core) sentence = S('msg.email.empty');
      else if (st[0].test(low))
        sentence = core.charAt(0).toUpperCase() + core.slice(1) + '.';
      else if (st[1].test(low))
        sentence = fill(S('msg.email.lookingFor'), {
          x: core.charAt(0).toLowerCase() + core.slice(1),
        });
      else
        sentence = fill(S('msg.email.lookingForThis'), {
          x: core.charAt(0).toLowerCase() + core.slice(1),
        });
      return {
        subject: T('msg.email.subject'),
        body: ty(
          [
            S('msg.email.hello'),
            '',
            sentence,
            S('msg.email.ask'),
            '',
            S('msg.email.thanks'),
          ]
            .concat(signature)
            .join('\n'),
        ),
      };
    });
    var trips = Math.ceil(missingSlotsList.length / 2);
    return {
      subject: mailed.subject,
      body: mailed.body,
      lang: mailLang.slice(0, 2),
      from: from,
      missing: missingSlotsList.map(function (s) {
        return ASK_BACK[s];
      }),
      missingSlots: missingSlotsList,
      estimatedRoundTrips: trips,
      estimate: true,
      estimateLabel: S('msg.email.estimate'),
      estimateBasis: T('msg.email.basis'),
      roundTripsLabel:
        trips === 0
          ? T('msg.email.tripsNone')
          : T(trips > 1 ? 'msg.email.tripsMany' : 'msg.email.tripsOne', {
              n: trips,
            }),
    };
  }

  /* ====================================================================== *
   * 13. Dossier for the sales view ("Vue Givaudan")
   * ====================================================================== */

  function historyLine(history, company) {
    var orders = historyCount(history);
    var parts = [
      orders === 0
        ? S('msg.dossier.historyNew')
        : orders === 1
          ? S('msg.pot.historyOne')
          : fill(S('msg.pot.historyMany'), { n: orders }),
    ];
    if (history && isNum(history.samples) && history.samples > 0)
      parts.push(
        fill(
          S(
            history.samples > 1
              ? 'msg.dossier.samplesMany'
              : 'msg.dossier.samplesOne',
          ),
          { n: history.samples },
        ),
      );
    if (history && history.lastOrderLabel)
      parts.push(
        fill(S('msg.dossier.lastOrder'), { label: history.lastOrderLabel }),
      );
    if (company && company.since)
      parts.push(fill(S('msg.dossier.since'), { year: company.since }));
    return ty(parts.join(' · '));
  }

  function needLine(slots) {
    var parts = [];
    var ti = tasteInfo(slots, []);
    var nat = slots.natural === 'exige' ? 'Nat' : '';
    if (
      ti.notes.length >= 2 ||
      (ti.mode === 'accord' && ti.notes.length && ti.custom)
    )
      parts.push(fill(S('msg.need.accord' + nat), { taste: lc(ti.label) }));
    else if (ti.notes.length || ti.custom)
      parts.push(
        fill(S('msg.need.note' + nat), {
          taste: ti.notes.length ? lc(ti.label) : ti.custom,
        }),
      );
    else if (slots.family)
      parts.push(
        fill(S('msg.need.note' + nat), {
          taste: lc(LABELS.family[slots.family]),
        }),
      );
    else if (hasChoices(slots)) parts.push(S('msg.need.fruity' + nat));
    else parts.push(S('msg.need.none' + nat));
    if (slots.product) parts.push(lc(LABELS.product[slots.product]));
    else if (slots.productGroup) parts.push(S('msg.need.drink'));
    if (slots.format) parts.push(lc(LABELS.format[slots.format]));
    if (slots.target)
      parts.push(
        fill(S('msg.need.target'), { target: lc(LABELS.target[slots.target]) }),
      );
    var line = ty(parts.join(' · '));
    return line.charAt(0).toUpperCase() + line.slice(1);
  }

  function documentsFor(ref) {
    if (!ref) return [];
    var certs = ref.claims
      .filter(function (c) {
        return c === 'vegan' || c === 'halal' || c === 'casher' || c === 'bio';
      })
      .map(function (c) {
        return LABELS.claims[c];
      });
    var src = T('msg.vol.basisRef', { id: ref.id });
    return [
      {
        id: 'fiche-technique',
        label: T('msg.doc.sheet'),
        detail: ty(ref.id + ' · ' + ref.name),
        ready: true,
        source: src,
      },
      {
        id: 'declaration-allergenes',
        label: T('msg.doc.allergens'),
        detail: ref.allergens.length
          ? T('msg.doc.contains', {
              list: ref.allergens
                .map(function (x) {
                  return S('msg.allergen.' + slug(x), x);
                })
                .join(', '),
            })
          : T('msg.reason.noAllergen'),
        ready: true,
        source: src,
      },
      {
        id: 'certificats',
        label: T('msg.doc.certificates'),
        detail: certs.length
          ? ty(certs.join(', '))
          : T('msg.doc.noCertificate'),
        ready: certs.length > 0,
        source: src,
      },
      {
        id: 'mention-etiquette',
        label: T('msg.doc.mention'),
        detail: ref.labelMention,
        ready: true,
        source: src,
      },
    ];
  }

  function buildDossier(request, opts) {
    var req = request || {};
    var o = opts || {};
    var company = o.company || req.company || null;
    var contact = req.contact || o.contact || null;
    var history = o.history || { orders: 0 };
    var threshold =
      isNum(Number(o.thresholdEur)) && o.thresholdEur != null
        ? Number(o.thresholdEur)
        : DEFAULT_THRESHOLD;
    var text = req.text || '';
    var state = req.state
      ? normaliseState(req.state)
      : createState(analyze(text));
    var reorderRef = req.kind === 'reorder' ? getRef(req.refId) : null;
    if (reorderRef && !req.state) {
      // repeat order without a new brief: the criteria are those of the reference
      state = answer(
        answer(state, 'family', reorderRef.family),
        'format',
        reorderRef.formats[0],
      );
    }
    var project = req.project || {};
    var sum = summary(state);
    var rec = recommend(state);
    var chosen = getRef(req.refId);
    var refForValue = chosen || (rec.picks.length ? rec.picks[0].ref : null);
    var vol = projectVolume(project, state, refForValue);
    var potential = scorePotential({
      project: project,
      company: company,
      state: state,
      history: history,
      ref: refForValue,
    });
    var order = o.order || req.order || null;
    var kind = req.kind || 'sample';
    var stage =
      STAGES.indexOf(project.stage) !== -1
        ? project.stage
        : state.slots.stage || null;

    // -- structured brief ("Avec Nota")
    var criteria = [];
    function crit(slot, value, valueLabel) {
      var fromAnswer = Object.prototype.hasOwnProperty.call(
        state.answers,
        slot,
      );
      criteria.push({
        slot: slot,
        label: LABELS.slot[slot],
        value: value,
        valueLabel: valueLabel,
        source: S(
          fromAnswer ? 'msg.dossier.fromAnswer' : 'msg.dossier.fromText',
        ),
        sourceId: fromAnswer ? 'answer' : 'text',
      });
    }
    if (state.slots.family)
      crit('family', state.slots.family, LABELS.family[state.slots.family]);
    var tInfo = tasteInfo(state.slots, state.skipped);
    if (
      tInfo.label &&
      (tInfo.notes.length || tInfo.custom) &&
      tInfo.label !==
        (state.slots.family ? LABELS.family[state.slots.family] : null)
    ) {
      criteria.push({
        slot: 'taste',
        label: LABELS.slot.taste,
        value: tInfo.notes.length ? tInfo.notes.slice() : tInfo.custom,
        valueLabel: tInfo.label,
        source: S(
          own(state.answers, 'note') ||
            own(state.answers, 'pairing') ||
            own(state.custom || {}, 'note')
            ? 'msg.dossier.fromAnswer'
            : 'msg.dossier.fromText',
        ),
        sourceId:
          own(state.answers, 'note') ||
          own(state.answers, 'pairing') ||
          own(state.custom || {}, 'note')
            ? 'answer'
            : 'text',
      });
    }
    if (state.slots.product)
      crit('product', state.slots.product, LABELS.product[state.slots.product]);
    if (state.slots.format)
      crit('format', state.slots.format, LABELS.format[state.slots.format]);
    if (state.slots.natural)
      crit(
        'natural',
        state.slots.natural,
        LABELS.chip.natural[state.slots.natural],
      );
    if (state.slots.target)
      crit('target', state.slots.target, LABELS.target[state.slots.target]);
    if (stage)
      criteria.push({
        slot: 'stage',
        label: LABELS.slot.stage,
        value: stage,
        valueLabel: LABELS.stage[stage],
        source: S(
          state.base && state.base.stage === stage
            ? 'msg.dossier.fromText'
            : 'msg.dossier.fromAnswer',
        ),
        sourceId: state.base && state.base.stage === stage ? 'text' : 'answer',
      });

    // -- routing
    var routing,
      preview = null;
    if (chosen) {
      var sug = vol.known
        ? { qtyKg: vol.estimate.suggestedOrderKg, packKg: vol.estimate.packKg }
        : suggestOrder(0, chosen.packsKg, chosen.moqKg);
      var pr = route({
        ref: chosen,
        qtyKg: sug.qtyKg,
        packKg: sug.packKg,
        thresholdEur: threshold,
        today: o.today,
      });
      preview = {
        qtyKg: sug.qtyKg,
        packKg: sug.packKg,
        amountEur: pr.amountEur,
        mode: pr.mode,
        label: T(
          pr.mode === 'auto'
            ? 'msg.dossier.previewAuto'
            : 'msg.dossier.previewReview',
          { qty: nfKg(sug.qtyKg), amount: money(pr.amountEur) },
        ),
      };
    }
    if (kind === 'expert') {
      routing = {
        mode: 'expert',
        label: LABELS.routing.expert,
        sub: LABELS.routingSub.expert,
        rule: 'relais-expert',
        ruleLabel: T('msg.dossier.expertRule'),
        reasons: [T('msg.dossier.expertReason')],
        clientSaw: COPY.routing.expert,
        thresholdEur: threshold,
        amountEur: 0,
        status: req.status === 'repondue' ? 'done' : 'pending',
      };
    } else if (order) {
      var r =
        order.routing ||
        route({
          ref: order.refId,
          qtyKg: order.qtyKg,
          packKg: order.packKg,
          thresholdEur: threshold,
          today: o.today,
        });
      routing = {
        mode: r.mode,
        label: LABELS.routing[r.mode],
        sub: LABELS.routingSub[r.mode],
        rule: r.rule,
        ruleLabel:
          r.mode === 'auto'
            ? T('msg.dossier.autoRule', { threshold: money(r.thresholdEur) })
            : T('msg.dossier.reviewRule', { reason: plain(r.reasons[0]) }),
        primaryRule: r.primaryRule || null,
        reasons: r.reasons.slice(),
        clientSaw: r.mode === 'auto' ? COPY.routing.auto : COPY.routing.review,
        thresholdEur: r.thresholdEur,
        amountEur: r.amountEur,
        status:
          r.mode === 'auto'
            ? 'done'
            : order.status === 'revue'
              ? 'pending'
              : 'done',
      };
    } else {
      routing = {
        mode: 'auto',
        label: LABELS.routing.sample,
        sub: LABELS.routingSub.sample,
        rule: 'echantillon-libre-service',
        ruleLabel: T('msg.dossier.sampleRule'),
        reasons: [T('msg.dossier.sampleReason')],
        clientSaw: COPY.routing.sample,
        thresholdEur: threshold,
        amountEur: 0,
        status: 'done',
      };
    }
    routing.preview = preview;

    // -- timeline (request then order events, oldest first)
    var timeline = [];
    (req.timeline || []).forEach(function (t) {
      timeline.push({
        at: t.at,
        label: t.label,
        detail: t.detail || '',
        actor: t.actor || 'client',
        scope: 'demande',
      });
    });
    if (order)
      (order.timeline || []).forEach(function (t) {
        timeline.push({
          at: t.at,
          label: t.label,
          detail: t.detail || '',
          actor: t.actor || 'nota',
          scope: 'commande',
        });
      });
    if (req.feedback && req.feedback.length && req.feedbackAt) {
      timeline.push({
        at: req.feedbackAt,
        label: T('msg.dossier.feedback'),
        detail: req.feedback.join(' · '),
        actor: 'client',
        scope: 'demande',
      });
    }
    timeline.sort(function (a, b) {
      return (a.at ? a.at.getTime() : 0) - (b.at ? b.at.getTime() : 0);
    });

    // -- suggested next action for the sales rep
    var next,
      actions = [];
    if (routing.mode === 'review' && routing.status === 'pending') {
      next = { id: 'valider', key: 'validate' };
      actions = [{ id: 'validate' }, { id: 'conditions' }, { id: 'call' }];
    } else if (routing.mode === 'expert') {
      next = { id: 'reprendre', key: 'expert' };
      actions = [{ id: 'call' }];
    } else if (potential.tier === 'strategique') {
      next = { id: 'appeler', key: order ? 'callOrder' : 'callRequest' };
      actions = [{ id: 'call' }];
    } else if (potential.tier === 'croissance') {
      next = { id: 'suivre', key: order ? 'followOrder' : 'followSample' };
    } else {
      next = { id: 'aucune', key: 'none' };
    }

    var smallOrder = order ? order.amountEur < threshold : true;
    var headline =
      potential.tier === 'strategique' &&
      smallOrder &&
      routing.mode !== 'review'
        ? fill(S('msg.dossier.smallHigh'), {
            rest: plain(potential.summary).replace(/^[^:]+: /, ''),
          })
        : plain(potential.summary);

    return {
      id: 'DOS-' + (req.id || 'X'),
      requestId: req.id || null,
      number: req.number || null,
      kind: kind,
      createdAt: req.createdAt || null,
      live: !!o.live,
      status: req.status || null,
      statusLabel: req.statusLabel || null,
      client: {
        company: company,
        contact: contact,
        registryLine: registryLine(company),
        history: clone(history),
        historyLine: historyLine(history, company),
      },
      verbatim: text,
      need: reorderRef
        ? T('msg.dossier.reorderNeed', {
            name: reorderRef.name,
            id: reorderRef.id,
          })
        : needLine(state.slots),
      brief: {
        criteria: criteria,
        understood: sum.understood,
        missing: sum.missing,
        missingDetail: sum.missingDetail,
        precision: sum.precision,
        status: sum.status,
      },
      deductions: sum.deductions,
      picks: rec.picks.map(function (p) {
        return {
          refId: p.ref.id,
          name: p.ref.name,
          tag: p.tag,
          score: p.score,
          reasons: p.reasons.slice(),
          reasonSources: clone(p.reasonSources),
          chosen: !!chosen && chosen.id === p.ref.id,
        };
      }),
      relaxed: rec.relaxed.slice(),
      chosenRef: chosen,
      volume: {
        known: vol.known,
        unitsPerYear: vol.unitsPerYear,
        unitLabel: vol.unitLabel,
        unitSize: vol.unitSize,
        unitGrams: vol.unitGrams,
        description: vol.description,
        kgPerYear: vol.known ? vol.estimate.kgPerYear : 0,
        eurPerYear: vol.known ? vol.estimate.eurPerYear : 0,
        eurPerUnit: vol.known ? vol.estimate.eurPerUnit : 0,
        dosagePct: vol.known
          ? vol.estimate.dosagePct
          : refForValue
            ? refForValue.dosagePct[refForValue.formats[0]]
            : 0,
        pricePerKg: refForValue ? refForValue.pricePerKg : 0,
        suggestedOrderKg: vol.known ? vol.estimate.suggestedOrderKg : 0,
        basis: vol.known
          ? vol.estimate.basis
          : refForValue
            ? T('msg.vol.basisRef', { id: refForValue.id })
            : T('msg.vol.basisAvg'),
        flag: vol.known ? null : COPY.volumeUnknown,
      },
      order: order
        ? {
            id: order.id,
            number: order.number,
            refId: order.refId,
            qtyKg: order.qtyKg,
            packKg: order.packKg,
            amountEur: order.amountEur,
            status: order.status,
            statusLabel: order.statusLabel,
            deliveryDate: order.deliveryDate || null,
            internalRef: order.internalRef || '',
          }
        : null,
      project: {
        stage: stage,
        stageLabel: stage ? LABELS.stage[stage] : null,
        horizon: project.horizon || null,
        horizonLabel: project.horizon ? LABELS.horizon[project.horizon] : null,
      },
      potential: potential,
      headline: ty(headline),
      routing: routing,
      emailBefore: emailBefore({
        text: text,
        contact: contact,
        company: company,
        reorder: reorderRef
          ? { ref: reorderRef, qtyKg: order ? order.qtyKg : null }
          : null,
      }),
      documents: documentsFor(chosen || refForValue),
      timeline: timeline,
      nextAction: {
        id: next.id,
        label: T('msg.dossier.next.' + next.key + '.label'),
        detail: T('msg.dossier.next.' + next.key + '.detail'),
      },
      actions: actions.map(function (a) {
        return { id: a.id, label: T('msg.dossier.action.' + a.id) };
      }),
      readOnlyLabel: actions.length ? null : T('msg.dossier.next.none.label'),
      assignee: (order && order.assignee) || req.assignee || null,
      taste: tInfo.label
        ? {
            mode: tInfo.mode,
            notes: tInfo.notes.slice(),
            label: tInfo.label,
            custom: tInfo.custom,
          }
        : null,
    };
  }

  /* ====================================================================== *
   * 14. Company search + helpers for the "Votre projet" panel
   * ====================================================================== */

  function searchCompanies(query) {
    var qn = fold(String(query == null ? '' : query)).trim();
    if (!qn) return [];
    var scored = [];
    COMPANIES.forEach(function (c, idx) {
      var name = fold(c.name);
      var rank =
        name.indexOf(qn) === 0
          ? 0
          : name.split(/[^a-z0-9]+/).some(function (w) {
                return w.indexOf(qn) === 0;
              })
            ? 1
            : name.indexOf(qn) !== -1
              ? 2
              : fold(c.city).indexOf(qn) === 0 ||
                  fold(c.activity).indexOf(qn) !== -1
                ? 3
                : -1;
      if (rank !== -1) scored.push({ c: c, rank: rank, idx: idx });
    });
    return scored
      .sort(function (a, b) {
        return a.rank - b.rank || a.idx - b.idx;
      })
      .slice(0, 6)
      .map(function (x) {
        return x.c;
      });
  }

  /** Pre-fills the project panel from what the text already says ("déduit de votre demande"). */
  function defaultProject(stateOrAnalysis) {
    var src = stateOrAnalysis || {};
    if (src.anchorProject) {
      // re-order from a past order: its project, as it was declared then
      var ap = src.anchorProject;
      return {
        stage: ap.stage || 'production',
        stageDeduced: true,
        unitsPerYear: ap.unitsPerYear || null,
        unitsDeduced: ap.unitsPerYear != null,
        unitId: ap.unitId || null,
        unitGrams: ap.unitGrams || null,
        horizon: ap.horizon || null,
        volumeUnknown: false,
        fromOrder: src.anchor ? src.anchor.number : null,
      };
    }
    var slots = src.slots || {};
    var hints = src.hints || {};
    var p = {
      stage: slots.stage || null,
      stageDeduced: !!slots.stage,
      unitsPerYear: hints.unitsPerYear || null,
      unitsDeduced: hints.unitsPerYear != null,
      unitId: hints.unitId || null,
      unitGrams: hints.unitGrams || null,
      horizon: null,
      volumeUnknown: false,
    };
    if (!p.unitId && slots.format) {
      p.unitId = UNIT_FORMATS[slots.format][0].id;
      p.unitGrams = p.unitGrams || UNIT_FORMATS[slots.format][0].grams;
    }
    return p;
  }

  /* ====================================================================== *
   * 14b. V3 — suggest(), answerCustom(), resolveHistory(), createStateFromOrder(), reps
   * ====================================================================== */

  var PRODUCT_ALIASES = {
    'boisson-proteinee':
      'protéinée|protéine|whey|shaker|gainer|isolat|boisson protéinée|nutrition sportive',
    'eau-aromatisee':
      'eau aromatisée|eau infusée|eau parfumée|eau fruitée|eau vitaminée|eau pétillante|eau gazeuse|eau détox|jus|jus de fruits|nectar',
    soda: 'limonade|cola|tonic|boisson gazeuse|soft drink|ginger beer',
    'boisson-energisante':
      'energy drink|energy|énergétique|pré-workout|preworkout',
    'produit-laitier':
      'yaourt|yaourt à boire|lait aromatisé|boisson lactée|milkshake|smoothie|kéfir|skyr|lait',
    'boisson-vegetale':
      'lait végétal|avoine|lait d’avoine|amande|soja|riz|boisson avoine',
    'the-infusion':
      'thé glacé|thé|ice tea|infusion|tisane|kombucha|maté|rooibos|thé froid',
  };
  var TARGET_ALIASES = {
    sportifs:
      'sport|sportif|sportive|fitness|musculation|running|athlètes|endurance|crossfit',
    famille: 'famille|enfants|kids|familial|junior|écoliers',
    'grand-public':
      'tout public|grande distribution|supermarché|gms|mdd|marque de distributeur|ados|jeunes|étudiants',
    premium:
      'haut de gamme|bien-être|luxe|épicerie fine|santé|healthy|wellness|végan|vegan|végans|végétalien',
  };
  /** Aliases that map to the closest option, with a one-line explanation (QA m16): juices → flavoured water, smoothie → dairy, vegan → premium. */
  var SUGGEST_NOTES = dict({
    jus: 'juice',
    'jus de fruits': 'juice',
    nectar: 'juice',
    juice: 'juice',
    saft: 'juice',
    nektar: 'juice',
    zumo: 'juice',
    jugo: 'juice',
    succo: 'juice',
    nettare: 'juice',
    smoothie: 'smoothie',
    frullato: 'smoothie',
    vegan: 'vegan',
    vegans: 'vegan',
    vegano: 'vegan',
    vegana: 'vegan',
    vegetalien: 'vegan',
  });
  function suggestCandidates(slot, s) {
    var ui = PACK_DATA[LANG] || {};
    if (slot === 'note' || slot === 'pairing') {
      var base =
        slot === 'pairing' && s && s.slots.taste && s.slots.taste.notes
          ? s.slots.taste.notes[0]
          : null;
      var curated = base
        ? (PAIRINGS[base] || []).map(function (p) {
            return p.value;
          })
        : [];
      return NOTES.filter(function (n) {
        return n.id !== base;
      }).map(function (n) {
        var c = curated.indexOf(n.id);
        var own0 =
          LANG !== 'fr' && ui.notes && ui.notes[n.id]
            ? ui.notes[n.id].split('|')
            : [];
        return {
          value: n.id,
          label: n.label,
          color: n.color,
          ink: n.ink,
          icon: n.icon,
          iconFallback: n.iconFallback,
          family: n.family,
          terms: [n.label].concat(
            own0,
            n.aliases.filter(function (a) {
              return !TYPO_ALIASES[fold(a)];
            }),
          ),
          rank: n.rank,
          boost: c === -1 ? 99 : c,
        };
      });
    }
    var vocab =
      slot === 'product' ? PRODUCTS : slot === 'target' ? TARGETS : [];
    var aliases = slot === 'product' ? PRODUCT_ALIASES : TARGET_ALIASES;
    var extra = (ui.suggest && ui.suggest[slot]) || {};
    var meta = slot === 'product' ? PRODUCT_META : TARGET_META;
    return vocab.map(function (v, i) {
      var terms = [LABELS[slot][v]].concat(
        extra[v] ? extra[v].split('|') : [],
        aliases[v].split('|'),
      );
      return {
        value: v,
        label: LABELS[slot][v],
        icon: meta[v].icon,
        need: meta[v].need,
        terms: terms,
        rank: i + 1,
        boost: 99,
      };
    });
  }
  /** Folded text and, for each folded character, the index of the original character (œ → oe keeps offsets right). */
  function foldMap(str) {
    var out = '',
      map = [];
    for (var i = 0; i < str.length; i++) {
      var f = foldChar(str[i]);
      for (var k = 0; k < f.length; k++) {
        out += f[k];
        map.push(i);
      }
    }
    map.push(str.length);
    return { text: out, map: map };
  }
  function matchTerm(qf, term) {
    var fm = foldMap(term),
      tf = fm.text;
    function range(a, b) {
      return [fm.map[a], fm.map[Math.min(b, tf.length)]];
    }
    if (tf.indexOf(qf) === 0) return { level: 0, range: range(0, qf.length) };
    for (var k = 1; k < tf.length; k++) {
      if (/[^a-z0-9]/.test(tf.charAt(k - 1)) && tf.indexOf(qf, k) === k)
        return { level: 1, range: range(k, k + qf.length) };
    }
    if (qf.length >= 3 && tf.indexOf(qf) > 0) {
      var at = tf.indexOf(qf);
      return { level: 2, range: range(at, at + qf.length) };
    }
    if (qf.length >= 4) {
      var starts = [0];
      for (var j = 1; j < tf.length; j++)
        if (/[^a-z0-9]/.test(tf.charAt(j - 1))) starts.push(j);
      for (var w = 0; w < starts.length; w++) {
        var seg = tf.slice(starts[w], starts[w] + qf.length);
        if (seg.length >= qf.length - 1 && editDistance(qf, seg) <= 1)
          return { level: 3, range: range(starts[w], starts[w] + seg.length) };
      }
    }
    return null;
  }

  /**
   * suggest(slot, query, state?) → up to 6 suggestions for the « Autre… » field, from the first letter.
   * Ranking: prefix > word start > substring > light typo; labels before aliases; curated pairings first; popularity.
   * `match` = [start, end] to bold in `label` ([0, 0] when the hit is an alias, named in `alias`).
   */
  function suggest(slot, query, state) {
    var qf = fold(String(query == null ? '' : query))
      .replace(/\s+/g, ' ')
      .replace(/^\s+/, '');
    if (
      !qf.trim() ||
      ['note', 'pairing', 'product', 'target'].indexOf(slot) === -1
    )
      return [];
    var s = state ? normaliseState(state) : null;
    var hits = [];
    suggestCandidates(slot, s).forEach(function (c) {
      var label = matchTerm(qf, c.terms[0]),
        alias = null;
      c.terms.slice(1).forEach(function (term) {
        var m = matchTerm(qf, term);
        if (m && (!alias || m.level < alias.level))
          alias = { level: m.level, term: term };
      });
      if (!label && !alias) return;
      var level = Math.min(label ? label.level : 9, alias ? alias.level : 9);
      var showLabel = label && label.level <= Math.max(1, level); // bold the label whenever it starts a word
      hits.push({
        c: c,
        best: {
          key: level * 2 + (showLabel ? 0 : 1),
          level: level,
          range: showLabel ? label.range : [0, 0],
          alias: showLabel ? null : alias.term,
        },
      });
    });
    hits.sort(function (a, b) {
      return (
        a.best.key - b.best.key ||
        a.c.boost - b.c.boost ||
        a.c.rank - b.c.rank ||
        (a.c.label < b.c.label ? -1 : 1)
      );
    });
    return hits.slice(0, 6).map(function (h) {
      var o = {
        value: h.c.value,
        label: h.c.label,
        match: h.best.range,
        level: h.best.level,
      };
      ['color', 'ink', 'icon', 'iconFallback', 'family', 'need'].forEach(
        function (k) {
          if (h.c[k] != null) o[k] = h.c[k];
        },
      );
      if (h.best.alias) {
        o.alias = ty(h.best.alias);
        var sn = SUGGEST_NOTES[fold(h.best.alias)];
        if (sn) o.note = T('msg.suggest.' + sn);
      }
      if (slot === 'pairing' && h.c.boost !== 99 && s) {
        var p = PAIRINGS[s.slots.taste.notes[0]][h.c.boost];
        o.kind = p.kind;
        o.kindLabel = p.kindLabel;
        o.why = p.why;
      }
      return o;
    });
  }

  /** Value meant by a typed answer, when the match is unambiguous; null otherwise. */
  function confidentValue(slot, text, s) {
    var qf = fold(text).replace(/\s+/g, ' ').trim();
    var cands = suggestCandidates(slot, s);
    for (var i = 0; i < cands.length; i++) {
      if (
        cands[i].terms.some(function (t) {
          return fold(t).replace(/\s+/g, ' ').trim() === qf;
        })
      )
        return cands[i].value;
    }
    var sug = suggest(slot, text, s);
    if (
      sug.length &&
      qf.length >= 3 &&
      sug[0].level === 0 &&
      (sug.length === 1 || sug[1].level > 0)
    )
      return sug[0].value;
    if (sug.length && qf.length >= 5 && sug[0].level === 3 && sug.length === 1)
      return sug[0].value;
    var a = analyze(text);
    if (slot === 'note' || slot === 'pairing')
      return a.slots.taste && a.slots.taste.notes.length === 1
        ? a.slots.taste.notes[0]
        : null;
    if (slot === 'product') return a.slots.product || null;
    if (slot === 'target') return a.slots.target || null;
    return null;
  }

  /**
   * answerCustom(state, slot, text) → new state. Slots: note, pairing, product, target.
   * A confident match is answered as if the option had been clicked; otherwise the text is kept in `state.custom[slot]`
   * (the question counts as answered, chips read « Personnalisé : … », the recommendation says an expert will confirm).
   */
  function answerCustom(state, slot, text) {
    var s = normaliseState(state);
    var t = String(text == null ? '' : text)
      .replace(/\s+/g, ' ')
      .trim();
    if (!t || CUSTOM_SLOTS.indexOf(slot) === -1) return finish(copyState(s));
    if (
      slot === 'pairing' &&
      !(s.slots.taste && s.slots.taste.notes && s.slots.taste.notes.length)
    )
      return finish(copyState(s));
    var value = confidentValue(slot, t, s);
    if (
      value &&
      slot === 'target' &&
      /(^|[^a-z])(vegan|vegans|vegano|vegana|vegetalien)/.test(fold(t))
    ) {
      // « végans »: premium + the vegan claim
      var sv = copyState(s);
      sv.base.claims = uniq((sv.base.claims || []).concat(['vegan']));
      s = finish(sv);
    }
    if (value && !(slot === 'pairing' && value === s.slots.taste.notes[0]))
      return answer(s, slot, value);
    var next = copyState(s);
    next.custom[slot] =
      t.length > 60 ? t.slice(0, 60).replace(/\s+\S*$/, '') + '…' : t;
    delete next.answers[slot];
    next.skipped = next.skipped.filter(function (x) {
      return x !== slot;
    });
    if (slot === 'note') {
      delete next.answers.pairing;
      delete next.custom.pairing;
    }
    return finish(next);
  }

  /** resolveHistory(textOrAnalysis, orders, today) → the `history` object of analyze(text, {orders, today}). */
  function resolveHistory(input, orders, now) {
    var text =
      typeof input === 'string'
        ? input
        : input && typeof input.text === 'string'
          ? input.text
          : '';
    return analyze(text, {
      orders: Array.isArray(orders) ? orders : [],
      today: now || null,
    }).history;
  }

  /** Notes a reference stands for in a conversation: its name's notes (accord) or its first note. */
  function tasteOfRef(ref) {
    var inName = noteIdsOf({ name: ref.name, notes: [] }).filter(function (id) {
      return id !== 'fruits-rouges-melange' || /^fruits rouges/i.test(ref.name);
    });
    if (inName.length >= 2 && inName[0] !== 'fruits-rouges-melange')
      return { mode: 'accord', notes: inName.slice(0, 2) };
    return { mode: 'unique', notes: [inName[0] || ref.noteIds[0]] };
  }

  /**
   * createStateFromOrder(order, modifiers?, analysis?) → state pre-filled from a past order (taste, product, format,
   * natural, target), with `state.anchor` (the order) and `state.modifiers`. What the new text says explicitly wins.
   */
  function createStateFromOrder(order, modifiers, analysis) {
    var a =
      typeof analysis === 'string'
        ? analyze(analysis)
        : analysis && analysis.slots
          ? analysis
          : null;
    var ref = orderRef(order);
    if (!ref) return createState(a);
    var st = createState(a);
    var base = st.base,
      kinds = st.kinds,
      sources = st.sources,
      usage = (order && order.usage) || {};
    var said = (a && a.slots) || {};
    var textNotes = (said.taste && said.taste.notes) || [];
    var refTaste = tasteOfRef(ref);
    if (
      !textNotes.length ||
      textNotes.every(function (n) {
        return ref.noteIds.indexOf(n) !== -1;
      })
    ) {
      base.taste = refTaste;
      base.family = ref.family;
      delete base.familyChoices;
      delete base.familyGroup;
      kinds.taste = 'history';
      kinds.family = 'history';
      sources.taste = [];
      sources.family = [];
      delete sources.familyGeneric;
    }
    function fill(slot, value) {
      if (value == null || said[slot]) return;
      base[slot] = value;
      kinds[slot] = 'history';
      delete sources[slot];
    }
    fill('product', usage.product || ref.usages[0]);
    if (base.product) delete base.productGroup;
    fill('format', usage.format || ref.formats[0]);
    fill('natural', usage.natural || (ref.natural ? 'exige' : 'indifferent'));
    fill('target', usage.target || ref.targets[0]);
    var mods = Array.isArray(modifiers)
      ? modifiers
      : (a && a.history ? a.history.modifiers : []) || [];
    if (
      mods.some(function (m) {
        return m.attr === 'naturel' && m.dir > 0;
      })
    ) {
      base.natural = 'exige';
      kinds.natural = 'history';
    }
    st.modifiers = clone(mods);
    var now = today(),
      d = orderDate(order);
    st.anchor = {
      orderId: order.id,
      number: order.number != null ? order.number : null,
      refId: ref.id,
      qtyKg: order.qtyKg != null ? order.qtyKg : null,
      packKg: order.packKg != null ? order.packKg : null,
      createdAt: d,
      label: orderLabel(order),
      agoLabel: d ? agoLabel(d, now) : '',
      dateLabel: d ? dateLabel(d, now) : '',
    };
    st.anchorProject = order.project ? clone(order.project) : null;
    return finish(st);
  }

  /* ---- sales reps (fictional) ---- */
  var SRC_REPS = {},
    SRC_REP_REGIONS = {};
  var REPS = [
    {
      id: 'camille-roux',
      name: 'Camille Roux',
      initials: 'CR',
      role: 'Commerciale grands comptes',
      region: 'Sud-Est',
      kind: 'commercial',
      gender: 'f',
      color: '#4C5300',
    },
    {
      id: 'thomas-nguyen',
      name: 'Thomas Nguyen',
      initials: 'TN',
      role: 'Commercial grands comptes',
      region: 'Nord',
      kind: 'commercial',
      gender: 'm',
      color: '#2F5D7C',
    },
    {
      id: 'lea-bernard',
      name: 'Léa Bernard',
      initials: 'LB',
      role: 'Experte application boissons',
      region: 'France',
      kind: 'expert',
      gender: 'f',
      color: '#6E4A86',
    },
  ].map(function (r) {
    SRC_REPS[r.id] = r.role;
    SRC_REP_REGIONS[r.id] = r.region;
    var o = {};
    Object.keys(r).forEach(function (k) {
      if (k === 'role')
        getters(o, {
          role: function () {
            return T('reps.' + r.id);
          },
        });
      else if (k === 'region')
        getters(o, {
          region: function () {
            return T('repRegions.' + r.id);
          },
        });
      else o[k] = r[k];
    });
    o.ink = contrastInk(r.color);
    return o;
  });
  var REP_BY_ID = dict();
  REPS.forEach(function (r) {
    REP_BY_ID[r.id] = r;
  });
  var NORTH = dict({
    lille: 1,
    strasbourg: 1,
    paris: 1,
    rennes: 1,
    nantes: 1,
    caen: 1,
    reims: 1,
    dijon: 1,
    rouen: 1,
    amiens: 1,
    metz: 1,
    nancy: 1,
    orleans: 1,
    tours: 1,
  });
  /** Deterministic owner: expert requests → the application expert; orders → the commercial of the client's region (Nord / Sud). */
  function assignRep(input) {
    var o = input || {};
    if (o.kind === 'expert') return REP_BY_ID['lea-bernard'];
    var city = fold(
      String((o.company && o.company.city) || o.city || ''),
    ).split(/[^a-z]/)[0];
    return NORTH[city] ? REP_BY_ID['thomas-nguyen'] : REP_BY_ID['camille-roux'];
  }
  function repById(id) {
    return (typeof id === 'string' && REP_BY_ID[id]) || null;
  }
  /** « Votre commerciale : Camille Roux », « Votre experte : Léa Bernard ». */
  function assigneeLabel(rep) {
    if (!rep) return null;
    return T(
      'msg.assignee.' +
        (rep.kind === 'expert' ? 'expert' : 'commercial') +
        (rep.gender === 'f' ? 'F' : 'M'),
      { name: rep.name },
    );
  }

  /* ====================================================================== *
   * 16. V4 — translation tables and setLang (en/de/es/it tables: section 17, at the end of the file)
   * ====================================================================== */

  var TRENDS_FR = {},
    TRENDS_EN,
    TRENDS_DE,
    TRENDS_ES,
    TRENDS_IT;

  /** French sentence templates ({var} placeholders). Every engine sentence comes from here (or its en/de/es/it twin). */
  var MSG_FR = {
    mention: { natural: 'Arôme naturel', plain: 'Arôme' },
    formatShort: { poudre: 'Poudre', 'pret-a-boire': 'Prêt à boire' },
    refSource: 'Catalogue synthétique de démonstration, fiche {id}',
    headcount: { one: '{n} salarié', other: '{n} salariés' },
    registry: {
      none: 'Registre des entreprises (simulé) : entreprise non trouvée',
      line: 'Registre des entreprises (simulé) : {activity} · {headcount} · {city}',
    },
    word: { or: 'ou', and: 'et', fruity: 'fruité' },
    termNote: {
      parfum:
        "« Parfum » se dit « arôme » dans l'alimentaire : c'est bien ce que je cherche pour vous.",
      gout: "Ce qui donne son goût à votre produit, c'est un arôme alimentaire : c'est ce que je cherche.",
      truc: 'Je comprends : vous cherchez un arôme alimentaire.',
      ados: 'Je rattache les adolescents et les jeunes à la cible « Grand public ».',
    },
    understood: {
      choices: '{list} (à préciser)',
      without: 'Sans {family}',
      profile: 'Profil {profile}',
      accord: 'Accord {taste}',
      custom: 'Personnalisé : {text}',
      boisson: 'Boisson',
    },
    volume: {
      perPeriod: '{stated} {unit} par {period}, soit {units} par an',
      perYear: '{units} {unit} par an',
      plain: '{units} {unit}',
    },
    period: {
      mois: 'mois',
      semaine: 'semaine',
      jour: 'jour',
      trimestre: 'trimestre',
    },
    mentionOf: 'arôme naturel {x}',
    poss: { f: 'votre', m: 'votre', reference: 'référence' },
    suggest: {
      juice: 'Jus et nectars : mêmes arômes que les eaux aromatisées',
      smoothie: 'Smoothie : rattaché aux boissons lactées',
      vegan: 'Vegan : critère de recette, cible Premium & bien-être',
    },
    eyebrow: 'ENCORE {n} QUESTIONS',
    possNear: { f: 'votre', m: 'votre' },
    assignee: {
      commercialF: 'Votre commerciale : {name}',
      commercialM: 'Votre commercial : {name}',
      expertF: 'Votre experte : {name}',
      expertM: 'Votre expert : {name}',
    },
    dossier: {
      fromAnswer: 'réponse du client',
      fromText: 'compris dans le texte',
      previewAuto:
        'Si le client commande la quantité conseillée ({qty} kg, {amount} HT) : confirmation automatique.',
      previewReview:
        'Si le client commande la quantité conseillée ({qty} kg, {amount} HT) : revue commerciale.',
      expertRule:
        'Le client a demandé à parler à un expert : la demande arrive avec sa synthèse.',
      expertReason:
        'Demande reprise par un expert, sans rien redemander au client.',
      autoRule:
        'Montant sous le seuil de {threshold} HT et conditionnement standard : confirmation sans intervention.',
      reviewRule: 'Règle déclenchée : {reason}',
      sampleRule:
        'Les échantillons sont toujours en libre-service : aucune validation.',
      sampleReason:
        "Demande d'échantillon : traitée sans intervention commerciale.",
      feedback: "Avis du client sur l'échantillon",
      smallHigh: 'Petite demande, potentiel élevé : {rest}',
      reorderNeed: 'Nouvelle commande · {name} · {id}',
      historyNew: 'Nouveau client : aucune commande passée',
      samplesOne: '{n} échantillon demandé',
      samplesMany: '{n} échantillons demandés',
      lastOrder: 'dernière commande : {label}',
      since: 'entreprise créée en {year}',
      next: {
        validate: {
          label: 'Valider la commande ou proposer des conditions de volume',
          detail:
            'Réponse promise au client sous 24 h ouvrées. Le dossier est complet : rien à redemander.',
        },
        expert: {
          label: 'Reprendre la demande avec la synthèse',
          detail:
            'Critères, déductions et points ouverts sont déjà réunis : le client ne répète rien.',
        },
        callOrder: {
          label: 'Appeler le client : commande confirmée, fort potentiel',
          detail:
            'Aucune validation requise, mais le projet mérite un suivi commercial dès maintenant.',
        },
        callRequest: {
          label: 'Appeler le client : petite demande, fort potentiel',
          detail:
            'Aucune validation requise, mais le projet mérite un suivi commercial dès maintenant.',
        },
        followOrder: {
          label: 'Prendre contact après la première livraison',
          detail:
            'Commande confirmée sans intervention. Le projet peut grandir : un point de suivi est conseillé.',
        },
        followSample: {
          label: "Suivre le projet après réception de l'échantillon",
          detail:
            'Aucune validation requise. Relance conseillée quand le client aura donné son avis.',
        },
        none: {
          label: 'Aucune action requise',
          detail: 'Demande traitée sans intervention.',
        },
      },
      action: {
        validate: 'Valider au tarif catalogue',
        conditions: 'Proposer des conditions de volume',
        call: 'Planifier un appel',
      },
    },
    email: {
      hello: 'Bonjour,',
      thanks: "Merci d'avance,",
      subject: "Demande d'information sur vos arômes",
      ask: 'Pouvez-vous me dire ce que vous proposez, et à quel prix ?',
      empty: 'Je cherche un arôme pour un de mes produits.',
      lookingFor: 'Je cherche {x}.',
      lookingForThis: 'Je cherche ceci : {x}.',
      reorderSubject: 'Nouvelle commande {name}',
      reorder: 'Je souhaite commander à nouveau {name} ({id}).',
      reorderQty: 'Je souhaite commander à nouveau {qty} kg de {name} ({id}).',
      confirm: 'Pouvez-vous me confirmer le prix et la date de livraison ?',
      reorderMissing:
        "Prix et date de livraison, confirmés par retour d'e-mail",
      estimate: 'estimation',
      reorderBasis: 'Hypothèse : un échange pour confirmer le prix et la date.',
      reorderTrips: '≈ 1 aller-retour pour confirmer prix et date',
      basis: "Hypothèse : environ deux points clarifiés par échange d'e-mails.",
      tripsNone: "Besoin déjà clair : pas d'aller-retour nécessaire",
      tripsOne: "≈ {n} aller-retour avant d'avoir un besoin clair",
      tripsMany: "≈ {n} allers-retours avant d'avoir un besoin clair",
    },
    need: {
      accord: 'Accord {taste}',
      accordNat: 'Accord {taste}, arôme naturel',
      note: 'Arôme {taste}',
      noteNat: 'Arôme {taste} naturel',
      fruity: 'Arôme fruité, famille à préciser',
      fruityNat: 'Arôme fruité naturel, famille à préciser',
      none: 'Arôme, goût à préciser',
      noneNat: 'Arôme naturel, goût à préciser',
      drink: 'boisson, type à préciser',
      target: 'cible {target}',
    },
    doc: {
      sheet: 'Fiche technique',
      allergens: 'Déclaration allergènes',
      contains: 'Contient : {list}',
      certificates: 'Certificats',
      noCertificate: 'Aucun certificat sur cette fiche',
      mention: "Mention d'étiquette",
    },
    allergen: {
      lait: 'lait',
      'fruits-a-coque': 'fruits à coque',
      gluten: 'gluten',
    },
    route: {
      referenceUnknown:
        'Référence absente du catalogue : vérification par un commercial.',
      quantityInvalid: 'Quantité à préciser avant toute confirmation.',
      amountThreshold:
        'Montant de {amount} HT : atteint le seuil de revue commerciale ({threshold} HT).',
      packOffSize:
        'Conditionnement de {pack} kg hors fiche : {id} est livrée en {packs}.',
      packOff: 'Conditionnement hors fiche : {id} est livrée en {packs}.',
      notMultiple:
        "Quantité de {qty} kg : ce n'est pas un multiple du conditionnement de {pack} kg.",
      underMoq:
        'Quantité inférieure au minimum de commande de la fiche ({moq} kg).',
      autoAmount:
        'Montant de {amount} HT, sous le seuil de revue commerciale ({threshold} HT).',
      autoPack: 'Conditionnement standard de la fiche {id} ({pack} kg).',
    },
    vol: {
      basisRef: 'fiche {id}',
      basisAvg: 'moyenne catalogue',
      basisDetail: 'Dosage {dosage} et tarif {price} de la fiche {id}',
      noFormat: 'Format du produit à préciser pour convertir en kg',
      averageMany: 'Moyenne de {n} fiches compatibles ({format})',
      averageOne: 'Moyenne de {n} fiche compatible ({format})',
      desc: '{units} {unit} de {size}',
      descNoSize: '{units} {unit}',
    },
    pot: {
      label: {
        value: 'Volume annuel estimé',
        stage: 'Stade du projet',
        company: "Taille de l'entreprise",
        horizon: 'Horizon de lancement',
        category: 'Catégorie porteuse',
        history: 'Historique de commandes',
      },
      valueDetail:
        "≈ {eur} par an au tarif catalogue : {description}{assumed}, soit {kg} kg d'arôme ({basis})",
      assumed: ' (format supposé)',
      valuePhrase: 'environ {eur} par an au tarif catalogue',
      valueUnknown: 'Volume à préciser : non compté pour le moment',
      stageUnknown: 'Stade non précisé',
      stagePhrase: {
        launchIn: 'lancement prévu dans {horizon}',
        launch: 'lancement en cours',
        production: 'produit déjà en production',
        test: 'projet en phase de test',
      },
      companyNone: 'Entreprise non trouvée au registre (simulé)',
      companyDetail: "{headcount} d'après le registre des entreprises (simulé)",
      companyPhrase: 'entreprise de {headcount}',
      horizonProduction: 'Déjà en production : besoin immédiat',
      horizonDetail: 'Lancement prévu dans {horizon}',
      horizonPhrase: 'échéance dans {horizon}',
      horizonNone: 'Date de lancement non précisée',
      categoryTop:
        'Fiche {id} : la référence la plus réachetée du catalogue (sur {n})',
      categoryRank:
        'Fiche {id} : {rank} référence la plus réachetée du catalogue (sur {n})',
      categoryPhraseTop: 'référence parmi les plus réachetées du catalogue',
      categoryPhrase: 'référence régulièrement réachetée du catalogue',
      categoryNone: 'Référence non identifiée',
      historyNone: 'Aucune commande passée : nouveau client',
      historyOne: '1 commande passée',
      historyMany: '{n} commandes passées',
      historyPhrase: 'client déjà actif',
      brakeTest: 'projet encore en phase de test',
      brakeVolume: 'volume à préciser',
      brakeModest: 'volume annuel encore modeste',
      head: {
        strategique: 'Potentiel stratégique',
        croissance: 'Potentiel de croissance',
        decouverte: 'Potentiel à découvrir',
      },
      sentence: '{head} ({score}/100) : {body}.',
      but: ', mais {brakes}',
      fewSignals: 'peu de signaux pour le moment',
    },
    reason: {
      family: 'Profil {family}',
      format: {
        poudre: 'Adapté aux produits en poudre',
        'pret-a-boire': 'Adapté aux boissons prêtes à boire',
      },
      natural: 'Arôme naturel',
      usage: 'Conçu pour : {product}',
      masksProtein: 'Couvre la note des protéines',
      profile: 'Profil {list}',
      target: 'Convient à votre cible : {target}',
      noAllergen: 'Aucun allergène déclaré',
      claim: 'Mention de la fiche : {claim}',
      note: 'Saveur {note}',
    },
    anchor: {
      yours: 'Votre référence, commandée {ago} (n° {number})',
      delta: '{delta} que {poss} {name} ({to}/5 au lieu de {from}/5)',
      near: 'Proche de {possNear} {name} : {delta} ({to}/5 au lieu de {from}/5)',
      noShift:
        "Aucune fiche proche ne va dans ce sens : je vous propose votre référence, et un expert peut l'ajuster.",
    },
    rec: {
      customNone:
        'Saveur personnalisée {q} : un expert confirmera la formule la plus proche.',
      unknown:
        'Ni le goût ni le type de produit ne sont connus : la demande part vers un expert plutôt que vers une proposition au hasard.',
      none: "Aucune fiche du catalogue ne réunit ce goût, ce format et l'exigence de naturel : un expert reprend la demande.",
      accordNote:
        'Accord à affiner avec un expert : aucune fiche ne réunit encore {a} et {b} dans ce format.',
      customNote:
        'Saveur personnalisée {q} : je vous propose le plus proche du catalogue, un expert confirmera.',
      relaxedProduct: 'le type de produit',
      relaxedClaims: 'une mention demandée',
      relaxedNote:
        "Pour vous proposer deux références, j'ai assoupli : {list}.",
    },
    hist: {
      comme: 'Référence à une commande passée',
      habitual: 'Votre référence habituelle',
      same: 'À l’identique',
      last: 'Votre dernière commande',
      inProgress: 'Votre commande en cours',
      order: 'Une de vos commandes',
      ago: 'Il y a {x}',
      lastMonth: 'Le mois dernier',
      lastWeek: 'La semaine dernière',
      inMonth: 'En {month}',
      fromMonth: 'De {month}',
      noMatchCue:
        "Aucune commande {cue} dans votre historique : je pars d'une nouvelle demande.",
    },
    order: {
      label: 'Commande n° {number} · {name}',
      labelNoRef: 'Commande n° {number}',
    },
    mod: { more: 'Plus {adj}', less: 'Moins {adj}' },
    modAdj: {
      sucre: { m: 'sucré', f: 'sucrée', p: 'sucrées' },
      fruite: { m: 'fruité', f: 'fruitée', p: 'fruitées' },
      intensite: { m: 'intense', f: 'intense', p: 'intenses' },
      acidite: { m: 'acidulé', f: 'acidulée', p: 'acidulées' },
      fraicheur: { m: 'frais', f: 'fraîche', p: 'fraîches' },
      gourmand: { m: 'gourmand', f: 'gourmande', p: 'gourmandes' },
      naturel: { m: 'naturel', f: 'naturelle', p: 'naturelles' },
    },
    taste: {
      withCustom: '{note} et {custom}',
      accordSaid: 'Vous citez deux notes. ',
      accordPlain: 'Deux notes qui se complètent. ',
      accord: {
        label: 'Accord {taste}',
        because:
          "Je cherche d'abord les fiches qui réunissent {a} et {b} ; à défaut, la meilleure fiche {base}, à affiner avec un expert.",
      },
      accordCustom: {
        label: 'Accord {note} et {custom}',
        because:
          "{q} n'est pas une note du catalogue : je pars des fiches {note} et un expert confirmera l'accord.",
      },
      accordOpen: {
        label: 'Accord autour de {phrase}',
        because:
          "Vous souhaitez un accord : je vous proposerai les notes qui s'accordent avec {phrase} en boisson.",
      },
      blend: {
        label: 'Saveur retenue : mélange fruits rouges',
        because:
          'Un mélange de fruits rouges : je cherche les fiches qui assemblent plusieurs fruits rouges.',
      },
      unique: {
        label: 'Saveur retenue : {note}',
        because:
          "Vous avez choisi {phrase} : je cherche d'abord les fiches où elle domine.",
      },
      uniqueSaid: {
        label: 'Saveur retenue : {note}',
        because:
          "Vous dites {w} : je cherche d'abord les fiches où {phrase} domine.",
      },
      custom: {
        label: 'Saveur personnalisée : {custom}',
        because:
          "{q} n'est pas une note du catalogue : un expert confirmera la formule la plus proche.",
      },
      customFamily: {
        label: 'Saveur personnalisée : {custom}',
        because:
          "{q} n'est pas une note du catalogue : je cherche dans la famille la plus proche ({family}), et un expert confirmera.",
      },
      anchor: {
        label: "D'après votre commande du {date}",
        because:
          'Vous partez de votre commande n° {number} ({name}, {qty} kg) : je reprends son goût, son format et son usage, sans vous reposer les questions.',
      },
      anchorNoQty: {
        label: "D'après votre commande du {date}",
        because:
          'Vous partez de votre commande n° {number} ({name}) : je reprends son goût, son format et son usage, sans vous reposer les questions.',
      },
      modifier: {
        label: '{delta} que {poss} {name}',
        because:
          'Vous demandez {w} : je cherche, parmi les références proches de la vôtre, celles qui sont {deltaFp}.',
      },
      modifierStrong: {
        label: '{delta} que {poss} {name}',
        because:
          'Vous demandez {w} : je cherche, parmi les références proches de la vôtre, celles qui sont nettement {deltaFp}.',
      },
    },
    deduce: {
      youSay: 'Vous dites {w}. ',
      termeArome: {
        label: 'Vous cherchez un arôme alimentaire',
        because:
          "Vous dites {w} : dans l'alimentaire, ce qui donne le goût s'appelle un arôme. C'est ce que contient le catalogue.",
      },
      famillePrecisee: {
        label: 'Famille retenue : {family}',
        because:
          '{generic} est large ; {specific} précise la famille. Je cherche dans les {n} fiches {family} du catalogue.',
      },
      familleFruitee: {
        label: 'Goût fruité : quatre familles à départager',
        because:
          '{w} couvre les fruits rouges, les agrumes, les fruits tropicaux et les fruits du verger. Je vous demanderai laquelle vous préférez.',
      },
      familleAChoisir: {
        label: 'Plusieurs goûts cités : {list}',
        because:
          'Chaque référence du catalogue appartient à une seule famille de goût. Je vous demanderai laquelle doit dominer.',
      },
      familleEcartee: {
        label: 'Écarté : {list}',
        because: "Vous l'avez exclu : je retire ces fiches de la recherche.",
      },
      masquerProteines: {
        label: 'Masquer la note des protéines',
        because:
          "Les protéines laissent souvent un arrière-goût. Je privilégie les arômes dont la fiche indique qu'ils le couvrent.",
      },
      formatPoudre: {
        label: 'Arôme en poudre, à mélanger à sec',
        said: 'Vous parlez de {w} : votre produit est une poudre. ',
        plain: 'Votre produit est une poudre. ',
        because:
          "L'arôme doit l'être aussi, pour se mélanger à sec aux autres ingrédients.",
      },
      formatPab: {
        label: 'Arôme liquide, à dissoudre dans la boisson',
        said: 'Vous parlez de {w} : votre produit est déjà liquide. ',
        plain: 'Votre produit est déjà liquide. ',
        because: 'Il faut un arôme liquide, qui se dissout dans la boisson.',
      },
      bioNaturel: {
        label: 'Bio : arôme naturel obligatoire',
        because:
          'Vous parlez de {w} : un produit bio ne peut contenir que des arômes naturels. Je considère donc le naturel comme exigé.',
      },
      mentionNaturel: {
        label: 'Mention possible : « {mention} »',
        because:
          "Vous exigez du naturel : je ne retiens que les fiches d'arômes naturels. La mention exacte à écrire sur l'étiquette figure sur chaque fiche.",
      },
      mentionNaturelGeneric: {
        label: 'Étiquette : mention « arôme naturel » possible',
      },
      naturelLibre: {
        label: 'Tout le catalogue reste ouvert',
        because:
          "Vous n'exigez pas le naturel : je compare les arômes naturels et les autres, le choix est plus large.",
      },
      cibleFamille: {
        label: 'Profil doux, sans allergènes',
        because:
          'Pour les familles et les enfants, je privilégie les goûts doux et les fiches sans allergène déclaré.',
      },
      cibleSportifs: {
        label: 'Profil frais ou intense',
        because:
          'Pour des sportifs, je privilégie les goûts nets, frais ou intenses, et les fiches prévues pour cette cible.',
      },
      cibleGrandPublic: {
        label: 'Profil rond, facile à aimer',
        said: '{w} : je rattache ce public au grand public. ',
        because:
          'Pour plaire au plus grand nombre, je privilégie les goûts ronds, gourmands ou frais.',
      },
      ciblePremium: {
        label: 'Profil subtil et authentique',
        because:
          'Pour un positionnement premium ou bien-être, je privilégie les goûts subtils, fidèles au fruit ou à la plante.',
      },
      profil: {
        label: 'Profil souhaité : {profile}',
        because:
          'Vous dites {w} : je favorise les fiches dont le profil est {profile}.',
      },
      critere: {
        label: 'Critère retenu : {claim}',
        because:
          'Vous indiquez {w} : je cherche les fiches dont les mentions le permettent.',
      },
      stadeLancement: {
        label: 'Nouveau lancement : échantillon avant toute commande',
        because:
          "Pour un nouveau produit, on valide d'abord le goût dans sa propre recette, sur un échantillon.",
      },
      stadeTest: {
        label: 'Phase de test : commencer par un échantillon',
        because:
          'Pour tester une idée, un échantillon suffit : aucun engagement de volume.',
      },
      stadeProduction: {
        label: 'Déjà en production : délai et conditionnements en priorité',
        because:
          'Quand on produit déjà, le délai de livraison et les conditionnements de la fiche comptent autant que le goût.',
      },
      volumeAnnonce: {
        label: 'Volume annoncé : {volume}',
        because:
          "Vous l'avez chiffré : je m'en sers pour estimer la quantité d'arôme et vous orienter, sans vous reposer la question.",
      },
      candidats: {
        label: '{n} références du catalogue à départager',
        because:
          'Sur les {total} fiches du catalogue, {n} correspondent à ce que vous avez dit. Vos réponses les départagent.',
      },
      candidatsOne: {
        label: '1 référence du catalogue correspond déjà',
        because:
          'Sur les {total} fiches du catalogue, une seule coche tous vos critères. Je chercherai aussi la plus proche pour vous laisser le choix.',
      },
      candidatsNone: {
        label: 'Aucune fiche ne coche tous vos critères',
        because:
          'Je chercherai les références les plus proches et je vous dirai quel critère a été assoupli.',
      },
    },
  };

  /** French table, built from the French source data above (single source of truth for French). */
  function buildFrenchTable() {
    var notes = {},
      pairs = {},
      glossary = {},
      feedback = {},
      units = {};
    NOTE_DATA.forEach(function (n) {
      notes[n.id] = { l: n.label, p: n.phrase };
    });
    Object.keys(PAIRING_DATA).forEach(function (b) {
      pairs[b] = {};
      PAIRING_DATA[b].forEach(function (p) {
        pairs[b][p[0]] = p[2];
      });
    });
    SRC_GLOSSARY.forEach(function (g) {
      glossary[g.id] = { term: g.term, definition: g.definition };
    });
    SRC_FEEDBACK.forEach(function (f, i) {
      feedback[i] = f;
    });
    SRC_UNITS.forEach(function (u) {
      units[u.id] = u.label;
    });
    return {
      labels: SRC_LABELS,
      questions: SRC_QUESTIONS,
      noteTitles: SRC_NOTE_TITLES,
      copy: SRC_COPY,
      askBack: SRC_ASK_BACK,
      feedback: feedback,
      glossary: glossary,
      notes: notes,
      needs: SRC_NEEDS,
      pairs: pairs,
      refs: SRC_REFS,
      desc: SRC_DESC,
      mentions: SRC_MENTIONS,
      companies: SRC_COMPANIES,
      reps: SRC_REPS,
      repRegions: SRC_REP_REGIONS,
      units: units,
      unitNouns: SRC_UNIT_NOUNS,
      months: SRC_MONTHS,
      msg: MSG_FR,
      trends: TRENDS_FR,
    };
  }

  var VIEWS = {};
  /** Nested view of the flat table under `prefix` (same shape as the French source), typography applied, frozen. */
  function nestView(prefix, base) {
    var out = {};
    Object.keys(base).forEach(function (k) {
      if (k.indexOf(prefix + '.') !== 0) return;
      var path = k.slice(prefix.length + 1).split('.'),
        o = out;
      for (var i = 0; i < path.length - 1; i++)
        o = o[path[i]] = o[path[i]] || {};
      o[path[path.length - 1]] = ty(FLAT[k]);
    });
    return out;
  }
  function buildViews() {
    var v = VIEWS[LOCALE];
    if (!v) {
      var base = flattenTable(TR.fr, '');
      var fb = nestView('feedback', base),
        gl = nestView('glossary', base);
      v = VIEWS[LOCALE] = {
        LABELS: deepFreeze(nestView('labels', base)),
        QUESTIONS: deepFreeze(nestView('questions', base)),
        NOTE_TITLES: deepFreeze(nestView('noteTitles', base)),
        COPY: deepFreeze(nestView('copy', base)),
        ASK_BACK: deepFreeze(nestView('askBack', base)),
        FEEDBACK_TAGS: deepFreeze(
          SRC_FEEDBACK.map(function (f, i) {
            return fb[i];
          }),
        ),
        GLOSSARY: deepFreeze(
          SRC_GLOSSARY.map(function (g) {
            return {
              id: g.id,
              term: gl[g.id].term,
              definition: gl[g.id].definition,
            };
          }),
        ),
      };
    }
    LABELS = v.LABELS;
    QUESTIONS = v.QUESTIONS;
    NOTE_TITLES = v.NOTE_TITLES;
    COPY = v.COPY;
    ASK_BACK = v.ASK_BACK;
    FEEDBACK_TAGS = v.FEEDBACK_TAGS;
    GLOSSARY = v.GLOSSARY;
  }

  /**
   * setLang('en' | 'en-US' | 'de-CH' | …) → the active language ('en'). Switches every engine-produced string; data the user
   * entered is untouched. Called by NotaI18n listeners; listeners of NotaEngine.onLang (the store) run synchronously after.
   */
  function setLang(x) {
    var loc = normLocale(x);
    if (!loc || loc === LOCALE) return LANG;
    var prev = LANG,
      prevLocale = LOCALE;
    LOCALE = loc;
    LANG = loc.slice(0, 2);
    FLAT = resolvedTable(loc);
    buildViews();
    var evt = {
      lang: LANG,
      locale: LOCALE,
      prevLang: prev,
      prevLocale: prevLocale,
    };
    langListeners.slice().forEach(function (fn) {
      try {
        fn(evt);
      } catch {
        /* a failing listener must not block the others */
      }
    });
    return LANG;
  }
  /** Every key of a language table, and the French keys it lacks (tests: no missing translation). */
  /** Flat table of a language (tests, translation tooling). */
  function translationTable(lang) {
    return flattenTable(TR[lang] || {}, '');
  }
  function translationReport(lang) {
    var fr0 = flattenTable(TR.fr, ''),
      own0 = lang === 'fr' ? fr0 : flattenTable(TR[lang], '');
    var missing = Object.keys(fr0).filter(function (k) {
      return own0[k] == null;
    });
    return {
      lang: lang,
      keys: Object.keys(own0).length,
      frKeys: Object.keys(fr0).length,
      missing: missing,
    };
  }

  /* ====================================================================== *
   * 16b. V4 — trends (SPEC_V4 §2): 3 per country (11 countries; fr-CH and de-CH share CH) + 4 world items, fictional signals
   * ====================================================================== */
  var TREND_DATA = [
    {
      id: 'fr-verveine-citron',
      country: 'FR',
      noteIds: ['verveine', 'citron'],
      productHint: 'the-infusion',
      signal: { kind: 'launches', value: 24 },
    },
    {
      id: 'fr-framboise-rose',
      country: 'FR',
      noteIds: ['framboise', 'rose'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'menus', value: 17 },
    },
    {
      id: 'fr-caramel-beurre-sale',
      country: 'FR',
      noteIds: ['caramel'],
      productHint: 'boisson-proteinee',
      signal: { kind: 'searches', value: 2 },
    },
    {
      id: 'be-kriek',
      country: 'BE',
      noteIds: ['cerise'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 18 },
    },
    {
      id: 'be-praline',
      country: 'BE',
      noteIds: ['chocolat', 'noisette'],
      productHint: 'boisson-vegetale',
      signal: { kind: 'share', value: 31 },
    },
    {
      id: 'be-poire-cannelle',
      country: 'BE',
      noteIds: ['poire', 'cannelle'],
      productHint: 'produit-laitier',
      signal: { kind: 'menus', value: 12 },
    },
    {
      id: 'ch-sureau-citron',
      country: 'CH',
      noteIds: ['sureau', 'citron'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 21 },
    },
    {
      id: 'ch-herbes-alpes',
      country: 'CH',
      noteIds: ['menthe', 'verveine'],
      productHint: 'the-infusion',
      signal: { kind: 'searches', value: 2.4 },
    },
    {
      id: 'ch-pomme',
      country: 'CH',
      noteIds: ['pomme'],
      productHint: 'soda',
      signal: { kind: 'share', value: 27 },
    },
    {
      id: 'ca-bleuet',
      country: 'CA',
      noteIds: ['myrtille', 'citron'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'launches', value: 19 },
    },
    {
      id: 'ca-erable',
      country: 'CA',
      noteIds: ['caramel'],
      productHint: 'produit-laitier',
      signal: { kind: 'searches', value: 3 },
    },
    {
      id: 'ca-chai',
      country: 'CA',
      noteIds: ['cannelle', 'cardamome'],
      productHint: 'boisson-vegetale',
      signal: { kind: 'menus', value: 22 },
    },
    {
      id: 'gb-elderflower',
      country: 'GB',
      noteIds: ['sureau'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'launches', value: 31 },
    },
    {
      id: 'gb-rhubarb-ginger',
      country: 'GB',
      noteIds: ['rhubarbe', 'gingembre'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 27 },
    },
    {
      id: 'gb-strawberries-cream',
      country: 'GB',
      noteIds: ['fraise', 'vanille'],
      productHint: 'produit-laitier',
      signal: { kind: 'searches', value: 2 },
    },
    {
      id: 'us-cold-brew-vanilla',
      country: 'US',
      noteIds: ['cafe', 'vanille'],
      productHint: 'boisson-vegetale',
      signal: { kind: 'launches', value: 36 },
    },
    {
      id: 'us-fall-spice',
      country: 'US',
      noteIds: ['cannelle', 'cardamome'],
      productHint: 'produit-laitier',
      signal: { kind: 'searches', value: 3 },
    },
    {
      id: 'us-pineapple-chili',
      country: 'US',
      noteIds: ['ananas', 'piment-doux'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 29 },
    },
    {
      id: 'de-rhabarber',
      country: 'DE',
      noteIds: ['rhubarbe', 'fraise'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 22 },
    },
    {
      id: 'de-ingwer',
      country: 'DE',
      noteIds: ['gingembre', 'citron'],
      productHint: 'boisson-energisante',
      signal: { kind: 'searches', value: 2 },
    },
    {
      id: 'de-bratapfel',
      country: 'DE',
      noteIds: ['pomme', 'cannelle'],
      productHint: 'the-infusion',
      signal: { kind: 'menus', value: 15 },
    },
    {
      id: 'at-marille',
      country: 'AT',
      noteIds: ['abricot', 'vanille'],
      productHint: 'produit-laitier',
      signal: { kind: 'launches', value: 16 },
    },
    {
      id: 'at-ribisel',
      country: 'AT',
      noteIds: ['groseille', 'framboise'],
      productHint: 'soda',
      signal: { kind: 'share', value: 21 },
    },
    {
      id: 'at-melange',
      country: 'AT',
      noteIds: ['cafe', 'noisette'],
      productHint: 'produit-laitier',
      signal: { kind: 'menus', value: 19 },
    },
    {
      id: 'es-pomelo',
      country: 'ES',
      noteIds: ['pamplemousse'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'launches', value: 26 },
    },
    {
      id: 'es-melocoton-te',
      country: 'ES',
      noteIds: ['peche', 'the-vert'],
      productHint: 'the-infusion',
      signal: { kind: 'share', value: 34 },
    },
    {
      id: 'es-cafe-bombon',
      country: 'ES',
      noteIds: ['cafe', 'caramel'],
      productHint: 'produit-laitier',
      signal: { kind: 'menus', value: 14 },
    },
    {
      id: 'mx-mangonada',
      country: 'MX',
      noteIds: ['mangue', 'piment-doux'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 29 },
    },
    {
      id: 'mx-jamaica',
      country: 'MX',
      noteIds: ['hibiscus', 'citron-vert'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'searches', value: 2 },
    },
    {
      id: 'mx-horchata',
      country: 'MX',
      noteIds: ['cannelle', 'vanille'],
      productHint: 'boisson-vegetale',
      signal: { kind: 'menus', value: 24 },
    },
    {
      id: 'it-arancia-rossa',
      country: 'IT',
      noteIds: ['orange'],
      productHint: 'soda',
      signal: { kind: 'launches', value: 23 },
    },
    {
      id: 'it-espresso-tonic',
      country: 'IT',
      noteIds: ['cafe', 'citron'],
      productHint: 'soda',
      signal: { kind: 'menus', value: 21 },
    },
    {
      id: 'it-limone-basilico',
      country: 'IT',
      noteIds: ['citron', 'basilic'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'searches', value: 2 },
    },
    {
      id: 'w-yuzu',
      country: 'WORLD',
      noteIds: ['yuzu', 'the-vert'],
      productHint: 'the-infusion',
      signal: { kind: 'launches', value: 41 },
    },
    {
      id: 'w-rose-litchi',
      country: 'WORLD',
      noteIds: ['rose', 'litchi'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'searches', value: 2.6 },
    },
    {
      id: 'w-coco-ananas',
      country: 'WORLD',
      noteIds: ['coco', 'ananas'],
      productHint: 'eau-aromatisee',
      signal: { kind: 'launches', value: 28 },
    },
    {
      id: 'w-lime-mint',
      country: 'WORLD',
      noteIds: ['citron-vert', 'menthe'],
      productHint: 'soda',
      signal: { kind: 'share', value: 38 },
    },
  ];
  TRENDS_FR = {
    country: 'Tendances · {country}',
    world: 'Tendances · Monde',
    note: 'Sélection de démonstration · données fictives',
    signal: {
      launches: '+{v} % de lancements en 12 mois',
      searches: 'Recherches ×{v} en un an',
      menus: 'Présent sur {v} % des nouvelles cartes',
      share: '{v} % des nouveautés de la catégorie',
    },
    countries: {
      FR: 'France',
      BE: 'Belgique',
      CH: 'Suisse',
      CA: 'Canada',
      GB: 'Royaume-Uni',
      US: 'États-Unis',
      DE: 'Allemagne',
      AT: 'Autriche',
      ES: 'Espagne',
      MX: 'Mexique',
      IT: 'Italie',
    },
    items: {
      'fr-verveine-citron': {
        title: 'Verveine et citron, infusés à froid',
        blurb:
          "Les infusions froides peu sucrées s'installent au rayon frais, portées par les herbes françaises.",
        prefill:
          'Une infusion verveine et citron, peu sucrée, pour une gamme bien-être',
      },
      'fr-framboise-rose': {
        title: 'Framboise et rose, esprit pâtisserie',
        blurb:
          'Les accords des grands pâtissiers passent dans les eaux aromatisées haut de gamme.',
        prefill:
          'Une eau aromatisée framboise et rose, naturelle, haut de gamme',
      },
      'fr-caramel-beurre-sale': {
        title: 'Caramel au beurre salé',
        blurb:
          'La gourmandise bretonne gagne les boissons protéinées, sans alourdir la recette.',
        prefill:
          'Un caramel au beurre salé pour notre boisson protéinée en poudre',
      },
      'be-kriek': {
        title: 'Cerise acidulée, esprit kriek',
        blurb:
          'La griotte des brasseurs belges inspire des sodas sans alcool, vifs et peu sucrés.',
        prefill: 'Un soda à la cerise griotte, acidulé et peu sucré',
      },
      'be-praline': {
        title: 'Chocolat praliné',
        blurb:
          "Le praliné belge s'invite dans les boissons végétales, rond et gourmand.",
        prefill: 'Une boisson végétale chocolat noisette, gourmande',
      },
      'be-poire-cannelle': {
        title: 'Poire et cannelle, esprit spéculoos',
        blurb:
          "Les épices du spéculoos réchauffent la poire dans les boissons lactées d'hiver.",
        prefill: "Une boisson lactée poire et cannelle pour l'hiver",
      },
      'ch-sureau-citron': {
        title: 'Fleur de sureau et citron',
        blurb:
          'Le sirop de sureau des Alpes devient soda pétillant, floral et peu sucré.',
        prefill: 'Un soda fleur de sureau et citron, naturel',
      },
      'ch-herbes-alpes': {
        title: 'Herbes des Alpes',
        blurb:
          'Menthe et verveine cueillies en altitude signent des thés glacés nets et désaltérants.',
        prefill: 'Un thé glacé menthe et verveine aux herbes des Alpes',
      },
      'ch-pomme': {
        title: 'Pomme pétillante, esprit Süssmost',
        blurb:
          'Le jus de pomme suisse pétillant inspire des sodas fruités, moins sucrés.',
        prefill: 'Un soda à la pomme verte, pétillant et naturel',
      },
      'ca-bleuet': {
        title: 'Bleuet et citron',
        blurb:
          "Le petit fruit emblème du Québec s'associe au citron dans des eaux aromatisées.",
        prefill: 'Une eau aromatisée bleuet et citron, naturelle',
      },
      'ca-erable': {
        title: "Caramel à l'érable",
        blurb:
          "Les notes d'érable et de caramel blond réchauffent les laits frappés et les cafés glacés.",
        prefill: "Un caramel à l'érable pour un lait frappé",
      },
      'ca-chai': {
        title: 'Chaï épicé',
        blurb:
          "Cannelle, cardamome et gingembre : le chaï s'impose dans les boissons végétales.",
        prefill: 'Une boisson végétale chaï, cannelle et cardamome',
      },
      'gb-elderflower': {
        title: 'Sureau et concombre pétillants',
        blurb:
          'Le duo floral et vert des cordials britanniques passe aux eaux pétillantes.',
        prefill: 'Une eau pétillante à la fleur de sureau, naturelle',
      },
      'gb-rhubarb-ginger': {
        title: 'Rhubarbe et gingembre',
        blurb:
          'Un classique du jardin anglais, relevé de gingembre, pour des sodas artisanaux.',
        prefill: 'Un soda artisanal rhubarbe et gingembre',
      },
      'gb-strawberries-cream': {
        title: 'Fraise et crème, esprit Wimbledon',
        blurb:
          "Le dessert de l'été britannique inspire boissons lactées et milk-shakes.",
        prefill: "Un milkshake fraise et vanille pour l'été",
      },
      'us-cold-brew-vanilla': {
        title: 'Cold brew vanille',
        blurb:
          "Le café infusé à froid, adouci de vanille, s'impose en canette, souvent au lait d'avoine.",
        prefill: "Un café vanille au lait d'avoine, prêt à boire",
      },
      'us-fall-spice': {
        title: "Épices d'automne",
        blurb:
          "Cannelle et cardamome font de l'automne une saison à part pour les boissons lactées.",
        prefill: "Une boisson lactée cannelle et cardamome pour l'automne",
      },
      'us-pineapple-chili': {
        title: 'Ananas et piment',
        blurb:
          'Le duo sucré-piquant des mocktails américains arrive dans les sodas artisanaux.',
        prefill: 'Un soda artisanal ananas et piment doux',
      },
      'de-rhabarber': {
        title: 'Spritz à la rhubarbe',
        blurb:
          'La Rhabarberschorle inspire des boissons pétillantes et acidulées, avec une touche de fraise.',
        prefill: 'Un soda rhubarbe et fraise, pétillant et acidulé',
      },
      'de-ingwer': {
        title: 'Shot gingembre citron',
        blurb:
          "Le shot tonique s'installe au rayon frais et inspire des boissons énergisantes plus naturelles.",
        prefill: 'Une boisson énergisante gingembre et citron, naturelle',
      },
      'de-bratapfel': {
        title: 'Pomme au four et cannelle',
        blurb:
          "Le Bratapfel des marchés de Noël réchauffe thés et infusions d'hiver.",
        prefill: "Une infusion pomme et cannelle pour l'hiver",
      },
      'at-marille': {
        title: 'Abricot et vanille',
        blurb:
          "L'abricot de la Wachau, adouci de vanille, inspire les boissons lactées.",
        prefill: 'Une boisson lactée abricot et vanille',
      },
      'at-ribisel': {
        title: 'Groseille et framboise',
        blurb:
          'Le Ribiselsaft autrichien revient en version pétillante, acidulée et peu sucrée.',
        prefill: 'Un soda groseille et framboise, acidulé',
      },
      'at-melange': {
        title: 'Esprit café viennois',
        blurb:
          'La Melange viennoise inspire des boissons lactées au café et à la noisette.',
        prefill: 'Une boisson lactée café et noisette',
      },
      'es-pomelo': {
        title: 'Pamplemousse rose',
        blurb:
          "Les eaux pétillantes au pamplemousse rose s'imposent à l'heure de l'apéritif sans alcool.",
        prefill: 'Une eau pétillante au pamplemousse rose, sans sucre',
      },
      'es-melocoton-te': {
        title: 'Pêche et thé vert',
        blurb:
          'Le thé glacé, institution espagnole, se fait plus fin avec la pêche et le thé vert.',
        prefill: 'Un thé glacé pêche thé vert, peu sucré',
      },
      'es-cafe-bombon': {
        title: 'Esprit café bombón',
        blurb:
          "L'expresso au lait concentré de Valence inspire des boissons lactées café caramel.",
        prefill: 'Une boisson lactée café et caramel',
      },
      'mx-mangonada': {
        title: 'Mangue et piment, esprit mangonada',
        blurb:
          'Le duo sucré-épicé des rues de Mexico gagne les sodas, avec un trait de citron vert.',
        prefill: 'Un soda mangue et piment doux, au citron vert',
      },
      'mx-jamaica': {
        title: 'Agua de jamaica',
        blurb:
          "L'infusion d'hibiscus, boisson du quotidien au Mexique, gagne les eaux aromatisées peu sucrées.",
        prefill: 'Une eau aromatisée hibiscus et citron vert, peu sucrée',
      },
      'mx-horchata': {
        title: 'Horchata cannelle et vanille',
        blurb:
          'La boisson de riz à la cannelle devient une base végétale gourmande, prête à boire.',
        prefill:
          'Une boisson végétale au riz, cannelle et vanille, prête à boire',
      },
      'it-arancia-rossa': {
        title: 'Orange sanguine et bergamote',
        blurb:
          'Les agrumes de Sicile et de Calabre signent des sodas amers et élégants.',
        prefill: "Un soda à l'orange sanguine, légèrement amer",
      },
      'it-espresso-tonic': {
        title: 'Espresso tonic',
        blurb:
          "L'expresso allongé d'eau tonique et d'un zeste de citron devient la boisson de l'apéritif.",
        prefill: 'Un tonic au café et au citron',
      },
      'it-limone-basilico': {
        title: 'Citron et basilic',
        blurb:
          'Le duo de la côte amalfitaine passe aux eaux aromatisées, herbacé et désaltérant.',
        prefill: 'Une eau aromatisée citron et basilic, naturelle',
      },
      'w-yuzu': {
        title: 'Yuzu et thé vert, inspiration japonaise',
        blurb:
          "L'agrume japonais, zesté et floral, devient la signature des thés glacés haut de gamme.",
        prefill: 'Un thé glacé yuzu thé vert, haut de gamme',
      },
      'w-rose-litchi': {
        title: 'Rose et litchi',
        blurb:
          'Les notes florales gagnent les boissons sans alcool, portées par le duo rose-litchi.',
        prefill: 'Une eau pétillante rose et litchi, délicate',
      },
      'w-coco-ananas': {
        title: 'Coco et ananas, hydratation',
        blurb:
          "L'eau de coco et l'ananas portent la nouvelle vague des boissons d'hydratation fonctionnelles.",
        prefill: 'Une eau aromatisée coco et ananas pour les sportifs',
      },
      'w-lime-mint': {
        title: 'Citron vert et menthe, sans sucre',
        blurb:
          "L'esprit mojito sans alcool s'impose dans les sodas zéro sucre.",
        prefill: 'Un soda citron vert et menthe, sans sucre',
      },
    },
  };
  TRENDS_EN = {
    country: 'Trends · {country}',
    world: 'Trends · World',
    note: 'Demo selection · fictional data',
    signal: {
      launches: '+{v}% launches in 12 months',
      searches: 'Searches ×{v} in a year',
      menus: 'On {v}% of new menus',
      share: '{v}% of new launches in the category',
    },
    countries: {
      FR: 'France',
      BE: 'Belgium',
      CH: 'Switzerland',
      CA: 'Canada',
      GB: 'United Kingdom',
      US: 'United States',
      DE: 'Germany',
      AT: 'Austria',
      ES: 'Spain',
      MX: 'Mexico',
      IT: 'Italy',
    },
    items: {
      'fr-verveine-citron': {
        title: 'Cold-brewed verbena and lemon',
        blurb:
          'Low-sugar cold infusions are settling into the chiller aisle, led by French herbs.',
        prefill:
          'A verbena and lemon infusion, lightly sweetened, for a wellness range',
      },
      'fr-framboise-rose': {
        title: 'Raspberry and rose, patisserie-inspired',
        blurb:
          'Signature pairings from French patisserie are moving into premium flavoured waters.',
        prefill:
          'A natural raspberry and rose flavoured water for a premium range',
      },
      'fr-caramel-beurre-sale': {
        title: 'Salted butter caramel',
        blurb:
          'A Breton classic is winning over protein drinks, without weighing down the recipe.',
        prefill: 'A salted caramel flavour for our protein shake powder',
      },
      'be-kriek': {
        title: 'Tart cherry, kriek-style',
        blurb:
          'The sour cherry of Belgian brewers is inspiring alcohol-free sodas, bright and low in sugar.',
        prefill: 'A tart sour cherry soda, low in sugar',
      },
      'be-praline': {
        title: 'Chocolate praline',
        blurb:
          'Belgian praline is finding its way into plant-based drinks, round and indulgent.',
        prefill: 'A chocolate hazelnut oat drink, indulgent',
      },
      'be-poire-cannelle': {
        title: 'Pear and cinnamon, speculoos-style',
        blurb: 'Speculoos spices warm up pear in winter dairy drinks.',
        prefill: 'A pear and cinnamon dairy drink for winter',
      },
      'ch-sureau-citron': {
        title: 'Elderflower and lemon',
        blurb:
          'The Alpine elderflower syrup is becoming a sparkling soda, floral and low in sugar.',
        prefill: 'A natural elderflower and lemon soda',
      },
      'ch-herbes-alpes': {
        title: 'Alpine herbs',
        blurb:
          'Mint and verbena grown at altitude define clean, thirst-quenching iced teas.',
        prefill: 'An iced tea with mint and verbena, from Alpine herbs',
      },
      'ch-pomme': {
        title: 'Sparkling apple, Süssmost-style',
        blurb:
          'Swiss sparkling apple juice is inspiring fruity sodas with less sugar.',
        prefill: 'A natural sparkling green apple soda',
      },
      'ca-bleuet': {
        title: 'Wild blueberry and lemon',
        blurb:
          "Quebec's emblematic wild blueberry pairs with lemon in flavoured waters.",
        prefill: 'A natural blueberry and lemon flavoured water',
      },
      'ca-erable': {
        title: 'Maple caramel',
        blurb:
          'Maple and golden caramel notes warm up milkshakes and iced coffees.',
        prefill: 'A maple caramel flavour for a milkshake',
      },
      'ca-chai': {
        title: 'Spiced chai',
        blurb:
          'Cinnamon, cardamom and ginger: chai is taking over plant-based drinks.',
        prefill: 'A cinnamon and cardamom chai oat drink',
      },
      'gb-elderflower': {
        title: 'Sparkling elderflower and cucumber',
        blurb:
          'The floral, green pairing of British cordials is moving into sparkling waters.',
        prefill: 'A natural elderflower and cucumber sparkling water',
      },
      'gb-rhubarb-ginger': {
        title: 'Rhubarb and ginger',
        blurb: 'A British garden classic, lifted with ginger, for craft sodas.',
        prefill: 'A craft rhubarb and ginger soda',
      },
      'gb-strawberries-cream': {
        title: 'Strawberries and cream',
        blurb:
          'The British summer dessert is inspiring dairy drinks and milkshakes.',
        prefill: 'A strawberry and vanilla milkshake for summer',
      },
      'us-cold-brew-vanilla': {
        title: 'Vanilla cold brew',
        blurb:
          'Cold brew coffee softened with vanilla is taking off in cans, often with oat milk.',
        prefill: 'A vanilla cold brew with oat milk, ready to drink',
      },
      'us-fall-spice': {
        title: 'Fall spice',
        blurb:
          'Cinnamon and cardamom make fall a season of its own for dairy drinks.',
        prefill: 'A cinnamon and cardamom dairy drink for fall',
      },
      'us-pineapple-chili': {
        title: 'Pineapple and chilli',
        blurb:
          'The sweet-heat pairing of American mocktails is landing in craft sodas.',
        prefill: 'A craft pineapple and chilli soda',
      },
      'de-rhabarber': {
        title: 'Rhubarb spritz',
        blurb:
          'Rhabarberschorle is inspiring tangy sparkling drinks with a touch of strawberry.',
        prefill: 'A sparkling rhubarb and strawberry soda, tangy',
      },
      'de-ingwer': {
        title: 'Ginger and lemon shots',
        blurb:
          'The tonic shot has settled into the chiller aisle and is inspiring more natural energy drinks.',
        prefill: 'A natural ginger and lemon energy drink',
      },
      'de-bratapfel': {
        title: 'Baked apple and cinnamon',
        blurb:
          'The Bratapfel of Christmas markets warms up winter teas and infusions.',
        prefill: 'An apple and cinnamon infusion for winter',
      },
      'at-marille': {
        title: 'Apricot and vanilla',
        blurb:
          'Wachau apricot, softened with vanilla, is inspiring dairy drinks.',
        prefill: 'An apricot and vanilla dairy drink',
      },
      'at-ribisel': {
        title: 'Redcurrant and raspberry',
        blurb:
          'Austrian Ribisel juice is back as a sparkling drink, tangy and low in sugar.',
        prefill: 'A tangy redcurrant and raspberry soda',
      },
      'at-melange': {
        title: 'Viennese coffee house',
        blurb:
          'The Viennese Melange is inspiring coffee and hazelnut dairy drinks.',
        prefill: 'A coffee and hazelnut dairy drink',
      },
      'es-pomelo': {
        title: 'Pink grapefruit',
        blurb:
          'Pink grapefruit sparkling waters are taking over the alcohol-free aperitivo hour.',
        prefill: 'A sugar-free pink grapefruit sparkling water',
      },
      'es-melocoton-te': {
        title: 'Peach and green tea',
        blurb:
          'Iced tea, a Spanish staple, is growing more refined with peach and green tea.',
        prefill: 'A peach and green tea iced tea, lightly sweetened',
      },
      'es-cafe-bombon': {
        title: 'Café bombón',
        blurb:
          "Valencia's espresso with condensed milk is inspiring coffee and caramel dairy drinks.",
        prefill: 'A coffee and caramel dairy drink',
      },
      'mx-mangonada': {
        title: 'Mango and chilli, mangonada-style',
        blurb:
          "Mexico City's sweet-and-spicy street pairing is coming to sodas, with a squeeze of lime.",
        prefill: 'A mango and chilli soda with lime',
      },
      'mx-jamaica': {
        title: 'Agua de jamaica',
        blurb:
          'Hibiscus, an everyday drink in Mexico, is moving into low-sugar flavoured waters.',
        prefill: 'A low-sugar hibiscus and lime flavoured water',
      },
      'mx-horchata': {
        title: 'Cinnamon vanilla horchata',
        blurb:
          'The cinnamon rice drink is becoming an indulgent plant-based base, ready to drink.',
        prefill: 'A cinnamon and vanilla rice drink, ready to drink',
      },
      'it-arancia-rossa': {
        title: 'Blood orange and bergamot',
        blurb: 'Citrus from Sicily and Calabria defines bitter, elegant sodas.',
        prefill: 'A blood orange soda, slightly bitter',
      },
      'it-espresso-tonic': {
        title: 'Espresso tonic',
        blurb:
          'Espresso topped with tonic and a twist of lemon is becoming the aperitivo drink.',
        prefill: 'A coffee and lemon tonic',
      },
      'it-limone-basilico': {
        title: 'Lemon and basil',
        blurb:
          'The Amalfi Coast pairing is moving into flavoured waters, herbaceous and thirst-quenching.',
        prefill: 'A natural lemon and basil flavoured water',
      },
      'w-yuzu': {
        title: 'Yuzu and green tea, Japanese-inspired',
        blurb:
          'The zesty, floral Japanese citrus is becoming the signature of premium iced teas.',
        prefill: 'A premium yuzu and green tea iced tea',
      },
      'w-rose-litchi': {
        title: 'Rose and lychee',
        blurb:
          'Floral notes are spreading through alcohol-free drinks, led by the rose and lychee duo.',
        prefill: 'A delicate rose and lychee sparkling water',
      },
      'w-coco-ananas': {
        title: 'Coconut and pineapple hydration',
        blurb:
          'Coconut water and pineapple are leading the new wave of functional hydration drinks.',
        prefill: 'A coconut and pineapple flavoured water for athletes',
      },
      'w-lime-mint': {
        title: 'Lime and mint, sugar-free',
        blurb:
          'The alcohol-free mojito spirit is taking over zero-sugar sodas.',
        prefill: 'A sugar-free lime and mint soda',
      },
    },
  };
  TRENDS_DE = {
    country: 'Trends · {country}',
    world: 'Trends · Welt',
    note: 'Demo-Auswahl · fiktive Daten',
    signal: {
      launches: '+{v} % Neueinführungen in 12 Monaten',
      searches: 'Suchanfragen ×{v} in einem Jahr',
      menus: 'Auf {v} % der neuen Karten',
      share: '{v} % der Neuheiten der Kategorie',
    },
    countries: {
      FR: 'Frankreich',
      BE: 'Belgien',
      CH: 'Schweiz',
      CA: 'Kanada',
      GB: 'Vereinigtes Königreich',
      US: 'Vereinigte Staaten',
      DE: 'Deutschland',
      AT: 'Österreich',
      ES: 'Spanien',
      MX: 'Mexiko',
      IT: 'Italien',
    },
    items: {
      'fr-verveine-citron': {
        title: 'Verbene und Zitrone, kalt aufgegossen',
        blurb:
          'Kalte Aufgüsse mit wenig Zucker erobern das Kühlregal – angeführt von französischen Kräutern.',
        prefill:
          'Ein Aufguss mit Verbene und Zitrone, wenig Zucker, für eine Wellness-Linie',
      },
      'fr-framboise-rose': {
        title: 'Himbeere und Rose, wie aus der Pâtisserie',
        blurb:
          'Die Kombinationen großer Patissiers halten Einzug in hochwertige aromatisierte Wässer.',
        prefill:
          'Ein natürliches aromatisiertes Wasser mit Himbeere und Rose, premium',
      },
      'fr-caramel-beurre-sale': {
        title: 'Salzbutter-Karamell',
        blurb:
          'Der bretonische Klassiker erobert Proteindrinks – genussvoll, ohne die Rezeptur zu beschweren.',
        prefill: 'Salzkaramell für unseren Proteinshake als Pulver',
      },
      'be-kriek': {
        title: 'Sauerkirsche im Kriek-Stil',
        blurb:
          'Die Sauerkirsche belgischer Brauer inspiriert alkoholfreie Limonaden: lebendig und wenig süß.',
        prefill: 'Eine Limonade mit Sauerkirsche, säuerlich und wenig süß',
      },
      'be-praline': {
        title: 'Schokolade und Praliné',
        blurb:
          'Belgisches Praliné hält Einzug in Pflanzendrinks – rund und genussvoll.',
        prefill: 'Ein Haferdrink mit Schokolade und Haselnuss, genussvoll',
      },
      'be-poire-cannelle': {
        title: 'Birne und Zimt im Spekulatius-Stil',
        blurb:
          'Spekulatius-Gewürze geben der Birne in winterlichen Milchgetränken Wärme.',
        prefill: 'Ein Milchgetränk mit Birne und Zimt für den Winter',
      },
      'ch-sureau-citron': {
        title: 'Holunderblüte und Zitrone',
        blurb:
          'Der Holunderblütensirup aus den Alpen wird zur spritzigen Limonade – blumig und wenig süß.',
        prefill: 'Eine natürliche Limonade mit Holunderblüte und Zitrone',
      },
      'ch-herbes-alpes': {
        title: 'Alpenkräuter',
        blurb:
          'Minze und Verbene aus Höhenlagen prägen klare, durstlöschende Eistees.',
        prefill: 'Ein Eistee mit Minze und Verbene aus Alpenkräutern',
      },
      'ch-pomme': {
        title: 'Spritziger Apfel wie Süßmost',
        blurb:
          'Schweizer Süßmost mit Kohlensäure inspiriert fruchtige, weniger süße Limonaden.',
        prefill: 'Eine natürliche Limonade mit grünem Apfel, spritzig',
      },
      'ca-bleuet': {
        title: 'Wilde Heidelbeere und Zitrone',
        blurb:
          'Die Wildheidelbeere, Symbol Québecs, trifft in aromatisierten Wässern auf Zitrone.',
        prefill:
          'Ein natürliches aromatisiertes Wasser mit Heidelbeere und Zitrone',
      },
      'ca-erable': {
        title: 'Ahorn-Karamell',
        blurb:
          'Noten von Ahorn und hellem Karamell wärmen Milchshakes und Eiskaffees.',
        prefill: 'Ein Karamell mit Ahornnote für einen Milchshake',
      },
      'ca-chai': {
        title: 'Würziger Chai',
        blurb:
          'Zimt, Kardamom und Ingwer: Chai setzt sich bei Pflanzendrinks durch.',
        prefill: 'Ein Haferdrink mit Zimt und Kardamom im Chai-Stil',
      },
      'gb-elderflower': {
        title: 'Holunderblüte und Gurke, sprudelnd',
        blurb:
          'Das florale, grüne Duo britischer Cordials wechselt ins Sprudelwasser.',
        prefill: 'Ein natürliches Sprudelwasser mit Holunderblüte und Gurke',
      },
      'gb-rhubarb-ginger': {
        title: 'Rhabarber und Ingwer',
        blurb:
          'Ein britischer Gartenklassiker, mit Ingwer verfeinert, für handwerkliche Limonaden.',
        prefill: 'Eine Craft-Limonade mit Rhabarber und Ingwer',
      },
      'gb-strawberries-cream': {
        title: 'Erdbeeren mit Sahne',
        blurb:
          'Das britische Sommerdessert inspiriert Milchgetränke und Milchshakes.',
        prefill: 'Ein Milchshake mit Erdbeere und Vanille für den Sommer',
      },
      'us-cold-brew-vanilla': {
        title: 'Cold Brew mit Vanille',
        blurb:
          'Kalt gebrühter Kaffee mit Vanille setzt sich in der Dose durch, oft mit Hafermilch.',
        prefill: 'Ein Cold Brew mit Vanille und Hafermilch, trinkfertig',
      },
      'us-fall-spice': {
        title: 'Herbstgewürze',
        blurb:
          'Zimt und Kardamom machen den Herbst zur eigenen Saison für Milchgetränke.',
        prefill: 'Ein Milchgetränk mit Zimt und Kardamom für den Herbst',
      },
      'us-pineapple-chili': {
        title: 'Ananas und Chili',
        blurb:
          'Das süß-scharfe Duo amerikanischer Mocktails landet in Craft-Limonaden.',
        prefill: 'Eine Craft-Limonade mit Ananas und Chili',
      },
      'de-rhabarber': {
        title: 'Rhabarber-Spritz',
        blurb:
          'Die Rhabarberschorle inspiriert spritzige, säuerliche Getränke mit einem Hauch Erdbeere.',
        prefill:
          'Eine Schorle mit Rhabarber und Erdbeere, spritzig und säuerlich',
      },
      'de-ingwer': {
        title: 'Ingwer-Zitronen-Shot',
        blurb:
          'Der Ingwer-Shot ist im Kühlregal angekommen und inspiriert natürlichere Energydrinks.',
        prefill: 'Ein natürlicher Energydrink mit Ingwer und Zitrone',
      },
      'de-bratapfel': {
        title: 'Bratapfel mit Zimt',
        blurb:
          'Der Bratapfel vom Weihnachtsmarkt wärmt Wintertees und Aufgüsse.',
        prefill: 'Ein Früchtetee mit Apfel und Zimt für den Winter',
      },
      'at-marille': {
        title: 'Marille und Vanille',
        blurb:
          'Die Wachauer Marille, mit Vanille abgerundet, inspiriert Milchgetränke.',
        prefill: 'Ein Milchgetränk mit Marille und Vanille',
      },
      'at-ribisel': {
        title: 'Ribisel und Himbeere',
        blurb:
          'Der österreichische Ribiselsaft kehrt als spritzige, säuerliche und wenig süße Limonade zurück.',
        prefill: 'Eine Limonade mit Ribisel und Himbeere, säuerlich',
      },
      'at-melange': {
        title: 'Wiener Kaffeehaus',
        blurb:
          'Die Wiener Melange inspiriert Milchgetränke mit Kaffee und Haselnuss.',
        prefill: 'Ein Milchgetränk mit Kaffee und Haselnuss',
      },
      'es-pomelo': {
        title: 'Rosa Grapefruit',
        blurb:
          'Sprudelwasser mit rosa Grapefruit erobert die alkoholfreie Aperitif-Stunde.',
        prefill: 'Ein zuckerfreies Sprudelwasser mit Pink Grapefruit',
      },
      'es-melocoton-te': {
        title: 'Pfirsich und grüner Tee',
        blurb:
          'Eistee, ein spanischer Klassiker, wird mit Pfirsich und grünem Tee feiner.',
        prefill: 'Ein Eistee mit Pfirsich und grünem Tee, wenig süß',
      },
      'es-cafe-bombon': {
        title: 'Café bombón',
        blurb:
          'Der Espresso mit Kondensmilch aus Valencia inspiriert Milchgetränke mit Kaffee und Karamell.',
        prefill: 'Ein Milchgetränk mit Kaffee und Karamell',
      },
      'mx-mangonada': {
        title: 'Mango und Chili im Mangonada-Stil',
        blurb:
          'Das süß-scharfe Duo aus den Straßen von Mexiko-Stadt kommt in die Limonade, mit einem Spritzer Limette.',
        prefill: 'Eine Limonade mit Mango und Chili, dazu Limette',
      },
      'mx-jamaica': {
        title: 'Agua de Jamaica',
        blurb:
          'Hibiskus, in Mexiko ein Alltagsgetränk, hält Einzug in aromatisierte Wässer mit wenig Zucker.',
        prefill:
          'Ein aromatisiertes Wasser mit Hibiskus und Limette, wenig Zucker',
      },
      'mx-horchata': {
        title: 'Horchata mit Zimt und Vanille',
        blurb:
          'Das Reisgetränk mit Zimt wird zur genussvollen pflanzlichen Basis, trinkfertig.',
        prefill: 'Ein trinkfertiger Reisdrink mit Zimt und Vanille',
      },
      'it-arancia-rossa': {
        title: 'Blutorange und Bergamotte',
        blurb:
          'Zitrusfrüchte aus Sizilien und Kalabrien prägen herbe, elegante Limonaden.',
        prefill: 'Eine Limonade mit Blutorange, leicht herb',
      },
      'it-espresso-tonic': {
        title: 'Espresso Tonic',
        blurb:
          'Espresso mit Tonic und einem Hauch Zitrone wird zum Aperitivo-Getränk.',
        prefill: 'Ein Tonic mit Kaffee und Zitrone',
      },
      'it-limone-basilico': {
        title: 'Zitrone und Basilikum',
        blurb:
          'Das Duo der Amalfiküste wechselt ins aromatisierte Wasser – krautig und durstlöschend.',
        prefill:
          'Ein natürliches aromatisiertes Wasser mit Zitrone und Basilikum',
      },
      'w-yuzu': {
        title: 'Yuzu und grüner Tee, japanisch inspiriert',
        blurb:
          'Die spritzige, blumige Zitrusfrucht aus Japan wird zum Markenzeichen hochwertiger Eistees.',
        prefill: 'Ein hochwertiger Eistee mit Yuzu und grünem Tee',
      },
      'w-rose-litchi': {
        title: 'Rose und Litschi',
        blurb:
          'Florale Noten erobern alkoholfreie Getränke, angeführt vom Duo aus Rose und Litschi.',
        prefill: 'Ein zartes Sprudelwasser mit Rose und Litschi',
      },
      'w-coco-ananas': {
        title: 'Kokos und Ananas, für die Hydration',
        blurb:
          'Kokoswasser und Ananas tragen die neue Welle funktionaler Durstlöscher.',
        prefill: 'Ein aromatisiertes Wasser mit Kokos und Ananas für Sportler',
      },
      'w-lime-mint': {
        title: 'Limette und Minze, zuckerfrei',
        blurb:
          'Der alkoholfreie Mojito-Stil setzt sich bei zuckerfreien Limonaden durch.',
        prefill: 'Eine zuckerfreie Limonade mit Limette und Minze',
      },
    },
  };
  TRENDS_ES = {
    country: 'Tendencias · {country}',
    world: 'Tendencias · Mundo',
    note: 'Selección de demostración · datos ficticios',
    signal: {
      launches: '+{v} % de lanzamientos en 12 meses',
      searches: 'Búsquedas ×{v} en un año',
      menus: 'En el {v} % de las nuevas cartas',
      share: '{v} % de las novedades de la categoría',
    },
    countries: {
      FR: 'Francia',
      BE: 'Bélgica',
      CH: 'Suiza',
      CA: 'Canadá',
      GB: 'Reino Unido',
      US: 'Estados Unidos',
      DE: 'Alemania',
      AT: 'Austria',
      ES: 'España',
      MX: 'México',
      IT: 'Italia',
    },
    items: {
      'fr-verveine-citron': {
        title: 'Verbena y limón, infusionados en frío',
        blurb:
          'Las infusiones frías con poco azúcar ganan espacio en el lineal de refrigerados, de la mano de las hierbas francesas.',
        prefill:
          'Una infusión de verbena y limón, poco dulce, para una gama de bienestar',
      },
      'fr-framboise-rose': {
        title: 'Frambuesa y rosa, inspiración pastelera',
        blurb:
          'Las combinaciones de la alta pastelería llegan a las aguas saborizadas premium.',
        prefill: 'Un agua saborizada natural de frambuesa y rosa, premium',
      },
      'fr-caramel-beurre-sale': {
        title: 'Caramelo de mantequilla salada',
        blurb:
          'El clásico bretón conquista las bebidas proteicas sin hacer más pesada la receta.',
        prefill: 'Un caramelo salado para nuestro batido de proteínas en polvo',
      },
      'be-kriek': {
        title: 'Guinda ácida, estilo kriek',
        blurb:
          'La guinda de los cerveceros belgas inspira refrescos sin alcohol, vivos y con poco azúcar.',
        prefill: 'Un refresco de guinda, ácido y con poco azúcar',
      },
      'be-praline': {
        title: 'Chocolate y praliné',
        blurb:
          'El praliné belga llega a las bebidas vegetales, redondo y goloso.',
        prefill: 'Una bebida de avena de chocolate y avellana, golosa',
      },
      'be-poire-cannelle': {
        title: 'Pera y canela, estilo speculoos',
        blurb:
          'Las especias del speculoos dan calidez a la pera en las bebidas lácteas de invierno.',
        prefill: 'Una bebida láctea de pera y canela para el invierno',
      },
      'ch-sureau-citron': {
        title: 'Flor de saúco y limón',
        blurb:
          'El sirope alpino de flor de saúco se convierte en un refresco con gas, floral y con poco azúcar.',
        prefill: 'Un refresco natural de flor de saúco y limón',
      },
      'ch-herbes-alpes': {
        title: 'Hierbas de los Alpes',
        blurb:
          'La menta y la verbena de altura definen tés helados limpios y refrescantes.',
        prefill: 'Un té helado de menta y verbena con hierbas alpinas',
      },
      'ch-pomme': {
        title: 'Manzana con gas, estilo Süssmost',
        blurb:
          'El zumo de manzana suizo con gas inspira refrescos afrutados y menos dulces.',
        prefill: 'Un refresco natural de manzana verde con gas',
      },
      'ca-bleuet': {
        title: 'Arándano silvestre y limón',
        blurb:
          'El arándano silvestre, emblema de Quebec, se une al limón en aguas saborizadas.',
        prefill: 'Un agua saborizada natural de arándano y limón',
      },
      'ca-erable': {
        title: 'Caramelo de arce',
        blurb:
          'Las notas de arce y caramelo rubio dan calidez a batidos y cafés helados.',
        prefill: 'Un caramelo de arce para un batido',
      },
      'ca-chai': {
        title: 'Chai especiado',
        blurb:
          'Canela, cardamomo y jengibre: el chai se impone en las bebidas vegetales.',
        prefill: 'Una bebida de avena chai con canela y cardamomo',
      },
      'gb-elderflower': {
        title: 'Flor de saúco y pepino, con gas',
        blurb:
          'El dúo floral y verde de los cordiales británicos llega al agua con gas.',
        prefill: 'Un agua con gas natural de flor de saúco y pepino',
      },
      'gb-rhubarb-ginger': {
        title: 'Ruibarbo y jengibre',
        blurb:
          'Un clásico de los huertos británicos, realzado con jengibre, para refrescos artesanales.',
        prefill: 'Un refresco artesanal de ruibarbo y jengibre',
      },
      'gb-strawberries-cream': {
        title: 'Fresas con nata',
        blurb:
          'El postre del verano británico inspira bebidas lácteas y batidos.',
        prefill: 'Un batido de fresa y vainilla para el verano',
      },
      'us-cold-brew-vanilla': {
        title: 'Cold brew con vainilla',
        blurb:
          'El café extraído en frío y suavizado con vainilla triunfa en lata, a menudo con bebida de avena.',
        prefill: 'Un café frío con vainilla y leche de avena, listo para beber',
      },
      'us-fall-spice': {
        title: 'Especias de otoño',
        blurb:
          'La canela y el cardamomo convierten el otoño en una temporada propia para las bebidas lácteas.',
        prefill: 'Una bebida láctea de canela y cardamomo para el otoño',
      },
      'us-pineapple-chili': {
        title: 'Piña y chile',
        blurb:
          'El dúo dulce y picante de los mocktails estadounidenses llega a los refrescos artesanales.',
        prefill: 'Un refresco artesanal de piña y chile',
      },
      'de-rhabarber': {
        title: 'Spritz de ruibarbo',
        blurb:
          'La Rhabarberschorle alemana inspira bebidas con gas, ácidas y con un toque de fresa.',
        prefill: 'Un refresco de ruibarbo y fresa, con gas y ácido',
      },
      'de-ingwer': {
        title: 'Shot de jengibre y limón',
        blurb:
          'El shot tonificante se instala en el lineal de refrigerados e inspira bebidas energéticas más naturales.',
        prefill: 'Una bebida energética natural de jengibre y limón',
      },
      'de-bratapfel': {
        title: 'Manzana asada y canela',
        blurb:
          'La manzana asada de los mercadillos navideños alemanes da calidez a tés e infusiones de invierno.',
        prefill: 'Una infusión de manzana y canela para el invierno',
      },
      'at-marille': {
        title: 'Albaricoque y vainilla',
        blurb:
          'El albaricoque de la Wachau, suavizado con vainilla, inspira bebidas lácteas.',
        prefill: 'Una bebida láctea de albaricoque y vainilla',
      },
      'at-ribisel': {
        title: 'Grosella y frambuesa',
        blurb:
          'El zumo de grosella austriaco vuelve en versión con gas, ácida y con poco azúcar.',
        prefill: 'Un refresco de grosella y frambuesa, ácido',
      },
      'at-melange': {
        title: 'Café vienés',
        blurb: 'La Melange vienesa inspira bebidas lácteas de café y avellana.',
        prefill: 'Una bebida láctea de café y avellana',
      },
      'es-pomelo': {
        title: 'Pomelo rosa',
        blurb:
          'Las aguas con gas de pomelo rosa se imponen a la hora del aperitivo sin alcohol.',
        prefill: 'Un agua con gas de pomelo rosa, sin azúcar',
      },
      'es-melocoton-te': {
        title: 'Melocotón y té verde',
        blurb:
          'El té helado, toda una institución en España, gana en finura con melocotón y té verde.',
        prefill: 'Un té helado de melocotón y té verde, poco dulce',
      },
      'es-cafe-bombon': {
        title: 'Café bombón',
        blurb:
          'El café con leche condensada de Valencia inspira bebidas lácteas de café y caramelo.',
        prefill: 'Una bebida láctea de café y caramelo',
      },
      'mx-mangonada': {
        title: 'Mango con chile, estilo mangonada',
        blurb:
          'El dúo dulce y picante de las calles de la Ciudad de México llega a los refrescos, con un toque de limón.',
        prefill: 'Un refresco de mango con chile y limón',
      },
      'mx-jamaica': {
        title: 'Agua de jamaica',
        blurb:
          'La flor de jamaica, bebida de todos los días en México, llega a las aguas saborizadas con poco azúcar.',
        prefill: 'Un agua de jamaica con limón, poco dulce',
      },
      'mx-horchata': {
        title: 'Horchata de canela y vainilla',
        blurb:
          'La bebida de arroz con canela se convierte en una base vegetal golosa, lista para beber.',
        prefill: 'Una horchata de canela y vainilla, lista para beber',
      },
      'it-arancia-rossa': {
        title: 'Naranja sanguina y bergamota',
        blurb:
          'Los cítricos de Sicilia y Calabria dan carácter a refrescos amargos y elegantes.',
        prefill: 'Un refresco de naranja sanguina, ligeramente amargo',
      },
      'it-espresso-tonic': {
        title: 'Espresso tonic',
        blurb:
          'El espresso con tónica y un toque de limón se convierte en la bebida del aperitivo.',
        prefill: 'Una tónica de café y limón',
      },
      'it-limone-basilico': {
        title: 'Limón y albahaca',
        blurb:
          'El dúo de la costa amalfitana llega a las aguas saborizadas, herbáceo y refrescante.',
        prefill: 'Un agua saborizada natural de limón y albahaca',
      },
      'w-yuzu': {
        title: 'Yuzu y té verde, inspiración japonesa',
        blurb:
          'El cítrico japonés, vivo y floral, se convierte en la firma de los tés helados premium.',
        prefill: 'Un té helado premium de yuzu y té verde',
      },
      'w-rose-litchi': {
        title: 'Rosa y lichi',
        blurb:
          'Las notas florales ganan terreno en las bebidas sin alcohol, de la mano del dúo de rosa y lichi.',
        prefill: 'Un agua con gas de rosa y lichi, delicada',
      },
      'w-coco-ananas': {
        title: 'Coco y piña, hidratación',
        blurb:
          'El agua de coco y la piña encabezan la nueva ola de bebidas funcionales de hidratación.',
        prefill: 'Un agua saborizada de coco y piña para deportistas',
      },
      'w-lime-mint': {
        title: 'Lima y menta, sin azúcar',
        blurb:
          'El espíritu del mojito sin alcohol se impone en los refrescos sin azúcar.',
        prefill: 'Un refresco de lima y menta, sin azúcar',
      },
    },
  };
  TRENDS_IT = {
    country: 'Tendenze · {country}',
    world: 'Tendenze · Mondo',
    note: 'Selezione dimostrativa · dati fittizi',
    signal: {
      launches: '+{v}% di lanci in 12 mesi',
      searches: 'Ricerche ×{v} in un anno',
      menus: 'Nel {v}% dei nuovi menu',
      share: '{v}% delle novità della categoria',
    },
    countries: {
      FR: 'Francia',
      BE: 'Belgio',
      CH: 'Svizzera',
      CA: 'Canada',
      GB: 'Regno Unito',
      US: 'Stati Uniti',
      DE: 'Germania',
      AT: 'Austria',
      ES: 'Spagna',
      MX: 'Messico',
      IT: 'Italia',
    },
    items: {
      'fr-verveine-citron': {
        title: 'Verbena e limone, in infusione a freddo',
        blurb:
          'Gli infusi freddi poco zuccherati conquistano il banco frigo, guidati dalle erbe francesi.',
        prefill:
          "Un'infusione verbena e limone, poco zuccherata, per una linea benessere",
      },
      'fr-framboise-rose': {
        title: 'Lampone e rosa, ispirazione pasticceria',
        blurb:
          'Gli abbinamenti della grande pasticceria arrivano nelle acque aromatizzate premium.',
        prefill: "Un'acqua aromatizzata naturale lampone e rosa, di alta gamma",
      },
      'fr-caramel-beurre-sale': {
        title: 'Caramello al burro salato',
        blurb:
          'Il classico bretone conquista le bevande proteiche, senza appesantire la ricetta.',
        prefill:
          'Un caramello salato per il nostro frullato proteico in polvere',
      },
      'be-kriek': {
        title: 'Amarena acidula, stile kriek',
        blurb:
          "L'amarena dei birrai belgi ispira bibite analcoliche, vivaci e poco zuccherate.",
        prefill: "Una bibita all'amarena, acidula e poco zuccherata",
      },
      'be-praline': {
        title: 'Cioccolato e gianduia',
        blurb:
          'Il pralinato belga entra nelle bevande vegetali, rotondo e goloso.',
        prefill: "Una bevanda all'avena cioccolato e nocciola, golosa",
      },
      'be-poire-cannelle': {
        title: 'Pera e cannella, stile speculoos',
        blurb:
          'Le spezie dello speculoos riscaldano la pera nelle bevande al latte invernali.',
        prefill: "Una bevanda al latte pera e cannella per l'inverno",
      },
      'ch-sureau-citron': {
        title: 'Fiori di sambuco e limone',
        blurb:
          'Lo sciroppo alpino di sambuco diventa una bibita frizzante, floreale e poco zuccherata.',
        prefill: 'Una bibita naturale ai fiori di sambuco e limone',
      },
      'ch-herbes-alpes': {
        title: 'Erbe delle Alpi',
        blurb:
          "Menta e verbena d'alta quota firmano tè freddi puliti e dissetanti.",
        prefill: 'Un tè freddo menta e verbena alle erbe alpine',
      },
      'ch-pomme': {
        title: 'Mela frizzante, stile Süssmost',
        blurb:
          'Il succo di mela svizzero frizzante ispira bibite fruttate e meno zuccherate.',
        prefill: 'Una bibita naturale alla mela verde, frizzante',
      },
      'ca-bleuet': {
        title: 'Mirtillo selvatico e limone',
        blurb:
          'Il mirtillo selvatico, simbolo del Québec, incontra il limone nelle acque aromatizzate.',
        prefill: "Un'acqua aromatizzata naturale mirtillo e limone",
      },
      'ca-erable': {
        title: "Caramello all'acero",
        blurb:
          'Le note di acero e caramello biondo riscaldano frappè e caffè freddi.',
        prefill: "Un caramello all'acero per un frappè",
      },
      'ca-chai': {
        title: 'Chai speziato',
        blurb:
          'Cannella, cardamomo e zenzero: il chai si impone nelle bevande vegetali.',
        prefill: "Una bevanda all'avena chai con cannella e cardamomo",
      },
      'gb-elderflower': {
        title: 'Sambuco e cetriolo, frizzanti',
        blurb:
          'Il duo floreale e verde dei cordial britannici passa alle acque frizzanti.',
        prefill: "Un'acqua frizzante naturale ai fiori di sambuco e cetriolo",
      },
      'gb-rhubarb-ginger': {
        title: 'Rabarbaro e zenzero',
        blurb:
          "Un classico dell'orto britannico, ravvivato dallo zenzero, per bibite artigianali.",
        prefill: 'Una bibita artigianale rabarbaro e zenzero',
      },
      'gb-strawberries-cream': {
        title: 'Fragole e panna',
        blurb:
          "Il dessert dell'estate britannica ispira bevande al latte e frappè.",
        prefill: "Un frappè fragola e vaniglia per l'estate",
      },
      'us-cold-brew-vanilla': {
        title: 'Cold brew alla vaniglia',
        blurb:
          "Il caffè estratto a freddo e addolcito con la vaniglia conquista la lattina, spesso con latte d'avena.",
        prefill:
          "Un caffè freddo alla vaniglia con latte d'avena, pronto da bere",
      },
      'us-fall-spice': {
        title: "Spezie d'autunno",
        blurb:
          "Cannella e cardamomo fanno dell'autunno una stagione a sé per le bevande al latte.",
        prefill: "Una bevanda al latte cannella e cardamomo per l'autunno",
      },
      'us-pineapple-chili': {
        title: 'Ananas e peperoncino',
        blurb:
          'Il duo dolce-piccante dei mocktail americani arriva nelle bibite artigianali.',
        prefill: 'Una bibita artigianale ananas e peperoncino',
      },
      'de-rhabarber': {
        title: 'Spritz al rabarbaro',
        blurb:
          'La Rhabarberschorle tedesca ispira bevande frizzanti e acidule, con un tocco di fragola.',
        prefill: 'Una bibita rabarbaro e fragola, frizzante e acidula',
      },
      'de-ingwer': {
        title: 'Shot zenzero e limone',
        blurb:
          'Lo shot tonico arriva nel banco frigo e ispira energy drink più naturali.',
        prefill: 'Una bevanda energetica naturale zenzero e limone',
      },
      'de-bratapfel': {
        title: 'Mela al forno e cannella',
        blurb:
          "La mela al forno dei mercatini di Natale riscalda tè e tisane d'inverno.",
        prefill: "Una tisana mela e cannella per l'inverno",
      },
      'at-marille': {
        title: 'Albicocca e vaniglia',
        blurb:
          "L'albicocca della Wachau, ammorbidita dalla vaniglia, ispira le bevande al latte.",
        prefill: 'Una bevanda al latte albicocca e vaniglia',
      },
      'at-ribisel': {
        title: 'Ribes e lampone',
        blurb:
          'Il succo di ribes austriaco torna in versione frizzante, acidula e poco zuccherata.',
        prefill: 'Una bibita ribes rosso e lampone, acidula',
      },
      'at-melange': {
        title: 'Caffè viennese',
        blurb:
          'La Melange viennese ispira bevande al latte con caffè e nocciola.',
        prefill: 'Una bevanda al latte caffè e nocciola',
      },
      'es-pomelo': {
        title: 'Pompelmo rosa',
        blurb:
          "Le acque frizzanti al pompelmo rosa conquistano l'aperitivo analcolico.",
        prefill: "Un'acqua frizzante al pompelmo rosa, senza zucchero",
      },
      'es-melocoton-te': {
        title: 'Pesca e tè verde',
        blurb:
          "Il tè freddo, un'istituzione in Spagna, si fa più raffinato con pesca e tè verde.",
        prefill: 'Un tè freddo pesca e tè verde, poco zuccherato',
      },
      'es-cafe-bombon': {
        title: 'Café bombón',
        blurb:
          "L'espresso con latte condensato di Valencia ispira bevande al latte con caffè e caramello.",
        prefill: 'Una bevanda al latte caffè e caramello',
      },
      'mx-mangonada': {
        title: 'Mango e peperoncino, stile mangonada',
        blurb:
          'Il duo dolce-piccante delle strade di Città del Messico arriva nelle bibite, con una spruzzata di lime.',
        prefill: 'Una bibita mango e peperoncino con lime',
      },
      'mx-jamaica': {
        title: 'Agua de jamaica',
        blurb:
          "L'ibisco, bevanda quotidiana in Messico, arriva nelle acque aromatizzate poco zuccherate.",
        prefill: "Un'acqua aromatizzata ibisco e lime, poco zuccherata",
      },
      'mx-horchata': {
        title: 'Horchata cannella e vaniglia',
        blurb:
          'La bevanda di riso alla cannella diventa una base vegetale golosa, pronta da bere.',
        prefill: 'Una bevanda di riso cannella e vaniglia, pronta da bere',
      },
      'it-arancia-rossa': {
        title: 'Arancia rossa e bergamotto',
        blurb:
          'Gli agrumi di Sicilia e Calabria firmano bibite amaricanti ed eleganti.',
        prefill: "Una bibita all'arancia rossa, leggermente amara",
      },
      'it-espresso-tonic': {
        title: 'Espresso tonic',
        blurb:
          "L'espresso allungato con acqua tonica e una scorza di limone diventa la bevanda dell'aperitivo.",
        prefill: 'Una tonica al caffè e limone',
      },
      'it-limone-basilico': {
        title: 'Limone e basilico',
        blurb:
          'Il duo della Costiera Amalfitana passa alle acque aromatizzate, erbaceo e dissetante.',
        prefill: "Un'acqua aromatizzata naturale limone e basilico",
      },
      'w-yuzu': {
        title: 'Yuzu e tè verde, ispirazione giapponese',
        blurb:
          "L'agrume giapponese, vivace e floreale, diventa la firma dei tè freddi premium.",
        prefill: 'Un tè freddo premium yuzu e tè verde',
      },
      'w-rose-litchi': {
        title: 'Rosa e litchi',
        blurb:
          'Le note floreali conquistano le bevande analcoliche, guidate dal duo rosa e litchi.',
        prefill: "Un'acqua frizzante rosa e litchi, delicata",
      },
      'w-coco-ananas': {
        title: 'Cocco e ananas, idratazione',
        blurb:
          "L'acqua di cocco e l'ananas guidano la nuova ondata di bevande funzionali per l'idratazione.",
        prefill: "Un'acqua aromatizzata cocco e ananas per sportivi",
      },
      'w-lime-mint': {
        title: 'Lime e menta, senza zucchero',
        blurb:
          'Lo spirito del mojito analcolico si impone nelle bibite senza zucchero.',
        prefill: 'Una bibita lime e menta, senza zucchero',
      },
    },
  };

  var TREND_TABLES = {
    en: TRENDS_EN,
    de: TRENDS_DE,
    es: TRENDS_ES,
    it: TRENDS_IT,
  };
  Object.keys(TREND_TABLES).forEach(function (l) {
    TR[l] = TR[l] || {};
    TR[l].trends = TREND_TABLES[l];
  });
  var REGION_COUNTRY = {
    'fr-FR': 'FR',
    'fr-BE': 'BE',
    'fr-CH': 'CH',
    'fr-CA': 'CA',
    'en-GB': 'GB',
    'en-US': 'US',
    'de-DE': 'DE',
    'de-AT': 'AT',
    'de-CH': 'CH',
    'es-ES': 'ES',
    'es-MX': 'MX',
    'it-IT': 'IT',
  };
  function trendSignal(sig) {
    var v =
      sig.kind === 'searches'
        ? Number.isInteger(sig.value)
          ? nf(sig.value)
          : nf(sig.value, 1)
        : nf(sig.value);
    return T('trends.signal.' + sig.kind, { v: v });
  }
  /** A trend item in the current language, ready for a card. */
  function trendView(d) {
    var notes = d.noteIds.map(function (id) {
      var n = NOTE_BY_ID[id];
      return {
        id: id,
        label: n.label,
        color: n.color,
        ink: n.ink,
        icon: n.icon,
        iconFallback: n.iconFallback,
      };
    });
    return {
      id: d.id,
      country: d.country,
      noteIds: d.noteIds.slice(),
      productHint: d.productHint,
      productLabel: LABELS.product[d.productHint],
      title: T('trends.items.' + d.id + '.title'),
      blurb: T('trends.items.' + d.id + '.blurb'),
      signal: trendSignal(d.signal),
      signalData: { kind: d.signal.kind, value: d.signal.value },
      prefill: T('trends.items.' + d.id + '.prefill'),
      color: notes[0].color,
      ink: notes[0].ink,
      icon: notes[0].icon,
      colors: notes.map(function (n) {
        return n.color;
      }),
      notes: notes,
    };
  }
  /**
   * trends(regionId) → {region, country:{code, name, label, note, items[3]}, world:{label, note, items[4]}} in the current language.
   * fr-CH and de-CH share the Swiss selection. Unknown region → the current one.
   */
  function trends(regionId) {
    var loc = normLocale(regionId) || LOCALE;
    var code = REGION_COUNTRY[loc] || 'FR';
    var name = S('trends.countries.' + code);
    return {
      region: loc,
      country: {
        code: code,
        name: ty(name),
        label: T('trends.country', { country: name }),
        note: T('trends.note'),
        items: TREND_DATA.filter(function (d) {
          return d.country === code;
        }).map(trendView),
      },
      world: {
        label: T('trends.world'),
        note: T('trends.note'),
        items: TREND_DATA.filter(function (d) {
          return d.country === 'WORLD';
        }).map(trendView),
      },
    };
  }
  /** Every trend, with getters in the current language (title, blurb, signal, prefill) and `prefills` in all five. */
  var TRENDS = TREND_DATA.map(function (d) {
    var o = {
      id: d.id,
      country: d.country,
      noteIds: d.noteIds.slice(),
      productHint: d.productHint,
      signalData: { kind: d.signal.kind, value: d.signal.value },
    };
    return getters(o, {
      title: function () {
        return T('trends.items.' + d.id + '.title');
      },
      blurb: function () {
        return T('trends.items.' + d.id + '.blurb');
      },
      signal: function () {
        return trendSignal(d.signal);
      },
      prefill: function () {
        return T('trends.items.' + d.id + '.prefill');
      },
      prefills: function () {
        var out = {};
        out.fr = TRENDS_FR.items[d.id].prefill;
        Object.keys(TREND_TABLES).forEach(function (l) {
          out[l] = TREND_TABLES[l].items[d.id].prefill;
        });
        return out;
      },
    });
  });

  /* ====================================================================== *
   * 17. V4 — en / de / es / it string tables (keys mirror the French table built in section 16; tests compare key sets)
   * ====================================================================== */

  function extendTable(lang, obj) {
    function merge(dst, src) {
      Object.keys(src).forEach(function (k) {
        if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k])) {
          dst[k] = dst[k] && typeof dst[k] === 'object' ? dst[k] : {};
          merge(dst[k], src[k]);
        } else dst[k] = src[k];
      });
    }
    TR[lang] = TR[lang] || {};
    merge(TR[lang], obj);
  }

  extendTable('en', {
    labels: {
      slot: {
        family: 'Taste',
        product: 'Product type',
        format: 'Format',
        natural: 'Natural',
        target: 'Target',
        stage: 'Project stage',
        taste: 'Flavour',
        company: 'Company and contact',
        volume: '12-month volume',
      },
      family: {
        'fruits-rouges': 'Red berries',
        agrumes: 'Citrus',
        vanille: 'Vanilla',
        chocolat: 'Chocolate',
        'fruits-tropicaux': 'Tropical fruits',
        'fruits-du-verger': 'Orchard fruits',
        'cafe-caramel': 'Coffee and caramel',
        'menthe-plantes': 'Mint and botanicals',
      },
      familyGroup: { fruite: 'Fruity' },
      group: {
        'fruits-rouges': 'Red berries',
        agrumes: 'Citrus',
        exotiques: 'Exotic fruits',
        verger: 'Orchard fruits',
        gourmands: 'Indulgent',
        herbes: 'Herbs and teas',
        epices: 'Spices',
        fleurs: 'Flowers',
      },
      product: {
        'boisson-proteinee': 'Protein drink',
        'eau-aromatisee': 'Flavoured water',
        soda: 'Soft drink',
        'boisson-energisante': 'Energy drink',
        'produit-laitier': 'Dairy product',
        'boisson-vegetale': 'Plant-based drink',
        'the-infusion': 'Tea and infusion',
      },
      productGroup: { boisson: 'Drink (type to confirm)' },
      format: { poudre: 'Dry-mix powder', 'pret-a-boire': 'Ready to drink' },
      natural: {
        exige: 'Yes, natural required',
        indifferent: "Doesn't matter",
      },
      target: {
        sportifs: 'Athletes',
        famille: 'Families and children',
        'grand-public': 'General public',
        premium: 'Premium & wellness',
      },
      stage: {
        test: 'Testing an idea',
        lancement: 'New launch',
        production: 'Already in production',
      },
      stageChoice: {
        test: "I'm testing an idea",
        lancement: "I'm launching a new product",
        production: 'I already produce it',
      },
      horizon: {
        'moins-3-mois': 'Less than 3 months',
        '3-6-mois': '3 to 6 months',
        'plus-6-mois': 'More than 6 months',
      },
      sub: {
        tasteMode: {
          unique: 'One clear note: strawberry, lemon, vanilla…',
          accord:
            'Two notes that complement each other: strawberry and basil, mango and passion fruit…',
        },
        format: {
          poudre: 'Shaker, sachet, stick',
          'pret-a-boire': 'Bottle, can',
        },
        natural: {
          exige: 'For a “natural” label',
          indifferent: 'More choice in the catalogue',
        },
        target: {
          sportifs: 'Nutrition, exercise, recovery',
          famille: 'Gentle tastes, reassuring recipes',
          'grand-public': 'To please the widest audience',
          premium: 'High-end, natural credentials',
        },
      },
      chip: {
        natural: { exige: 'Natural', indifferent: 'Natural not required' },
        familyGroup: { fruite: 'Fruity (family to confirm)' },
        productGroup: { boisson: 'Drink (type to confirm)' },
        term: { arome: 'Food flavouring' },
        protein: 'Protein-enriched',
        claims: {
          vegan: 'Vegan recipe',
          halal: 'Halal',
          casher: 'Kosher',
          'sans-allergenes': 'Allergen-free',
          'sans-sucre': 'Sugar-free',
          bio: 'Organic product',
          'sans-gluten': 'Gluten-free',
          'sans-lactose': 'Lactose-free',
        },
      },
      profile: {
        rond: 'Round',
        gourmand: 'Indulgent',
        frais: 'Fresh',
        acidulé: 'Tangy',
        doux: 'Mild',
        intense: 'Intense',
        crémeux: 'Creamy',
        subtil: 'Subtle',
        authentique: 'Authentic',
        juteux: 'Juicy',
      },
      claims: {
        vegan: 'Vegan',
        halal: 'Halal',
        casher: 'Kosher',
        'sans-allergenes': 'Allergen-free',
        'sans-sucre': 'No added sugar',
        bio: 'Suitable for organic',
        'sans-gluten': 'Gluten-free',
        'sans-lactose': 'Lactose-free',
      },
      missing: {
        family: 'The taste family',
        product: 'The product type',
        format: 'Powder or ready to drink',
        natural: 'Natural required or not',
        target: 'The target consumers',
        taste: 'The exact flavour',
        tastePairing: 'The note that goes with it',
        company: 'Your company',
        stage: 'The project stage',
        volume: 'Your 12-month volumes',
      },
      status: { low: 'Needs detail', mid: 'Almost ready', high: 'Ready' },
      tag: { best: 'Best match', second: 'Option 2', anchor: 'Your flavour' },
      tier: {
        decouverte: 'Discovery',
        croissance: 'Growth',
        strategique: 'Strategic',
      },
      routing: {
        auto: 'Direct order',
        review: 'Assisted order',
        expert: 'Expert request',
        sample: 'Self-service sample',
      },
      routingSub: {
        auto: 'Confirmed automatically',
        review: 'Assigned to a sales rep',
        expert: 'Assigned to an application expert',
        sample: 'Never needs approval',
      },
      lane: {
        directe: 'Direct order',
        accompagnee: 'Assisted order',
        expert: 'Expert request',
      },
      lanePlural: {
        directes: 'Direct orders',
        accompagnees: 'Assisted orders',
        experts: 'Expert requests',
      },
      tasteMode: { unique: 'Single flavour', accord: 'Flavour pairing' },
      pairingKind: {
        classique: 'Classic pairing',
        fraicheur: 'Freshness',
        gourmand: 'Indulgent',
        tendance: 'On trend',
      },
      sensory: {
        sucre: 'Sweetness',
        fruite: 'Fruitiness',
        intensite: 'Intensity',
        acidite: 'Acidity',
        fraicheur: 'Freshness',
        gourmand: 'Indulgence',
      },
      custom: 'Custom',
    },
    questions: {
      family: {
        title: 'What taste are you looking for?',
        help: 'Choose the closest family; you can refine it next.',
      },
      format: {
        title: 'Is your product a dry-mix powder or ready to drink?',
        help: 'The recommended type of flavouring is not the same.',
      },
      natural: {
        title: 'Do you want a natural flavouring?',
        help: 'Useful if your label highlights natural ingredients.',
      },
      product: {
        title: 'What type of product is it for?',
        help: 'Some flavourings are designed for a specific use.',
      },
      target: {
        title: 'Who is your product for?',
        help: 'The recommended taste profile depends on your consumers.',
      },
      tasteMode: {
        title: 'One flavour or a pairing?',
        help: "You'll choose the flavour right after.",
      },
      note: {
        title: 'Which flavour?',
        help: 'Choose the note that should lead. Not listed? Type it in “Other…”.',
      },
      noteBase: {
        title: 'Which main note?',
        help: "I'll then suggest what pairs with it.",
      },
      pairing: {
        title: 'What pairs with {phrase}',
        help: 'Proven pairings in beverages. Choose the one that speaks to you.',
      },
    },
    noteTitles: {
      'fruits-rouges': 'Which red berries?',
      agrumes: 'Which citrus fruit?',
      'fruits-tropicaux': 'Which tropical fruit?',
      'fruits-du-verger': 'Which orchard fruit?',
      vanille: 'Which vanilla?',
      chocolat: 'Which chocolate note?',
      'cafe-caramel': 'Coffee or caramel?',
      'menthe-plantes': 'Which herb or spice?',
      fruite: 'Which fruit?',
    },
    copy: {
      source: 'Synthetic demo catalogue',
      routing: {
        auto: 'Standard order: confirmed immediately at list price.',
        review:
          'Large volume: your order goes to the Givaudan sales team, who confirm price and schedule within 24 business hours. Nothing to re-enter.',
        sample: 'Sample request sent, no prior approval needed.',
        expert:
          'Your request goes to a Givaudan expert with its summary. Nothing to repeat.',
        promise: 'Reply within 24 business hours',
        reviewPack:
          'Pack size to check: your order goes to the Givaudan sales team, who confirm price and schedule within 24 business hours. Nothing to re-enter.',
        reviewMoq:
          'Below the minimum order of the spec sheet: your order goes to the Givaudan sales team, who confirm within 24 business hours. Nothing to re-enter.',
      },
      expertFollow: 'A Givaudan expert is following your project',
      accordExpert: 'Pairing to refine with an expert',
      customExpert: 'an expert will confirm',
      historyNone:
        "I can't find this order in your history: just describe the flavour you're looking for.",
      volumeUnknown: 'Volume to confirm',
      projectTitle: 'Tell me about your project',
      eyebrowLast: 'LAST QUESTION',
    },
    askBack: {
      family: 'Which taste exactly?',
      product: 'For what type of product?',
      format: 'Powder or ready to drink?',
      natural: 'Natural flavouring required or not?',
      target: 'For which consumers?',
      stage:
        'Is the project at test stage, launching or already in production?',
      volume: 'What volumes over 12 months?',
    },
    feedback: {
      0: 'The taste is right',
      1: 'Holds up well in my product',
      2: 'Too sweet',
      3: 'Not intense enough',
      4: 'Tastes too artificial',
      5: "I'd prefer another flavour",
    },
    glossary: {
      arome: {
        term: 'Flavouring',
        definition:
          'The ingredient that gives a product its taste. In food, the right word is “flavouring”, not “scent” or “perfume”.',
      },
      'arome-naturel': {
        term: 'Natural flavouring',
        definition:
          'A flavouring obtained only from natural raw materials (fruit, plants, spices). It lets you write “natural flavouring” on the label.',
      },
      'poudre-a-melanger': {
        term: 'Dry-mix powder',
        definition:
          'A flavouring in powder form, blended dry with your other ingredients. For products sold in sachets or sticks, or mixed in a shaker.',
      },
      'pret-a-boire': {
        term: 'Ready to drink',
        definition:
          'A drink sold already liquid, in a bottle or a can. The flavouring used is liquid and dissolves in the drink.',
      },
      conditionnement: {
        term: 'Pack size',
        definition:
          'The size of the container the flavouring is delivered in: 1 kg, 5 kg, 25 kg. You order whole containers.',
      },
      dosage: {
        term: 'Dosage',
        definition:
          'How much flavouring goes into your product, as a percentage of its weight. At 1%, you need 10 g of flavouring per 1 kg of product.',
      },
      'mention-etiquette': {
        term: 'Label declaration',
        definition:
          'What you can write in your product’s ingredient list, for example “natural strawberry flavouring”.',
      },
      'tarif-catalogue': {
        term: 'List price',
        definition:
          'Price per kilo, excluding VAT, shown on the spec sheet. In this demo, prices are fictional.',
      },
      delai: {
        term: 'Lead time',
        definition:
          'Number of business days between your order confirmation and the estimated delivery.',
      },
      'minimum-de-commande': {
        term: 'Minimum order',
        definition: 'The smallest quantity you can order for a flavour.',
      },
      echantillon: {
        term: 'Sample',
        definition:
          'A small quantity prepared by the lab so you can test the flavouring in your own recipe before ordering.',
      },
      'note-des-proteines': {
        term: 'Protein off-note',
        definition:
          'The aftertaste proteins leave in a drink. Some flavourings are formulated to mask it.',
      },
      allergenes: {
        term: 'Allergens',
        definition:
          'Ingredients that must be declared (milk, nuts, soy). The spec sheet lists those the flavouring contains.',
      },
    },
    notes: {
      fraise: { l: 'Strawberry', p: 'strawberry' },
      framboise: { l: 'Raspberry', p: 'raspberry' },
      cassis: { l: 'Blackcurrant', p: 'blackcurrant' },
      cerise: { l: 'Cherry', p: 'cherry' },
      groseille: { l: 'Redcurrant', p: 'redcurrant' },
      mure: { l: 'Blackberry', p: 'blackberry' },
      myrtille: { l: 'Blueberry', p: 'blueberry' },
      rhubarbe: { l: 'Rhubarb', p: 'rhubarb' },
      'fruits-rouges-melange': { l: 'Red berry blend', p: 'red berries' },
      citron: { l: 'Lemon', p: 'lemon' },
      'citron-vert': { l: 'Lime', p: 'lime' },
      orange: { l: 'Orange', p: 'orange' },
      pamplemousse: { l: 'Grapefruit', p: 'grapefruit' },
      yuzu: { l: 'Yuzu', p: 'yuzu' },
      'orange-sanguine': { l: 'Blood orange', p: 'blood orange' },
      bergamote: { l: 'Bergamot', p: 'bergamot' },
      mangue: { l: 'Mango', p: 'mango' },
      passion: { l: 'Passion fruit', p: 'passion fruit' },
      ananas: { l: 'Pineapple', p: 'pineapple' },
      coco: { l: 'Coconut', p: 'coconut' },
      litchi: { l: 'Lychee', p: 'lychee' },
      tamarin: { l: 'Tamarind', p: 'tamarind' },
      peche: { l: 'Peach', p: 'peach' },
      abricot: { l: 'Apricot', p: 'apricot' },
      pomme: { l: 'Apple', p: 'apple' },
      poire: { l: 'Pear', p: 'pear' },
      vanille: { l: 'Vanilla', p: 'vanilla' },
      chocolat: { l: 'Chocolate', p: 'chocolate' },
      cacao: { l: 'Cocoa', p: 'cocoa' },
      noisette: { l: 'Hazelnut', p: 'hazelnut' },
      cafe: { l: 'Coffee', p: 'coffee' },
      caramel: { l: 'Caramel', p: 'caramel' },
      menthe: { l: 'Mint', p: 'mint' },
      basilic: { l: 'Basil', p: 'basil' },
      gingembre: { l: 'Ginger', p: 'ginger' },
      rose: { l: 'Rose', p: 'rose' },
      'the-vert': { l: 'Green tea', p: 'green tea' },
      cannelle: { l: 'Cinnamon', p: 'cinnamon' },
      violette: { l: 'Violet', p: 'violet' },
      hibiscus: { l: 'Hibiscus', p: 'hibiscus' },
      verveine: { l: 'Verbena', p: 'verbena' },
      sureau: { l: 'Elderflower', p: 'elderflower' },
      cardamome: { l: 'Cardamom', p: 'cardamom' },
      'piment-doux': { l: 'Mild chilli', p: 'mild chilli' },
      concombre: { l: 'Cucumber', p: 'cucumber' },
    },
    needs: {
      product: {
        'boisson-proteinee': 'Mask the protein taste and hold up in a shaker',
        'eau-aromatisee':
          'A clean, light fruit that never weighs the water down',
        soda: 'A bold taste that holds up with the bubbles',
        'boisson-energisante':
          'Cover the bitterness of caffeine and stay lively',
        'produit-laitier': 'Round and creamy, stable with milk',
        'boisson-vegetale': 'Cover the cereal or legume note',
        'the-infusion': 'Stay delicate and respect the tea',
      },
      target: {
        sportifs: 'Clean, fresh tastes during and after exercise',
        famille: 'Gentle and reassuring, allergen-free',
        'grand-public': 'Easy to like, for the widest audience',
        premium: 'Subtle and authentic, with a natural claim',
      },
    },
    pairs: {
      fraise: {
        rhubarbe: 'The seasonal duo, tangy and fruity',
        vanille: 'Round and creamy, milkshake-style',
        'citron-vert': 'The zest lifts the fruit and lightens the sweetness',
        basilic: 'A green, peppery note with a cocktail feel',
        rose: 'Floral and delicate, for a premium range',
      },
      framboise: {
        rose: 'The signature duo of great pastry chefs',
        citron: 'Lemon acidity lengthens the fruit',
        chocolat: 'Fruity and intense, a dessert classic',
        litchi: 'Floral and juicy, patisserie-inspired',
        menthe: 'Bright and thirst-quenching, ideal in flavoured water',
      },
      cassis: {
        violette: 'Floral and deep, a confectioner’s duo',
        mure: 'Two dark berries for more depth',
        pomme: 'Apple stretches and refreshes blackcurrant',
        vanille: 'Rounds off the sharp edge of blackcurrant',
        gingembre: 'The heat of ginger lifts the fruit',
      },
      cerise: {
        vanille: 'The great soft-drink classic',
        chocolat: 'Rich and fruity, Black Forest-style',
        'citron-vert': 'Lime brightens the cherry',
        cannelle: 'Warm and spiced, a winter mood',
      },
      groseille: {
        framboise: 'Two tangy fruits in harmony',
        menthe: 'Bright and very thirst-quenching',
        vanille: 'Softens the marked acidity of redcurrant',
        rose: 'Floral and tangy, very delicate',
      },
      mure: {
        pomme: 'The crumble duo, in a drink',
        cassis: 'Two dark berries for more depth',
        citron: 'Lemon underlines the fruit',
        vanille: 'Round and comforting',
        violette: 'Floral and dark, truly original',
      },
      myrtille: {
        framboise: 'The best-loved berry blend',
        citron: 'Lemon wakes up the blueberry',
        vanille: 'Round and soft, patisserie-style',
        violette: 'Floral and blue-toned, truly original',
      },
      rhubarbe: {
        fraise: 'The seasonal duo, tangy and fruity',
        pomme: 'Crisp and tangy, very thirst-quenching',
        vanille: 'Rounds off the acidity, crumble-style',
        gingembre: 'Bright and spicy, craft-style',
        rose: 'Floral and tangy, very refined',
      },
      'fruits-rouges-melange': {
        vanille: 'Round and creamy, ideal in a milky drink',
        'citron-vert': 'Brighter, less sweet on the palate',
        menthe: 'A fresh lift for red berries',
        chocolat: 'Fruity and intense, dessert-style',
        basilic: 'A green touch, more grown-up',
      },
      citron: {
        gingembre: 'Spicy and zesty, very thirst-quenching',
        menthe: 'The most refreshing duo',
        'the-vert': 'Lemon iced tea, more refined',
        vanille: 'Soft and zesty, lemon tart-style',
        basilic: 'Herbal and zesty, chef’s lemonade-style',
      },
      'citron-vert': {
        menthe: 'Clean and fresh, mojito-style',
        gingembre: 'Bright and spicy, very invigorating',
        coco: 'Soft and exotic, island-style',
        fraise: 'Fruity and tangy, very thirst-quenching',
        'piment-doux': 'A gentle heat, very much on trend',
      },
      orange: {
        cannelle: 'Warm and spiced, a winter classic',
        chocolat: 'Chocolate orange, in a drink',
        vanille: 'Round and soft, ice-cream style',
        gingembre: 'Invigorating and sunny',
        cardamome: 'Spiced and fragrant, very refined',
      },
      pamplemousse: {
        orange: 'A balanced citrus blend',
        rose: 'Floral and bitter, very chic',
        basilic: 'Herbal and bitter, tonic-style',
        gingembre: 'Spicy and zesty, very invigorating',
      },
      yuzu: {
        'the-vert': 'The Japanese duo, fine and fresh',
        gingembre: 'Bright, zesty, very invigorating',
        peche: 'Round and zesty, ideal in iced tea',
        framboise: 'Tangy and fruity, very modern',
        menthe: 'Zesty and minty, very thirst-quenching',
      },
      'orange-sanguine': {
        bergamote: 'Two Sicilian citrus fruits, bitter and fragrant',
        vanille: 'Round and soft, sorbet-style',
        gingembre: 'Bright and invigorating, very thirst-quenching',
        cardamome: 'Spiced and fragrant, very refined',
        chocolat: 'Chocolate orange, with more zing',
      },
      bergamote: {
        'orange-sanguine': 'Two Sicilian citrus fruits, bitter and fragrant',
        'the-vert': 'The scent of Earl Grey, fresher',
        citron: 'Zesty and bright, very thirst-quenching',
        rose: 'Floral and zesty, very elegant',
        vanille: 'Soft and fragrant, very refined',
      },
      mangue: {
        passion: 'The ultimate tropical duo',
        'citron-vert': 'Lime lightens the mango',
        coco: 'Creamy and exotic, smoothie-style',
        'piment-doux': 'A gentle heat that wakes up the fruit',
        gingembre: 'Spicy and sunny',
      },
      passion: {
        mangue: 'The ultimate tropical duo',
        vanille: 'Round and fragrant, very indulgent',
        'citron-vert': 'Even brighter and more thirst-quenching',
        coco: 'Soft and exotic, island-style',
        framboise: 'Tangy and fruity, very bright',
      },
      ananas: {
        coco: 'The island cocktail, alcohol-free',
        gingembre: 'Spicy and juicy, very invigorating',
        menthe: 'Juicy and refreshing',
        vanille: 'Round and soft, roasted-pineapple style',
        'piment-doux': 'Sweet and spicy, very much on trend',
      },
      coco: {
        ananas: 'The island cocktail, alcohol-free',
        'citron-vert': 'Lime lightens the coconut',
        mangue: 'Creamy and exotic',
        chocolat: 'Indulgent and nostalgic, confectionery-style',
        cafe: 'Soft and roasted, coffee-shop style',
      },
      litchi: {
        rose: 'The floral duo of great pastry chefs',
        framboise: 'Floral and fruity, patisserie-inspired',
        'citron-vert': 'Lime brightens the lychee',
        'the-vert': 'Fine and fragrant, ideal in iced tea',
      },
      tamarin: {
        'piment-doux': 'Sweet-sour and spicy, Mexican-style',
        'citron-vert': 'Lime wakes up the acidity of the fruit',
        mangue: 'Fruity and tangy, street-food style',
        gingembre: 'Tangy and spicy, very invigorating',
        cannelle: 'Warm and fruity, chutney-style',
      },
      peche: {
        'the-vert': 'Peach iced tea, more refined',
        abricot: 'Two orchard fruits, round and velvety',
        vanille: 'Round and soft, peach Melba-style',
        verveine: 'Herbal and soft, very soothing',
        basilic: 'Soft and herbal, very summery',
      },
      abricot: {
        peche: 'Two orchard fruits, round and velvety',
        vanille: 'Round and velvety, tart-style',
        gingembre: 'Ginger wakes up the fruit',
        cardamome: 'Spiced and fruity, very refined',
      },
      pomme: {
        cannelle: 'The apple pie duo',
        caramel: 'Tangy and melting, toffee-apple style',
        gingembre: 'Bright and invigorating, very thirst-quenching',
        poire: 'Two orchard fruits, soft and juicy',
        sureau: 'Floral and light, very Nordic',
      },
      poire: {
        vanille: 'Soft and creamy, very comforting',
        chocolat: 'The poire Belle-Hélène duo',
        cannelle: 'Warming, a winter classic',
        gingembre: 'Juicy and spicy, very invigorating',
        sureau: 'Floral and delicate, very fresh',
      },
      vanille: {
        caramel: 'Soft and round, crème brûlée-style',
        cafe: 'The coffee-shop vanilla latte',
        fraise: 'The milkshake duo',
        noisette: 'Patisserie-style and comforting',
        coco: 'Soft and exotic, very much on trend',
      },
      chocolat: {
        noisette: 'Praline, in a drink',
        menthe: 'Fresh and intense, a great classic',
        orange: 'Chocolate orange, in a drink',
        caramel: 'Round and melting, very nostalgic',
        'piment-doux': 'Warm and spiced, Maya-style',
      },
      cacao: {
        cafe: 'Mocha, intense and roasted',
        vanille: 'Softens the bitterness of cocoa',
        noisette: 'Round and roasted, very indulgent',
        cannelle: 'Warm and spiced, Mexican-style',
        menthe: 'Fresh and intense, very clean',
      },
      noisette: {
        chocolat: 'Praline, in a drink',
        cafe: 'Hazelnut coffee, round and roasted',
        caramel: 'Crunchy and melting, very indulgent',
        vanille: 'Patisserie-style and comforting',
        poire: 'Fruity and roasted, very delicate',
      },
      cafe: {
        caramel: 'Round and soft, macchiato-style',
        noisette: 'Round and roasted, a must-have',
        vanille: 'Softer, less bitter',
        cardamome: 'Cardamom coffee, very fragrant',
        chocolat: 'Mocha, intense and round',
      },
      caramel: {
        vanille: 'Soft and round, a must-have',
        cafe: 'Round and roasted, macchiato-style',
        noisette: 'Crunchy and melting, very indulgent',
        pomme: 'Apple brings a tangy touch',
        cannelle: 'Warm and spiced, gingerbread-style',
      },
      menthe: {
        'the-vert': 'Mint tea, thirst-quenching',
        'citron-vert': 'Clean and fresh, mojito-style',
        chocolat: 'Fresh and intense, a great classic',
        framboise: 'Fruity and refreshing',
        gingembre: 'Double freshness, very invigorating',
      },
      basilic: {
        fraise: 'A green, peppery note on the fruit',
        citron: 'Herbal and zesty, very thirst-quenching',
        'citron-vert': 'Green and tangy, cocktail-style',
        peche: 'Soft and herbal, very summery',
        framboise: 'Fruity and green, with a cocktail feel',
      },
      gingembre: {
        citron: 'The tonic shot, bright and zesty',
        'citron-vert': 'Bright and spicy, very invigorating',
        pomme: 'Crisp and spicy, very thirst-quenching',
        mangue: 'Exotic and spicy',
        cannelle: 'Warming, gingerbread-style',
      },
      rose: {
        framboise: 'The signature duo of great pastry chefs',
        litchi: 'Floral and juicy, very refined',
        fraise: 'Fruity and floral, very delicate',
        vanille: 'Soft and floral, Turkish delight-style',
        pamplemousse: 'Floral and bitter, very chic',
      },
      'the-vert': {
        menthe: 'Mint tea, thirst-quenching',
        citron: 'Fine and zesty, the ideal iced tea',
        peche: 'Soft and fruity, very easy to like',
        yuzu: 'The Japanese duo, fine and zesty',
        gingembre: 'Invigorating and lightly spicy',
      },
      cannelle: {
        pomme: 'The apple pie duo',
        orange: 'Warm and spiced, a winter classic',
        vanille: 'Soft and spiced, very comforting',
        cafe: 'The coffee-shop spiced latte',
        chocolat: 'Spiced hot chocolate-style',
      },
      violette: {
        cassis: 'Floral and deep, a confectioner’s duo',
        framboise: 'Floral and fruity, very delicate',
        vanille: 'Soft and floral, confectionery-style',
        citron: 'Lemon brightens the floral note',
      },
      hibiscus: {
        gingembre: 'Spicy and tangy, bissap-style',
        menthe: 'Tangy and minty, very thirst-quenching',
        'citron-vert': 'Even brighter and more invigorating',
        framboise: 'Floral and fruity, very indulgent',
        rose: 'Two flowers, a very chic drink',
      },
      verveine: {
        citron: 'Herbal and zesty, very soothing',
        menthe: 'Double freshness, very light',
        peche: 'Soft and fruity, very soothing',
        framboise: 'Herbal and fruity, truly original',
      },
      sureau: {
        citron: 'Floral and zesty, lemonade-style',
        pomme: 'Floral and crisp, very light',
        poire: 'Soft and floral, very delicate',
        gingembre: 'Floral and spicy, craft-style',
      },
      cardamome: {
        cafe: 'Cardamom coffee, very fragrant',
        vanille: 'Round and spiced, very warming',
        orange: 'Spiced and sunny',
        rose: 'Floral and spiced, Middle Eastern-style',
      },
      'piment-doux': {
        mangue: 'A gentle heat that wakes up the mango',
        ananas: 'Sweet and spicy, very much on trend',
        chocolat: 'Warm and spiced, Maya-style',
        'citron-vert': 'Bright and lightly spicy',
      },
      concombre: {
        sureau: 'The floral, green duo of English cordials',
        'citron-vert': 'Green and bright, very thirst-quenching',
        menthe: 'Double freshness, spa-style',
        basilic: 'Herbal and crisp, garden-style',
        yuzu: 'Zesty and green, very modern',
      },
    },
    refs: {
      'SYN-FR-101': {
        n: 'Indulgent red berries',
        d: 'Natural red berry flavouring, round and indulgent, formulated for powdered drink mixes.',
      },
      'SYN-FR-102': {
        n: 'Tangy red berries',
        d: 'Bright natural red berry flavouring, led by raspberry and redcurrant.',
      },
      'SYN-FR-103': {
        n: 'Strawberry candy',
        d: 'Soft, sweet strawberry flavouring, confectionery-style, for powders to mix with water.',
      },
      'SYN-FR-111': {
        n: 'Fresh raspberry',
        d: 'Clean, juicy natural raspberry flavouring for ready-to-drink beverages.',
      },
      'SYN-FR-112': {
        n: 'Wild strawberry',
        d: 'Soft, fragrant natural strawberry flavouring, designed for dairy and plant-based bases.',
      },
      'SYN-FR-113': {
        n: 'Morello cherry',
        d: 'Intense cherry flavouring, morello-style, for sodas and energy drinks.',
      },
      'SYN-AG-201': {
        n: 'Zesty lemon',
        d: 'Bright natural lemon flavouring with fresh zest notes, for powders to mix with water.',
      },
      'SYN-AG-202': {
        n: 'Sweet orange',
        d: 'Round, juicy natural orange flavouring that softens protein powders.',
      },
      'SYN-AG-203': {
        n: 'Citrus tonic',
        d: 'Sparkling citrus flavouring, lemon and grapefruit, for powdered energy drinks.',
      },
      'SYN-AG-211': {
        n: 'Sicilian lemon',
        d: 'Fresh, clean natural lemon flavouring for flavoured waters, sodas and iced teas.',
      },
      'SYN-AG-212': {
        n: 'Yuzu and mandarin',
        d: 'Delicate natural yuzu flavouring lifted with mandarin, for premium beverages.',
      },
      'SYN-AG-213': {
        n: 'Orange soda',
        d: 'Bold, sweet orange flavouring, soda-style.',
      },
      'SYN-VA-301': {
        n: 'Bourbon vanilla',
        d: 'Round, creamy natural Bourbon vanilla flavouring, formulated for powdered drink mixes.',
      },
      'SYN-VA-302': {
        n: 'Sweet vanilla',
        d: 'Soft, sweet vanilla flavouring, cost-effective, for powdered drink mixes.',
      },
      'SYN-VA-303': {
        n: 'Vanilla pod',
        d: 'Natural vanilla flavouring with pod notes, woody and low in sweetness, for premium powders.',
      },
      'SYN-VA-311': {
        n: 'Vanilla cream',
        d: 'Creamy natural vanilla flavouring for ready-to-drink dairy and plant-based beverages.',
      },
      'SYN-VA-312': {
        n: 'Milky vanilla',
        d: 'Soft vanilla flavouring, vanilla-milk style, for ready-to-drink beverages.',
      },
      'SYN-VA-313': {
        n: 'Floral vanilla',
        d: 'Delicate, floral natural vanilla flavouring for infusions and light drinks.',
      },
      'SYN-CH-401': {
        n: 'Intense dark chocolate',
        d: 'Powerful, round natural cocoa flavouring, formulated for protein powders.',
      },
      'SYN-CH-402': {
        n: 'Milk chocolate',
        d: 'Soft, indulgent milk chocolate flavouring for powdered drink mixes.',
      },
      'SYN-CH-403': {
        n: 'Chocolate hazelnut',
        d: 'Indulgent natural cocoa and roasted hazelnut flavouring for powdered drink mixes.',
      },
      'SYN-CH-411': {
        n: 'Pure cocoa',
        d: 'Bold, low-sweetness natural cocoa flavouring for ready-to-drink dairy and plant-based beverages.',
      },
      'SYN-CH-412': {
        n: 'Milky chocolate',
        d: 'Creamy milk chocolate flavouring for ready-to-drink dairy beverages.',
      },
      'SYN-CH-413': {
        n: 'Cocoa hazelnut',
        d: 'Round, indulgent natural cocoa and hazelnut flavouring for ready-to-drink plant-based beverages.',
      },
      'SYN-TR-501': {
        n: 'Mango passion fruit',
        d: 'Natural ripe mango and passion fruit flavouring, round and sunny, for powdered drink mixes.',
      },
      'SYN-TR-502': {
        n: 'Pineapple coconut',
        d: 'Soft, sweet pineapple and coconut flavouring for powders to mix with water.',
      },
      'SYN-TR-503': {
        n: 'Passion fruit',
        d: 'Bright, tangy natural passion fruit flavouring for powders to mix with water.',
      },
      'SYN-TR-511': {
        n: 'Ripe mango',
        d: 'Juicy, sweet natural mango flavouring for ready-to-drink beverages.',
      },
      'SYN-TR-512': {
        n: 'Passion fruit lychee',
        d: 'Fresh, fragrant natural passion fruit and lychee flavouring for flavoured waters and iced teas.',
      },
      'SYN-TR-513': {
        n: 'Tropical punch',
        d: 'Mango, pineapple and orange flavouring, bold and sweet, for sodas and energy drinks.',
      },
      'SYN-VE-601': {
        n: 'Green apple',
        d: 'Crisp, tangy natural green apple flavouring for powders to mix with water.',
      },
      'SYN-VE-602': {
        n: 'Peach apricot',
        d: 'Round, velvety natural peach and apricot flavouring for powdered drink mixes.',
      },
      'SYN-VE-611': {
        n: 'White peach',
        d: 'Juicy natural white peach flavouring, designed for iced teas and flavoured waters.',
      },
      'SYN-VE-612': {
        n: 'Apple pear',
        d: 'Soft, delicate natural apple and pear flavouring for flavoured waters and plant-based drinks.',
      },
      'SYN-VE-613': {
        n: 'Sparkling apple',
        d: 'Bold, sweet green apple flavouring, soda-style.',
      },
      'SYN-CC-701': {
        n: 'Arabica coffee',
        d: 'Intense, clean natural roasted coffee flavouring for powdered drink mixes.',
      },
      'SYN-CC-702': {
        n: 'Salted butter caramel',
        d: 'Indulgent caramel flavouring with a hint of salted butter, for powdered drink mixes.',
      },
      'SYN-CC-703': {
        n: 'Golden caramel',
        d: 'Round, light natural caramel flavouring for dairy and plant-based powders.',
      },
      'SYN-CC-711': {
        n: 'Café latte',
        d: 'Soft, creamy natural coffee flavouring for ready-to-drink dairy beverages.',
      },
      'SYN-CC-712': {
        n: 'Toffee caramel',
        d: 'Sweet caramel flavouring, toffee-style, for ready-to-drink beverages.',
      },
      'SYN-CC-713': {
        n: 'Cold brew coffee',
        d: 'Natural cold brew coffee flavouring, low in bitterness, for ready-to-drink beverages.',
      },
      'SYN-MP-801': {
        n: 'Fresh mint',
        d: 'Fresh, clean natural spearmint flavouring for powders to mix with water.',
      },
      'SYN-MP-802': {
        n: 'Icy mint',
        d: 'Very fresh mint flavouring with a cooling effect, for energy and protein powders.',
      },
      'SYN-MP-803': {
        n: 'Gentle verbena',
        d: 'Lemony, soft and soothing natural verbena flavouring for instant infusions.',
      },
      'SYN-MP-811': {
        n: 'Mint verbena',
        d: 'Fresh, light natural mint and verbena flavouring for iced teas and flavoured waters.',
      },
      'SYN-MP-812': {
        n: 'Hibiscus flower',
        d: 'Floral, tangy natural hibiscus flavouring for infusions and flavoured waters.',
      },
      'SYN-MP-813': {
        n: 'Frosted mint',
        d: 'Icy, very refreshing mint flavouring for sodas and energy drinks.',
      },
      'SYN-FR-121': {
        n: 'Strawberry basil',
        d: 'Natural juicy strawberry flavouring lifted with fresh basil, for sparkling drinks and flavoured waters.',
      },
      'SYN-FR-122': {
        n: 'Strawberry vanilla',
        d: 'Round, creamy natural strawberry and vanilla flavouring, milkshake-style, for dairy and plant-based powders.',
      },
      'SYN-FR-123': {
        n: 'Raspberry rose',
        d: 'Delicate, fragrant natural raspberry and rose petal flavouring for flavoured waters and iced teas.',
      },
      'SYN-FR-124': {
        n: 'Blackcurrant violet',
        d: 'Deep, floral natural blackcurrant and violet flavouring for craft sodas and flavoured waters.',
      },
      'SYN-FR-125': {
        n: 'Strawberry rhubarb',
        d: 'Tangy, fruity natural strawberry and rhubarb flavouring for sodas and flavoured waters.',
      },
      'SYN-AG-221': {
        n: 'Lemon ginger',
        d: 'Bright, spicy natural lemon and fresh ginger flavouring for energy drinks, sodas and infusions.',
      },
      'SYN-AG-222': {
        n: 'Lime mint',
        d: 'Natural lime and mint flavouring, alcohol-free mojito-style, for sodas and flavoured waters.',
      },
      'SYN-AG-223': {
        n: 'Yuzu green tea',
        d: 'Zesty natural yuzu flavouring on a green tea note, fine and thirst-quenching, for premium iced teas.',
      },
      'SYN-VE-621': {
        n: 'Peach green tea',
        d: 'Natural white peach flavouring on a green tea note, for iced teas and flavoured waters.',
      },
      'SYN-VE-622': {
        n: 'Apple cinnamon',
        d: 'Warming natural baked apple and cinnamon flavouring for instant infusions and plant-based drinks.',
      },
      'SYN-CC-721': {
        n: 'Coffee caramel',
        d: 'Round, indulgent natural roasted coffee and golden caramel flavouring for ready-to-drink dairy and plant-based beverages.',
      },
      'SYN-CC-722': {
        n: 'Hazelnut coffee',
        d: 'Round, roasted natural coffee and roasted hazelnut flavouring for powdered drink mixes.',
      },
      'SYN-TR-522': {
        n: 'Coconut pineapple',
        d: 'Soft, exotic coconut and pineapple flavouring, island-cocktail style, for sodas and plant-based drinks.',
      },
      'SYN-TR-523': {
        n: 'Mango and mild chilli',
        d: 'Natural ripe mango flavouring with a hint of mild chilli, for sodas and energy drinks.',
      },
      'SYN-VA-304': {
        n: 'Light vanilla',
        d: 'Drier natural Bourbon vanilla flavouring, less sweet on the palate, for powdered drink mixes.',
      },
      'SYN-VA-305': {
        n: 'Madagascar vanilla',
        d: 'Intense, deep natural Madagascar vanilla flavouring with woody notes, for powdered drink mixes.',
      },
      'SYN-FR-104': {
        n: 'Intense red berries',
        d: 'Concentrated natural red berry flavouring, fruitier and more intense, for powdered drink mixes.',
      },
      'SYN-FR-105': {
        n: 'Light red berries',
        d: 'Lighter natural red berry flavouring, less sweet on the palate, for powdered drink mixes.',
      },
    },
    desc: {
      fraise: 'strawberry',
      framboise: 'raspberry',
      cassis: 'blackcurrant',
      sucre: 'sweet',
      groseille: 'redcurrant',
      cranberry: 'cranberry',
      acidule: 'tangy',
      bonbon: 'candy',
      vanille: 'vanilla',
      'fruit-frais': 'fresh fruit',
      'legerement-acidule': 'lightly tangy',
      'fraise-des-bois': 'wild strawberry',
      creme: 'cream',
      cerise: 'cherry',
      griotte: 'morello cherry',
      'amande-amere': 'bitter almond',
      citron: 'lemon',
      zeste: 'zest',
      'citron-vert': 'lime',
      orange: 'orange',
      mandarine: 'mandarin',
      pamplemousse: 'grapefruit',
      'amertume-legere': 'light bitterness',
      'citron-jaune': 'lemon',
      frais: 'fresh',
      yuzu: 'yuzu',
      floral: 'floral',
      petillant: 'sparkling',
      'vanille-bourbon': 'Bourbon vanilla',
      'caramel-leger': 'light caramel',
      'sucre-glace': 'icing sugar',
      biscuit: 'biscuit',
      'gousse-de-vanille': 'vanilla pod',
      boise: 'woody',
      epice: 'spicy',
      'creme-anglaise': 'custard',
      'lait-sucre': 'sweetened milk',
      caramel: 'caramel',
      fleur: 'blossom',
      'amande-douce': 'sweet almond',
      cacao: 'cocoa',
      'chocolat-noir': 'dark chocolate',
      torrefie: 'roasted',
      'chocolat-au-lait': 'milk chocolate',
      lacte: 'milky',
      'noisette-grillee': 'roasted hazelnut',
      praline: 'praline',
      feve: 'cocoa bean',
      noisette: 'hazelnut',
      mangue: 'mango',
      'fruit-de-la-passion': 'passion fruit',
      peche: 'peach',
      ananas: 'pineapple',
      'noix-de-coco': 'coconut',
      agrumes: 'citrus',
      litchi: 'lychee',
      rose: 'rose',
      'pomme-verte': 'green apple',
      abricot: 'apricot',
      miel: 'honey',
      'peche-blanche': 'white peach',
      pomme: 'apple',
      poire: 'pear',
      'fleur-de-sureau': 'elderflower',
      cafe: 'coffee',
      'cacao-leger': 'light cocoa',
      beurre: 'butter',
      'fleur-de-sel': 'fleur de sel',
      'sucre-roux': 'brown sugar',
      toffee: 'toffee',
      'fruit-sec': 'dried fruit',
      'menthe-verte': 'spearmint',
      chlorophylle: 'chlorophyll',
      'menthe-poivree': 'peppermint',
      menthol: 'menthol',
      eucalyptus: 'eucalyptus',
      verveine: 'verbena',
      citronnelle: 'lemongrass',
      menthe: 'mint',
      hibiscus: 'hibiscus',
      'fruits-rouges': 'red berries',
      basilic: 'basil',
      'note-verte': 'green note',
      'litchi-leger': 'light lychee',
      violette: 'violet',
      rhubarbe: 'rhubarb',
      gingembre: 'ginger',
      'the-vert': 'green tea',
      cannelle: 'cinnamon',
      'piment-doux': 'mild chilli',
      'creme-legere': 'light cream',
      'vanille-de-madagascar': 'Madagascar vanilla',
      mure: 'blackberry',
    },
    mentions: {
      'arome-naturel-de-fruits-rouges': 'Natural red berry flavouring',
      'arome-naturel-de-framboise': 'Natural raspberry flavouring',
      'arome-naturel-de-fraise': 'Natural strawberry flavouring',
      'arome-naturel-de-citron': 'Natural lemon flavouring',
      'arome-naturel-d-orange': 'Natural orange flavouring',
      'arome-naturel-d-agrumes': 'Natural citrus flavouring',
      'arome-naturel-de-vanille': 'Natural vanilla flavouring',
      'arome-naturel-de-cacao': 'Natural cocoa flavouring',
      'arome-naturel-de-fruit-de-la-passion':
        'Natural passion fruit flavouring',
      'arome-naturel-de-mangue': 'Natural mango flavouring',
      'arome-naturel-de-pomme': 'Natural apple flavouring',
      'arome-naturel-de-peche': 'Natural peach flavouring',
      'arome-naturel-de-cafe': 'Natural coffee flavouring',
      'arome-naturel-de-caramel': 'Natural caramel flavouring',
      'arome-naturel-de-menthe': 'Natural mint flavouring',
      'arome-naturel-de-verveine': 'Natural verbena flavouring',
      'arome-naturel-d-hibiscus': 'Natural hibiscus flavouring',
      'arome-naturel-de-fraise-et-basilic':
        'Natural strawberry and basil flavouring',
      'arome-naturel-de-fraise-et-vanille':
        'Natural strawberry and vanilla flavouring',
      'arome-naturel-de-framboise-et-rose':
        'Natural raspberry and rose flavouring',
      'arome-naturel-de-cassis-et-violette':
        'Natural blackcurrant and violet flavouring',
      'arome-naturel-de-fraise-et-rhubarbe':
        'Natural strawberry and rhubarb flavouring',
      'arome-naturel-de-citron-et-gingembre':
        'Natural lemon and ginger flavouring',
      'arome-naturel-de-citron-vert-et-menthe':
        'Natural lime and mint flavouring',
      'arome-naturel-de-yuzu-et-the-vert':
        'Natural yuzu and green tea flavouring',
      'arome-naturel-de-peche-et-the-vert':
        'Natural peach and green tea flavouring',
      'arome-naturel-de-pomme-et-cannelle':
        'Natural apple and cinnamon flavouring',
      'arome-naturel-de-cafe-et-caramel':
        'Natural coffee and caramel flavouring',
      'arome-naturel-de-cafe-et-noisette':
        'Natural coffee and hazelnut flavouring',
      'arome-naturel-de-mangue-et-piment':
        'Natural mango and chilli flavouring',
    },
    companies: {
      'pme-boissons': 'Beverage manufacturing',
      'kinea-nutrition': 'Sports nutrition',
      'laiterie-val-fleuri': 'Dairy manufacturing',
      'atelier-the-clair': 'Organic tea drinks',
      'sources-reunies': 'Bottling for private labels',
      'brasserie-quai-nord': 'Craft brewery and lemonade maker',
      'avena-vegetal': 'Plant-based drinks manufacturing',
      'maison-solene': 'Syrups and infusions',
      'pulpe-et-zeste': 'Juices and fruit drinks',
      'biscuiterie-moulin-vert': 'Biscuit maker',
      'nectars-des-alpes': 'Fruit juices and nectars',
      'cidrerie-du-bocage': 'Ciders and sparkling drinks',
      'vitalis-boissons': 'Functional drinks',
      'fermente-et-cie': 'Kombucha and fermented drinks',
    },
    reps: {
      'camille-roux': 'Key account manager',
      'thomas-nguyen': 'Key account manager',
      'lea-bernard': 'Beverage application expert',
    },
    repRegions: {
      'camille-roux': 'South-East',
      'thomas-nguyen': 'North',
      'lea-bernard': 'France',
    },
    units: {
      'sachet-30g': '30 g sachet',
      'pot-500g': '500 g tub',
      'pot-1kg': '1 kg tub',
      'canette-25cl': '25 cl can',
      'bouteille-33cl': '33 cl bottle',
      'bouteille-50cl': '50 cl bottle',
      'bouteille-1l': '1 L bottle',
    },
    unitNouns: {
      sachet: { s: 'sachet', p: 'sachets' },
      pot: { s: 'tub', p: 'tubs' },
      canette: { s: 'can', p: 'cans' },
      bouteille: { s: 'bottle', p: 'bottles' },
      brique: { s: 'carton', p: 'cartons' },
      gourde: { s: 'pouch', p: 'pouches' },
      stick: { s: 'stick', p: 'sticks' },
      dosette: { s: 'pod', p: 'pods' },
      shaker: { s: 'shaker', p: 'shakers' },
      boite: { s: 'box', p: 'boxes' },
      unite: { s: 'unit', p: 'units' },
      piece: { s: 'piece', p: 'pieces' },
      dose: { s: 'dose', p: 'doses' },
      portion: { s: 'serving', p: 'servings' },
      litre: { s: 'litre', p: 'litres' },
      hectolitre: { s: 'hectolitre', p: 'hectolitres' },
    },
    months: {
      0: 'January',
      1: 'February',
      2: 'March',
      3: 'April',
      4: 'May',
      5: 'June',
      6: 'July',
      7: 'August',
      8: 'September',
      9: 'October',
      10: 'November',
      11: 'December',
    },
    msg: {
      mention: { natural: 'Natural flavouring', plain: 'Flavouring' },
      formatShort: { poudre: 'Powder', 'pret-a-boire': 'Ready to drink' },
      refSource: 'Synthetic demo catalogue, spec sheet {id}',
      headcount: { one: '{n} employee', other: '{n} employees' },
      registry: {
        none: 'Company register (simulated): company not found',
        line: 'Company register (simulated): {activity} · {headcount} · {city}',
      },
      word: { or: 'or', and: 'and', fruity: 'fruity' },
      termNote: {
        parfum:
          'In food, we say “flavouring” rather than “scent”: that is exactly what I’m looking for.',
        gout: 'What gives your product its taste is a food flavouring: that is what I’m looking for.',
        truc: 'Understood: you’re looking for a food flavouring.',
        ados: 'I’m counting teenagers and young adults as the “General public” target.',
      },
      understood: {
        choices: '{list} (to confirm)',
        without: 'No {family}',
        profile: '{profile} profile',
        accord: '{taste} pairing',
        custom: 'Custom: {text}',
        boisson: 'Drink',
      },
      volume: {
        perPeriod: '{stated} {unit} per {period}, i.e. {units} a year',
        perYear: '{units} {unit} a year',
        plain: '{units} {unit}',
      },
      period: {
        mois: 'month',
        semaine: 'week',
        jour: 'day',
        trimestre: 'quarter',
      },
      mentionOf: 'natural {x} flavouring',
      poss: { f: 'your', m: 'your', reference: 'flavour' },
      suggest: {
        juice: 'Juices and nectars: same flavourings as flavoured waters',
        smoothie: 'Smoothie: grouped with dairy drinks',
        vegan: 'Vegan: a recipe criterion, Premium & wellness target',
      },
      eyebrow: '{n} QUESTIONS LEFT',
      possNear: { f: 'your', m: 'your' },
      route: {
        referenceUnknown:
          'Flavour not in the catalogue: a sales rep will check it.',
        quantityInvalid: 'Quantity to confirm before any order.',
        amountThreshold:
          'Amount of {amount} excl. VAT: reaches the sales review threshold ({threshold} excl. VAT).',
        packOffSize:
          'Pack size of {pack} kg not on the spec sheet: {id} comes in {packs}.',
        packOff: 'Pack size not on the spec sheet: {id} comes in {packs}.',
        notMultiple:
          'Quantity of {qty} kg: not a multiple of the {pack} kg pack size.',
        underMoq:
          'Quantity below the minimum order of the spec sheet ({moq} kg).',
        autoAmount:
          'Amount of {amount} excl. VAT, below the sales review threshold ({threshold} excl. VAT).',
        autoPack: 'Standard pack size from spec sheet {id} ({pack} kg).',
      },
      vol: {
        basisRef: 'spec sheet {id}',
        basisAvg: 'catalogue average',
        basisDetail: 'Dosage {dosage} and price {price} from spec sheet {id}',
        noFormat: 'Product format to confirm before converting to kg',
        averageMany: 'Average of {n} compatible spec sheets ({format})',
        averageOne: 'Average of {n} compatible spec sheet ({format})',
        desc: '{units} {unit} of {size}',
        descNoSize: '{units} {unit}',
      },
      pot: {
        label: {
          value: 'Estimated annual volume',
          stage: 'Project stage',
          company: 'Company size',
          horizon: 'Launch horizon',
          category: 'Growing category',
          history: 'Order history',
        },
        valueDetail:
          '≈ {eur} a year at list price: {description}{assumed}, i.e. {kg} kg of flavouring ({basis})',
        assumed: ' (format assumed)',
        valuePhrase: 'about {eur} a year at list price',
        valueUnknown: 'Volume to confirm: not counted for now',
        stageUnknown: 'Stage not specified',
        stagePhrase: {
          launchIn: 'launch planned within {horizon}',
          launch: 'launch under way',
          production: 'product already in production',
          test: 'project at test stage',
        },
        companyNone: 'Company not found in the register (simulated)',
        companyDetail:
          '{headcount} according to the company register (simulated)',
        companyPhrase: 'company of {headcount}',
        horizonProduction: 'Already in production: immediate need',
        horizonDetail: 'Launch planned within {horizon}',
        horizonPhrase: 'deadline within {horizon}',
        horizonNone: 'Launch date not specified',
        categoryTop:
          'Spec sheet {id}: the most reordered flavour in the catalogue (out of {n})',
        categoryRank:
          'Spec sheet {id}: {rank} most reordered flavour in the catalogue (out of {n})',
        categoryPhraseTop:
          'one of the most reordered flavours in the catalogue',
        categoryPhrase: 'a regularly reordered flavour in the catalogue',
        categoryNone: 'Flavour not identified',
        historyNone: 'No previous orders: new client',
        historyOne: '1 previous order',
        historyMany: '{n} previous orders',
        historyPhrase: 'already an active client',
        brakeTest: 'project still at test stage',
        brakeVolume: 'volume to confirm',
        brakeModest: 'annual volume still modest',
        head: {
          strategique: 'Strategic potential',
          croissance: 'Growth potential',
          decouverte: 'Potential to explore',
        },
        sentence: '{head} ({score}/100): {body}.',
        but: ', but {brakes}',
        fewSignals: 'few signals so far',
      },
      email: {
        hello: 'Hello,',
        thanks: 'Many thanks in advance,',
        subject: 'Information request about your flavourings',
        ask: 'Could you tell me what you can offer, and at what price?',
        empty: "I'm looking for a flavouring for one of my products.",
        lookingFor: "I'm looking for {x}.",
        lookingForThis: "I'm looking for the following: {x}.",
        reorderSubject: 'New order: {name}',
        reorder: 'I would like to reorder {name} ({id}).',
        reorderQty: 'I would like to reorder {qty} kg of {name} ({id}).',
        confirm: 'Could you confirm the price and delivery date?',
        reorderMissing: 'Price and delivery date, confirmed by return e-mail',
        estimate: 'estimate',
        reorderBasis: 'Assumption: one exchange to confirm price and date.',
        reorderTrips: '≈ 1 round trip to confirm price and date',
        basis: 'Assumption: about two points clarified per e-mail exchange.',
        tripsNone: 'Need already clear: no round trip needed',
        tripsOne: '≈ {n} round trip before the need is clear',
        tripsMany: '≈ {n} round trips before the need is clear',
      },
      need: {
        accord: '{taste} pairing',
        accordNat: '{taste} pairing, natural flavouring',
        note: '{taste} flavouring',
        noteNat: 'Natural {taste} flavouring',
        fruity: 'Fruity flavouring, family to confirm',
        fruityNat: 'Natural fruity flavouring, family to confirm',
        none: 'Flavouring, taste to confirm',
        noneNat: 'Natural flavouring, taste to confirm',
        drink: 'drink, type to confirm',
        target: 'target: {target}',
      },
      doc: {
        sheet: 'Spec sheet',
        allergens: 'Allergen declaration',
        contains: 'Contains: {list}',
        certificates: 'Certificates',
        noCertificate: 'No certificate on this spec sheet',
        mention: 'Label declaration',
      },
      allergen: { lait: 'milk', 'fruits-a-coque': 'nuts', gluten: 'gluten' },
      assignee: {
        commercialF: 'Your sales rep: {name}',
        commercialM: 'Your sales rep: {name}',
        expertF: 'Your expert: {name}',
        expertM: 'Your expert: {name}',
      },
      dossier: {
        fromAnswer: 'client’s answer',
        fromText: 'understood from the text',
        previewAuto:
          'If the client orders the suggested quantity ({qty} kg, {amount} excl. VAT): automatic confirmation.',
        previewReview:
          'If the client orders the suggested quantity ({qty} kg, {amount} excl. VAT): sales review.',
        expertRule:
          'The client asked to talk to an expert: the request arrives with its summary.',
        expertReason:
          'Request taken over by an expert, with nothing to ask the client again.',
        autoRule:
          'Amount below the {threshold} excl. VAT threshold and standard pack size: confirmed with no intervention.',
        reviewRule: 'Rule that fired: {reason}',
        sampleRule: 'Samples are always self-service: no approval.',
        sampleReason: 'Sample request: handled with no sales intervention.',
        feedback: 'Client feedback on the sample',
        smallHigh: 'Small request, high potential: {rest}',
        reorderNeed: 'New order · {name} · {id}',
        historyNew: 'New client: no previous orders',
        samplesOne: '{n} sample requested',
        samplesMany: '{n} samples requested',
        lastOrder: 'last order: {label}',
        since: 'company founded in {year}',
        next: {
          validate: {
            label: 'Approve the order or propose volume terms',
            detail:
              'Reply promised to the client within 24 business hours. The file is complete: nothing to ask again.',
          },
          expert: {
            label: 'Pick up the request with its summary',
            detail:
              'Criteria, deductions and open points are already gathered: the client repeats nothing.',
          },
          callOrder: {
            label: 'Call the client: order confirmed, high potential',
            detail:
              'No approval needed, but the project deserves sales follow-up now.',
          },
          callRequest: {
            label: 'Call the client: small request, high potential',
            detail:
              'No approval needed, but the project deserves sales follow-up now.',
          },
          followOrder: {
            label: 'Get in touch after the first delivery',
            detail:
              'Order confirmed with no intervention. The project can grow: a follow-up call is advised.',
          },
          followSample: {
            label: 'Follow up once the sample has arrived',
            detail:
              'No approval needed. Follow up once the client has given feedback.',
          },
          none: {
            label: 'No action needed',
            detail: 'Request handled with no intervention.',
          },
        },
        action: {
          validate: 'Approve at list price',
          conditions: 'Propose volume terms',
          call: 'Schedule a call',
        },
      },
      reason: {
        family: 'Family: {family}',
        format: {
          poudre: 'Suited to powdered products',
          'pret-a-boire': 'Suited to ready-to-drink beverages',
        },
        natural: 'Natural flavouring',
        usage: 'Designed for: {product}',
        masksProtein: 'Masks the protein off-note',
        profile: 'Profile: {list}',
        target: 'Suits your target: {target}',
        noAllergen: 'No declared allergens',
        claim: 'On the spec sheet: {claim}',
        note: '{note} flavour',
      },
      anchor: {
        yours: 'Your flavour, ordered {ago} (no. {number})',
        delta: '{delta} than {poss} {name} ({to}/5 instead of {from}/5)',
        near: 'Close to {possNear} {name}: {delta} ({to}/5 instead of {from}/5)',
        noShift:
          'No nearby spec sheet goes that way: I suggest your flavour, and an expert can adjust it.',
      },
      rec: {
        customNone:
          'Custom flavour {q}: an expert will confirm the closest formula.',
        unknown:
          'Neither the taste nor the product type is known: the request goes to an expert rather than to a random proposal.',
        none: 'No spec sheet in the catalogue combines this taste, this format and the natural requirement: an expert takes over the request.',
        accordNote:
          'Pairing to refine with an expert: no spec sheet combines {a} and {b} in this format yet.',
        customNote:
          'Custom flavour {q}: I suggest the closest match in the catalogue, an expert will confirm.',
        relaxedProduct: 'the product type',
        relaxedClaims: 'a requested claim',
        relaxedNote: 'To suggest two flavours, I relaxed: {list}.',
      },
      order: {
        label: 'Order no. {number} · {name}',
        labelNoRef: 'Order no. {number}',
      },
      mod: { more: 'More {adj}', less: 'Less {adj}' },
      modAdj: {
        sucre: { m: 'sweet', f: 'sweet', p: 'sweet' },
        fruite: { m: 'fruity', f: 'fruity', p: 'fruity' },
        intensite: { m: 'intense', f: 'intense', p: 'intense' },
        acidite: { m: 'tangy', f: 'tangy', p: 'tangy' },
        fraicheur: { m: 'fresh', f: 'fresh', p: 'fresh' },
        gourmand: { m: 'indulgent', f: 'indulgent', p: 'indulgent' },
        naturel: { m: 'natural', f: 'natural', p: 'natural' },
      },
      modUp: {
        sucre: 'Sweeter',
        fruite: 'Fruitier',
        intensite: 'More intense',
        acidite: 'Tangier',
        fraicheur: 'Fresher',
        gourmand: 'More indulgent',
        naturel: 'More natural',
      },
      modDown: {
        sucre: 'Less sweet',
        fruite: 'Less fruity',
        intensite: 'Less intense',
        acidite: 'Less tangy',
        fraicheur: 'Less fresh',
        gourmand: 'Less indulgent',
        naturel: 'Less natural',
      },
      taste: {
        withCustom: '{note} and {custom}',
        accordSaid: 'You mention two notes. ',
        accordPlain: 'Two notes that complement each other. ',
        accord: {
          label: '{taste} pairing',
          because:
            'I first look for spec sheets that combine {a} and {b}; failing that, the best {base} spec sheet, to refine with an expert.',
        },
        accordCustom: {
          label: '{note} and {custom} pairing',
          because:
            '{q} is not a note in the catalogue: I start from the {note} spec sheets and an expert will confirm the pairing.',
        },
        accordOpen: {
          label: 'A pairing around {phrase}',
          because:
            'You would like a pairing: I’ll suggest the notes that go with {phrase} in beverages.',
        },
        blend: {
          label: 'Flavour chosen: red berry blend',
          because:
            'A blend of red berries: I look for spec sheets that combine several red berries.',
        },
        unique: {
          label: 'Flavour chosen: {note}',
          because:
            'You chose {phrase}: I first look for spec sheets where it leads.',
        },
        uniqueSaid: {
          label: 'Flavour chosen: {note}',
          because:
            'You say {w}: I first look for spec sheets where {phrase} leads.',
        },
        custom: {
          label: 'Custom flavour: {custom}',
          because:
            '{q} is not a note in the catalogue: an expert will confirm the closest formula.',
        },
        customFamily: {
          label: 'Custom flavour: {custom}',
          because:
            '{q} is not a note in the catalogue: I look in the closest family ({family}), and an expert will confirm.',
        },
        anchor: {
          label: 'Based on your order of {date}',
          because:
            'You are starting from your order no. {number} ({name}, {qty} kg): I keep its taste, format and use, without asking the questions again.',
        },
        anchorNoQty: {
          label: 'Based on your order of {date}',
          because:
            'You are starting from your order no. {number} ({name}): I keep its taste, format and use, without asking the questions again.',
        },
        modifier: {
          label: '{delta} than {poss} {name}',
          because:
            'You ask for {w}: among the flavours close to yours, I look for those that are {deltaFp}.',
        },
        modifierStrong: {
          label: '{delta} than {poss} {name}',
          because:
            'You ask for {w}: among the flavours close to yours, I look for those that are clearly {deltaFp}.',
        },
      },
      hist: {
        comme: 'Reference to a past order',
        habitual: 'Your usual flavour',
        same: 'Same as before',
        last: 'Your last order',
        inProgress: 'Your current order',
        order: 'One of your orders',
        ago: '{x} ago',
        lastMonth: 'Last month',
        lastWeek: 'Last week',
        inMonth: 'In {month}',
        fromMonth: 'From {month}',
        noMatchCue: 'No {cue} order in your history: I’ll start a new request.',
      },
      deduce: {
        youSay: 'You say {w}. ',
        termeArome: {
          label: 'You are looking for a food flavouring',
          because:
            'You say {w}: in food, what gives the taste is called a flavouring. That is what the catalogue contains.',
        },
        famillePrecisee: {
          label: 'Family chosen: {family}',
          because:
            '{generic} is broad; {specific} narrows the family. I search the {n} {family} spec sheets in the catalogue.',
        },
        familleFruitee: {
          label: 'Fruity taste: four families to choose from',
          because:
            '{w} covers red berries, citrus, tropical fruits and orchard fruits. I’ll ask which one you prefer.',
        },
        familleAChoisir: {
          label: 'Several tastes mentioned: {list}',
          because:
            'Each flavour in the catalogue belongs to a single taste family. I’ll ask which one should lead.',
        },
        familleEcartee: {
          label: 'Excluded: {list}',
          because:
            'You ruled it out: I remove those spec sheets from the search.',
        },
        masquerProteines: {
          label: 'Mask the protein off-note',
          because:
            'Proteins often leave an aftertaste. I favour flavourings whose spec sheet says they mask it.',
        },
        formatPoudre: {
          label: 'Powder flavouring, to blend dry',
          said: 'You mention {w}: your product is a powder. ',
          plain: 'Your product is a powder. ',
          because:
            'The flavouring must be one too, to blend dry with the other ingredients.',
        },
        formatPab: {
          label: 'Liquid flavouring, to dissolve in the drink',
          said: 'You mention {w}: your product is already liquid. ',
          plain: 'Your product is already liquid. ',
          because: 'It needs a liquid flavouring that dissolves in the drink.',
        },
        bioNaturel: {
          label: 'Organic: natural flavouring required',
          because:
            'You mention {w}: an organic product can only contain natural flavourings. So I treat natural as required.',
        },
        mentionNaturel: {
          label: 'Possible declaration: “{mention}”',
          because:
            'You require natural: I only keep natural flavourings. The exact wording for the label is on each spec sheet.',
        },
        mentionNaturelGeneric: {
          label: 'Label: “natural flavouring” possible',
        },
        naturelLibre: {
          label: 'The whole catalogue stays open',
          because:
            'You don’t require natural: I compare natural and other flavourings, so the choice is wider.',
        },
        cibleFamille: {
          label: 'Mild profile, allergen-free',
          because:
            'For families and children, I favour mild tastes and spec sheets with no declared allergen.',
        },
        cibleSportifs: {
          label: 'Fresh or intense profile',
          because:
            'For athletes, I favour clean, fresh or intense tastes and spec sheets designed for that target.',
        },
        cibleGrandPublic: {
          label: 'Round profile, easy to like',
          said: '{w}: I count this audience as the general public. ',
          because:
            'To please the widest audience, I favour round, indulgent or fresh tastes.',
        },
        ciblePremium: {
          label: 'Subtle, authentic profile',
          because:
            'For a premium or wellness positioning, I favour subtle tastes, true to the fruit or the plant.',
        },
        profil: {
          label: 'Desired profile: {profile}',
          because:
            'You say {w}: I favour spec sheets with a {profile} profile.',
        },
        critere: {
          label: 'Criterion kept: {claim}',
          because:
            'You mention {w}: I look for spec sheets whose claims allow it.',
        },
        stadeLancement: {
          label: 'New launch: sample before any order',
          because:
            'For a new product, the taste is first validated in your own recipe, on a sample.',
        },
        stadeTest: {
          label: 'Test phase: start with a sample',
          because: 'To test an idea, a sample is enough: no volume commitment.',
        },
        stadeProduction: {
          label: 'Already in production: lead time and pack sizes first',
          because:
            'When you already produce, the delivery lead time and the pack sizes on the spec sheet matter as much as the taste.',
        },
        volumeAnnonce: {
          label: 'Volume stated: {volume}',
          because:
            'You gave a figure: I use it to estimate the quantity of flavouring and guide you, without asking again.',
        },
        candidats: {
          label: '{n} catalogue flavours to choose from',
          because:
            'Out of the {total} spec sheets in the catalogue, {n} match what you said. Your answers will decide between them.',
        },
        candidatsOne: {
          label: '1 catalogue flavour already matches',
          because:
            'Out of the {total} spec sheets in the catalogue, only one ticks all your criteria. I’ll also find the closest one so you have a choice.',
        },
        candidatsNone: {
          label: 'No spec sheet ticks all your criteria',
          because:
            'I’ll look for the closest flavours and tell you which criterion was relaxed.',
        },
      },
    },
  });
  TR_REGION['en-US'] = {
    glossary: {
      'mention-etiquette': {
        definition:
          'What you can write in your product’s ingredient list, for example “natural strawberry flavor”.',
      },
    },
    labels: { product: { soda: 'Soft drink' } },
    msg: { mentionOf: 'natural {x} flavor' },
  };

  extendTable('de', {
    labels: {
      slot: {
        family: 'Geschmack',
        product: 'Produktart',
        format: 'Format',
        natural: 'Natürlich',
        target: 'Zielgruppe',
        stage: 'Projektphase',
        taste: 'Aroma',
        company: 'Unternehmen und Kontakt',
        volume: 'Menge über 12 Monate',
      },
      family: {
        'fruits-rouges': 'Rote Früchte',
        agrumes: 'Zitrusfrüchte',
        vanille: 'Vanille',
        chocolat: 'Schokolade',
        'fruits-tropicaux': 'Tropische Früchte',
        'fruits-du-verger': 'Kern- und Steinobst',
        'cafe-caramel': 'Kaffee und Karamell',
        'menthe-plantes': 'Minze und Kräuter',
      },
      familyGroup: { fruite: 'Fruchtig' },
      group: {
        'fruits-rouges': 'Rote Früchte',
        agrumes: 'Zitrusfrüchte',
        exotiques: 'Exotische Früchte',
        verger: 'Kern- und Steinobst',
        gourmands: 'Genussnoten',
        herbes: 'Kräuter und Tees',
        epices: 'Gewürze',
        fleurs: 'Blüten',
      },
      product: {
        'boisson-proteinee': 'Proteindrink',
        'eau-aromatisee': 'Aromatisiertes Wasser',
        soda: 'Erfrischungsgetränk',
        'boisson-energisante': 'Energydrink',
        'produit-laitier': 'Milchprodukt',
        'boisson-vegetale': 'Pflanzendrink',
        'the-infusion': 'Tee und Aufguss',
      },
      productGroup: { boisson: 'Getränk (Art noch offen)' },
      format: { poudre: 'Pulver zum Anrühren', 'pret-a-boire': 'Trinkfertig' },
      natural: { exige: 'Ja, natürlich erforderlich', indifferent: 'Egal' },
      target: {
        sportifs: 'Sportler',
        famille: 'Familien und Kinder',
        'grand-public': 'Breite Zielgruppe',
        premium: 'Premium & Wellness',
      },
      stage: {
        test: 'Test einer Idee',
        lancement: 'Neueinführung',
        production: 'Bereits in Produktion',
      },
      stageChoice: {
        test: 'Ich teste eine Idee',
        lancement: 'Ich bringe ein neues Produkt auf den Markt',
        production: 'Ich produziere bereits',
      },
      horizon: {
        'moins-3-mois': 'Weniger als 3 Monate',
        '3-6-mois': '3 bis 6 Monate',
        'plus-6-mois': 'Mehr als 6 Monate',
      },
      sub: {
        tasteMode: {
          unique: 'Eine klare Note: Erdbeere, Zitrone, Vanille …',
          accord:
            'Zwei Noten, die sich ergänzen: Erdbeere und Basilikum, Mango und Maracuja …',
        },
        format: {
          poudre: 'Shaker, Sachet, Stick',
          'pret-a-boire': 'Flasche, Dose',
        },
        natural: {
          exige: 'Für ein „natürlich“ auf dem Etikett',
          indifferent: 'Mehr Auswahl im Katalog',
        },
        target: {
          sportifs: 'Ernährung, Training, Regeneration',
          famille: 'Milde Geschmäcker, vertraute Rezepturen',
          'grand-public': 'Für möglichst viele Menschen',
          premium: 'Hochwertig, natürliche Herkunft',
        },
      },
      chip: {
        natural: {
          exige: 'Natürlich',
          indifferent: 'Natürlich nicht erforderlich',
        },
        familyGroup: { fruite: 'Fruchtig (Familie noch offen)' },
        productGroup: { boisson: 'Getränk (Art noch offen)' },
        term: { arome: 'Lebensmittelaroma' },
        protein: 'Mit Protein angereichert',
        claims: {
          vegan: 'Vegane Rezeptur',
          halal: 'Halal',
          casher: 'Koscher',
          'sans-allergenes': 'Allergenfrei',
          'sans-sucre': 'Zuckerfrei',
          bio: 'Bio-Produkt',
          'sans-gluten': 'Glutenfrei',
          'sans-lactose': 'Laktosefrei',
        },
      },
      profile: {
        rond: 'Rund',
        gourmand: 'Genussvoll',
        frais: 'Frisch',
        acidulé: 'Säuerlich',
        doux: 'Mild',
        intense: 'Intensiv',
        crémeux: 'Cremig',
        subtil: 'Dezent',
        authentique: 'Authentisch',
        juteux: 'Saftig',
      },
      claims: {
        vegan: 'Vegan',
        halal: 'Halal',
        casher: 'Koscher',
        'sans-allergenes': 'Allergenfrei',
        'sans-sucre': 'Ohne Zuckerzusatz',
        bio: 'Bio-geeignet',
        'sans-gluten': 'Glutenfrei',
        'sans-lactose': 'Laktosefrei',
      },
      missing: {
        family: 'Die Geschmacksfamilie',
        product: 'Die Produktart',
        format: 'Pulver oder trinkfertig',
        natural: 'Natürlich erforderlich oder nicht',
        target: 'Die Zielgruppe',
        taste: 'Das genaue Aroma',
        tastePairing: 'Die passende zweite Note',
        company: 'Ihr Unternehmen',
        stage: 'Die Projektphase',
        volume: 'Ihre Mengen über 12 Monate',
      },
      status: { low: 'Noch offen', mid: 'Fast bereit', high: 'Bereit' },
      tag: {
        best: 'Beste Übereinstimmung',
        second: 'Option 2',
        anchor: 'Ihr Aroma',
      },
      tier: {
        decouverte: 'Sondierung',
        croissance: 'Wachstum',
        strategique: 'Strategisch',
      },
      routing: {
        auto: 'Direktbestellung',
        review: 'Begleitete Bestellung',
        expert: 'Expertenanfrage',
        sample: 'Muster ohne Freigabe',
      },
      routingSub: {
        auto: 'Ohne Rückfrage bestätigt',
        review: 'Vom Vertrieb betreut',
        expert: 'Von der Anwendungsberatung betreut',
        sample: 'Immer ohne Freigabe',
      },
      lane: {
        directe: 'Direktbestellung',
        accompagnee: 'Begleitete Bestellung',
        expert: 'Expertenanfrage',
      },
      lanePlural: {
        directes: 'Direktbestellungen',
        accompagnees: 'Begleitete Bestellungen',
        experts: 'Expertenanfragen',
      },
      tasteMode: { unique: 'Einzelnes Aroma', accord: 'Aromen-Duo' },
      pairingKind: {
        classique: 'Klassiker',
        fraicheur: 'Frische',
        gourmand: 'Genuss',
        tendance: 'Im Trend',
      },
      sensory: {
        sucre: 'Süße',
        fruite: 'Fruchtigkeit',
        intensite: 'Intensität',
        acidite: 'Säure',
        fraicheur: 'Frische',
        gourmand: 'Genuss',
      },
      custom: 'Individuell',
    },
    questions: {
      family: {
        title: 'Welchen Geschmack suchen Sie?',
        help: 'Wählen Sie die nächstliegende Familie, Sie können danach präzisieren.',
      },
      format: {
        title: 'Ist Ihr Produkt ein Pulver zum Anrühren oder trinkfertig?',
        help: 'Davon hängt ab, welche Art von Aroma wir empfehlen.',
      },
      natural: {
        title: 'Wünschen Sie ein natürliches Aroma?',
        help: 'Wichtig, wenn Ihr Etikett mit Natürlichkeit wirbt.',
      },
      product: {
        title: 'Für welche Produktart?',
        help: 'Manche Aromen sind für eine bestimmte Anwendung entwickelt.',
      },
      target: {
        title: 'Für wen ist Ihr Produkt gedacht?',
        help: 'Das empfohlene Geschmacksprofil hängt von Ihren Konsumenten ab.',
      },
      tasteMode: {
        title: 'Ein Aroma oder ein Duo?',
        help: 'Das Aroma wählen Sie gleich danach.',
      },
      note: {
        title: 'Welches Aroma?',
        help: 'Wählen Sie die Note, die führen soll. Nicht dabei? Tragen Sie sie unter „Andere …“ ein.',
      },
      noteBase: {
        title: 'Welche Hauptnote?',
        help: 'Danach schlage ich vor, was dazu passt.',
      },
      pairing: {
        title: 'Was zu {dat} passt',
        help: 'Bewährte Kombinationen für Getränke. Wählen Sie, was Sie anspricht.',
      },
    },
    noteTitles: {
      'fruits-rouges': 'Welche roten Früchte?',
      agrumes: 'Welche Zitrusfrucht?',
      'fruits-tropicaux': 'Welche tropische Frucht?',
      'fruits-du-verger': 'Welches Obst?',
      vanille: 'Welche Vanille?',
      chocolat: 'Welche Schokoladennote?',
      'cafe-caramel': 'Kaffee oder Karamell?',
      'menthe-plantes': 'Welches Kraut, welches Gewürz?',
      fruite: 'Welche Frucht?',
    },
    copy: {
      source: 'Synthetischer Demo-Katalog',
      routing: {
        auto: 'Standardbestellung: sofort zum Listenpreis bestätigt.',
        review:
          'Große Menge: Ihre Bestellung geht an den Givaudan-Vertrieb, der Preis und Termine innerhalb von 24 Geschäftsstunden bestätigt. Nichts erneut einzugeben.',
        sample: 'Musteranfrage gesendet, ohne vorherige Freigabe.',
        expert:
          'Ihre Anfrage geht samt Zusammenfassung an die Anwendungsberatung von Givaudan. Nichts zu wiederholen.',
        promise: 'Antwort innerhalb von 24 Geschäftsstunden',
        reviewPack:
          'Gebinde zu prüfen: Ihre Bestellung geht an den Givaudan-Vertrieb, der Preis und Termine innerhalb von 24 Geschäftsstunden bestätigt. Nichts erneut einzugeben.',
        reviewMoq:
          'Unter der Mindestbestellmenge des Datenblatts: Ihre Bestellung geht an den Givaudan-Vertrieb, der innerhalb von 24 Geschäftsstunden bestätigt. Nichts erneut einzugeben.',
      },
      expertFollow: 'Die Anwendungsberatung von Givaudan begleitet Ihr Projekt',
      accordExpert: 'Duo mit der Anwendungsberatung verfeinern',
      customExpert: 'die Anwendungsberatung bestätigt',
      historyNone:
        'Diese Bestellung finde ich in Ihrer Historie nicht: Beschreiben Sie einfach den gewünschten Geschmack.',
      volumeUnknown: 'Menge noch offen',
      projectTitle: 'Erzählen Sie mir von Ihrem Projekt',
      eyebrowLast: 'LETZTE FRAGE',
    },
    askBack: {
      family: 'Welcher Geschmack genau?',
      product: 'Für welche Produktart?',
      format: 'Pulver oder trinkfertig?',
      natural: 'Natürliches Aroma erforderlich oder nicht?',
      target: 'Für welche Konsumenten?',
      stage:
        'Ist das Projekt im Test, in der Einführung oder bereits in Produktion?',
      volume: 'Welche Mengen über 12 Monate?',
    },
    feedback: {
      0: 'Der Geschmack passt',
      1: 'Stabil in meinem Produkt',
      2: 'Zu süß',
      3: 'Nicht intensiv genug',
      4: 'Zu künstliche Note',
      5: 'Ich hätte gern ein anderes Aroma',
    },
    glossary: {
      arome: {
        term: 'Aroma',
        definition:
          'Die Zutat, die einem Produkt seinen Geschmack gibt. Bei Lebensmitteln spricht man von „Aroma“, nicht von „Duft“.',
      },
      'arome-naturel': {
        term: 'Natürliches Aroma',
        definition:
          'Ein Aroma, das ausschließlich aus natürlichen Ausgangsstoffen gewonnen wird (Früchte, Pflanzen, Gewürze). Es erlaubt die Angabe „natürliches Aroma“ auf dem Etikett.',
      },
      'poudre-a-melanger': {
        term: 'Pulver zum Anrühren',
        definition:
          'Ein Aroma in Pulverform, das trocken mit Ihren übrigen Zutaten gemischt wird. Für Produkte im Sachet, im Stick oder für den Shaker.',
      },
      'pret-a-boire': {
        term: 'Trinkfertig',
        definition:
          'Ein Getränk, das bereits flüssig verkauft wird, in Flasche oder Dose. Das Aroma ist flüssig und löst sich im Getränk.',
      },
      conditionnement: {
        term: 'Gebinde',
        definition:
          'Die Größe des Behälters, in dem das Aroma geliefert wird: 1 kg, 5 kg, 25 kg. Bestellt wird in ganzen Gebinden.',
      },
      dosage: {
        term: 'Dosierung',
        definition:
          'Die Aromamenge in Ihrem Produkt, in Prozent des Gewichts. Bei 1 % brauchen Sie 10 g Aroma pro 1 kg Produkt.',
      },
      'mention-etiquette': {
        term: 'Kennzeichnung auf dem Etikett',
        definition:
          'Was Sie in die Zutatenliste Ihres Produkts schreiben dürfen, zum Beispiel „natürliches Erdbeer-Aroma“.',
      },
      'tarif-catalogue': {
        term: 'Listenpreis',
        definition:
          'Preis pro Kilo, netto, wie auf dem Datenblatt angegeben. In dieser Demo sind die Preise fiktiv.',
      },
      delai: {
        term: 'Lieferzeit',
        definition:
          'Anzahl der Werktage zwischen der Bestätigung Ihrer Bestellung und der voraussichtlichen Lieferung.',
      },
      'minimum-de-commande': {
        term: 'Mindestbestellmenge',
        definition:
          'Die kleinste Menge, die Sie von einem Aroma bestellen können.',
      },
      echantillon: {
        term: 'Muster',
        definition:
          'Eine kleine Menge, die das Labor vorbereitet, damit Sie das Aroma vor der Bestellung in Ihrer eigenen Rezeptur testen können.',
      },
      'note-des-proteines': {
        term: 'Proteinnote',
        definition:
          'Der Nachgeschmack, den Proteine in einem Getränk hinterlassen. Manche Aromen sind darauf ausgelegt, ihn zu überdecken.',
      },
      allergenes: {
        term: 'Allergene',
        definition:
          'Kennzeichnungspflichtige Zutaten (Milch, Schalenfrüchte, Soja). Das Datenblatt nennt die, die das Aroma enthält.',
      },
    },
    notes: {
      fraise: { l: 'Erdbeere', p: 'Erdbeere', c: 'Erdbeer' },
      framboise: { l: 'Himbeere', p: 'Himbeere', c: 'Himbeer' },
      cassis: {
        l: 'Schwarze Johannisbeere',
        p: 'schwarze Johannisbeere',
        d: 'schwarzer Johannisbeere',
        c: 'Cassis',
      },
      cerise: { l: 'Kirsche', p: 'Kirsche', c: 'Kirsch' },
      groseille: {
        l: 'Rote Johannisbeere',
        p: 'rote Johannisbeere',
        d: 'roter Johannisbeere',
        c: 'Johannisbeer',
      },
      mure: { l: 'Brombeere', p: 'Brombeere', c: 'Brombeer' },
      myrtille: { l: 'Heidelbeere', p: 'Heidelbeere', c: 'Heidelbeer' },
      rhubarbe: { l: 'Rhabarber', p: 'Rhabarber', c: 'Rhabarber' },
      'fruits-rouges-melange': {
        l: 'Beerenmischung',
        p: 'rote Früchte',
        d: 'roten Früchten',
        c: 'Rote-Früchte',
      },
      citron: { l: 'Zitrone', p: 'Zitrone', c: 'Zitronen' },
      'citron-vert': { l: 'Limette', p: 'Limette', c: 'Limetten' },
      orange: { l: 'Orange', p: 'Orange', c: 'Orangen' },
      pamplemousse: { l: 'Grapefruit', p: 'Grapefruit', c: 'Grapefruit' },
      yuzu: { l: 'Yuzu', p: 'Yuzu', c: 'Yuzu' },
      'orange-sanguine': { l: 'Blutorange', p: 'Blutorange', c: 'Blutorangen' },
      bergamote: { l: 'Bergamotte', p: 'Bergamotte', c: 'Bergamotte' },
      mangue: { l: 'Mango', p: 'Mango', c: 'Mango' },
      passion: { l: 'Maracuja', p: 'Maracuja', c: 'Maracuja' },
      ananas: { l: 'Ananas', p: 'Ananas', c: 'Ananas' },
      coco: { l: 'Kokosnuss', p: 'Kokos', c: 'Kokos' },
      litchi: { l: 'Litschi', p: 'Litschi', c: 'Litschi' },
      tamarin: { l: 'Tamarinde', p: 'Tamarinde', c: 'Tamarinden' },
      peche: { l: 'Pfirsich', p: 'Pfirsich', c: 'Pfirsich' },
      abricot: { l: 'Aprikose', p: 'Aprikose', c: 'Aprikosen' },
      pomme: { l: 'Apfel', p: 'Apfel', c: 'Apfel' },
      poire: { l: 'Birne', p: 'Birne', c: 'Birnen' },
      vanille: { l: 'Vanille', p: 'Vanille', c: 'Vanille' },
      chocolat: { l: 'Schokolade', p: 'Schokolade', c: 'Schokoladen' },
      cacao: { l: 'Kakao', p: 'Kakao', c: 'Kakao' },
      noisette: { l: 'Haselnuss', p: 'Haselnuss', c: 'Haselnuss' },
      cafe: { l: 'Kaffee', p: 'Kaffee', c: 'Kaffee' },
      caramel: { l: 'Karamell', p: 'Karamell', c: 'Karamell' },
      menthe: { l: 'Minze', p: 'Minze', c: 'Minz' },
      basilic: { l: 'Basilikum', p: 'Basilikum', c: 'Basilikum' },
      gingembre: { l: 'Ingwer', p: 'Ingwer', c: 'Ingwer' },
      rose: { l: 'Rose', p: 'Rose', c: 'Rosen' },
      'the-vert': {
        l: 'Grüner Tee',
        p: 'grüner Tee',
        d: 'grünem Tee',
        c: 'Grüntee',
      },
      cannelle: { l: 'Zimt', p: 'Zimt', c: 'Zimt' },
      violette: { l: 'Veilchen', p: 'Veilchen', c: 'Veilchen' },
      hibiscus: { l: 'Hibiskus', p: 'Hibiskus', c: 'Hibiskus' },
      verveine: { l: 'Verbene', p: 'Verbene', c: 'Verbenen' },
      sureau: { l: 'Holunderblüte', p: 'Holunderblüte', c: 'Holunderblüten' },
      cardamome: { l: 'Kardamom', p: 'Kardamom', c: 'Kardamom' },
      'piment-doux': {
        l: 'Milder Chili',
        p: 'milder Chili',
        d: 'mildem Chili',
        c: 'Chili',
      },
      concombre: { l: 'Gurke', p: 'Gurke', c: 'Gurken' },
    },
    needs: {
      product: {
        'boisson-proteinee':
          'Den Proteingeschmack überdecken, stabil im Shaker',
        'eau-aromatisee':
          'Eine klare, leichte Frucht, die das Wasser nicht beschwert',
        soda: 'Ein klarer Geschmack, der mit Kohlensäure trägt',
        'boisson-energisante':
          'Die Bitterkeit von Koffein abdecken, lebendig bleiben',
        'produit-laitier': 'Rund und cremig, stabil mit Milch',
        'boisson-vegetale': 'Die Getreide- oder Hülsenfruchtnote überdecken',
        'the-infusion': 'Zart bleiben und den Tee respektieren',
      },
      target: {
        sportifs: 'Klare, frische Geschmäcker während und nach dem Training',
        famille: 'Mild und vertraut, ohne Allergene',
        'grand-public': 'Leicht zu mögen, für möglichst viele',
        premium: 'Dezent und authentisch, mit natürlicher Kennzeichnung',
      },
    },
    pairs: {
      fraise: {
        rhubarbe: 'Das Saisonduo, säuerlich und fruchtig',
        vanille: 'Rund und cremig wie ein Milchshake',
        'citron-vert': 'Die Schale belebt die Frucht und mildert die Süße',
        basilic: 'Eine grüne, pfeffrige Note wie im Cocktail',
        rose: 'Blumig und zart, für eine Premium-Linie',
      },
      framboise: {
        rose: 'Das Duo der großen Patissiers',
        citron: 'Die Säure der Zitrone verlängert die Frucht',
        chocolat: 'Fruchtig und intensiv, ein Dessertklassiker',
        litchi: 'Blumig und saftig, wie aus der Pâtisserie',
        menthe: 'Lebendig und durstlöschend, ideal im Wasser',
      },
      cassis: {
        violette: 'Blumig und tief, ein Konditorduo',
        mure: 'Zwei dunkle Beeren für mehr Tiefe',
        pomme: 'Apfel streckt und erfrischt die Johannisbeere',
        vanille: 'Rundet die herbe Johannisbeere ab',
        gingembre: 'Die Schärfe des Ingwers hebt die Frucht',
      },
      cerise: {
        vanille: 'Der große Klassiker unter den Limonaden',
        chocolat: 'Reich und fruchtig, wie Schwarzwälder',
        'citron-vert': 'Limette hellt die Kirsche auf',
        cannelle: 'Warm und würzig, winterlich',
      },
      groseille: {
        framboise: 'Zwei säuerliche Früchte im Einklang',
        menthe: 'Lebendig und sehr durstlöschend',
        vanille: 'Mildert die kräftige Säure der Beere',
        rose: 'Blumig und säuerlich, sehr zart',
      },
      mure: {
        pomme: 'Das Crumble-Duo, als Getränk',
        cassis: 'Zwei dunkle Beeren für mehr Tiefe',
        citron: 'Zitrone unterstreicht die Frucht',
        vanille: 'Rund und wohltuend',
        violette: 'Blumig und dunkel, sehr eigenständig',
      },
      myrtille: {
        framboise: 'Die beliebteste Beerenmischung',
        citron: 'Zitrone weckt die Heidelbeere',
        vanille: 'Rund und weich, wie aus der Konditorei',
        violette: 'Blumig und bläulich, sehr eigenständig',
      },
      rhubarbe: {
        fraise: 'Das Saisonduo, säuerlich und fruchtig',
        pomme: 'Knackig und säuerlich, sehr durstlöschend',
        vanille: 'Rundet die Säure ab, wie ein Crumble',
        gingembre: 'Lebendig und scharf, im Craft-Stil',
        rose: 'Blumig und säuerlich, sehr fein',
      },
      'fruits-rouges-melange': {
        vanille: 'Rund und cremig, ideal im Milchgetränk',
        'citron-vert': 'Lebendiger, weniger süß im Mund',
        menthe: 'Ein Frischekick für rote Früchte',
        chocolat: 'Fruchtig und intensiv, wie ein Dessert',
        basilic: 'Eine grüne Note, erwachsener',
      },
      citron: {
        gingembre: 'Scharf und spritzig, sehr durstlöschend',
        menthe: 'Das erfrischendste Duo',
        'the-vert': 'Zitronen-Eistee, feiner',
        vanille: 'Weich und spritzig, wie eine Zitronentarte',
        basilic: 'Krautig und spritzig, wie eine Limonade vom Koch',
      },
      'citron-vert': {
        menthe: 'Klar und frisch wie ein Mojito',
        gingembre: 'Lebendig und scharf, sehr belebend',
        coco: 'Weich und exotisch, wie auf den Inseln',
        fraise: 'Fruchtig und säuerlich, sehr durstlöschend',
        'piment-doux': 'Eine sanfte Schärfe, sehr im Trend',
      },
      orange: {
        cannelle: 'Warm und würzig, ein Winterklassiker',
        chocolat: 'Wie Schoko-Orange, als Getränk',
        vanille: 'Rund und weich, wie Speiseeis',
        gingembre: 'Belebend und sonnig',
        cardamome: 'Würzig und duftend, sehr fein',
      },
      pamplemousse: {
        orange: 'Eine ausgewogene Zitrusmischung',
        rose: 'Blumig und herb, sehr elegant',
        basilic: 'Krautig und herb, wie ein Tonic',
        gingembre: 'Scharf und spritzig, sehr belebend',
      },
      yuzu: {
        'the-vert': 'Das japanische Duo, fein und frisch',
        gingembre: 'Lebendig, spritzig, sehr belebend',
        peche: 'Rund und spritzig, ideal im Eistee',
        framboise: 'Säuerlich und fruchtig, sehr modern',
        menthe: 'Spritzig und minzig, sehr durstlöschend',
      },
      'orange-sanguine': {
        bergamote: 'Zwei Zitrusfrüchte aus Sizilien, herb und duftend',
        vanille: 'Rund und weich, wie ein Sorbet',
        gingembre: 'Lebendig und belebend, sehr durstlöschend',
        cardamome: 'Würzig und duftend, sehr fein',
        chocolat: 'Wie Schoko-Orange, nur lebendiger',
      },
      bergamote: {
        'orange-sanguine': 'Zwei Zitrusfrüchte aus Sizilien, herb und duftend',
        'the-vert': 'Der Duft von Earl Grey, frischer',
        citron: 'Spritzig und hell, sehr durstlöschend',
        rose: 'Blumig und spritzig, sehr elegant',
        vanille: 'Weich und duftend, sehr fein',
      },
      mangue: {
        passion: 'Das tropische Duo schlechthin',
        'citron-vert': 'Limette macht die Mango leichter',
        coco: 'Cremig und exotisch, wie ein Smoothie',
        'piment-doux': 'Eine sanfte Schärfe, die die Frucht weckt',
        gingembre: 'Scharf und sonnig',
      },
      passion: {
        mangue: 'Das tropische Duo schlechthin',
        vanille: 'Rund und duftend, sehr genussvoll',
        'citron-vert': 'Noch lebendiger und durstlöschender',
        coco: 'Weich und exotisch, wie auf den Inseln',
        framboise: 'Säuerlich und fruchtig, sehr lebendig',
      },
      ananas: {
        coco: 'Der Inselcocktail, alkoholfrei',
        gingembre: 'Scharf und saftig, sehr belebend',
        menthe: 'Saftig und erfrischend',
        vanille: 'Rund und weich, wie geröstete Ananas',
        'piment-doux': 'Süß und würzig, sehr im Trend',
      },
      coco: {
        ananas: 'Der Inselcocktail, alkoholfrei',
        'citron-vert': 'Limette macht die Kokosnuss leichter',
        mangue: 'Cremig und exotisch',
        chocolat: 'Genussvoll und nostalgisch, wie Konfekt',
        cafe: 'Weich und geröstet, wie im Coffeeshop',
      },
      litchi: {
        rose: 'Das blumige Duo der großen Patissiers',
        framboise: 'Blumig und fruchtig, wie aus der Pâtisserie',
        'citron-vert': 'Limette hellt die Litschi auf',
        'the-vert': 'Fein und duftend, ideal im Eistee',
      },
      tamarin: {
        'piment-doux': 'Süß-sauer und würzig, mexikanisch',
        'citron-vert': 'Limette weckt die Säure der Frucht',
        mangue: 'Fruchtig und säuerlich, wie Streetfood',
        gingembre: 'Säuerlich und scharf, sehr belebend',
        cannelle: 'Warm und fruchtig, wie ein Chutney',
      },
      peche: {
        'the-vert': 'Pfirsich-Eistee, feiner',
        abricot: 'Zwei Steinobstsorten, rund und samtig',
        vanille: 'Rund und weich, wie Pfirsich Melba',
        verveine: 'Krautig und weich, sehr wohltuend',
        basilic: 'Weich und krautig, sehr sommerlich',
      },
      abricot: {
        peche: 'Zwei Steinobstsorten, rund und samtig',
        vanille: 'Rund und samtig, wie eine Tarte',
        gingembre: 'Ingwer weckt die Frucht',
        cardamome: 'Würzig und fruchtig, sehr fein',
      },
      pomme: {
        cannelle: 'Das Apfelkuchen-Duo',
        caramel: 'Säuerlich und schmelzend, wie ein Liebesapfel',
        gingembre: 'Lebendig und belebend, sehr durstlöschend',
        poire: 'Zwei Kernobstsorten, weich und saftig',
        sureau: 'Blumig und leicht, sehr nordisch',
      },
      poire: {
        vanille: 'Weich und cremig, sehr wohltuend',
        chocolat: 'Das Duo der Birne Helene',
        cannelle: 'Wärmend, ein Winterklassiker',
        gingembre: 'Saftig und scharf, sehr belebend',
        sureau: 'Blumig und zart, sehr frisch',
      },
      vanille: {
        caramel: 'Weich und rund, wie Crème brûlée',
        cafe: 'Der Vanilla Latte aus dem Coffeeshop',
        fraise: 'Das Milchshake-Duo',
        noisette: 'Wie aus der Konditorei, wohltuend',
        coco: 'Weich und exotisch, sehr im Trend',
      },
      chocolat: {
        noisette: 'Nougat, als Getränk',
        menthe: 'Frisch und intensiv, ein großer Klassiker',
        orange: 'Wie Schoko-Orange, als Getränk',
        caramel: 'Rund und schmelzend, sehr nostalgisch',
        'piment-doux': 'Warm und würzig, im Maya-Stil',
      },
      cacao: {
        cafe: 'Mokka, intensiv und geröstet',
        vanille: 'Mildert die Bitterkeit des Kakaos',
        noisette: 'Rund und geröstet, sehr genussvoll',
        cannelle: 'Warm und würzig, mexikanisch',
        menthe: 'Frisch und intensiv, sehr klar',
      },
      noisette: {
        chocolat: 'Nougat, als Getränk',
        cafe: 'Haselnusskaffee, rund und geröstet',
        caramel: 'Knackig und schmelzend, sehr genussvoll',
        vanille: 'Wie aus der Konditorei, wohltuend',
        poire: 'Fruchtig und geröstet, sehr fein',
      },
      cafe: {
        caramel: 'Rund und weich, wie ein Macchiato',
        noisette: 'Rund und geröstet, ein Muss',
        vanille: 'Weicher, weniger bitter',
        cardamome: 'Kaffee mit Kardamom, sehr duftend',
        chocolat: 'Mokka, intensiv und rund',
      },
      caramel: {
        vanille: 'Weich und rund, ein Muss',
        cafe: 'Rund und geröstet, wie ein Macchiato',
        noisette: 'Knackig und schmelzend, sehr genussvoll',
        pomme: 'Apfel bringt eine säuerliche Note',
        cannelle: 'Warm und würzig, wie Lebkuchen',
      },
      menthe: {
        'the-vert': 'Minztee, durstlöschend',
        'citron-vert': 'Klar und frisch wie ein Mojito',
        chocolat: 'Frisch und intensiv, ein großer Klassiker',
        framboise: 'Fruchtig und erfrischend',
        gingembre: 'Doppelte Frische, sehr belebend',
      },
      basilic: {
        fraise: 'Eine grüne, pfeffrige Note auf der Frucht',
        citron: 'Krautig und spritzig, sehr durstlöschend',
        'citron-vert': 'Grün und säuerlich, wie ein Cocktail',
        peche: 'Weich und krautig, sehr sommerlich',
        framboise: 'Fruchtig und grün, wie ein Cocktail',
      },
      gingembre: {
        citron: 'Der Ingwer-Shot, lebendig und spritzig',
        'citron-vert': 'Lebendig und scharf, sehr belebend',
        pomme: 'Knackig und scharf, sehr durstlöschend',
        mangue: 'Exotisch und scharf',
        cannelle: 'Wärmend, wie Lebkuchen',
      },
      rose: {
        framboise: 'Das Duo der großen Patissiers',
        litchi: 'Blumig und saftig, sehr fein',
        fraise: 'Fruchtig und blumig, sehr zart',
        vanille: 'Weich und blumig, wie Lokum',
        pamplemousse: 'Blumig und herb, sehr elegant',
      },
      'the-vert': {
        menthe: 'Minztee, durstlöschend',
        citron: 'Fein und spritzig, der ideale Eistee',
        peche: 'Weich und fruchtig, sehr zugänglich',
        yuzu: 'Das japanische Duo, fein und spritzig',
        gingembre: 'Belebend und leicht scharf',
      },
      cannelle: {
        pomme: 'Das Apfelkuchen-Duo',
        orange: 'Warm und würzig, ein Winterklassiker',
        vanille: 'Weich und würzig, sehr wohltuend',
        cafe: 'Der Gewürz-Latte aus dem Coffeeshop',
        chocolat: 'Wie eine gewürzte heiße Schokolade',
      },
      violette: {
        cassis: 'Blumig und tief, ein Konditorduo',
        framboise: 'Blumig und fruchtig, sehr zart',
        vanille: 'Weich und blumig, wie Konfekt',
        citron: 'Zitrone hellt die Blütennote auf',
      },
      hibiscus: {
        gingembre: 'Scharf und säuerlich, wie Bissap',
        menthe: 'Säuerlich und minzig, sehr durstlöschend',
        'citron-vert': 'Noch lebendiger und belebender',
        framboise: 'Blumig und fruchtig, sehr genussvoll',
        rose: 'Zwei Blüten, ein sehr elegantes Getränk',
      },
      verveine: {
        citron: 'Krautig und spritzig, sehr wohltuend',
        menthe: 'Doppelte Frische, sehr leicht',
        peche: 'Weich und fruchtig, sehr wohltuend',
        framboise: 'Krautig und fruchtig, sehr eigenständig',
      },
      sureau: {
        citron: 'Blumig und spritzig, wie Limonade',
        pomme: 'Blumig und knackig, sehr leicht',
        poire: 'Weich und blumig, sehr zart',
        gingembre: 'Blumig und scharf, im Craft-Stil',
      },
      cardamome: {
        cafe: 'Kaffee mit Kardamom, sehr duftend',
        vanille: 'Rund und würzig, sehr wärmend',
        orange: 'Würzig und sonnig',
        rose: 'Blumig und würzig, orientalisch',
      },
      'piment-doux': {
        mangue: 'Eine sanfte Schärfe, die die Mango weckt',
        ananas: 'Süß und würzig, sehr im Trend',
        chocolat: 'Warm und würzig, im Maya-Stil',
        'citron-vert': 'Lebendig und leicht scharf',
      },
      concombre: {
        sureau: 'Das blumig-grüne Duo englischer Cordials',
        'citron-vert': 'Grün und lebendig, sehr durstlöschend',
        menthe: 'Doppelte Frische, wie im Spa',
        basilic: 'Krautig und knackig, wie aus dem Garten',
        yuzu: 'Spritzig und grün, sehr modern',
      },
    },
    refs: {
      'SYN-FR-101': {
        n: 'Rote Früchte genussvoll',
        g: 'n',
        d: 'Natürliches Aroma Rote Früchte, rund und genussvoll, entwickelt für Pulver zum Anrühren.',
      },
      'SYN-FR-102': {
        n: 'Rote Früchte säuerlich',
        g: 'n',
        d: 'Lebendiges natürliches Aroma Rote Früchte mit Himbeere und Johannisbeere im Vordergrund.',
      },
      'SYN-FR-103': {
        n: 'Erdbeer-Bonbon',
        g: 'n',
        d: 'Weiches, süßes Erdbeeraroma im Bonbon-Stil, für Pulver zum Auflösen.',
      },
      'SYN-FR-111': {
        n: 'Frische Himbeere',
        g: 'f',
        d: 'Klares, saftiges natürliches Himbeeraroma für trinkfertige Getränke.',
      },
      'SYN-FR-112': {
        n: 'Walderdbeere',
        g: 'f',
        d: 'Weiches, duftendes natürliches Erdbeeraroma, entwickelt für Milch- und Pflanzenbasen.',
      },
      'SYN-FR-113': {
        n: 'Sauerkirsche',
        g: 'f',
        d: 'Intensives Kirscharoma im Sauerkirsch-Stil, für Limonaden und Energydrinks.',
      },
      'SYN-AG-201': {
        n: 'Zitrone spritzig',
        g: 'f',
        d: 'Lebendiges natürliches Zitronenaroma mit frischen Schalennoten, für Pulver zum Auflösen.',
      },
      'SYN-AG-202': {
        n: 'Süße Orange',
        g: 'f',
        d: 'Rundes, saftiges natürliches Orangenaroma, das Proteinpulver weicher macht.',
      },
      'SYN-AG-203': {
        n: 'Zitrus-Tonic',
        g: 'n',
        d: 'Prickelndes Zitrusaroma mit Zitrone und Grapefruit, für Energydrinks in Pulverform.',
      },
      'SYN-AG-211': {
        n: 'Sizilianische Zitrone',
        g: 'f',
        d: 'Frisches, klares natürliches Zitronenaroma für aromatisierte Wässer, Limonaden und Eistees.',
      },
      'SYN-AG-212': {
        n: 'Yuzu und Mandarine',
        g: 'f',
        d: 'Feines natürliches Yuzu-Aroma, mit Mandarine verfeinert, für Premium-Getränke.',
      },
      'SYN-AG-213': {
        n: 'Orangenlimonade',
        g: 'f',
        d: 'Kräftiges, süßes Orangenaroma im Limonaden-Stil.',
      },
      'SYN-VA-301': {
        n: 'Bourbon-Vanille',
        g: 'f',
        d: 'Rundes, cremiges natürliches Bourbon-Vanillearoma, entwickelt für Pulver zum Anrühren.',
      },
      'SYN-VA-302': {
        n: 'Süße Vanille',
        g: 'f',
        d: 'Weiches, süßes Vanillearoma, preisgünstig, für Pulver zum Anrühren.',
      },
      'SYN-VA-303': {
        n: 'Vanilleschote',
        g: 'f',
        d: 'Natürliches Vanillearoma mit Schotennoten, holzig und wenig süß, für hochwertige Pulver.',
      },
      'SYN-VA-311': {
        n: 'Vanillecreme',
        g: 'f',
        d: 'Cremiges natürliches Vanillearoma für trinkfertige Milch- und Pflanzengetränke.',
      },
      'SYN-VA-312': {
        n: 'Vanillemilch',
        g: 'f',
        d: 'Weiches Vanillearoma im Stil von Vanillemilch, für trinkfertige Getränke.',
      },
      'SYN-VA-313': {
        n: 'Blumige Vanille',
        g: 'f',
        d: 'Feines, blumiges natürliches Vanillearoma für Aufgüsse und leichte Getränke.',
      },
      'SYN-CH-401': {
        n: 'Intensive Zartbitterschokolade',
        g: 'f',
        d: 'Kräftiges, rundes natürliches Kakaoaroma, entwickelt für Proteinpulver.',
      },
      'SYN-CH-402': {
        n: 'Milchschokolade',
        g: 'f',
        d: 'Weiches, genussvolles Milchschokoladenaroma für Pulver zum Anrühren.',
      },
      'SYN-CH-403': {
        n: 'Schoko-Haselnuss',
        g: 'f',
        d: 'Genussvolles natürliches Aroma aus Kakao und gerösteter Haselnuss, für Pulver zum Anrühren.',
      },
      'SYN-CH-411': {
        n: 'Reiner Kakao',
        g: 'm',
        d: 'Klares, wenig süßes natürliches Kakaoaroma für trinkfertige Milch- und Pflanzengetränke.',
      },
      'SYN-CH-412': {
        n: 'Milchige Schokolade',
        g: 'f',
        d: 'Cremiges Milchschokoladenaroma für trinkfertige Milchgetränke.',
      },
      'SYN-CH-413': {
        n: 'Kakao-Haselnuss',
        g: 'm',
        d: 'Rundes, genussvolles natürliches Aroma aus Kakao und Haselnuss, für trinkfertige Pflanzengetränke.',
      },
      'SYN-TR-501': {
        n: 'Mango-Maracuja',
        g: 'f',
        d: 'Natürliches Aroma aus reifer Mango und Maracuja, rund und sonnig, für Pulver zum Anrühren.',
      },
      'SYN-TR-502': {
        n: 'Ananas-Kokos',
        g: 'f',
        d: 'Weiches, süßes Aroma aus Ananas und Kokos, für Pulver zum Auflösen.',
      },
      'SYN-TR-503': {
        n: 'Maracuja',
        g: 'f',
        d: 'Lebendiges, säuerliches natürliches Maracuja-Aroma für Pulver zum Auflösen.',
      },
      'SYN-TR-511': {
        n: 'Reife Mango',
        g: 'f',
        d: 'Saftiges, süßes natürliches Mangoaroma für trinkfertige Getränke.',
      },
      'SYN-TR-512': {
        n: 'Maracuja-Litschi',
        g: 'f',
        d: 'Frisches, duftendes natürliches Aroma aus Maracuja und Litschi, für aromatisierte Wässer und Eistees.',
      },
      'SYN-TR-513': {
        n: 'Tropischer Punch',
        g: 'm',
        d: 'Aroma aus Mango, Ananas und Orange, kräftig und süß, für Limonaden und Energydrinks.',
      },
      'SYN-VE-601': {
        n: 'Grüner Apfel',
        g: 'm',
        d: 'Knackiges, säuerliches natürliches Aroma von grünem Apfel, für Pulver zum Auflösen.',
      },
      'SYN-VE-602': {
        n: 'Pfirsich-Aprikose',
        g: 'f',
        d: 'Rundes, samtiges natürliches Aroma aus Pfirsich und Aprikose, für Pulver zum Anrühren.',
      },
      'SYN-VE-611': {
        n: 'Weißer Pfirsich',
        g: 'm',
        d: 'Saftiges natürliches Aroma von weißem Pfirsich, entwickelt für Eistees und aromatisierte Wässer.',
      },
      'SYN-VE-612': {
        n: 'Apfel-Birne',
        g: 'f',
        d: 'Weiches, feines natürliches Aroma aus Apfel und Birne, für aromatisierte Wässer und Pflanzendrinks.',
      },
      'SYN-VE-613': {
        n: 'Spritziger Apfel',
        g: 'm',
        d: 'Kräftiges, süßes Aroma von grünem Apfel im Limonaden-Stil.',
      },
      'SYN-CC-701': {
        n: 'Arabica-Kaffee',
        g: 'm',
        d: 'Intensives, klares natürliches Aroma von geröstetem Kaffee, für Pulver zum Anrühren.',
      },
      'SYN-CC-702': {
        n: 'Salzbutter-Karamell',
        g: 'n',
        d: 'Genussvolles Karamellaroma mit einem Hauch gesalzener Butter, für Pulver zum Anrühren.',
      },
      'SYN-CC-703': {
        n: 'Goldenes Karamell',
        g: 'n',
        d: 'Rundes natürliches Aroma von hellem Karamell, für Milch- und Pflanzenpulver.',
      },
      'SYN-CC-711': {
        n: 'Caffè Latte',
        g: 'm',
        d: 'Weiches, cremiges natürliches Kaffeearoma für trinkfertige Milchgetränke.',
      },
      'SYN-CC-712': {
        n: 'Toffee-Karamell',
        g: 'n',
        d: 'Süßes Karamellaroma im Toffee-Stil, für trinkfertige Getränke.',
      },
      'SYN-CC-713': {
        n: 'Cold-Brew-Kaffee',
        g: 'm',
        d: 'Natürliches Aroma von kalt gebrühtem Kaffee, wenig bitter, für trinkfertige Getränke.',
      },
      'SYN-MP-801': {
        n: 'Frische Minze',
        g: 'f',
        d: 'Frisches, klares natürliches Aroma von grüner Minze, für Pulver zum Auflösen.',
      },
      'SYN-MP-802': {
        n: 'Eisminze',
        g: 'f',
        d: 'Sehr frisches Minzaroma mit Kühleffekt, für Energy- und Proteinpulver.',
      },
      'SYN-MP-803': {
        n: 'Sanfte Verbene',
        g: 'f',
        d: 'Zitronige, weiche und beruhigende natürliche Verbene, für Instant-Aufgüsse.',
      },
      'SYN-MP-811': {
        n: 'Minze-Verbene',
        g: 'f',
        d: 'Frisches, leichtes natürliches Aroma aus Minze und Verbene, für Eistees und aromatisierte Wässer.',
      },
      'SYN-MP-812': {
        n: 'Hibiskusblüte',
        g: 'f',
        d: 'Blumiges, säuerliches natürliches Hibiskusaroma für Aufgüsse und aromatisierte Wässer.',
      },
      'SYN-MP-813': {
        n: 'Eisige Minze',
        g: 'f',
        d: 'Eisiges, sehr erfrischendes Minzaroma für Limonaden und Energydrinks.',
      },
      'SYN-FR-121': {
        n: 'Erdbeere-Basilikum',
        g: 'f',
        d: 'Natürliches Aroma saftiger Erdbeere mit frischem Basilikum, für sprudelnde Getränke und aromatisierte Wässer.',
      },
      'SYN-FR-122': {
        n: 'Erdbeere-Vanille',
        g: 'f',
        d: 'Rundes, cremiges natürliches Aroma aus Erdbeere und Vanille, wie ein Milchshake, für Milch- und Pflanzenpulver.',
      },
      'SYN-FR-123': {
        n: 'Himbeere-Rose',
        g: 'f',
        d: 'Feines, duftendes natürliches Aroma aus Himbeere und Rosenblüte, für aromatisierte Wässer und Eistees.',
      },
      'SYN-FR-124': {
        n: 'Cassis-Veilchen',
        g: 'n',
        d: 'Tiefes, blumiges natürliches Aroma aus schwarzer Johannisbeere und Veilchen, für Craft-Limonaden und aromatisierte Wässer.',
      },
      'SYN-FR-125': {
        n: 'Erdbeere-Rhabarber',
        g: 'f',
        d: 'Säuerliches, fruchtiges natürliches Aroma aus Erdbeere und Rhabarber, für Limonaden und aromatisierte Wässer.',
      },
      'SYN-AG-221': {
        n: 'Zitrone-Ingwer',
        g: 'f',
        d: 'Lebendiges, scharfes natürliches Aroma aus Zitrone und frischem Ingwer, für Energydrinks, Limonaden und Aufgüsse.',
      },
      'SYN-AG-222': {
        n: 'Limette-Minze',
        g: 'f',
        d: 'Natürliches Aroma aus Limette und Minze, wie ein alkoholfreier Mojito, für Limonaden und aromatisierte Wässer.',
      },
      'SYN-AG-223': {
        n: 'Yuzu-Grüntee',
        g: 'm',
        d: 'Spritziges natürliches Yuzu-Aroma auf einer Grünteenote, fein und durstlöschend, für hochwertige Eistees.',
      },
      'SYN-VE-621': {
        n: 'Pfirsich-Grüntee',
        g: 'm',
        d: 'Natürliches Aroma von weißem Pfirsich auf einer Grünteenote, für Eistees und aromatisierte Wässer.',
      },
      'SYN-VE-622': {
        n: 'Apfel-Zimt',
        g: 'm',
        d: 'Wärmendes natürliches Aroma aus Bratapfel und Zimt, für Instant-Aufgüsse und Pflanzendrinks.',
      },
      'SYN-CC-721': {
        n: 'Kaffee-Karamell',
        g: 'm',
        d: 'Rundes, genussvolles natürliches Aroma aus geröstetem Kaffee und hellem Karamell, für trinkfertige Milch- und Pflanzengetränke.',
      },
      'SYN-CC-722': {
        n: 'Kaffee-Haselnuss',
        g: 'm',
        d: 'Rundes, geröstetes natürliches Aroma aus Kaffee und gerösteter Haselnuss, für Pulver zum Anrühren.',
      },
      'SYN-TR-522': {
        n: 'Kokos-Ananas',
        g: 'f',
        d: 'Weiches, exotisches Aroma aus Kokos und Ananas, wie ein Inselcocktail, für Limonaden und Pflanzendrinks.',
      },
      'SYN-TR-523': {
        n: 'Mango mit mildem Chili',
        g: 'f',
        d: 'Natürliches Aroma reifer Mango mit einem Hauch mildem Chili, für Limonaden und Energydrinks.',
      },
      'SYN-VA-304': {
        n: 'Leichte Vanille',
        g: 'f',
        d: 'Trockeneres natürliches Bourbon-Vanillearoma, weniger süß im Mund, für Pulver zum Anrühren.',
      },
      'SYN-VA-305': {
        n: 'Madagaskar-Vanille',
        g: 'f',
        d: 'Intensives, tiefes natürliches Aroma von Madagaskar-Vanille mit holzigen Noten, für Pulver zum Anrühren.',
      },
      'SYN-FR-104': {
        n: 'Rote Früchte intensiv',
        g: 'n',
        d: 'Konzentriertes natürliches Aroma Rote Früchte, fruchtiger und intensiver, für Pulver zum Anrühren.',
      },
      'SYN-FR-105': {
        n: 'Rote Früchte leicht',
        g: 'n',
        d: 'Leichteres natürliches Aroma Rote Früchte, weniger süß im Mund, für Pulver zum Anrühren.',
      },
    },
    desc: {
      fraise: 'Erdbeere',
      framboise: 'Himbeere',
      cassis: 'schwarze Johannisbeere',
      sucre: 'süß',
      groseille: 'rote Johannisbeere',
      cranberry: 'Cranberry',
      acidule: 'säuerlich',
      bonbon: 'Bonbon',
      vanille: 'Vanille',
      'fruit-frais': 'frische Frucht',
      'legerement-acidule': 'leicht säuerlich',
      'fraise-des-bois': 'Walderdbeere',
      creme: 'Sahne',
      cerise: 'Kirsche',
      griotte: 'Sauerkirsche',
      'amande-amere': 'Bittermandel',
      citron: 'Zitrone',
      zeste: 'Schale',
      'citron-vert': 'Limette',
      orange: 'Orange',
      mandarine: 'Mandarine',
      pamplemousse: 'Grapefruit',
      'amertume-legere': 'leichte Bitterkeit',
      'citron-jaune': 'Zitrone',
      frais: 'frisch',
      yuzu: 'Yuzu',
      floral: 'blumig',
      petillant: 'prickelnd',
      'vanille-bourbon': 'Bourbon-Vanille',
      'caramel-leger': 'leichtes Karamell',
      'sucre-glace': 'Puderzucker',
      biscuit: 'Keks',
      'gousse-de-vanille': 'Vanilleschote',
      boise: 'holzig',
      epice: 'würzig',
      'creme-anglaise': 'Vanillesauce',
      'lait-sucre': 'gesüßte Milch',
      caramel: 'Karamell',
      fleur: 'Blüte',
      'amande-douce': 'süße Mandel',
      cacao: 'Kakao',
      'chocolat-noir': 'Zartbitterschokolade',
      torrefie: 'geröstet',
      'chocolat-au-lait': 'Milchschokolade',
      lacte: 'milchig',
      'noisette-grillee': 'geröstete Haselnuss',
      praline: 'Nougat',
      feve: 'Kakaobohne',
      noisette: 'Haselnuss',
      mangue: 'Mango',
      'fruit-de-la-passion': 'Maracuja',
      peche: 'Pfirsich',
      ananas: 'Ananas',
      'noix-de-coco': 'Kokosnuss',
      agrumes: 'Zitrusfrüchte',
      litchi: 'Litschi',
      rose: 'Rose',
      'pomme-verte': 'grüner Apfel',
      abricot: 'Aprikose',
      miel: 'Honig',
      'peche-blanche': 'weißer Pfirsich',
      pomme: 'Apfel',
      poire: 'Birne',
      'fleur-de-sureau': 'Holunderblüte',
      cafe: 'Kaffee',
      'cacao-leger': 'leichter Kakao',
      beurre: 'Butter',
      'fleur-de-sel': 'Fleur de Sel',
      'sucre-roux': 'brauner Zucker',
      toffee: 'Toffee',
      'fruit-sec': 'Trockenfrucht',
      'menthe-verte': 'grüne Minze',
      chlorophylle: 'Chlorophyll',
      'menthe-poivree': 'Pfefferminze',
      menthol: 'Menthol',
      eucalyptus: 'Eukalyptus',
      verveine: 'Verbene',
      citronnelle: 'Zitronengras',
      menthe: 'Minze',
      hibiscus: 'Hibiskus',
      'fruits-rouges': 'rote Früchte',
      basilic: 'Basilikum',
      'note-verte': 'grüne Note',
      'litchi-leger': 'leichte Litschi',
      violette: 'Veilchen',
      rhubarbe: 'Rhabarber',
      gingembre: 'Ingwer',
      'the-vert': 'grüner Tee',
      cannelle: 'Zimt',
      'piment-doux': 'milder Chili',
      'creme-legere': 'leichte Sahne',
      'vanille-de-madagascar': 'Madagaskar-Vanille',
      mure: 'Brombeere',
    },
    mentions: {
      'arome-naturel-de-fruits-rouges': 'Natürliches Aroma Rote Früchte',
      'arome-naturel-de-framboise': 'Natürliches Himbeeraroma',
      'arome-naturel-de-fraise': 'Natürliches Erdbeeraroma',
      'arome-naturel-de-citron': 'Natürliches Zitronenaroma',
      'arome-naturel-d-orange': 'Natürliches Orangenaroma',
      'arome-naturel-d-agrumes': 'Natürliches Zitrusaroma',
      'arome-naturel-de-vanille': 'Natürliches Vanillearoma',
      'arome-naturel-de-cacao': 'Natürliches Kakaoaroma',
      'arome-naturel-de-fruit-de-la-passion': 'Natürliches Maracuja-Aroma',
      'arome-naturel-de-mangue': 'Natürliches Mangoaroma',
      'arome-naturel-de-pomme': 'Natürliches Apfelaroma',
      'arome-naturel-de-peche': 'Natürliches Pfirsicharoma',
      'arome-naturel-de-cafe': 'Natürliches Kaffeearoma',
      'arome-naturel-de-caramel': 'Natürliches Karamellaroma',
      'arome-naturel-de-menthe': 'Natürliches Minzaroma',
      'arome-naturel-de-verveine': 'Natürliches Verbenenaroma',
      'arome-naturel-d-hibiscus': 'Natürliches Hibiskusaroma',
      'arome-naturel-de-fraise-et-basilic':
        'Natürliches Erdbeer-Basilikum-Aroma',
      'arome-naturel-de-fraise-et-vanille': 'Natürliches Erdbeer-Vanille-Aroma',
      'arome-naturel-de-framboise-et-rose': 'Natürliches Himbeer-Rosen-Aroma',
      'arome-naturel-de-cassis-et-violette':
        'Natürliches Cassis-Veilchen-Aroma',
      'arome-naturel-de-fraise-et-rhubarbe':
        'Natürliches Erdbeer-Rhabarber-Aroma',
      'arome-naturel-de-citron-et-gingembre':
        'Natürliches Zitronen-Ingwer-Aroma',
      'arome-naturel-de-citron-vert-et-menthe':
        'Natürliches Limetten-Minz-Aroma',
      'arome-naturel-de-yuzu-et-the-vert': 'Natürliches Yuzu-Grüntee-Aroma',
      'arome-naturel-de-peche-et-the-vert':
        'Natürliches Pfirsich-Grüntee-Aroma',
      'arome-naturel-de-pomme-et-cannelle': 'Natürliches Apfel-Zimt-Aroma',
      'arome-naturel-de-cafe-et-caramel': 'Natürliches Kaffee-Karamell-Aroma',
      'arome-naturel-de-cafe-et-noisette': 'Natürliches Kaffee-Haselnuss-Aroma',
      'arome-naturel-de-mangue-et-piment': 'Natürliches Mango-Chili-Aroma',
    },
    companies: {
      'pme-boissons': 'Getränkeherstellung',
      'kinea-nutrition': 'Sporternährung',
      'laiterie-val-fleuri': 'Herstellung von Milchprodukten',
      'atelier-the-clair': 'Bio-Teegetränke',
      'sources-reunies': 'Abfüllung für Handelsmarken',
      'brasserie-quai-nord': 'Craft-Brauerei und Limonadenherstellung',
      'avena-vegetal': 'Herstellung von Pflanzendrinks',
      'maison-solene': 'Sirupe und Aufgüsse',
      'pulpe-et-zeste': 'Säfte und Fruchtgetränke',
      'biscuiterie-moulin-vert': 'Keksbäckerei',
      'nectars-des-alpes': 'Fruchtsäfte und Nektare',
      'cidrerie-du-bocage': 'Cidre und Schaumgetränke',
      'vitalis-boissons': 'Funktionsgetränke',
      'fermente-et-cie': 'Kombucha und fermentierte Getränke',
    },
    reps: {
      'camille-roux': 'Key-Account-Managerin',
      'thomas-nguyen': 'Key-Account-Manager',
      'lea-bernard': 'Anwendungsexpertin Getränke',
    },
    repRegions: {
      'camille-roux': 'Südosten',
      'thomas-nguyen': 'Norden',
      'lea-bernard': 'Frankreich',
    },
    units: {
      'sachet-30g': 'Sachet 30 g',
      'pot-500g': 'Dose 500 g',
      'pot-1kg': 'Dose 1 kg',
      'canette-25cl': 'Dose 25 cl',
      'bouteille-33cl': 'Flasche 33 cl',
      'bouteille-50cl': 'Flasche 50 cl',
      'bouteille-1l': 'Flasche 1 L',
    },
    unitNouns: {
      sachet: { s: 'Sachet', p: 'Sachets' },
      pot: { s: 'Dose', p: 'Dosen' },
      canette: { s: 'Dose', p: 'Dosen' },
      bouteille: { s: 'Flasche', p: 'Flaschen' },
      brique: { s: 'Karton', p: 'Kartons' },
      gourde: { s: 'Beutel', p: 'Beutel' },
      stick: { s: 'Stick', p: 'Sticks' },
      dosette: { s: 'Kapsel', p: 'Kapseln' },
      shaker: { s: 'Shaker', p: 'Shaker' },
      boite: { s: 'Schachtel', p: 'Schachteln' },
      unite: { s: 'Einheit', p: 'Einheiten' },
      piece: { s: 'Stück', p: 'Stück' },
      dose: { s: 'Dosis', p: 'Dosen' },
      portion: { s: 'Portion', p: 'Portionen' },
      litre: { s: 'Liter', p: 'Liter' },
      hectolitre: { s: 'Hektoliter', p: 'Hektoliter' },
    },
    months: {
      0: 'Januar',
      1: 'Februar',
      2: 'März',
      3: 'April',
      4: 'Mai',
      5: 'Juni',
      6: 'Juli',
      7: 'August',
      8: 'September',
      9: 'Oktober',
      10: 'November',
      11: 'Dezember',
    },
    msg: {
      mention: { natural: 'Natürliches Aroma', plain: 'Aroma' },
      formatShort: { poudre: 'Pulver', 'pret-a-boire': 'Trinkfertig' },
      refSource: 'Synthetischer Demo-Katalog, Datenblatt {id}',
      headcount: { one: '{n} Mitarbeitende', other: '{n} Mitarbeitende' },
      registry: {
        none: 'Unternehmensregister (simuliert): Unternehmen nicht gefunden',
        line: 'Unternehmensregister (simuliert): {activity} · {headcount} · {city}',
      },
      word: { or: 'oder', and: 'und', fruity: 'fruchtig' },
      termNote: {
        parfum:
          'Bei Lebensmitteln spricht man von „Aroma“, nicht von „Duft“: Genau das suche ich für Sie.',
        gout: 'Was Ihrem Produkt seinen Geschmack gibt, ist ein Lebensmittelaroma: Das suche ich.',
        truc: 'Verstanden: Sie suchen ein Lebensmittelaroma.',
        ados: 'Jugendliche und junge Erwachsene ordne ich der Zielgruppe „Breite Zielgruppe“ zu.',
      },
      understood: {
        choices: '{list} (noch offen)',
        without: 'Ohne {family}',
        profile: 'Profil: {profile}',
        accord: 'Duo {taste}',
        custom: 'Individuell: {text}',
        boisson: 'Getränk',
      },
      volume: {
        perPeriod: '{stated} {unit} pro {period}, also {units} pro Jahr',
        perYear: '{units} {unit} pro Jahr',
        plain: '{units} {unit}',
      },
      period: {
        mois: 'Monat',
        semaine: 'Woche',
        jour: 'Tag',
        trimestre: 'Quartal',
      },
      mentionOf: 'natürliches {x}-Aroma',
      poss: { f: 'Ihre', m: 'Ihr', reference: 'Aroma' },
      suggest: {
        juice: 'Säfte und Nektare: dieselben Aromen wie aromatisierte Wässer',
        smoothie: 'Smoothie: den Milchgetränken zugeordnet',
        vegan: 'Vegan: ein Rezepturkriterium, Zielgruppe Premium & Wellness',
      },
      eyebrow: 'NOCH {n} FRAGEN',
      possNear: { f: 'Ihre', m: 'Ihr' },
      route: {
        referenceUnknown: 'Aroma nicht im Katalog: Prüfung durch den Vertrieb.',
        quantityInvalid: 'Menge vor jeder Bestätigung angeben.',
        amountThreshold:
          'Betrag von {amount} netto: erreicht die Schwelle für die Prüfung durch den Vertrieb ({threshold} netto).',
        packOffSize:
          'Gebinde von {pack} kg nicht im Datenblatt: {id} wird in {packs} geliefert.',
        packOff: 'Gebinde nicht im Datenblatt: {id} wird in {packs} geliefert.',
        notMultiple:
          'Menge von {qty} kg: kein Vielfaches des {pack}-kg-Gebindes.',
        underMoq:
          'Menge unter der Mindestbestellmenge des Datenblatts ({moq} kg).',
        autoAmount:
          'Betrag von {amount} netto, unter der Schwelle für die Prüfung durch den Vertrieb ({threshold} netto).',
        autoPack: 'Standardgebinde laut Datenblatt {id} ({pack} kg).',
      },
      vol: {
        basisRef: 'Datenblatt {id}',
        basisAvg: 'Katalogdurchschnitt',
        basisDetail:
          'Dosierung {dosage} und Preis {price} laut Datenblatt {id}',
        noFormat: 'Produktformat angeben, um in kg umzurechnen',
        averageMany: 'Durchschnitt aus {n} passenden Datenblättern ({format})',
        averageOne: 'Durchschnitt aus {n} passendem Datenblatt ({format})',
        desc: '{units} {unit} à {size}',
        descNoSize: '{units} {unit}',
      },
      pot: {
        label: {
          value: 'Geschätzte Jahresmenge',
          stage: 'Projektphase',
          company: 'Unternehmensgröße',
          horizon: 'Zeithorizont der Einführung',
          category: 'Wachsende Kategorie',
          history: 'Bestellhistorie',
        },
        valueDetail:
          '≈ {eur} pro Jahr zum Listenpreis: {description}{assumed}, also {kg} kg Aroma ({basis})',
        assumed: ' (Format angenommen)',
        valuePhrase: 'rund {eur} pro Jahr zum Listenpreis',
        valueUnknown: 'Menge noch offen: vorerst nicht gewertet',
        stageUnknown: 'Phase nicht angegeben',
        stagePhrase: {
          launchIn: 'Einführung geplant: {horizon}',
          launch: 'Einführung läuft',
          production: 'Produkt bereits in Produktion',
          test: 'Projekt in der Testphase',
        },
        companyNone: 'Unternehmen nicht im Register gefunden (simuliert)',
        companyDetail: '{headcount} laut Unternehmensregister (simuliert)',
        companyPhrase: '{headcount} im Unternehmen',
        horizonProduction: 'Bereits in Produktion: sofortiger Bedarf',
        horizonDetail: 'Einführung geplant: {horizon}',
        horizonPhrase: 'Frist: {horizon}',
        horizonNone: 'Einführungstermin nicht angegeben',
        categoryTop:
          'Datenblatt {id}: das am häufigsten nachbestellte Aroma im Katalog (von {n})',
        categoryRank:
          'Datenblatt {id}: Platz {r} der meistnachbestellten Aromen im Katalog (von {n})',
        categoryPhraseTop: 'eines der meistnachbestellten Aromen im Katalog',
        categoryPhrase: 'ein regelmäßig nachbestelltes Aroma im Katalog',
        categoryNone: 'Aroma nicht ermittelt',
        historyNone: 'Keine bisherigen Bestellungen: Neukunde',
        historyOne: '1 bisherige Bestellung',
        historyMany: '{n} bisherige Bestellungen',
        historyPhrase: 'bereits aktiver Kunde',
        brakeTest: 'Projekt noch in der Testphase',
        brakeVolume: 'Menge noch offen',
        brakeModest: 'Jahresmenge noch gering',
        head: {
          strategique: 'Strategisches Potenzial',
          croissance: 'Wachstumspotenzial',
          decouverte: 'Potenzial zu sondieren',
        },
        sentence: '{head} ({score}/100): {body}.',
        but: ', aber {brakes}',
        fewSignals: 'bisher wenige Signale',
      },
      email: {
        hello: 'Guten Tag,',
        thanks: 'Vielen Dank im Voraus und freundliche Grüße',
        subject: 'Anfrage zu Ihren Aromen',
        ask: 'Können Sie mir sagen, was Sie anbieten können und zu welchem Preis?',
        empty: 'Ich suche ein Aroma für eines meiner Produkte.',
        lookingFor: 'Ich suche {x}.',
        lookingForThis: 'Ich suche Folgendes: {x}.',
        reorderSubject: 'Neue Bestellung: {name}',
        reorder: 'Ich möchte {name} ({id}) nachbestellen.',
        reorderQty: 'Ich möchte {qty} kg {name} ({id}) nachbestellen.',
        confirm: 'Können Sie mir Preis und Liefertermin bestätigen?',
        reorderMissing: 'Preis und Liefertermin, per E-Mail bestätigt',
        estimate: 'Schätzung',
        reorderBasis:
          'Annahme: ein Austausch, um Preis und Termin zu bestätigen.',
        reorderTrips: '≈ 1 Rückfrage, um Preis und Termin zu bestätigen',
        basis: 'Annahme: etwa zwei geklärte Punkte pro E-Mail-Austausch.',
        tripsNone: 'Bedarf bereits klar: keine Rückfrage nötig',
        tripsOne: '≈ {n} Rückfrage, bis der Bedarf klar ist',
        tripsMany: '≈ {n} Rückfragen, bis der Bedarf klar ist',
      },
      need: {
        accord: 'Duo {taste}',
        accordNat: 'Duo {taste}, natürliches Aroma',
        note: 'Aroma {taste}',
        noteNat: 'Natürliches Aroma {taste}',
        fruity: 'Fruchtiges Aroma, Familie noch offen',
        fruityNat: 'Natürliches fruchtiges Aroma, Familie noch offen',
        none: 'Aroma, Geschmack noch offen',
        noneNat: 'Natürliches Aroma, Geschmack noch offen',
        drink: 'Getränk, Art noch offen',
        target: 'Zielgruppe: {target}',
      },
      doc: {
        sheet: 'Datenblatt',
        allergens: 'Allergenerklärung',
        contains: 'Enthält: {list}',
        certificates: 'Zertifikate',
        noCertificate: 'Kein Zertifikat zu diesem Datenblatt',
        mention: 'Kennzeichnung auf dem Etikett',
      },
      allergen: {
        lait: 'Milch',
        'fruits-a-coque': 'Schalenfrüchte',
        gluten: 'Gluten',
      },
      assignee: {
        commercialF: 'Ihre Kundenbetreuerin: {name}',
        commercialM: 'Ihr Kundenbetreuer: {name}',
        expertF: 'Ihre Anwendungsexpertin: {name}',
        expertM: 'Ihr Anwendungsexperte: {name}',
      },
      dossier: {
        fromAnswer: 'Antwort des Kunden',
        fromText: 'aus dem Text verstanden',
        previewAuto:
          'Bestellt der Kunde die empfohlene Menge ({qty} kg, {amount} netto): automatische Bestätigung.',
        previewReview:
          'Bestellt der Kunde die empfohlene Menge ({qty} kg, {amount} netto): Prüfung durch den Vertrieb.',
        expertRule:
          'Der Kunde möchte mit einem Experten sprechen: Die Anfrage kommt mit ihrer Zusammenfassung.',
        expertReason:
          'Anfrage von der Anwendungsberatung übernommen, ohne den Kunden erneut zu fragen.',
        autoRule:
          'Betrag unter der Schwelle von {threshold} netto und Standardgebinde: Bestätigung ohne Eingriff.',
        reviewRule: 'Ausgelöste Regel: {reason}',
        sampleRule: 'Muster gibt es immer ohne Freigabe.',
        sampleReason: 'Musteranfrage: ohne Eingriff des Vertriebs bearbeitet.',
        feedback: 'Rückmeldung des Kunden zum Muster',
        smallHigh: 'Kleine Anfrage, hohes Potenzial: {rest}',
        reorderNeed: 'Neue Bestellung · {name} · {id}',
        historyNew: 'Neukunde: keine bisherigen Bestellungen',
        samplesOne: '{n} Muster angefordert',
        samplesMany: '{n} Muster angefordert',
        lastOrder: 'letzte Bestellung: {label}',
        since: 'Unternehmen gegründet {year}',
        next: {
          validate: {
            label: 'Bestellung freigeben oder Mengenkonditionen anbieten',
            detail:
              'Antwort an den Kunden innerhalb von 24 Geschäftsstunden zugesagt. Die Akte ist vollständig: keine Rückfragen nötig.',
          },
          expert: {
            label: 'Anfrage mit der Zusammenfassung übernehmen',
            detail:
              'Kriterien, Schlussfolgerungen und offene Punkte liegen bereits vor: Der Kunde muss nichts wiederholen.',
          },
          callOrder: {
            label: 'Kunden anrufen: Bestellung bestätigt, hohes Potenzial',
            detail:
              'Keine Freigabe nötig, aber das Projekt verdient schon jetzt eine Betreuung durch den Vertrieb.',
          },
          callRequest: {
            label: 'Kunden anrufen: kleine Anfrage, hohes Potenzial',
            detail:
              'Keine Freigabe nötig, aber das Projekt verdient schon jetzt eine Betreuung durch den Vertrieb.',
          },
          followOrder: {
            label: 'Nach der ersten Lieferung Kontakt aufnehmen',
            detail:
              'Bestellung ohne Eingriff bestätigt. Das Projekt kann wachsen: ein Folgegespräch ist ratsam.',
          },
          followSample: {
            label: 'Projekt nach Eingang des Musters weiterverfolgen',
            detail:
              'Keine Freigabe nötig. Nachfassen, sobald der Kunde Rückmeldung gegeben hat.',
          },
          none: {
            label: 'Keine Aktion erforderlich',
            detail: 'Anfrage ohne Eingriff bearbeitet.',
          },
        },
        action: {
          validate: 'Zum Listenpreis freigeben',
          conditions: 'Mengenkonditionen anbieten',
          call: 'Anruf planen',
        },
      },
      reason: {
        family: 'Familie: {Family}',
        format: {
          poudre: 'Geeignet für Produkte in Pulverform',
          'pret-a-boire': 'Geeignet für trinkfertige Getränke',
        },
        natural: 'Natürliches Aroma',
        usage: 'Entwickelt für: {product}',
        masksProtein: 'Überdeckt die Proteinnote',
        profile: 'Profil: {list}',
        target: 'Passt zu Ihrer Zielgruppe: {target}',
        noAllergen: 'Keine deklarierten Allergene',
        claim: 'Laut Datenblatt: {claim}',
        note: 'Aroma {note}',
      },
      anchor: {
        yours: 'Ihr Aroma, bestellt {ago} (Nr. {number})',
        delta: '{delta} als {poss} {name} ({to}/5 statt {from}/5)',
        near: 'Ähnlich wie {possNear} {name}: {delta} ({to}/5 statt {from}/5)',
        noShift:
          'Kein ähnliches Datenblatt geht in diese Richtung: Ich schlage Ihr Aroma vor, die Anwendungsberatung kann es anpassen.',
      },
      rec: {
        customNone:
          'Individuelles Aroma {q}: Die Anwendungsberatung bestätigt die nächstliegende Formel.',
        unknown:
          'Weder Geschmack noch Produktart sind bekannt: Die Anfrage geht an die Anwendungsberatung statt an einen zufälligen Vorschlag.',
        none: 'Kein Datenblatt im Katalog vereint diesen Geschmack, dieses Format und die Anforderung „natürlich“: Die Anwendungsberatung übernimmt.',
        accordNote:
          'Duo mit der Anwendungsberatung verfeinern: Noch kein Datenblatt vereint {a} und {b} in diesem Format.',
        customNote:
          'Individuelles Aroma {q}: Ich schlage das Nächstliegende aus dem Katalog vor, die Anwendungsberatung bestätigt.',
        relaxedProduct: 'die Produktart',
        relaxedClaims: 'eine gewünschte Angabe',
        relaxedNote:
          'Um Ihnen zwei Aromen vorzuschlagen, habe ich gelockert: {list}.',
      },
      order: {
        label: 'Bestellung Nr. {number} · {name}',
        labelNoRef: 'Bestellung Nr. {number}',
      },
      mod: { more: 'Mehr {adj}', less: 'Weniger {adj}' },
      modAdj: {
        sucre: { m: 'süß', f: 'süß', p: 'süß' },
        fruite: { m: 'fruchtig', f: 'fruchtig', p: 'fruchtig' },
        intensite: { m: 'intensiv', f: 'intensiv', p: 'intensiv' },
        acidite: { m: 'säuerlich', f: 'säuerlich', p: 'säuerlich' },
        fraicheur: { m: 'frisch', f: 'frisch', p: 'frisch' },
        gourmand: { m: 'genussvoll', f: 'genussvoll', p: 'genussvoll' },
        naturel: { m: 'natürlich', f: 'natürlich', p: 'natürlich' },
      },
      modUp: {
        sucre: 'Süßer',
        fruite: 'Fruchtiger',
        intensite: 'Intensiver',
        acidite: 'Säuerlicher',
        fraicheur: 'Frischer',
        gourmand: 'Genussvoller',
        naturel: 'Natürlicher',
      },
      modDown: {
        sucre: 'Weniger süß',
        fruite: 'Weniger fruchtig',
        intensite: 'Weniger intensiv',
        acidite: 'Weniger säuerlich',
        fraicheur: 'Weniger frisch',
        gourmand: 'Weniger genussvoll',
        naturel: 'Weniger natürlich',
      },
      taste: {
        withCustom: '{note} und {custom}',
        accordSaid: 'Sie nennen zwei Noten. ',
        accordPlain: 'Zwei Noten, die sich ergänzen. ',
        accord: {
          label: 'Duo {taste}',
          because:
            'Ich suche zuerst Datenblätter, die {a} und {b} vereinen; andernfalls das beste Datenblatt mit {base}, mit der Anwendungsberatung zu verfeinern.',
        },
        accordCustom: {
          label: 'Duo {note} und {custom}',
          because:
            '{q} ist keine Note im Katalog: Ich gehe von den Datenblättern mit {note} aus, die Anwendungsberatung bestätigt das Duo.',
        },
        accordOpen: {
          label: 'Ein Duo rund um {phrase}',
          because:
            'Sie wünschen ein Duo: Ich schlage Ihnen die Noten vor, die in Getränken zu {dat} passen.',
        },
        blend: {
          label: 'Gewähltes Aroma: Beerenmischung',
          because:
            'Eine Mischung roter Früchte: Ich suche Datenblätter, die mehrere rote Früchte vereinen.',
        },
        unique: {
          label: 'Gewähltes Aroma: {note}',
          because:
            'Sie haben {phrase} gewählt: Ich suche zuerst Datenblätter, in denen diese Note führt.',
        },
        uniqueSaid: {
          label: 'Gewähltes Aroma: {note}',
          because:
            'Sie sagen {w}: Ich suche zuerst Datenblätter, in denen {phrase} führt.',
        },
        custom: {
          label: 'Individuelles Aroma: {custom}',
          because:
            '{q} ist keine Note im Katalog: Die Anwendungsberatung bestätigt die nächstliegende Formel.',
        },
        customFamily: {
          label: 'Individuelles Aroma: {custom}',
          because:
            '{q} ist keine Note im Katalog: Ich suche in der nächstliegenden Familie ({family}), die Anwendungsberatung bestätigt.',
        },
        anchor: {
          label: 'Auf Basis Ihrer Bestellung vom {date}',
          because:
            'Sie gehen von Ihrer Bestellung Nr. {number} aus ({name}, {qty} kg): Ich übernehme Geschmack, Format und Anwendung, ohne die Fragen erneut zu stellen.',
        },
        anchorNoQty: {
          label: 'Auf Basis Ihrer Bestellung vom {date}',
          because:
            'Sie gehen von Ihrer Bestellung Nr. {number} aus ({name}): Ich übernehme Geschmack, Format und Anwendung, ohne die Fragen erneut zu stellen.',
        },
        modifier: {
          label: '{delta} als {poss} {name}',
          because:
            'Sie wünschen {w}: Unter den Aromen, die Ihrem nahekommen, suche ich die, die {deltaFp} sind.',
        },
        modifierStrong: {
          label: '{delta} als {poss} {name}',
          because:
            'Sie wünschen {w}: Unter den Aromen, die Ihrem nahekommen, suche ich die, die deutlich {deltaFp} sind.',
        },
      },
      hist: {
        comme: 'Bezug auf eine frühere Bestellung',
        habitual: 'Ihr übliches Aroma',
        same: 'Wie zuvor',
        last: 'Ihre letzte Bestellung',
        inProgress: 'Ihre laufende Bestellung',
        order: 'Eine Ihrer Bestellungen',
        ago: 'Vor {x}',
        lastMonth: 'Letzten Monat',
        lastWeek: 'Letzte Woche',
        inMonth: 'Im {month}',
        fromMonth: 'Vom {month}',
        noMatchCue:
          'Keine Bestellung mit {cue} in Ihrer Historie: Ich lege eine neue Anfrage an.',
      },
      deduce: {
        youSay: 'Sie sagen {w}. ',
        termeArome: {
          label: 'Sie suchen ein Lebensmittelaroma',
          because:
            'Sie sagen {w}: Bei Lebensmitteln heißt das, was den Geschmack gibt, Aroma. Genau das enthält der Katalog.',
        },
        famillePrecisee: {
          label: 'Gewählte Familie: {family}',
          because:
            '{generic} ist breit; {specific} grenzt die Familie ein. Ich suche in den {n} Datenblättern der Familie {family}.',
        },
        familleFruitee: {
          label: 'Fruchtiger Geschmack: vier Familien zur Wahl',
          because:
            '{w} umfasst rote Früchte, Zitrusfrüchte, tropische Früchte sowie Kern- und Steinobst. Ich frage Sie, welche Sie bevorzugen.',
        },
        familleAChoisir: {
          label: 'Mehrere Geschmacksrichtungen genannt: {list}',
          because:
            'Jedes Aroma im Katalog gehört zu genau einer Geschmacksfamilie. Ich frage Sie, welche führen soll.',
        },
        familleEcartee: {
          label: 'Ausgeschlossen: {list}',
          because:
            'Sie haben das ausgeschlossen: Ich nehme diese Datenblätter aus der Suche.',
        },
        masquerProteines: {
          label: 'Die Proteinnote überdecken',
          because:
            'Proteine hinterlassen oft einen Nachgeschmack. Ich bevorzuge Aromen, deren Datenblatt angibt, dass sie ihn überdecken.',
        },
        formatPoudre: {
          label: 'Aroma als Pulver, trocken zu mischen',
          said: 'Sie erwähnen {w}: Ihr Produkt ist ein Pulver. ',
          plain: 'Ihr Produkt ist ein Pulver. ',
          because:
            'Das Aroma muss es auch sein, um sich trocken mit den übrigen Zutaten zu mischen.',
        },
        formatPab: {
          label: 'Flüssiges Aroma, im Getränk zu lösen',
          said: 'Sie erwähnen {w}: Ihr Produkt ist bereits flüssig. ',
          plain: 'Ihr Produkt ist bereits flüssig. ',
          because: 'Es braucht ein flüssiges Aroma, das sich im Getränk löst.',
        },
        bioNaturel: {
          label: 'Bio: natürliches Aroma erforderlich',
          because:
            'Sie erwähnen {w}: Ein Bio-Produkt darf nur natürliche Aromen enthalten. Ich betrachte „natürlich“ daher als erforderlich.',
        },
        mentionNaturel: {
          label: 'Mögliche Kennzeichnung: „{mention}“',
          because:
            'Sie verlangen Natürlichkeit: Ich berücksichtige nur natürliche Aromen. Die genaue Angabe fürs Etikett steht auf jedem Datenblatt.',
        },
        mentionNaturelGeneric: {
          label: 'Etikett: „natürliches Aroma“ möglich',
        },
        naturelLibre: {
          label: 'Der ganze Katalog bleibt offen',
          because:
            'Sie verlangen keine Natürlichkeit: Ich vergleiche natürliche und andere Aromen, die Auswahl ist größer.',
        },
        cibleFamille: {
          label: 'Mildes Profil, ohne Allergene',
          because:
            'Für Familien und Kinder bevorzuge ich milde Geschmäcker und Datenblätter ohne deklarierte Allergene.',
        },
        cibleSportifs: {
          label: 'Frisches oder intensives Profil',
          because:
            'Für Sportler bevorzuge ich klare, frische oder intensive Geschmäcker und Datenblätter für diese Zielgruppe.',
        },
        cibleGrandPublic: {
          label: 'Rundes Profil, leicht zu mögen',
          said: '{w}: Diese Zielgruppe ordne ich der breiten Zielgruppe zu. ',
          because:
            'Um möglichst vielen zu gefallen, bevorzuge ich runde, genussvolle oder frische Geschmäcker.',
        },
        ciblePremium: {
          label: 'Dezentes, authentisches Profil',
          because:
            'Für eine Premium- oder Wellness-Positionierung bevorzuge ich dezente Geschmäcker, nah an Frucht oder Pflanze.',
        },
        profil: {
          label: 'Gewünschtes Profil: {profile}',
          because:
            'Sie sagen {w}: Ich bevorzuge Datenblätter mit dem Profil „{profile}“.',
        },
        critere: {
          label: 'Berücksichtigtes Kriterium: {claim}',
          because:
            'Sie nennen {w}: Ich suche Datenblätter, deren Angaben das erlauben.',
        },
        stadeLancement: {
          label: 'Neueinführung: Muster vor jeder Bestellung',
          because:
            'Bei einem neuen Produkt wird der Geschmack zuerst in der eigenen Rezeptur geprüft, anhand eines Musters.',
        },
        stadeTest: {
          label: 'Testphase: mit einem Muster beginnen',
          because:
            'Um eine Idee zu testen, genügt ein Muster: keine Mengenverpflichtung.',
        },
        stadeProduction: {
          label: 'Bereits in Produktion: Lieferzeit und Gebinde zuerst',
          because:
            'Wenn Sie bereits produzieren, zählen Lieferzeit und Gebinde des Datenblatts ebenso viel wie der Geschmack.',
        },
        volumeAnnonce: {
          label: 'Genannte Menge: {volume}',
          because:
            'Sie haben es beziffert: Damit schätze ich die Aromamenge und berate Sie, ohne erneut zu fragen.',
        },
        candidats: {
          label: '{n} Aromen aus dem Katalog zur Wahl',
          because:
            'Von den {total} Datenblättern im Katalog passen {n} zu Ihren Angaben. Ihre Antworten entscheiden zwischen ihnen.',
        },
        candidatsOne: {
          label: '1 Aroma aus dem Katalog passt bereits',
          because:
            'Von den {total} Datenblättern im Katalog erfüllt nur eines alle Ihre Kriterien. Ich suche auch das nächstliegende, damit Sie die Wahl haben.',
        },
        candidatsNone: {
          label: 'Kein Datenblatt erfüllt alle Kriterien',
          because:
            'Ich suche die nächstliegenden Aromen und sage Ihnen, welches Kriterium gelockert wurde.',
        },
      },
    },
  });
  TR_REGION['de-AT'] = {
    notes: {
      abricot: { l: 'Marille', p: 'Marille', c: 'Marillen' },
      groseille: { l: 'Ribisel', p: 'Ribisel', d: 'Ribisel', c: 'Ribisel' },
    },
    months: { 0: 'Jänner' },
    desc: { abricot: 'Marille', groseille: 'Ribisel' },
  };

  extendTable('es', {
    labels: {
      slot: {
        family: 'Sabor',
        product: 'Tipo de producto',
        format: 'Formato',
        natural: 'Natural',
        target: 'Público',
        stage: 'Fase del proyecto',
        taste: 'Sabor',
        company: 'Empresa y contacto',
        volume: 'Volumen a 12 meses',
      },
      family: {
        'fruits-rouges': 'Frutos rojos',
        agrumes: 'Cítricos',
        vanille: 'Vainilla',
        chocolat: 'Chocolate',
        'fruits-tropicaux': 'Frutas tropicales',
        'fruits-du-verger': 'Frutas de huerto',
        'cafe-caramel': 'Café y caramelo',
        'menthe-plantes': 'Menta y botánicos',
      },
      familyGroup: { fruite: 'Afrutado' },
      group: {
        'fruits-rouges': 'Frutos rojos',
        agrumes: 'Cítricos',
        exotiques: 'Frutas exóticas',
        verger: 'Frutas de huerto',
        gourmands: 'Golosos',
        herbes: 'Hierbas y tés',
        epices: 'Especias',
        fleurs: 'Flores',
      },
      product: {
        'boisson-proteinee': 'Bebida proteica',
        'eau-aromatisee': 'Agua saborizada',
        soda: 'Refresco',
        'boisson-energisante': 'Bebida energética',
        'produit-laitier': 'Producto lácteo',
        'boisson-vegetale': 'Bebida vegetal',
        'the-infusion': 'Té e infusión',
      },
      productGroup: { boisson: 'Bebida (tipo por precisar)' },
      format: {
        poudre: 'Polvo para mezclar',
        'pret-a-boire': 'Listo para beber',
      },
      natural: {
        exige: 'Sí, natural obligatorio',
        indifferent: 'Me es indiferente',
      },
      target: {
        sportifs: 'Deportistas',
        famille: 'Familias y niños',
        'grand-public': 'Gran público',
        premium: 'Premium y bienestar',
      },
      stage: {
        test: 'Prueba de una idea',
        lancement: 'Nuevo lanzamiento',
        production: 'Ya en producción',
      },
      stageChoice: {
        test: 'Estoy probando una idea',
        lancement: 'Lanzo un producto nuevo',
        production: 'Ya lo produzco',
      },
      horizon: {
        'moins-3-mois': 'Menos de 3 meses',
        '3-6-mois': 'De 3 a 6 meses',
        'plus-6-mois': 'Más de 6 meses',
      },
      sub: {
        tasteMode: {
          unique: 'Una nota clara: fresa, limón, vainilla…',
          accord:
            'Dos notas que se complementan: fresa y albahaca, mango y maracuyá…',
        },
        format: {
          poudre: 'Shaker, sobre, stick',
          'pret-a-boire': 'Botella, lata',
        },
        natural: {
          exige: 'Para una etiqueta «natural»',
          indifferent: 'Más opciones en el catálogo',
        },
        target: {
          sportifs: 'Nutrición, esfuerzo, recuperación',
          famille: 'Sabores suaves, recetas que dan confianza',
          'grand-public': 'Para gustar al mayor número',
          premium: 'Alta gama, naturalidad',
        },
      },
      chip: {
        natural: { exige: 'Natural', indifferent: 'Natural no obligatorio' },
        familyGroup: { fruite: 'Afrutado (familia por precisar)' },
        productGroup: { boisson: 'Bebida (tipo por precisar)' },
        term: { arome: 'Aroma alimentario' },
        protein: 'Enriquecido en proteínas',
        claims: {
          vegan: 'Receta vegana',
          halal: 'Halal',
          casher: 'Kosher',
          'sans-allergenes': 'Sin alérgenos',
          'sans-sucre': 'Sin azúcar',
          bio: 'Producto ecológico',
          'sans-gluten': 'Sin gluten',
          'sans-lactose': 'Sin lactosa',
        },
      },
      profile: {
        rond: 'Redondo',
        gourmand: 'Goloso',
        frais: 'Fresco',
        acidulé: 'Ácido',
        doux: 'Suave',
        intense: 'Intenso',
        crémeux: 'Cremoso',
        subtil: 'Sutil',
        authentique: 'Auténtico',
        juteux: 'Jugoso',
      },
      claims: {
        vegan: 'Vegano',
        halal: 'Halal',
        casher: 'Kosher',
        'sans-allergenes': 'Sin alérgenos',
        'sans-sucre': 'Sin azúcar añadido',
        bio: 'Apto para ecológico',
        'sans-gluten': 'Sin gluten',
        'sans-lactose': 'Sin lactosa',
      },
      missing: {
        family: 'La familia de sabor',
        product: 'El tipo de producto',
        format: 'Polvo o listo para beber',
        natural: 'Natural obligatorio o no',
        target: 'Los consumidores a los que se dirige',
        taste: 'El sabor exacto',
        tastePairing: 'La nota que lo acompaña',
        company: 'Su empresa',
        stage: 'La fase del proyecto',
        volume: 'Sus volúmenes a 12 meses',
      },
      status: { low: 'Por precisar', mid: 'Casi lista', high: 'Lista' },
      tag: {
        best: 'Mejor coincidencia',
        second: 'Opción 2',
        anchor: 'Su aroma',
      },
      tier: {
        decouverte: 'Exploración',
        croissance: 'Crecimiento',
        strategique: 'Estratégico',
      },
      routing: {
        auto: 'Pedido directo',
        review: 'Pedido acompañado',
        expert: 'Consulta a un experto',
        sample: 'Muestra de libre acceso',
      },
      routingSub: {
        auto: 'Confirmado sin intervención',
        review: 'Asignado a un comercial',
        expert: 'Asignada a un experto en aplicación',
        sample: 'Siempre sin validación',
      },
      lane: {
        directe: 'Pedido directo',
        accompagnee: 'Pedido acompañado',
        expert: 'Consulta a un experto',
      },
      lanePlural: {
        directes: 'Pedidos directos',
        accompagnees: 'Pedidos acompañados',
        experts: 'Consultas a expertos',
      },
      tasteMode: { unique: 'Sabor único', accord: 'Combinación de sabores' },
      pairingKind: {
        classique: 'Combinación clásica',
        fraicheur: 'Frescor',
        gourmand: 'Goloso',
        tendance: 'Tendencia',
      },
      sensory: {
        sucre: 'Dulzor',
        fruite: 'Afrutado',
        intensite: 'Intensidad',
        acidite: 'Acidez',
        fraicheur: 'Frescor',
        gourmand: 'Golosina',
      },
      custom: 'Personalizado',
    },
    questions: {
      family: {
        title: '¿Qué sabor busca?',
        help: 'Elija la familia más cercana; podrá precisar después.',
      },
      format: {
        title: '¿Su producto es un polvo para mezclar o está listo para beber?',
        help: 'El tipo de aroma recomendado no es el mismo.',
      },
      natural: {
        title: '¿Desea un aroma natural?',
        help: 'Útil si su etiqueta destaca lo natural.',
      },
      product: {
        title: '¿Para qué tipo de producto?',
        help: 'Algunos aromas están diseñados para un uso concreto.',
      },
      target: {
        title: '¿A quién se dirige su producto?',
        help: 'El perfil de sabor recomendado cambia según sus consumidores.',
      },
      tasteMode: {
        title: '¿Un sabor o una combinación?',
        help: 'Elegirá el sabor justo después.',
      },
      note: {
        title: '¿Qué sabor?',
        help: 'Elija la nota que debe dominar. ¿No aparece? Escríbala en «Otro…».',
      },
      noteBase: {
        title: '¿Qué nota principal?',
        help: 'Después le propondré lo que combina con ella.',
      },
      pairing: {
        title: 'Lo que combina con {phrase}',
        help: 'Combinaciones probadas en bebidas. Elija la que más le guste.',
      },
    },
    noteTitles: {
      'fruits-rouges': '¿Qué frutos rojos?',
      agrumes: '¿Qué cítrico?',
      'fruits-tropicaux': '¿Qué fruta tropical?',
      'fruits-du-verger': '¿Qué fruta de huerto?',
      vanille: '¿Qué vainilla?',
      chocolat: '¿Qué nota de chocolate?',
      'cafe-caramel': '¿Café o caramelo?',
      'menthe-plantes': '¿Qué hierba o especia?',
      fruite: '¿Qué fruta?',
    },
    copy: {
      source: 'Catálogo sintético de demostración',
      routing: {
        auto: 'Pedido estándar: confirmación inmediata al precio de catálogo.',
        review:
          'Volumen importante: su pedido pasa al equipo comercial de Givaudan, que confirma precio y plazos en 24 horas hábiles. Nada que volver a introducir.',
        sample: 'Solicitud de muestra enviada, sin validación previa.',
        expert:
          'Su solicitud pasa a un experto de Givaudan con su resumen. Nada que repetir.',
        promise: 'Respuesta en 24 horas hábiles',
        reviewPack:
          'Envase por verificar: su pedido pasa al equipo comercial de Givaudan, que confirma precio y plazos en 24 horas hábiles. Nada que volver a introducir.',
        reviewMoq:
          'Por debajo del pedido mínimo de la ficha: su pedido pasa al equipo comercial de Givaudan, que confirma en 24 horas hábiles. Nada que volver a introducir.',
      },
      expertFollow: 'Un experto de Givaudan sigue su proyecto',
      accordExpert: 'Combinación por afinar con un experto',
      customExpert: 'un experto lo confirmará',
      historyNone:
        'No encuentro este pedido en su historial: describa simplemente el sabor que busca.',
      volumeUnknown: 'Volumen por precisar',
      projectTitle: 'Hábleme de su proyecto',
      eyebrowLast: 'ÚLTIMA PREGUNTA',
    },
    askBack: {
      family: '¿Qué sabor exactamente?',
      product: '¿Para qué tipo de producto?',
      format: '¿Polvo o listo para beber?',
      natural: '¿Aroma natural obligatorio o no?',
      target: '¿Para qué consumidores?',
      stage: '¿El proyecto está en prueba, en lanzamiento o ya en producción?',
      volume: '¿Qué volúmenes a 12 meses?',
    },
    feedback: {
      0: 'El sabor me convence',
      1: 'Buena estabilidad en mi producto',
      2: 'Demasiado dulce',
      3: 'No es lo bastante intenso',
      4: 'Nota demasiado artificial',
      5: 'Prefiero otro aroma',
    },
    glossary: {
      arome: {
        term: 'Aroma',
        definition:
          'Ingrediente que da su sabor a un producto. En alimentación se dice «aroma», no «perfume».',
      },
      'arome-naturel': {
        term: 'Aroma natural',
        definition:
          'Aroma obtenido únicamente a partir de materias primas naturales (frutas, plantas, especias). Permite indicar «aroma natural» en la etiqueta.',
      },
      'poudre-a-melanger': {
        term: 'Polvo para mezclar',
        definition:
          'Aroma en polvo que se mezcla en seco con sus demás ingredientes. Para productos vendidos en sobres, en sticks o para preparar en shaker.',
      },
      'pret-a-boire': {
        term: 'Listo para beber',
        definition:
          'Bebida que se vende ya líquida, en botella o en lata. El aroma es líquido y se disuelve en la bebida.',
      },
      conditionnement: {
        term: 'Envase',
        definition:
          'Tamaño del recipiente en el que se entrega el aroma: 1 kg, 5 kg, 25 kg. Se piden envases completos.',
      },
      dosage: {
        term: 'Dosificación',
        definition:
          'Cantidad de aroma en su producto, en porcentaje del peso. Al 1 %, se necesitan 10 g de aroma por 1 kg de producto.',
      },
      'mention-etiquette': {
        term: 'Denominación en etiqueta',
        definition:
          'Lo que puede indicar en la lista de ingredientes de su producto, por ejemplo «aroma natural de fresa».',
      },
      'tarif-catalogue': {
        term: 'Precio de catálogo',
        definition:
          'Precio por kilo, sin IVA, indicado en la ficha. En esta demostración, los precios son ficticios.',
      },
      delai: {
        term: 'Plazo de entrega',
        definition:
          'Número de días hábiles entre la confirmación de su pedido y la entrega estimada.',
      },
      'minimum-de-commande': {
        term: 'Pedido mínimo',
        definition: 'La cantidad más pequeña que puede pedirse de un aroma.',
      },
      echantillon: {
        term: 'Muestra',
        definition:
          'Pequeña cantidad preparada por el laboratorio para probar el aroma en su propia receta antes de hacer el pedido.',
      },
      'note-des-proteines': {
        term: 'Nota proteica',
        definition:
          'Regusto que dejan las proteínas en una bebida. Algunos aromas están formulados para enmascararlo.',
      },
      allergenes: {
        term: 'Alérgenos',
        definition:
          'Ingredientes de declaración obligatoria (leche, frutos de cáscara, soja). La ficha indica los que contiene el aroma.',
      },
    },
    notes: {
      fraise: { l: 'Fresa', p: 'la fresa' },
      framboise: { l: 'Frambuesa', p: 'la frambuesa' },
      cassis: { l: 'Grosella negra', p: 'la grosella negra' },
      cerise: { l: 'Cereza', p: 'la cereza' },
      groseille: { l: 'Grosella roja', p: 'la grosella roja' },
      mure: { l: 'Mora', p: 'la mora' },
      myrtille: { l: 'Arándano', p: 'el arándano' },
      rhubarbe: { l: 'Ruibarbo', p: 'el ruibarbo' },
      'fruits-rouges-melange': {
        l: 'Mezcla de frutos rojos',
        p: 'los frutos rojos',
      },
      citron: { l: 'Limón', p: 'el limón' },
      'citron-vert': { l: 'Lima', p: 'la lima' },
      orange: { l: 'Naranja', p: 'la naranja' },
      pamplemousse: { l: 'Pomelo', p: 'el pomelo' },
      yuzu: { l: 'Yuzu', p: 'el yuzu' },
      'orange-sanguine': { l: 'Naranja sanguina', p: 'la naranja sanguina' },
      bergamote: { l: 'Bergamota', p: 'la bergamota' },
      mangue: { l: 'Mango', p: 'el mango' },
      passion: { l: 'Fruta de la pasión', p: 'la fruta de la pasión' },
      ananas: { l: 'Piña', p: 'la piña' },
      coco: { l: 'Coco', p: 'el coco' },
      litchi: { l: 'Lichi', p: 'el lichi' },
      tamarin: { l: 'Tamarindo', p: 'el tamarindo' },
      peche: { l: 'Melocotón', p: 'el melocotón' },
      abricot: { l: 'Albaricoque', p: 'el albaricoque' },
      pomme: { l: 'Manzana', p: 'la manzana' },
      poire: { l: 'Pera', p: 'la pera' },
      vanille: { l: 'Vainilla', p: 'la vainilla' },
      chocolat: { l: 'Chocolate', p: 'el chocolate' },
      cacao: { l: 'Cacao', p: 'el cacao' },
      noisette: { l: 'Avellana', p: 'la avellana' },
      cafe: { l: 'Café', p: 'el café' },
      caramel: { l: 'Caramelo', p: 'el caramelo' },
      menthe: { l: 'Menta', p: 'la menta' },
      basilic: { l: 'Albahaca', p: 'la albahaca' },
      gingembre: { l: 'Jengibre', p: 'el jengibre' },
      rose: { l: 'Rosa', p: 'la rosa' },
      'the-vert': { l: 'Té verde', p: 'el té verde' },
      cannelle: { l: 'Canela', p: 'la canela' },
      violette: { l: 'Violeta', p: 'la violeta' },
      hibiscus: { l: 'Hibisco', p: 'el hibisco' },
      verveine: { l: 'Verbena', p: 'la verbena' },
      sureau: { l: 'Flor de saúco', p: 'la flor de saúco' },
      cardamome: { l: 'Cardamomo', p: 'el cardamomo' },
      'piment-doux': { l: 'Chile suave', p: 'el chile suave' },
      concombre: { l: 'Pepino', p: 'el pepino' },
    },
    needs: {
      product: {
        'boisson-proteinee':
          'Enmascarar el sabor de las proteínas y aguantar en el shaker',
        'eau-aromatisee':
          'Una fruta limpia y ligera que no apesadumbra el agua',
        soda: 'Un sabor franco que se mantiene con las burbujas',
        'boisson-energisante':
          'Cubrir el amargor de la cafeína y seguir siendo vivo',
        'produit-laitier': 'Redondo y cremoso, estable con la leche',
        'boisson-vegetale': 'Cubrir la nota de cereal o de legumbre',
        'the-infusion': 'Mantener la delicadeza y respetar el té',
      },
      target: {
        sportifs: 'Sabores limpios y frescos, durante y después del esfuerzo',
        famille: 'Suave y tranquilizador, sin alérgenos',
        'grand-public': 'Fácil de gustar, para el mayor número',
        premium: 'Sutil y auténtico, con mención natural',
      },
    },
    pairs: {
      fraise: {
        rhubarbe: 'El dúo de temporada, ácido y afrutado',
        vanille: 'Redondo y cremoso, estilo batido',
        'citron-vert': 'La ralladura aviva la fruta y aligera el dulzor',
        basilic: 'Una nota verde y especiada, muy de cóctel',
        rose: 'Floral y delicado, para una gama premium',
      },
      framboise: {
        rose: 'El dúo de los grandes pasteleros',
        citron: 'La acidez del limón prolonga la fruta',
        chocolat: 'Afrutado e intenso, un clásico del postre',
        litchi: 'Floral y jugoso, muy de pastelería',
        menthe: 'Vivo y refrescante, ideal en agua saborizada',
      },
      cassis: {
        violette: 'Floral y profundo, un dúo de confitería',
        mure: 'Dos bayas oscuras para más profundidad',
        pomme: 'La manzana alarga y refresca la grosella negra',
        vanille: 'Suaviza la viveza de la grosella negra',
        gingembre: 'El picante del jengibre realza la fruta',
      },
      cerise: {
        vanille: 'El gran clásico de los refrescos',
        chocolat: 'Rico y afrutado, estilo Selva Negra',
        'citron-vert': 'La lima ilumina la cereza',
        cannelle: 'Cálido y especiado, ambiente invernal',
      },
      groseille: {
        framboise: 'Dos frutas ácidas que se entienden',
        menthe: 'Vivo y muy refrescante',
        vanille: 'Suaviza la acidez marcada de la grosella',
        rose: 'Floral y ácido, muy delicado',
      },
      mure: {
        pomme: 'El dúo del crumble, en bebida',
        cassis: 'Dos bayas oscuras para más profundidad',
        citron: 'El limón realza la fruta',
        vanille: 'Redondo y reconfortante',
        violette: 'Floral y oscuro, muy original',
      },
      myrtille: {
        framboise: 'La mezcla de bayas preferida',
        citron: 'El limón despierta el arándano',
        vanille: 'Redondo y suave, estilo pastelería',
        violette: 'Floral y azulado, muy original',
      },
      rhubarbe: {
        fraise: 'El dúo de temporada, ácido y afrutado',
        pomme: 'Crujiente y ácido, muy refrescante',
        vanille: 'Suaviza la acidez, estilo crumble',
        gingembre: 'Vivo y picante, estilo artesanal',
        rose: 'Floral y ácido, muy refinado',
      },
      'fruits-rouges-melange': {
        vanille: 'Redondo y cremoso, ideal en bebida láctea',
        'citron-vert': 'Más vivo, menos dulce en boca',
        menthe: 'Un toque fresco sobre los frutos rojos',
        chocolat: 'Afrutado e intenso, estilo postre',
        basilic: 'Un toque verde, más adulto',
      },
      citron: {
        gingembre: 'Picante y cítrico, muy refrescante',
        menthe: 'El dúo más refrescante',
        'the-vert': 'El té helado de limón, más fino',
        vanille: 'Suave y cítrico, estilo tarta de limón',
        basilic: 'Herbáceo y cítrico, limonada de chef',
      },
      'citron-vert': {
        menthe: 'Limpio y fresco, estilo mojito',
        gingembre: 'Vivo y picante, muy tonificante',
        coco: 'Suave y exótico, aire isleño',
        fraise: 'Afrutado y ácido, muy refrescante',
        'piment-doux': 'Un calor suave, muy de tendencia',
      },
      orange: {
        cannelle: 'Cálido y especiado, un clásico de invierno',
        chocolat: 'El espíritu de la naranja con chocolate',
        vanille: 'Redondo y suave, estilo helado',
        gingembre: 'Tonificante y soleado',
        cardamome: 'Especiado y perfumado, muy refinado',
      },
      pamplemousse: {
        orange: 'Una mezcla de cítricos equilibrada',
        rose: 'Floral y amargo, muy elegante',
        basilic: 'Herbáceo y amargo, estilo tónica',
        gingembre: 'Picante y cítrico, muy tonificante',
      },
      yuzu: {
        'the-vert': 'El dúo japonés, fino y fresco',
        gingembre: 'Vivo, cítrico, muy tonificante',
        peche: 'Redondo y cítrico, ideal en té helado',
        framboise: 'Ácido y afrutado, muy moderno',
        menthe: 'Cítrico y mentolado, muy refrescante',
      },
      'orange-sanguine': {
        bergamote: 'Dos cítricos de Sicilia, amargos y perfumados',
        vanille: 'Redondo y suave, estilo sorbete',
        gingembre: 'Vivo y tonificante, muy refrescante',
        cardamome: 'Especiado y perfumado, muy refinado',
        chocolat: 'Naranja con chocolate, más viva',
      },
      bergamote: {
        'orange-sanguine': 'Dos cítricos de Sicilia, amargos y perfumados',
        'the-vert': 'El perfume del Earl Grey, más fresco',
        citron: 'Cítrico y luminoso, muy refrescante',
        rose: 'Floral y cítrico, muy elegante',
        vanille: 'Suave y perfumado, muy refinado',
      },
      mangue: {
        passion: 'El dúo tropical por excelencia',
        'citron-vert': 'La lima aligera el mango',
        coco: 'Cremoso y exótico, estilo smoothie',
        'piment-doux': 'Un calor suave que despierta la fruta',
        gingembre: 'Picante y soleado',
      },
      passion: {
        mangue: 'El dúo tropical por excelencia',
        vanille: 'Redondo y perfumado, muy goloso',
        'citron-vert': 'Aún más vivo y refrescante',
        coco: 'Suave y exótico, aire isleño',
        framboise: 'Ácido y afrutado, muy vivo',
      },
      ananas: {
        coco: 'El cóctel de las islas, sin alcohol',
        gingembre: 'Picante y jugoso, muy tonificante',
        menthe: 'Jugoso y refrescante',
        vanille: 'Redondo y suave, estilo piña asada',
        'piment-doux': 'Dulce y especiado, muy de tendencia',
      },
      coco: {
        ananas: 'El cóctel de las islas, sin alcohol',
        'citron-vert': 'La lima aligera el coco',
        mangue: 'Cremoso y exótico',
        chocolat: 'Goloso y nostálgico, estilo confitería',
        cafe: 'Suave y tostado, estilo cafetería',
      },
      litchi: {
        rose: 'El dúo floral de los grandes pasteleros',
        framboise: 'Floral y afrutado, muy de pastelería',
        'citron-vert': 'La lima ilumina el lichi',
        'the-vert': 'Fino y perfumado, ideal en té helado',
      },
      tamarin: {
        'piment-doux': 'Agridulce y especiado, estilo mexicano',
        'citron-vert': 'La lima despierta la acidez de la fruta',
        mangue: 'Afrutado y ácido, estilo comida callejera',
        gingembre: 'Ácido y picante, muy tonificante',
        cannelle: 'Cálido y afrutado, estilo chutney',
      },
      peche: {
        'the-vert': 'El té helado de melocotón, más fino',
        abricot: 'Dos frutas de hueso, redondas y aterciopeladas',
        vanille: 'Redondo y suave, estilo melocotón Melba',
        verveine: 'Herbáceo y suave, muy relajante',
        basilic: 'Suave y herbáceo, muy veraniego',
      },
      abricot: {
        peche: 'Dos frutas de hueso, redondas y aterciopeladas',
        vanille: 'Redondo y aterciopelado, estilo tarta',
        gingembre: 'El jengibre despierta la fruta',
        cardamome: 'Especiado y afrutado, muy refinado',
      },
      pomme: {
        cannelle: 'El dúo de la tarta de manzana',
        caramel: 'Ácido y meloso, estilo manzana de feria',
        gingembre: 'Vivo y tonificante, muy refrescante',
        poire: 'Dos frutas de huerto, suaves y jugosas',
        sureau: 'Floral y ligero, muy nórdico',
      },
      poire: {
        vanille: 'Suave y cremoso, muy reconfortante',
        chocolat: 'El dúo de la pera Bella Helena',
        cannelle: 'Cálido, un clásico de invierno',
        gingembre: 'Jugoso y picante, muy tonificante',
        sureau: 'Floral y delicado, muy fresco',
      },
      vanille: {
        caramel: 'Suave y redondo, estilo crema catalana',
        cafe: 'El latte de vainilla de las cafeterías',
        fraise: 'El dúo del batido',
        noisette: 'De pastelería y reconfortante',
        coco: 'Suave y exótico, muy de tendencia',
      },
      chocolat: {
        noisette: 'El praliné, en bebida',
        menthe: 'Fresco e intenso, un gran clásico',
        orange: 'El espíritu de la naranja con chocolate',
        caramel: 'Redondo y meloso, muy nostálgico',
        'piment-doux': 'Cálido y especiado, estilo maya',
      },
      cacao: {
        cafe: 'El moca, intenso y tostado',
        vanille: 'Suaviza el amargor del cacao',
        noisette: 'Redondo y tostado, muy goloso',
        cannelle: 'Cálido y especiado, estilo mexicano',
        menthe: 'Fresco e intenso, muy limpio',
      },
      noisette: {
        chocolat: 'El praliné, en bebida',
        cafe: 'Café con avellana, redondo y tostado',
        caramel: 'Crujiente y meloso, muy goloso',
        vanille: 'De pastelería y reconfortante',
        poire: 'Afrutado y tostado, muy delicado',
      },
      cafe: {
        caramel: 'Redondo y suave, estilo macchiato',
        noisette: 'Redondo y tostado, imprescindible',
        vanille: 'Más suave, menos amargo',
        cardamome: 'Café con cardamomo, muy perfumado',
        chocolat: 'El moca, intenso y redondo',
      },
      caramel: {
        vanille: 'Suave y redondo, imprescindible',
        cafe: 'Redondo y tostado, estilo macchiato',
        noisette: 'Crujiente y meloso, muy goloso',
        pomme: 'La manzana aporta un punto ácido',
        cannelle: 'Cálido y especiado, estilo pan de especias',
      },
      menthe: {
        'the-vert': 'El té moruno, refrescante',
        'citron-vert': 'Limpio y fresco, estilo mojito',
        chocolat: 'Fresco e intenso, un gran clásico',
        framboise: 'Afrutado y refrescante',
        gingembre: 'Doble frescor, muy tonificante',
      },
      basilic: {
        fraise: 'Una nota verde y especiada sobre la fruta',
        citron: 'Herbáceo y cítrico, muy refrescante',
        'citron-vert': 'Verde y ácido, estilo cóctel',
        peche: 'Suave y herbáceo, muy veraniego',
        framboise: 'Afrutado y verde, muy de cóctel',
      },
      gingembre: {
        citron: 'El shot tonificante, vivo y cítrico',
        'citron-vert': 'Vivo y picante, muy tonificante',
        pomme: 'Crujiente y picante, muy refrescante',
        mangue: 'Exótico y picante',
        cannelle: 'Cálido, estilo pan de especias',
      },
      rose: {
        framboise: 'El dúo de los grandes pasteleros',
        litchi: 'Floral y jugoso, muy refinado',
        fraise: 'Afrutado y floral, muy delicado',
        vanille: 'Suave y floral, estilo delicia turca',
        pamplemousse: 'Floral y amargo, muy elegante',
      },
      'the-vert': {
        menthe: 'El té moruno, refrescante',
        citron: 'Fino y cítrico, el té helado ideal',
        peche: 'Suave y afrutado, muy fácil de gustar',
        yuzu: 'El dúo japonés, fino y cítrico',
        gingembre: 'Tonificante y ligeramente picante',
      },
      cannelle: {
        pomme: 'El dúo de la tarta de manzana',
        orange: 'Cálido y especiado, un clásico de invierno',
        vanille: 'Suave y especiado, muy reconfortante',
        cafe: 'El latte especiado de las cafeterías',
        chocolat: 'Estilo chocolate caliente especiado',
      },
      violette: {
        cassis: 'Floral y profundo, un dúo de confitería',
        framboise: 'Floral y afrutado, muy delicado',
        vanille: 'Suave y floral, estilo confitería',
        citron: 'El limón ilumina la nota floral',
      },
      hibiscus: {
        gingembre: 'Picante y ácido, estilo bissap',
        menthe: 'Ácido y mentolado, muy refrescante',
        'citron-vert': 'Aún más vivo y tonificante',
        framboise: 'Floral y afrutado, muy goloso',
        rose: 'Dos flores, una bebida muy elegante',
      },
      verveine: {
        citron: 'Herbáceo y cítrico, muy relajante',
        menthe: 'Doble frescor, muy ligero',
        peche: 'Suave y afrutado, muy relajante',
        framboise: 'Herbáceo y afrutado, muy original',
      },
      sureau: {
        citron: 'Floral y cítrico, estilo limonada',
        pomme: 'Floral y crujiente, muy ligero',
        poire: 'Suave y floral, muy delicado',
        gingembre: 'Floral y picante, estilo artesanal',
      },
      cardamome: {
        cafe: 'Café con cardamomo, muy perfumado',
        vanille: 'Redondo y especiado, muy cálido',
        orange: 'Especiado y soleado',
        rose: 'Floral y especiado, aire oriental',
      },
      'piment-doux': {
        mangue: 'Un calor suave que despierta el mango',
        ananas: 'Dulce y especiado, muy de tendencia',
        chocolat: 'Cálido y especiado, estilo maya',
        'citron-vert': 'Vivo y ligeramente picante',
      },
      concombre: {
        sureau: 'El dúo floral y verde de los cordiales ingleses',
        'citron-vert': 'Verde y vivo, muy refrescante',
        menthe: 'Doble frescor, estilo spa',
        basilic: 'Herbáceo y crujiente, aire de huerto',
        yuzu: 'Cítrico y verde, muy moderno',
      },
    },
    refs: {
      'SYN-FR-101': {
        g: 'p',
        n: 'Frutos rojos golosos',
        d: 'Aroma natural de frutos rojos, redondo y goloso, formulado para polvos para reconstituir.',
      },
      'SYN-FR-102': {
        g: 'p',
        n: 'Frutos rojos ácidos',
        d: 'Aroma natural de frutos rojos, vivo, con predominio de frambuesa y grosella.',
      },
      'SYN-FR-103': {
        n: 'Caramelo de fresa',
        d: 'Aroma de fresa suave y dulce, estilo golosina, para polvos para diluir.',
      },
      'SYN-FR-111': {
        n: 'Frambuesa fresca',
        d: 'Aroma natural de frambuesa, limpio y jugoso, para bebidas listas para beber.',
      },
      'SYN-FR-112': {
        n: 'Fresa silvestre',
        d: 'Aroma natural de fresa, suave y perfumado, pensado para bases lácteas y vegetales.',
      },
      'SYN-FR-113': {
        n: 'Guinda',
        d: 'Aroma de cereza intenso, estilo guinda, para refrescos y bebidas energéticas.',
      },
      'SYN-AG-201': {
        n: 'Limón con ralladura',
        d: 'Aroma natural de limón, vivo, con notas de ralladura fresca, para polvos para diluir.',
      },
      'SYN-AG-202': {
        n: 'Naranja dulce',
        d: 'Aroma natural de naranja, redondo y jugoso, que suaviza los polvos proteicos.',
      },
      'SYN-AG-203': {
        n: 'Tónico cítrico',
        d: 'Aroma de cítricos chispeante, limón y pomelo, para bebidas energéticas en polvo.',
      },
      'SYN-AG-211': {
        n: 'Limón de Sicilia',
        d: 'Aroma natural de limón, fresco y franco, para aguas saborizadas, refrescos y tés helados.',
      },
      'SYN-AG-212': {
        n: 'Yuzu y mandarina',
        d: 'Aroma natural de yuzu delicado, realzado con mandarina, para bebidas de alta gama.',
      },
      'SYN-AG-213': {
        n: 'Refresco de naranja',
        d: 'Aroma de naranja franco y dulce, estilo refresco.',
      },
      'SYN-VA-301': {
        n: 'Vainilla bourbon',
        d: 'Aroma natural de vainilla bourbon, redondo y cremoso, formulado para polvos para reconstituir.',
      },
      'SYN-VA-302': {
        n: 'Vainilla dulce',
        d: 'Aroma de vainilla suave y dulce, económico, para polvos para reconstituir.',
      },
      'SYN-VA-303': {
        n: 'Vainilla en vaina',
        d: 'Aroma natural de vainilla con notas de vaina, amaderado y poco dulce, para polvos de alta gama.',
      },
      'SYN-VA-311': {
        n: 'Crema de vainilla',
        d: 'Aroma natural de vainilla cremoso, para bebidas lácteas y vegetales listas para beber.',
      },
      'SYN-VA-312': {
        n: 'Vainilla láctea',
        d: 'Aroma de vainilla suave, estilo leche vainillada, para bebidas listas para beber.',
      },
      'SYN-VA-313': {
        n: 'Vainilla floral',
        d: 'Aroma natural de vainilla delicado y floral, para infusiones y bebidas ligeras.',
      },
      'SYN-CH-401': {
        n: 'Chocolate negro intenso',
        d: 'Aroma natural de cacao potente y redondo, formulado para polvos proteicos.',
      },
      'SYN-CH-402': {
        n: 'Chocolate con leche',
        d: 'Aroma de chocolate con leche suave y goloso, para polvos para reconstituir.',
      },
      'SYN-CH-403': {
        n: 'Chocolate y avellana',
        d: 'Aroma natural de cacao y avellana tostada, goloso, para polvos para reconstituir.',
      },
      'SYN-CH-411': {
        n: 'Cacao puro',
        d: 'Aroma natural de cacao franco, poco dulce, para bebidas lácteas y vegetales listas para beber.',
      },
      'SYN-CH-412': {
        n: 'Chocolate lácteo',
        d: 'Aroma de chocolate con leche cremoso, para bebidas lácteas listas para beber.',
      },
      'SYN-CH-413': {
        n: 'Cacao y avellana',
        d: 'Aroma natural de cacao y avellana, redondo y goloso, para bebidas vegetales listas para beber.',
      },
      'SYN-TR-501': {
        n: 'Mango y fruta de la pasión',
        d: 'Aroma natural de mango maduro y fruta de la pasión, redondo y soleado, para polvos para reconstituir.',
      },
      'SYN-TR-502': {
        n: 'Piña y coco',
        d: 'Aroma de piña y coco, suave y dulce, para polvos para diluir.',
      },
      'SYN-TR-503': {
        n: 'Fruta de la pasión',
        d: 'Aroma natural de fruta de la pasión, vivo y ácido, para polvos para diluir.',
      },
      'SYN-TR-511': {
        n: 'Mango maduro',
        d: 'Aroma natural de mango jugoso y dulce, para bebidas listas para beber.',
      },
      'SYN-TR-512': {
        n: 'Fruta de la pasión y lichi',
        d: 'Aroma natural de fruta de la pasión y lichi, fresco y perfumado, para aguas saborizadas y tés helados.',
      },
      'SYN-TR-513': {
        n: 'Ponche tropical',
        d: 'Aroma de mango, piña y naranja, franco y dulce, para refrescos y bebidas energéticas.',
      },
      'SYN-VE-601': {
        n: 'Manzana verde',
        d: 'Aroma natural de manzana verde, crujiente y ácida, para polvos para diluir.',
      },
      'SYN-VE-602': {
        n: 'Melocotón y albaricoque',
        d: 'Aroma natural de melocotón y albaricoque, redondo y aterciopelado, para polvos para reconstituir.',
      },
      'SYN-VE-611': {
        n: 'Melocotón blanco',
        d: 'Aroma natural de melocotón blanco jugoso, pensado para tés helados y aguas saborizadas.',
      },
      'SYN-VE-612': {
        n: 'Manzana y pera',
        d: 'Aroma natural de manzana y pera, suave y delicado, para aguas saborizadas y bebidas vegetales.',
      },
      'SYN-VE-613': {
        n: 'Manzana con gas',
        d: 'Aroma de manzana verde franco y dulce, estilo refresco.',
      },
      'SYN-CC-701': {
        n: 'Café arábica',
        d: 'Aroma natural de café tostado, intenso y limpio, para polvos para reconstituir.',
      },
      'SYN-CC-702': {
        n: 'Caramelo de mantequilla salada',
        d: 'Aroma de caramelo goloso con un toque de mantequilla salada, para polvos para reconstituir.',
      },
      'SYN-CC-703': {
        n: 'Caramelo dorado',
        d: 'Aroma natural de caramelo rubio y redondo, para polvos lácteos y vegetales.',
      },
      'SYN-CC-711': {
        n: 'Café con leche',
        d: 'Aroma natural de café suave y cremoso, para bebidas lácteas listas para beber.',
      },
      'SYN-CC-712': {
        n: 'Caramelo toffee',
        d: 'Aroma de caramelo dulce, estilo toffee, para bebidas listas para beber.',
      },
      'SYN-CC-713': {
        n: 'Café cold brew',
        d: 'Aroma natural de café extraído en frío, poco amargo, para bebidas listas para beber.',
      },
      'SYN-MP-801': {
        n: 'Menta fresca',
        d: 'Aroma natural de hierbabuena, fresco y limpio, para polvos para diluir.',
      },
      'SYN-MP-802': {
        n: 'Menta glacial',
        d: 'Aroma de menta muy fresco, efecto helado, para polvos energéticos y proteicos.',
      },
      'SYN-MP-803': {
        n: 'Verbena suave',
        d: 'Aroma natural de verbena alimonada, suave y relajante, para infusiones instantáneas.',
      },
      'SYN-MP-811': {
        n: 'Menta y verbena',
        d: 'Aroma natural de menta y verbena, fresco y ligero, para tés helados y aguas saborizadas.',
      },
      'SYN-MP-812': {
        n: 'Flor de hibisco',
        d: 'Aroma natural de hibisco, floral y ácido, para infusiones y aguas saborizadas.',
      },
      'SYN-MP-813': {
        n: 'Menta helada',
        d: 'Aroma de menta helada, muy refrescante, para refrescos y bebidas energéticas.',
      },
      'SYN-FR-121': {
        n: 'Fresa y albahaca',
        d: 'Aroma natural de fresa jugosa realzada con albahaca fresca, para bebidas con gas y aguas saborizadas.',
      },
      'SYN-FR-122': {
        n: 'Fresa y vainilla',
        d: 'Aroma natural de fresa y vainilla, redondo y cremoso, estilo batido, para polvos lácteos y vegetales.',
      },
      'SYN-FR-123': {
        n: 'Frambuesa y rosa',
        d: 'Aroma natural de frambuesa y pétalo de rosa, delicado y perfumado, para aguas saborizadas y tés helados.',
      },
      'SYN-FR-124': {
        n: 'Grosella negra y violeta',
        d: 'Aroma natural de grosella negra y violeta, profundo y floral, para refrescos artesanales y aguas saborizadas.',
      },
      'SYN-FR-125': {
        n: 'Fresa y ruibarbo',
        d: 'Aroma natural de fresa y ruibarbo, ácido y afrutado, para refrescos y aguas saborizadas.',
      },
      'SYN-AG-221': {
        n: 'Limón y jengibre',
        d: 'Aroma natural de limón y jengibre fresco, vivo y picante, para bebidas energéticas, refrescos e infusiones.',
      },
      'SYN-AG-222': {
        n: 'Lima y menta',
        d: 'Aroma natural de lima y menta, estilo mojito sin alcohol, para refrescos y aguas saborizadas.',
      },
      'SYN-AG-223': {
        n: 'Yuzu y té verde',
        d: 'Aroma natural de yuzu cítrico sobre una nota de té verde, fino y refrescante, para tés helados de alta gama.',
      },
      'SYN-VE-621': {
        n: 'Melocotón y té verde',
        d: 'Aroma natural de melocotón blanco sobre una nota de té verde, para tés helados y aguas saborizadas.',
      },
      'SYN-VE-622': {
        n: 'Manzana y canela',
        d: 'Aroma natural de manzana asada y canela, cálido, para infusiones instantáneas y bebidas vegetales.',
      },
      'SYN-CC-721': {
        n: 'Café y caramelo',
        d: 'Aroma natural de café tostado y caramelo rubio, redondo y goloso, para bebidas lácteas y vegetales listas para beber.',
      },
      'SYN-CC-722': {
        n: 'Café y avellana',
        d: 'Aroma natural de café y avellana tostada, redondo y tostado, para polvos para reconstituir.',
      },
      'SYN-TR-522': {
        n: 'Coco y piña',
        d: 'Aroma de coco y piña, suave y exótico, estilo cóctel de las islas, para refrescos y bebidas vegetales.',
      },
      'SYN-TR-523': {
        n: 'Mango y chile suave',
        d: 'Aroma natural de mango maduro con un punto de chile suave, para refrescos y bebidas energéticas.',
      },
      'SYN-VA-304': {
        n: 'Vainilla ligera',
        d: 'Aroma natural de vainilla bourbon más seca, menos dulce en boca, para polvos para reconstituir.',
      },
      'SYN-VA-305': {
        n: 'Vainilla de Madagascar',
        d: 'Aroma natural de vainilla de Madagascar, intenso y profundo, con notas amaderadas, para polvos para reconstituir.',
      },
      'SYN-FR-104': {
        g: 'p',
        n: 'Frutos rojos intensos',
        d: 'Aroma natural de frutos rojos concentrado, más afrutado y más intenso, para polvos para reconstituir.',
      },
      'SYN-FR-105': {
        g: 'p',
        n: 'Frutos rojos ligeros',
        d: 'Aroma natural de frutos rojos más ligero y menos dulce en boca, para polvos para reconstituir.',
      },
    },
    desc: {
      fraise: 'fresa',
      framboise: 'frambuesa',
      cassis: 'grosella negra',
      sucre: 'dulce',
      groseille: 'grosella roja',
      cranberry: 'arándano rojo',
      acidule: 'ácido',
      bonbon: 'golosina',
      vanille: 'vainilla',
      'fruit-frais': 'fruta fresca',
      'legerement-acidule': 'ligeramente ácido',
      'fraise-des-bois': 'fresa silvestre',
      creme: 'nata',
      cerise: 'cereza',
      griotte: 'guinda',
      'amande-amere': 'almendra amarga',
      citron: 'limón',
      zeste: 'ralladura',
      'citron-vert': 'lima',
      orange: 'naranja',
      mandarine: 'mandarina',
      pamplemousse: 'pomelo',
      'amertume-legere': 'amargor ligero',
      'citron-jaune': 'limón',
      frais: 'fresco',
      yuzu: 'yuzu',
      floral: 'floral',
      petillant: 'con gas',
      'vanille-bourbon': 'vainilla bourbon',
      'caramel-leger': 'caramelo ligero',
      'sucre-glace': 'azúcar glas',
      biscuit: 'galleta',
      'gousse-de-vanille': 'vaina de vainilla',
      boise: 'amaderado',
      epice: 'especiado',
      'creme-anglaise': 'natillas',
      'lait-sucre': 'leche dulce',
      caramel: 'caramelo',
      fleur: 'flor',
      'amande-douce': 'almendra dulce',
      cacao: 'cacao',
      'chocolat-noir': 'chocolate negro',
      torrefie: 'tostado',
      'chocolat-au-lait': 'chocolate con leche',
      lacte: 'lácteo',
      'noisette-grillee': 'avellana tostada',
      praline: 'praliné',
      feve: 'haba de cacao',
      noisette: 'avellana',
      mangue: 'mango',
      'fruit-de-la-passion': 'fruta de la pasión',
      peche: 'melocotón',
      ananas: 'piña',
      'noix-de-coco': 'coco',
      agrumes: 'cítricos',
      litchi: 'lichi',
      rose: 'rosa',
      'pomme-verte': 'manzana verde',
      abricot: 'albaricoque',
      miel: 'miel',
      'peche-blanche': 'melocotón blanco',
      pomme: 'manzana',
      poire: 'pera',
      'fleur-de-sureau': 'flor de saúco',
      cafe: 'café',
      'cacao-leger': 'cacao ligero',
      beurre: 'mantequilla',
      'fleur-de-sel': 'flor de sal',
      'sucre-roux': 'azúcar moreno',
      toffee: 'toffee',
      'fruit-sec': 'fruto seco',
      'menthe-verte': 'hierbabuena',
      chlorophylle: 'clorofila',
      'menthe-poivree': 'menta piperita',
      menthol: 'mentol',
      eucalyptus: 'eucalipto',
      verveine: 'verbena',
      citronnelle: 'hierba limón',
      menthe: 'menta',
      hibiscus: 'hibisco',
      'fruits-rouges': 'frutos rojos',
      basilic: 'albahaca',
      'note-verte': 'nota verde',
      'litchi-leger': 'lichi ligero',
      violette: 'violeta',
      rhubarbe: 'ruibarbo',
      gingembre: 'jengibre',
      'the-vert': 'té verde',
      cannelle: 'canela',
      'piment-doux': 'chile suave',
      'creme-legere': 'nata ligera',
      'vanille-de-madagascar': 'vainilla de Madagascar',
      mure: 'mora',
    },
    mentions: {
      'arome-naturel-de-fruits-rouges': 'Aroma natural de frutos rojos',
      'arome-naturel-de-framboise': 'Aroma natural de frambuesa',
      'arome-naturel-de-fraise': 'Aroma natural de fresa',
      'arome-naturel-de-citron': 'Aroma natural de limón',
      'arome-naturel-d-orange': 'Aroma natural de naranja',
      'arome-naturel-d-agrumes': 'Aroma natural de cítricos',
      'arome-naturel-de-vanille': 'Aroma natural de vainilla',
      'arome-naturel-de-cacao': 'Aroma natural de cacao',
      'arome-naturel-de-fruit-de-la-passion':
        'Aroma natural de fruta de la pasión',
      'arome-naturel-de-mangue': 'Aroma natural de mango',
      'arome-naturel-de-pomme': 'Aroma natural de manzana',
      'arome-naturel-de-peche': 'Aroma natural de melocotón',
      'arome-naturel-de-cafe': 'Aroma natural de café',
      'arome-naturel-de-caramel': 'Aroma natural de caramelo',
      'arome-naturel-de-menthe': 'Aroma natural de menta',
      'arome-naturel-de-verveine': 'Aroma natural de verbena',
      'arome-naturel-d-hibiscus': 'Aroma natural de hibisco',
      'arome-naturel-de-fraise-et-basilic': 'Aroma natural de fresa y albahaca',
      'arome-naturel-de-fraise-et-vanille': 'Aroma natural de fresa y vainilla',
      'arome-naturel-de-framboise-et-rose': 'Aroma natural de frambuesa y rosa',
      'arome-naturel-de-cassis-et-violette':
        'Aroma natural de grosella negra y violeta',
      'arome-naturel-de-fraise-et-rhubarbe':
        'Aroma natural de fresa y ruibarbo',
      'arome-naturel-de-citron-et-gingembre':
        'Aroma natural de limón y jengibre',
      'arome-naturel-de-citron-vert-et-menthe': 'Aroma natural de lima y menta',
      'arome-naturel-de-yuzu-et-the-vert': 'Aroma natural de yuzu y té verde',
      'arome-naturel-de-peche-et-the-vert':
        'Aroma natural de melocotón y té verde',
      'arome-naturel-de-pomme-et-cannelle': 'Aroma natural de manzana y canela',
      'arome-naturel-de-cafe-et-caramel': 'Aroma natural de café y caramelo',
      'arome-naturel-de-cafe-et-noisette': 'Aroma natural de café y avellana',
      'arome-naturel-de-mangue-et-piment': 'Aroma natural de mango y chile',
    },
    companies: {
      'pme-boissons': 'Fabricación de bebidas',
      'kinea-nutrition': 'Nutrición deportiva',
      'laiterie-val-fleuri': 'Fabricación de productos lácteos',
      'atelier-the-clair': 'Bebidas de té ecológicas',
      'sources-reunies': 'Embotellado para marcas blancas',
      'brasserie-quai-nord': 'Cervecería y limonadas artesanales',
      'avena-vegetal': 'Fabricación de bebidas vegetales',
      'maison-solene': 'Siropes e infusiones',
      'pulpe-et-zeste': 'Zumos y bebidas de fruta',
      'biscuiterie-moulin-vert': 'Galletería',
      'nectars-des-alpes': 'Zumos y néctares de fruta',
      'cidrerie-du-bocage': 'Sidras y bebidas con gas',
      'vitalis-boissons': 'Bebidas funcionales',
      'fermente-et-cie': 'Kombucha y bebidas fermentadas',
    },
    reps: {
      'camille-roux': 'Responsable de grandes cuentas',
      'thomas-nguyen': 'Responsable de grandes cuentas',
      'lea-bernard': 'Experta en aplicaciones de bebidas',
    },
    repRegions: {
      'camille-roux': 'Sudeste',
      'thomas-nguyen': 'Norte',
      'lea-bernard': 'Francia',
    },
    units: {
      'sachet-30g': 'Sobre de 30 g',
      'pot-500g': 'Bote de 500 g',
      'pot-1kg': 'Bote de 1 kg',
      'canette-25cl': 'Lata de 25 cl',
      'bouteille-33cl': 'Botella de 33 cl',
      'bouteille-50cl': 'Botella de 50 cl',
      'bouteille-1l': 'Botella de 1 L',
    },
    unitNouns: {
      sachet: { s: 'sobre', p: 'sobres' },
      pot: { s: 'bote', p: 'botes' },
      canette: { s: 'lata', p: 'latas' },
      bouteille: { s: 'botella', p: 'botellas' },
      brique: { s: 'brik', p: 'briks' },
      gourde: { s: 'bolsa', p: 'bolsas' },
      stick: { s: 'stick', p: 'sticks' },
      dosette: { s: 'cápsula', p: 'cápsulas' },
      shaker: { s: 'shaker', p: 'shakers' },
      boite: { s: 'caja', p: 'cajas' },
      unite: { s: 'unidad', p: 'unidades' },
      piece: { s: 'pieza', p: 'piezas' },
      dose: { s: 'dosis', p: 'dosis' },
      portion: { s: 'ración', p: 'raciones' },
      litre: { s: 'litro', p: 'litros' },
      hectolitre: { s: 'hectolitro', p: 'hectolitros' },
    },
    months: {
      0: 'enero',
      1: 'febrero',
      2: 'marzo',
      3: 'abril',
      4: 'mayo',
      5: 'junio',
      6: 'julio',
      7: 'agosto',
      8: 'septiembre',
      9: 'octubre',
      10: 'noviembre',
      11: 'diciembre',
    },
    msg: {
      mention: { natural: 'Aroma natural', plain: 'Aroma' },
      formatShort: { poudre: 'Polvo', 'pret-a-boire': 'Listo para beber' },
      refSource: 'Catálogo sintético de demostración, ficha {id}',
      headcount: { one: '{n} empleado', other: '{n} empleados' },
      registry: {
        none: 'Registro mercantil (simulado): empresa no encontrada',
        line: 'Registro mercantil (simulado): {activity} · {headcount} · {city}',
      },
      word: { or: 'o', and: 'y', fruity: 'afrutado' },
      termNote: {
        parfum:
          'En alimentación se dice «aroma», no «perfume»: es justo lo que busco para usted.',
        gout: 'Lo que da sabor a su producto es un aroma alimentario: eso es lo que busco.',
        truc: 'Entendido: busca un aroma alimentario.',
        ados: 'Incluyo a los adolescentes y a los jóvenes en el público «Gran público».',
      },
      understood: {
        choices: '{list} (por precisar)',
        without: 'Sin {family}',
        profile: 'Perfil {profile}',
        accord: 'Combinación de {taste}',
        custom: 'Personalizado: {text}',
        boisson: 'Bebida',
      },
      volume: {
        perPeriod: '{stated} {unit} por {period}, es decir, {units} al año',
        perYear: '{units} {unit} al año',
        plain: '{units} {unit}',
      },
      period: {
        mois: 'mes',
        semaine: 'semana',
        jour: 'día',
        trimestre: 'trimestre',
      },
      mentionOf: 'aroma natural de {x}',
      poss: { f: 'su', m: 'su', p: 'sus', reference: 'aroma' },
      suggest: {
        juice: 'Zumos y néctares: los mismos aromas que las aguas saborizadas',
        smoothie: 'Smoothie: agrupado con las bebidas lácteas',
        vegan: 'Vegano: un criterio de receta, público Premium y bienestar',
      },
      eyebrow: 'QUEDAN {n} PREGUNTAS',
      possNear: { f: 'su', m: 'su', p: 'sus' },
      route: {
        referenceUnknown: 'Aroma fuera del catálogo: lo revisará un comercial.',
        quantityInvalid:
          'Cantidad por precisar antes de cualquier confirmación.',
        amountThreshold:
          'Importe de {amount} sin IVA: alcanza el umbral de revisión comercial ({threshold} sin IVA).',
        packOffSize:
          'Envase de {pack} kg fuera de ficha: {id} se entrega en {packs}.',
        packOff: 'Envase fuera de ficha: {id} se entrega en {packs}.',
        notMultiple:
          'Cantidad de {qty} kg: no es múltiplo del envase de {pack} kg.',
        underMoq: 'Cantidad inferior al pedido mínimo de la ficha ({moq} kg).',
        autoAmount:
          'Importe de {amount} sin IVA, por debajo del umbral de revisión comercial ({threshold} sin IVA).',
        autoPack: 'Envase estándar de la ficha {id} ({pack} kg).',
      },
      vol: {
        basisRef: 'ficha {id}',
        basisAvg: 'media del catálogo',
        basisDetail: 'Dosificación {dosage} y precio {price} de la ficha {id}',
        noFormat: 'Formato del producto por precisar para convertir a kg',
        averageMany: 'Media de {n} fichas compatibles ({format})',
        averageOne: 'Media de {n} ficha compatible ({format})',
        desc: '{units} {unit} de {size}',
        descNoSize: '{units} {unit}',
      },
      pot: {
        label: {
          value: 'Volumen anual estimado',
          stage: 'Fase del proyecto',
          company: 'Tamaño de la empresa',
          horizon: 'Horizonte de lanzamiento',
          category: 'Categoría en crecimiento',
          history: 'Historial de pedidos',
        },
        valueDetail:
          '≈ {eur} al año a precio de catálogo: {description}{assumed}, es decir, {kg} kg de aroma ({basis})',
        assumed: ' (formato supuesto)',
        valuePhrase: 'unos {eur} al año a precio de catálogo',
        valueUnknown: 'Volumen por precisar: no se cuenta por ahora',
        stageUnknown: 'Fase no indicada',
        stagePhrase: {
          launchIn: 'lanzamiento previsto en {horizon}',
          launch: 'lanzamiento en curso',
          production: 'producto ya en producción',
          test: 'proyecto en fase de prueba',
        },
        companyNone: 'Empresa no encontrada en el registro (simulado)',
        companyDetail: '{headcount} según el registro mercantil (simulado)',
        companyPhrase: 'empresa de {headcount}',
        horizonProduction: 'Ya en producción: necesidad inmediata',
        horizonDetail: 'Lanzamiento previsto en {horizon}',
        horizonPhrase: 'plazo de {horizon}',
        horizonNone: 'Fecha de lanzamiento no indicada',
        categoryTop: 'Ficha {id}: el aroma más repetido del catálogo (de {n})',
        categoryRank:
          'Ficha {id}: puesto {r} entre los aromas más repetidos del catálogo (de {n})',
        categoryPhraseTop: 'uno de los aromas más repetidos del catálogo',
        categoryPhrase: 'un aroma que se repite con regularidad',
        categoryNone: 'Aroma no identificado',
        historyNone: 'Ningún pedido anterior: cliente nuevo',
        historyOne: '1 pedido anterior',
        historyMany: '{n} pedidos anteriores',
        historyPhrase: 'cliente ya activo',
        brakeTest: 'proyecto aún en fase de prueba',
        brakeVolume: 'volumen por precisar',
        brakeModest: 'volumen anual aún modesto',
        head: {
          strategique: 'Potencial estratégico',
          croissance: 'Potencial de crecimiento',
          decouverte: 'Potencial por explorar',
        },
        sentence: '{head} ({score}/100): {body}.',
        but: ', pero {brakes}',
        fewSignals: 'pocas señales por ahora',
      },
      email: {
        hello: 'Buenos días:',
        thanks: 'Muchas gracias de antemano. Un saludo,',
        subject: 'Solicitud de información sobre sus aromas',
        ask: '¿Podrían indicarme qué pueden ofrecerme y a qué precio?',
        empty: 'Busco un aroma para uno de mis productos.',
        lookingFor: 'Busco {x}.',
        lookingForThis: 'Busco lo siguiente: {x}.',
        reorderSubject: 'Nuevo pedido: {name}',
        reorder: 'Quisiera volver a pedir {name} ({id}).',
        reorderQty: 'Quisiera volver a pedir {qty} kg de {name} ({id}).',
        confirm: '¿Podrían confirmarme el precio y la fecha de entrega?',
        reorderMissing: 'Precio y fecha de entrega, confirmados por correo',
        estimate: 'estimación',
        reorderBasis: 'Supuesto: un intercambio para confirmar precio y fecha.',
        reorderTrips: '≈ 1 ida y vuelta para confirmar precio y fecha',
        basis:
          'Supuesto: unos dos puntos aclarados por cada intercambio de correos.',
        tripsNone: 'Necesidad ya clara: no hace falta ninguna ida y vuelta',
        tripsOne: '≈ {n} ida y vuelta antes de tener una necesidad clara',
        tripsMany: '≈ {n} idas y vueltas antes de tener una necesidad clara',
      },
      need: {
        accord: 'Combinación de {taste}',
        accordNat: 'Combinación de {taste}, aroma natural',
        note: 'Aroma de {taste}',
        noteNat: 'Aroma natural de {taste}',
        fruity: 'Aroma afrutado, familia por precisar',
        fruityNat: 'Aroma natural afrutado, familia por precisar',
        none: 'Aroma, sabor por precisar',
        noneNat: 'Aroma natural, sabor por precisar',
        drink: 'bebida, tipo por precisar',
        target: 'público: {target}',
      },
      doc: {
        sheet: 'Ficha técnica',
        allergens: 'Declaración de alérgenos',
        contains: 'Contiene: {list}',
        certificates: 'Certificados',
        noCertificate: 'Ningún certificado en esta ficha',
        mention: 'Denominación en etiqueta',
      },
      allergen: {
        lait: 'leche',
        'fruits-a-coque': 'frutos de cáscara',
        gluten: 'gluten',
      },
      assignee: {
        commercialF: 'Su comercial: {name}',
        commercialM: 'Su comercial: {name}',
        expertF: 'Su experta: {name}',
        expertM: 'Su experto: {name}',
      },
      dossier: {
        fromAnswer: 'respuesta del cliente',
        fromText: 'entendido en el texto',
        previewAuto:
          'Si el cliente pide la cantidad aconsejada ({qty} kg, {amount} sin IVA): confirmación automática.',
        previewReview:
          'Si el cliente pide la cantidad aconsejada ({qty} kg, {amount} sin IVA): revisión comercial.',
        expertRule:
          'El cliente pidió hablar con un experto: la solicitud llega con su resumen.',
        expertReason:
          'Solicitud retomada por un experto, sin volver a preguntar nada al cliente.',
        autoRule:
          'Importe por debajo del umbral de {threshold} sin IVA y envase estándar: confirmación sin intervención.',
        reviewRule: 'Regla aplicada: {reason}',
        sampleRule: 'Las muestras son siempre de libre acceso: sin validación.',
        sampleReason:
          'Solicitud de muestra: tramitada sin intervención comercial.',
        feedback: 'Opinión del cliente sobre la muestra',
        smallHigh: 'Solicitud pequeña, potencial alto: {rest}',
        reorderNeed: 'Nuevo pedido · {name} · {id}',
        historyNew: 'Cliente nuevo: ningún pedido anterior',
        samplesOne: '{n} muestra solicitada',
        samplesMany: '{n} muestras solicitadas',
        lastOrder: 'último pedido: {label}',
        since: 'empresa fundada en {year}',
        next: {
          validate: {
            label: 'Aprobar el pedido o proponer condiciones por volumen',
            detail:
              'Respuesta prometida al cliente en 24 horas hábiles. El expediente está completo: nada que volver a preguntar.',
          },
          expert: {
            label: 'Retomar la solicitud con su resumen',
            detail:
              'Criterios, deducciones y puntos abiertos ya están reunidos: el cliente no repite nada.',
          },
          callOrder: {
            label: 'Llamar al cliente: pedido confirmado, alto potencial',
            detail:
              'No hace falta aprobación, pero el proyecto merece un seguimiento comercial desde ya.',
          },
          callRequest: {
            label: 'Llamar al cliente: solicitud pequeña, alto potencial',
            detail:
              'No hace falta aprobación, pero el proyecto merece un seguimiento comercial desde ya.',
          },
          followOrder: {
            label: 'Contactar tras la primera entrega',
            detail:
              'Pedido confirmado sin intervención. El proyecto puede crecer: se aconseja un seguimiento.',
          },
          followSample: {
            label: 'Hacer seguimiento tras la recepción de la muestra',
            detail:
              'No hace falta aprobación. Conviene volver a contactar cuando el cliente haya dado su opinión.',
          },
          none: {
            label: 'Ninguna acción necesaria',
            detail: 'Solicitud tramitada sin intervención.',
          },
        },
        action: {
          validate: 'Aprobar a precio de catálogo',
          conditions: 'Proponer condiciones por volumen',
          call: 'Programar una llamada',
        },
      },
      reason: {
        family: 'Familia: {family}',
        format: {
          poudre: 'Adecuado para productos en polvo',
          'pret-a-boire': 'Adecuado para bebidas listas para beber',
        },
        natural: 'Aroma natural',
        usage: 'Diseñado para: {product}',
        masksProtein: 'Enmascara la nota proteica',
        profile: 'Perfil {list}',
        target: 'Adecuado para su público: {target}',
        noAllergen: 'Ningún alérgeno declarado',
        claim: 'Según la ficha: {claim}',
        note: 'Sabor {note}',
      },
      anchor: {
        yours: 'Su aroma, pedido {ago} (n.º {number})',
        delta: '{delta} que {poss} {name} ({to}/5 en lugar de {from}/5)',
        near: 'Cercano a {possNear} {name}: {delta} ({to}/5 en lugar de {from}/5)',
        noShift:
          'Ninguna ficha cercana va en esa dirección: le propongo su aroma, y un experto puede ajustarlo.',
      },
      rec: {
        customNone:
          'Sabor personalizado {q}: un experto confirmará la fórmula más cercana.',
        unknown:
          'No se conoce ni el sabor ni el tipo de producto: la solicitud pasa a un experto en lugar de a una propuesta al azar.',
        none: 'Ninguna ficha del catálogo reúne este sabor, este formato y la exigencia de lo natural: un experto retoma la solicitud.',
        accordNote:
          'Combinación por afinar con un experto: ninguna ficha reúne todavía {a} y {b} en este formato.',
        customNote:
          'Sabor personalizado {q}: le propongo lo más cercano del catálogo, un experto lo confirmará.',
        relaxedProduct: 'el tipo de producto',
        relaxedClaims: 'una mención solicitada',
        relaxedNote: 'Para proponerle dos aromas, he flexibilizado: {list}.',
      },
      order: {
        label: 'Pedido n.º {number} · {name}',
        labelNoRef: 'Pedido n.º {number}',
      },
      mod: { more: 'Más {adj}', less: 'Menos {adj}' },
      modAdj: {
        sucre: { m: 'dulce', f: 'dulce', p: 'dulces' },
        fruite: { m: 'afrutado', f: 'afrutado', p: 'afrutados' },
        intensite: { m: 'intenso', f: 'intenso', p: 'intensos' },
        acidite: { m: 'ácido', f: 'ácido', p: 'ácidos' },
        fraicheur: { m: 'fresco', f: 'fresco', p: 'frescos' },
        gourmand: { m: 'goloso', f: 'goloso', p: 'golosos' },
        naturel: { m: 'natural', f: 'natural', p: 'naturales' },
      },
      taste: {
        withCustom: '{note} y {custom}',
        accordSaid: 'Cita dos notas. ',
        accordPlain: 'Dos notas que se complementan. ',
        accord: {
          label: 'Combinación de {taste}',
          because:
            'Busco primero las fichas que reúnen {a} y {b}; si no, la mejor ficha de {base}, para afinar con un experto.',
        },
        accordCustom: {
          label: 'Combinación de {note} y {custom}',
          because:
            '{q} no es una nota del catálogo: parto de las fichas de {note} y un experto confirmará la combinación.',
        },
        accordOpen: {
          label: 'Una combinación en torno a {phrase}',
          because:
            'Desea una combinación: le propondré las notas que combinan con {phrase} en bebidas.',
        },
        blend: {
          label: 'Sabor elegido: mezcla de frutos rojos',
          because:
            'Una mezcla de frutos rojos: busco las fichas que combinan varios frutos rojos.',
        },
        unique: {
          label: 'Sabor elegido: {note}',
          because:
            'Ha elegido {phrase}: busco primero las fichas en las que domina.',
        },
        uniqueSaid: {
          label: 'Sabor elegido: {note}',
          because:
            'Dice {w}: busco primero las fichas en las que domina {phrase}.',
        },
        custom: {
          label: 'Sabor personalizado: {custom}',
          because:
            '{q} no es una nota del catálogo: un experto confirmará la fórmula más cercana.',
        },
        customFamily: {
          label: 'Sabor personalizado: {custom}',
          because:
            '{q} no es una nota del catálogo: busco en la familia más cercana ({family}), y un experto lo confirmará.',
        },
        anchor: {
          label: 'A partir de su pedido del {date}',
          because:
            'Parte de su pedido n.º {number} ({name}, {qty} kg): retomo su sabor, su formato y su uso, sin volver a hacerle las preguntas.',
        },
        anchorNoQty: {
          label: 'A partir de su pedido del {date}',
          because:
            'Parte de su pedido n.º {number} ({name}): retomo su sabor, su formato y su uso, sin volver a hacerle las preguntas.',
        },
        modifier: {
          label: '{delta} que {poss} {name}',
          because:
            'Pide {w}: entre los aromas cercanos al suyo, busco los que son {deltaFp}.',
        },
        modifierStrong: {
          label: '{delta} que {poss} {name}',
          because:
            'Pide {w}: entre los aromas cercanos al suyo, busco los que son claramente {deltaFp}.',
        },
      },
      hist: {
        comme: 'Referencia a un pedido anterior',
        habitual: 'Su aroma habitual',
        same: 'Igual que antes',
        last: 'Su último pedido',
        inProgress: 'Su pedido en curso',
        order: 'Uno de sus pedidos',
        ago: 'Hace {x}',
        lastMonth: 'El mes pasado',
        lastWeek: 'La semana pasada',
        inMonth: 'En {month}',
        fromMonth: 'De {month}',
        noMatchCue:
          'No hay ningún pedido de {cue} en su historial: empiezo una nueva solicitud.',
      },
      deduce: {
        youSay: 'Dice {w}. ',
        termeArome: {
          label: 'Busca un aroma alimentario',
          because:
            'Dice {w}: en alimentación, lo que da el sabor se llama aroma. Es lo que contiene el catálogo.',
        },
        famillePrecisee: {
          label: 'Familia elegida: {family}',
          because:
            '{generic} es amplio; {specific} precisa la familia. Busco entre las {n} fichas de {family} del catálogo.',
        },
        familleFruitee: {
          label: 'Sabor afrutado: cuatro familias por decidir',
          because:
            '{w} abarca frutos rojos, cítricos, frutas tropicales y frutas de huerto. Le preguntaré cuál prefiere.',
        },
        familleAChoisir: {
          label: 'Varios sabores citados: {list}',
          because:
            'Cada aroma del catálogo pertenece a una sola familia de sabor. Le preguntaré cuál debe dominar.',
        },
        familleEcartee: {
          label: 'Descartado: {list}',
          because: 'Lo ha excluido: retiro esas fichas de la búsqueda.',
        },
        masquerProteines: {
          label: 'Enmascarar la nota proteica',
          because:
            'Las proteínas suelen dejar un regusto. Doy prioridad a los aromas cuya ficha indica que lo cubren.',
        },
        formatPoudre: {
          label: 'Aroma en polvo, para mezclar en seco',
          said: 'Habla de {w}: su producto es un polvo. ',
          plain: 'Su producto es un polvo. ',
          because:
            'El aroma también debe serlo, para mezclarse en seco con los demás ingredientes.',
        },
        formatPab: {
          label: 'Aroma líquido, para disolver en la bebida',
          said: 'Habla de {w}: su producto ya es líquido. ',
          plain: 'Su producto ya es líquido. ',
          because: 'Hace falta un aroma líquido que se disuelva en la bebida.',
        },
        bioNaturel: {
          label: 'Ecológico: aroma natural obligatorio',
          because:
            'Habla de {w}: un producto ecológico solo puede contener aromas naturales. Por eso considero que lo natural es obligatorio.',
        },
        mentionNaturel: {
          label: 'Denominación posible: «{mention}»',
          because:
            'Exige lo natural: solo retengo fichas de aromas naturales. La denominación exacta para la etiqueta figura en cada ficha.',
        },
        mentionNaturelGeneric: {
          label: 'Etiqueta: denominación «aroma natural» posible',
        },
        naturelLibre: {
          label: 'Todo el catálogo sigue abierto',
          because:
            'No exige lo natural: comparo aromas naturales y de otro tipo, la elección es más amplia.',
        },
        cibleFamille: {
          label: 'Perfil suave, sin alérgenos',
          because:
            'Para familias y niños, doy prioridad a sabores suaves y a fichas sin alérgenos declarados.',
        },
        cibleSportifs: {
          label: 'Perfil fresco o intenso',
          because:
            'Para deportistas, doy prioridad a sabores limpios, frescos o intensos y a fichas pensadas para ese público.',
        },
        cibleGrandPublic: {
          label: 'Perfil redondo, fácil de gustar',
          said: '{w}: incluyo a este público en el gran público. ',
          because:
            'Para gustar al mayor número, doy prioridad a sabores redondos, golosos o frescos.',
        },
        ciblePremium: {
          label: 'Perfil sutil y auténtico',
          because:
            'Para un posicionamiento premium o de bienestar, doy prioridad a sabores sutiles, fieles a la fruta o a la planta.',
        },
        profil: {
          label: 'Perfil deseado: {profile}',
          because:
            'Dice {w}: doy prioridad a las fichas con un perfil {profile}.',
        },
        critere: {
          label: 'Criterio retenido: {claim}',
          because: 'Indica {w}: busco las fichas cuyas menciones lo permiten.',
        },
        stadeLancement: {
          label: 'Nuevo lanzamiento: muestra antes de cualquier pedido',
          because:
            'Para un producto nuevo, primero se valida el sabor en la propia receta, con una muestra.',
        },
        stadeTest: {
          label: 'Fase de prueba: empezar con una muestra',
          because:
            'Para probar una idea basta con una muestra: sin compromiso de volumen.',
        },
        stadeProduction: {
          label: 'Ya en producción: plazo y envases primero',
          because:
            'Cuando ya se produce, el plazo de entrega y los envases de la ficha cuentan tanto como el sabor.',
        },
        volumeAnnonce: {
          label: 'Volumen indicado: {volume}',
          because:
            'Lo ha cuantificado: lo uso para estimar la cantidad de aroma y orientarle, sin volver a preguntar.',
        },
        candidats: {
          label: '{n} aromas del catálogo por decidir',
          because:
            'De las {total} fichas del catálogo, {n} corresponden a lo que ha dicho. Sus respuestas decidirán entre ellas.',
        },
        candidatsOne: {
          label: '1 aroma del catálogo ya corresponde',
          because:
            'De las {total} fichas del catálogo, solo una cumple todos sus criterios. Buscaré también la más cercana para que pueda elegir.',
        },
        candidatsNone: {
          label: 'Ninguna ficha cumple todos sus criterios',
          because:
            'Buscaré los aromas más cercanos y le diré qué criterio se ha flexibilizado.',
        },
      },
    },
  });
  TR_REGION['es-MX'] = {
    notes: {
      citron: { l: 'Limón amarillo', p: 'el limón amarillo' },
      'citron-vert': { l: 'Limón', p: 'el limón' },
      peche: { l: 'Durazno', p: 'el durazno' },
      abricot: { l: 'Chabacano', p: 'el chabacano' },
      passion: { l: 'Maracuyá', p: 'el maracuyá' },
      'piment-doux': { l: 'Chile suave', p: 'el chile suave' },
    },
    labels: {
      sub: {
        tasteMode: {
          accord:
            'Dos notas que se complementan: fresa y albahaca, mango y maracuyá…',
        },
      },
    },
    desc: {
      peche: 'durazno',
      abricot: 'chabacano',
      'peche-blanche': 'durazno blanco',
      'citron-vert': 'limón',
      'fruit-de-la-passion': 'maracuyá',
    },
    msg: { email: { hello: 'Buen día:' } },
  };

  extendTable('it', {
    labels: {
      slot: {
        family: 'Gusto',
        product: 'Tipo di prodotto',
        format: 'Formato',
        natural: 'Naturale',
        target: 'Pubblico',
        stage: 'Fase del progetto',
        taste: 'Gusto',
        company: 'Azienda e contatto',
        volume: 'Volume a 12 mesi',
      },
      family: {
        'fruits-rouges': 'Frutti rossi',
        agrumes: 'Agrumi',
        vanille: 'Vaniglia',
        chocolat: 'Cioccolato',
        'fruits-tropicaux': 'Frutta tropicale',
        'fruits-du-verger': 'Frutta del frutteto',
        'cafe-caramel': 'Caffè e caramello',
        'menthe-plantes': 'Menta e botaniche',
      },
      familyGroup: { fruite: 'Fruttato' },
      group: {
        'fruits-rouges': 'Frutti rossi',
        agrumes: 'Agrumi',
        exotiques: 'Frutta esotica',
        verger: 'Frutta del frutteto',
        gourmands: 'Golosi',
        herbes: 'Erbe e tè',
        epices: 'Spezie',
        fleurs: 'Fiori',
      },
      product: {
        'boisson-proteinee': 'Bevanda proteica',
        'eau-aromatisee': 'Acqua aromatizzata',
        soda: 'Bibita gassata',
        'boisson-energisante': 'Bevanda energetica',
        'produit-laitier': 'Prodotto lattiero-caseario',
        'boisson-vegetale': 'Bevanda vegetale',
        'the-infusion': 'Tè e infuso',
      },
      productGroup: { boisson: 'Bevanda (tipo da precisare)' },
      format: {
        poudre: 'Polvere da miscelare',
        'pret-a-boire': 'Pronto da bere',
      },
      natural: {
        exige: 'Sì, naturale obbligatorio',
        indifferent: 'Per me è indifferente',
      },
      target: {
        sportifs: 'Sportivi',
        famille: 'Famiglie e bambini',
        'grand-public': 'Grande pubblico',
        premium: 'Premium e benessere',
      },
      stage: {
        test: 'Prova di un’idea',
        lancement: 'Nuovo lancio',
        production: 'Già in produzione',
      },
      stageChoice: {
        test: 'Sto provando un’idea',
        lancement: 'Lancio un nuovo prodotto',
        production: 'Lo produco già',
      },
      horizon: {
        'moins-3-mois': 'Meno di 3 mesi',
        '3-6-mois': 'Da 3 a 6 mesi',
        'plus-6-mois': 'Più di 6 mesi',
      },
      sub: {
        tasteMode: {
          unique: 'Una nota netta: fragola, limone, vaniglia…',
          accord:
            'Due note che si completano: fragola e basilico, mango e frutto della passione…',
        },
        format: {
          poudre: 'Shaker, bustina, stick',
          'pret-a-boire': 'Bottiglia, lattina',
        },
        natural: {
          exige: 'Per un’etichetta «naturale»',
          indifferent: 'Più scelta nel catalogo',
        },
        target: {
          sportifs: 'Nutrizione, sforzo, recupero',
          famille: 'Gusti delicati, ricette rassicuranti',
          'grand-public': 'Per piacere al maggior numero',
          premium: 'Alta gamma, naturalità',
        },
      },
      chip: {
        natural: {
          exige: 'Naturale',
          indifferent: 'Naturale non obbligatorio',
        },
        familyGroup: { fruite: 'Fruttato (famiglia da precisare)' },
        productGroup: { boisson: 'Bevanda (tipo da precisare)' },
        term: { arome: 'Aroma alimentare' },
        protein: 'Arricchito di proteine',
        claims: {
          vegan: 'Ricetta vegana',
          halal: 'Halal',
          casher: 'Kosher',
          'sans-allergenes': 'Senza allergeni',
          'sans-sucre': 'Senza zucchero',
          bio: 'Prodotto biologico',
          'sans-gluten': 'Senza glutine',
          'sans-lactose': 'Senza lattosio',
        },
      },
      profile: {
        rond: 'Rotondo',
        gourmand: 'Goloso',
        frais: 'Fresco',
        acidulé: 'Acidulo',
        doux: 'Delicato',
        intense: 'Intenso',
        crémeux: 'Cremoso',
        subtil: 'Sottile',
        authentique: 'Autentico',
        juteux: 'Succoso',
      },
      claims: {
        vegan: 'Vegano',
        halal: 'Halal',
        casher: 'Kosher',
        'sans-allergenes': 'Senza allergeni',
        'sans-sucre': 'Senza zuccheri aggiunti',
        bio: 'Compatibile con il biologico',
        'sans-gluten': 'Senza glutine',
        'sans-lactose': 'Senza lattosio',
      },
      missing: {
        family: 'La famiglia di gusto',
        product: 'Il tipo di prodotto',
        format: 'Polvere o pronto da bere',
        natural: 'Naturale obbligatorio o no',
        target: 'I consumatori a cui si rivolge',
        taste: 'Il gusto preciso',
        tastePairing: 'La nota che lo accompagna',
        company: 'La Sua azienda',
        stage: 'La fase del progetto',
        volume: 'I Suoi volumi a 12 mesi',
      },
      status: { low: 'Da precisare', mid: 'Quasi pronta', high: 'Pronta' },
      tag: {
        best: 'Miglior corrispondenza',
        second: 'Opzione 2',
        anchor: 'Il Suo aroma',
      },
      tier: {
        decouverte: 'Esplorazione',
        croissance: 'Crescita',
        strategique: 'Strategico',
      },
      routing: {
        auto: 'Ordine diretto',
        review: 'Ordine assistito',
        expert: 'Richiesta all’esperto',
        sample: 'Campione ad accesso libero',
      },
      routingSub: {
        auto: 'Confermato senza intervento',
        review: 'Affidato a un commerciale',
        expert: 'Affidata a un esperto applicativo',
        sample: 'Sempre senza convalida',
      },
      lane: {
        directe: 'Ordine diretto',
        accompagnee: 'Ordine assistito',
        expert: 'Richiesta all’esperto',
      },
      lanePlural: {
        directes: 'Ordini diretti',
        accompagnees: 'Ordini assistiti',
        experts: 'Richieste all’esperto',
      },
      tasteMode: { unique: 'Gusto singolo', accord: 'Abbinamento di gusti' },
      pairingKind: {
        classique: 'Abbinamento classico',
        fraicheur: 'Freschezza',
        gourmand: 'Goloso',
        tendance: 'Tendenza',
      },
      sensory: {
        sucre: 'Dolcezza',
        fruite: 'Fruttato',
        intensite: 'Intensità',
        acidite: 'Acidità',
        fraicheur: 'Freschezza',
        gourmand: 'Golosità',
      },
      custom: 'Personalizzato',
    },
    questions: {
      family: {
        title: 'Che gusto cerca?',
        help: 'Scelga la famiglia più vicina; potrà precisare dopo.',
      },
      format: {
        title: 'Il Suo prodotto è una polvere da miscelare o è pronto da bere?',
        help: 'Il tipo di aroma consigliato non è lo stesso.',
      },
      natural: {
        title: 'Desidera un aroma naturale?',
        help: 'Utile se la Sua etichetta valorizza il naturale.',
      },
      product: {
        title: 'Per quale tipo di prodotto?',
        help: 'Alcuni aromi sono studiati per un uso preciso.',
      },
      target: {
        title: 'A chi si rivolge il Suo prodotto?',
        help: 'Il profilo di gusto consigliato cambia in base ai Suoi consumatori.',
      },
      tasteMode: {
        title: 'Un gusto o un abbinamento?',
        help: 'Sceglierà il gusto subito dopo.',
      },
      note: {
        title: 'Quale gusto?',
        help: 'Scelga la nota che deve dominare. Non c’è? La scriva in «Altro…».',
      },
      noteBase: {
        title: 'Quale nota principale?',
        help: 'Poi Le proporrò cosa si abbina.',
      },
      pairing: {
        title: 'Cosa si abbina {a}',
        help: 'Abbinamenti collaudati nelle bevande. Scelga quello che preferisce.',
      },
    },
    noteTitles: {
      'fruits-rouges': 'Quali frutti rossi?',
      agrumes: 'Quale agrume?',
      'fruits-tropicaux': 'Quale frutto tropicale?',
      'fruits-du-verger': 'Quale frutto del frutteto?',
      vanille: 'Quale vaniglia?',
      chocolat: 'Quale nota di cioccolato?',
      'cafe-caramel': 'Caffè o caramello?',
      'menthe-plantes': 'Quale erba o spezia?',
      fruite: 'Quale frutto?',
    },
    copy: {
      source: 'Catalogo sintetico dimostrativo',
      routing: {
        auto: 'Ordine standard: conferma immediata al prezzo di catalogo.',
        review:
          'Volume importante: il Suo ordine passa al team commerciale Givaudan, che conferma prezzo e tempi entro 24 ore lavorative. Nulla da reinserire.',
        sample: 'Richiesta di campione inviata, senza convalida preliminare.',
        expert:
          'La Sua richiesta passa a un esperto Givaudan con il Suo riepilogo. Nulla da ripetere.',
        promise: 'Risposta entro 24 ore lavorative',
        reviewPack:
          'Confezione da verificare: il Suo ordine passa al team commerciale Givaudan, che conferma prezzo e tempi entro 24 ore lavorative. Nulla da reinserire.',
        reviewMoq:
          'Sotto il minimo d’ordine della scheda: il Suo ordine passa al team commerciale Givaudan, che conferma entro 24 ore lavorative. Nulla da reinserire.',
      },
      expertFollow: 'Un esperto Givaudan segue il Suo progetto',
      accordExpert: 'Abbinamento da affinare con un esperto',
      customExpert: 'un esperto lo confermerà',
      historyNone:
        'Non trovo questo ordine nel Suo storico: descriva semplicemente il gusto che cerca.',
      volumeUnknown: 'Volume da precisare',
      projectTitle: 'Mi parli del Suo progetto',
      eyebrowLast: 'ULTIMA DOMANDA',
    },
    askBack: {
      family: 'Quale gusto, esattamente?',
      product: 'Per quale tipo di prodotto?',
      format: 'Polvere o pronto da bere?',
      natural: 'Aroma naturale obbligatorio o no?',
      target: 'Per quali consumatori?',
      stage: 'Il progetto è in prova, in lancio o già in produzione?',
      volume: 'Quali volumi a 12 mesi?',
    },
    feedback: {
      0: 'Il gusto mi convince',
      1: 'Buona stabilità nel mio prodotto',
      2: 'Troppo dolce',
      3: 'Non abbastanza intenso',
      4: 'Nota troppo artificiale',
      5: 'Preferisco un altro aroma',
    },
    glossary: {
      arome: {
        term: 'Aroma',
        definition:
          'Ingrediente che dà il gusto a un prodotto. Nell’alimentare si dice «aroma», non «profumo».',
      },
      'arome-naturel': {
        term: 'Aroma naturale',
        definition:
          'Aroma ottenuto esclusivamente da materie prime naturali (frutta, piante, spezie). Permette di indicare «aroma naturale» in etichetta.',
      },
      'poudre-a-melanger': {
        term: 'Polvere da miscelare',
        definition:
          'Aroma in polvere che si miscela a secco con gli altri ingredienti. Per prodotti venduti in bustine, in stick o da preparare nello shaker.',
      },
      'pret-a-boire': {
        term: 'Pronto da bere',
        definition:
          'Bevanda venduta già liquida, in bottiglia o in lattina. L’aroma è liquido e si scioglie nella bevanda.',
      },
      conditionnement: {
        term: 'Confezione',
        definition:
          'Dimensione del contenitore in cui viene consegnato l’aroma: 1 kg, 5 kg, 25 kg. Si ordinano confezioni intere.',
      },
      dosage: {
        term: 'Dosaggio',
        definition:
          'Quantità di aroma nel Suo prodotto, in percentuale del peso. All’1 %, servono 10 g di aroma per 1 kg di prodotto.',
      },
      'mention-etiquette': {
        term: 'Dicitura in etichetta',
        definition:
          'Ciò che può scrivere nell’elenco degli ingredienti del Suo prodotto, per esempio «aroma naturale di fragola».',
      },
      'tarif-catalogue': {
        term: 'Prezzo di catalogo',
        definition:
          'Prezzo al chilo, IVA esclusa, indicato nella scheda. In questa dimostrazione i prezzi sono fittizi.',
      },
      delai: {
        term: 'Tempi di consegna',
        definition:
          'Numero di giorni lavorativi tra la conferma dell’ordine e la consegna stimata.',
      },
      'minimum-de-commande': {
        term: 'Minimo d’ordine',
        definition: 'La quantità più piccola ordinabile per un aroma.',
      },
      echantillon: {
        term: 'Campione',
        definition:
          'Piccola quantità preparata dal laboratorio per provare l’aroma nella Sua ricetta prima di ordinare.',
      },
      'note-des-proteines': {
        term: 'Nota proteica',
        definition:
          'Retrogusto lasciato dalle proteine in una bevanda. Alcuni aromi sono formulati per mascherarlo.',
      },
      allergenes: {
        term: 'Allergeni',
        definition:
          'Ingredienti da dichiarare obbligatoriamente (latte, frutta a guscio, soia). La scheda indica quelli contenuti nell’aroma.',
      },
    },
    notes: {
      fraise: { l: 'Fragola', p: 'la fragola', a: 'alla fragola' },
      framboise: { l: 'Lampone', p: 'il lampone', a: 'al lampone' },
      cassis: { l: 'Ribes nero', p: 'il ribes nero', a: 'al ribes nero' },
      cerise: { l: 'Ciliegia', p: 'la ciliegia', a: 'alla ciliegia' },
      groseille: { l: 'Ribes rosso', p: 'il ribes rosso', a: 'al ribes rosso' },
      mure: { l: 'Mora', p: 'la mora', a: 'alla mora' },
      myrtille: { l: 'Mirtillo', p: 'il mirtillo', a: 'al mirtillo' },
      rhubarbe: { l: 'Rabarbaro', p: 'il rabarbaro', a: 'al rabarbaro' },
      'fruits-rouges-melange': {
        l: 'Mix di frutti rossi',
        p: 'i frutti rossi',
        a: 'ai frutti rossi',
      },
      citron: { l: 'Limone', p: 'il limone', a: 'al limone' },
      'citron-vert': { l: 'Lime', p: 'il lime', a: 'al lime' },
      orange: { l: 'Arancia', p: 'l’arancia', a: 'all’arancia' },
      pamplemousse: { l: 'Pompelmo', p: 'il pompelmo', a: 'al pompelmo' },
      yuzu: { l: 'Yuzu', p: 'lo yuzu', a: 'allo yuzu' },
      'orange-sanguine': {
        l: 'Arancia rossa',
        p: 'l’arancia rossa',
        a: 'all’arancia rossa',
      },
      bergamote: { l: 'Bergamotto', p: 'il bergamotto', a: 'al bergamotto' },
      mangue: { l: 'Mango', p: 'il mango', a: 'al mango' },
      passion: {
        l: 'Frutto della passione',
        p: 'il frutto della passione',
        a: 'al frutto della passione',
      },
      ananas: { l: 'Ananas', p: 'l’ananas', a: 'all’ananas' },
      coco: { l: 'Cocco', p: 'il cocco', a: 'al cocco' },
      litchi: { l: 'Litchi', p: 'il litchi', a: 'al litchi' },
      tamarin: { l: 'Tamarindo', p: 'il tamarindo', a: 'al tamarindo' },
      peche: { l: 'Pesca', p: 'la pesca', a: 'alla pesca' },
      abricot: { l: 'Albicocca', p: 'l’albicocca', a: 'all’albicocca' },
      pomme: { l: 'Mela', p: 'la mela', a: 'alla mela' },
      poire: { l: 'Pera', p: 'la pera', a: 'alla pera' },
      vanille: { l: 'Vaniglia', p: 'la vaniglia', a: 'alla vaniglia' },
      chocolat: { l: 'Cioccolato', p: 'il cioccolato', a: 'al cioccolato' },
      cacao: { l: 'Cacao', p: 'il cacao', a: 'al cacao' },
      noisette: { l: 'Nocciola', p: 'la nocciola', a: 'alla nocciola' },
      cafe: { l: 'Caffè', p: 'il caffè', a: 'al caffè' },
      caramel: { l: 'Caramello', p: 'il caramello', a: 'al caramello' },
      menthe: { l: 'Menta', p: 'la menta', a: 'alla menta' },
      basilic: { l: 'Basilico', p: 'il basilico', a: 'al basilico' },
      gingembre: { l: 'Zenzero', p: 'lo zenzero', a: 'allo zenzero' },
      rose: { l: 'Rosa', p: 'la rosa', a: 'alla rosa' },
      'the-vert': { l: 'Tè verde', p: 'il tè verde', a: 'al tè verde' },
      cannelle: { l: 'Cannella', p: 'la cannella', a: 'alla cannella' },
      violette: { l: 'Violetta', p: 'la violetta', a: 'alla violetta' },
      hibiscus: { l: 'Ibisco', p: 'l’ibisco', a: 'all’ibisco' },
      verveine: { l: 'Verbena', p: 'la verbena', a: 'alla verbena' },
      sureau: {
        l: 'Fiori di sambuco',
        p: 'i fiori di sambuco',
        a: 'ai fiori di sambuco',
      },
      cardamome: { l: 'Cardamomo', p: 'il cardamomo', a: 'al cardamomo' },
      'piment-doux': {
        l: 'Peperoncino dolce',
        p: 'il peperoncino dolce',
        a: 'al peperoncino dolce',
      },
      concombre: { l: 'Cetriolo', p: 'il cetriolo', a: 'al cetriolo' },
    },
    needs: {
      product: {
        'boisson-proteinee':
          'Mascherare il gusto delle proteine e reggere nello shaker',
        'eau-aromatisee':
          'Un frutto pulito e leggero che non appesantisce l’acqua',
        soda: 'Un gusto deciso che regge alle bollicine',
        'boisson-energisante':
          'Coprire l’amaro della caffeina e restare vivace',
        'produit-laitier': 'Rotondo e cremoso, stabile con il latte',
        'boisson-vegetale': 'Coprire la nota di cereale o di legume',
        'the-infusion': 'Restare delicato e rispettare il tè',
      },
      target: {
        sportifs: 'Gusti puliti e freschi, durante e dopo lo sforzo',
        famille: 'Delicato e rassicurante, senza allergeni',
        'grand-public': 'Facile da apprezzare, per il maggior numero',
        premium: 'Sottile e autentico, con dicitura naturale',
      },
    },
    pairs: {
      fraise: {
        rhubarbe: 'Il duo di stagione, acidulo e fruttato',
        vanille: 'Rotondo e cremoso, stile frappè',
        'citron-vert': 'La scorza ravviva il frutto e alleggerisce la dolcezza',
        basilic: 'Una nota verde e speziata, molto cocktail',
        rose: 'Floreale e delicato, per una gamma premium',
      },
      framboise: {
        rose: 'Il duo dei grandi pasticceri',
        citron: 'L’acidità del limone allunga il frutto',
        chocolat: 'Fruttato e intenso, un classico da dessert',
        litchi: 'Floreale e succoso, molto pasticceria',
        menthe: 'Vivace e rinfrescante, ideale nell’acqua aromatizzata',
      },
      cassis: {
        violette: 'Floreale e profondo, un duo da confetteria',
        mure: 'Due bacche scure per più profondità',
        pomme: 'La mela allunga e rinfresca il ribes nero',
        vanille: 'Addolcisce la vivacità del ribes nero',
        gingembre: 'Il pizzicore dello zenzero esalta il frutto',
      },
      cerise: {
        vanille: 'Il grande classico delle bibite',
        chocolat: 'Ricco e fruttato, stile Foresta Nera',
        'citron-vert': 'Il lime illumina la ciliegia',
        cannelle: 'Caldo e speziato, atmosfera invernale',
      },
      groseille: {
        framboise: 'Due frutti aciduli che si intendono',
        menthe: 'Vivace e molto rinfrescante',
        vanille: 'Addolcisce l’acidità marcata del ribes',
        rose: 'Floreale e acidulo, molto delicato',
      },
      mure: {
        pomme: 'Il duo del crumble, da bere',
        cassis: 'Due bacche scure per più profondità',
        citron: 'Il limone esalta il frutto',
        vanille: 'Rotondo e confortante',
        violette: 'Floreale e scuro, molto originale',
      },
      myrtille: {
        framboise: 'Il mix di bacche preferito',
        citron: 'Il limone risveglia il mirtillo',
        vanille: 'Rotondo e delicato, stile pasticceria',
        violette: 'Floreale e bluastro, molto originale',
      },
      rhubarbe: {
        fraise: 'Il duo di stagione, acidulo e fruttato',
        pomme: 'Croccante e acidulo, molto rinfrescante',
        vanille: 'Addolcisce l’acidità, stile crumble',
        gingembre: 'Vivace e pungente, stile artigianale',
        rose: 'Floreale e acidulo, molto raffinato',
      },
      'fruits-rouges-melange': {
        vanille: 'Rotondo e cremoso, ideale in una bevanda al latte',
        'citron-vert': 'Più vivace, meno dolce in bocca',
        menthe: 'Un tocco fresco sui frutti rossi',
        chocolat: 'Fruttato e intenso, stile dessert',
        basilic: 'Un tocco verde, più adulto',
      },
      citron: {
        gingembre: 'Pungente e agrumato, molto rinfrescante',
        menthe: 'Il duo più rinfrescante',
        'the-vert': 'Il tè freddo al limone, più fine',
        vanille: 'Delicato e agrumato, stile crostata al limone',
        basilic: 'Erbaceo e agrumato, limonata da chef',
      },
      'citron-vert': {
        menthe: 'Pulito e fresco, stile mojito',
        gingembre: 'Vivace e pungente, molto energizzante',
        coco: 'Delicato ed esotico, aria d’isola',
        fraise: 'Fruttato e acidulo, molto rinfrescante',
        'piment-doux': 'Un calore dolce, molto di tendenza',
      },
      orange: {
        cannelle: 'Caldo e speziato, un classico invernale',
        chocolat: 'Lo spirito dell’arancia al cioccolato',
        vanille: 'Rotondo e delicato, stile gelato',
        gingembre: 'Energizzante e solare',
        cardamome: 'Speziato e profumato, molto raffinato',
      },
      pamplemousse: {
        orange: 'Un mix di agrumi equilibrato',
        rose: 'Floreale e amaro, molto elegante',
        basilic: 'Erbaceo e amaro, stile tonica',
        gingembre: 'Pungente e agrumato, molto energizzante',
      },
      yuzu: {
        'the-vert': 'Il duo giapponese, fine e fresco',
        gingembre: 'Vivace, agrumato, molto energizzante',
        peche: 'Rotondo e agrumato, ideale nel tè freddo',
        framboise: 'Acidulo e fruttato, molto moderno',
        menthe: 'Agrumato e mentolato, molto rinfrescante',
      },
      'orange-sanguine': {
        bergamote: 'Due agrumi di Sicilia, amari e profumati',
        vanille: 'Rotondo e delicato, stile sorbetto',
        gingembre: 'Vivace ed energizzante, molto rinfrescante',
        cardamome: 'Speziato e profumato, molto raffinato',
        chocolat: 'Arancia al cioccolato, più vivace',
      },
      bergamote: {
        'orange-sanguine': 'Due agrumi di Sicilia, amari e profumati',
        'the-vert': 'Il profumo dell’Earl Grey, più fresco',
        citron: 'Agrumato e luminoso, molto rinfrescante',
        rose: 'Floreale e agrumato, molto elegante',
        vanille: 'Delicato e profumato, molto raffinato',
      },
      mangue: {
        passion: 'Il duo tropicale per eccellenza',
        'citron-vert': 'Il lime alleggerisce il mango',
        coco: 'Cremoso ed esotico, stile smoothie',
        'piment-doux': 'Un calore dolce che risveglia il frutto',
        gingembre: 'Pungente e solare',
      },
      passion: {
        mangue: 'Il duo tropicale per eccellenza',
        vanille: 'Rotondo e profumato, molto goloso',
        'citron-vert': 'Ancora più vivace e rinfrescante',
        coco: 'Delicato ed esotico, aria d’isola',
        framboise: 'Acidulo e fruttato, molto vivace',
      },
      ananas: {
        coco: 'Il cocktail delle isole, analcolico',
        gingembre: 'Pungente e succoso, molto energizzante',
        menthe: 'Succoso e rinfrescante',
        vanille: 'Rotondo e delicato, stile ananas arrosto',
        'piment-doux': 'Dolce e speziato, molto di tendenza',
      },
      coco: {
        ananas: 'Il cocktail delle isole, analcolico',
        'citron-vert': 'Il lime alleggerisce il cocco',
        mangue: 'Cremoso ed esotico',
        chocolat: 'Goloso e nostalgico, stile confetteria',
        cafe: 'Delicato e tostato, stile caffetteria',
      },
      litchi: {
        rose: 'Il duo floreale dei grandi pasticceri',
        framboise: 'Floreale e fruttato, molto pasticceria',
        'citron-vert': 'Il lime illumina il litchi',
        'the-vert': 'Fine e profumato, ideale nel tè freddo',
      },
      tamarin: {
        'piment-doux': 'Agrodolce e speziato, stile messicano',
        'citron-vert': 'Il lime risveglia l’acidità del frutto',
        mangue: 'Fruttato e acidulo, stile street food',
        gingembre: 'Acidulo e pungente, molto energizzante',
        cannelle: 'Caldo e fruttato, stile chutney',
      },
      peche: {
        'the-vert': 'Il tè freddo alla pesca, più fine',
        abricot: 'Due frutti a nocciolo, rotondi e vellutati',
        vanille: 'Rotondo e delicato, stile pesca Melba',
        verveine: 'Erbaceo e delicato, molto rilassante',
        basilic: 'Delicato ed erbaceo, molto estivo',
      },
      abricot: {
        peche: 'Due frutti a nocciolo, rotondi e vellutati',
        vanille: 'Rotondo e vellutato, stile crostata',
        gingembre: 'Lo zenzero risveglia il frutto',
        cardamome: 'Speziato e fruttato, molto raffinato',
      },
      pomme: {
        cannelle: 'Il duo dello strudel',
        caramel: 'Acidulo e fondente, stile mela caramellata',
        gingembre: 'Vivace ed energizzante, molto rinfrescante',
        poire: 'Due frutti del frutteto, delicati e succosi',
        sureau: 'Floreale e leggero, molto nordico',
      },
      poire: {
        vanille: 'Delicato e cremoso, molto confortante',
        chocolat: 'Il duo pere e cioccolato',
        cannelle: 'Caldo, un classico invernale',
        gingembre: 'Succoso e pungente, molto energizzante',
        sureau: 'Floreale e delicato, molto fresco',
      },
      vanille: {
        caramel: 'Delicato e rotondo, stile crème brûlée',
        cafe: 'Il latte alla vaniglia delle caffetterie',
        fraise: 'Il duo del frappè',
        noisette: 'Da pasticceria e confortante',
        coco: 'Delicato ed esotico, molto di tendenza',
      },
      chocolat: {
        noisette: 'Il gianduia, da bere',
        menthe: 'Fresco e intenso, un grande classico',
        orange: 'Lo spirito dell’arancia al cioccolato',
        caramel: 'Rotondo e fondente, molto nostalgico',
        'piment-doux': 'Caldo e speziato, stile maya',
      },
      cacao: {
        cafe: 'Il moka, intenso e tostato',
        vanille: 'Addolcisce l’amaro del cacao',
        noisette: 'Rotondo e tostato, molto goloso',
        cannelle: 'Caldo e speziato, stile messicano',
        menthe: 'Fresco e intenso, molto pulito',
      },
      noisette: {
        chocolat: 'Il gianduia, da bere',
        cafe: 'Caffè alla nocciola, rotondo e tostato',
        caramel: 'Croccante e fondente, molto goloso',
        vanille: 'Da pasticceria e confortante',
        poire: 'Fruttato e tostato, molto delicato',
      },
      cafe: {
        caramel: 'Rotondo e delicato, stile macchiato',
        noisette: 'Rotondo e tostato, un must',
        vanille: 'Più delicato, meno amaro',
        cardamome: 'Caffè al cardamomo, molto profumato',
        chocolat: 'Il moka, intenso e rotondo',
      },
      caramel: {
        vanille: 'Delicato e rotondo, un must',
        cafe: 'Rotondo e tostato, stile macchiato',
        noisette: 'Croccante e fondente, molto goloso',
        pomme: 'La mela porta una punta acidula',
        cannelle: 'Caldo e speziato, stile pan di zenzero',
      },
      menthe: {
        'the-vert': 'Il tè alla menta, rinfrescante',
        'citron-vert': 'Pulito e fresco, stile mojito',
        chocolat: 'Fresco e intenso, un grande classico',
        framboise: 'Fruttato e rinfrescante',
        gingembre: 'Doppia freschezza, molto energizzante',
      },
      basilic: {
        fraise: 'Una nota verde e speziata sul frutto',
        citron: 'Erbaceo e agrumato, molto rinfrescante',
        'citron-vert': 'Verde e acidulo, stile cocktail',
        peche: 'Delicato ed erbaceo, molto estivo',
        framboise: 'Fruttato e verde, molto cocktail',
      },
      gingembre: {
        citron: 'Lo shot energizzante, vivace e agrumato',
        'citron-vert': 'Vivace e pungente, molto energizzante',
        pomme: 'Croccante e pungente, molto rinfrescante',
        mangue: 'Esotico e pungente',
        cannelle: 'Caldo, stile pan di zenzero',
      },
      rose: {
        framboise: 'Il duo dei grandi pasticceri',
        litchi: 'Floreale e succoso, molto raffinato',
        fraise: 'Fruttato e floreale, molto delicato',
        vanille: 'Delicato e floreale, stile lokum',
        pamplemousse: 'Floreale e amaro, molto elegante',
      },
      'the-vert': {
        menthe: 'Il tè alla menta, rinfrescante',
        citron: 'Fine e agrumato, il tè freddo ideale',
        peche: 'Delicato e fruttato, molto facile da apprezzare',
        yuzu: 'Il duo giapponese, fine e agrumato',
        gingembre: 'Energizzante e leggermente pungente',
      },
      cannelle: {
        pomme: 'Il duo dello strudel',
        orange: 'Caldo e speziato, un classico invernale',
        vanille: 'Delicato e speziato, molto confortante',
        cafe: 'Il latte speziato delle caffetterie',
        chocolat: 'Stile cioccolata calda speziata',
      },
      violette: {
        cassis: 'Floreale e profondo, un duo da confetteria',
        framboise: 'Floreale e fruttato, molto delicato',
        vanille: 'Delicato e floreale, stile confetteria',
        citron: 'Il limone illumina la nota floreale',
      },
      hibiscus: {
        gingembre: 'Pungente e acidulo, stile bissap',
        menthe: 'Acidulo e mentolato, molto rinfrescante',
        'citron-vert': 'Ancora più vivace ed energizzante',
        framboise: 'Floreale e fruttato, molto goloso',
        rose: 'Due fiori, una bevanda molto elegante',
      },
      verveine: {
        citron: 'Erbaceo e agrumato, molto rilassante',
        menthe: 'Doppia freschezza, molto leggero',
        peche: 'Delicato e fruttato, molto rilassante',
        framboise: 'Erbaceo e fruttato, molto originale',
      },
      sureau: {
        citron: 'Floreale e agrumato, stile limonata',
        pomme: 'Floreale e croccante, molto leggero',
        poire: 'Delicato e floreale, molto raffinato',
        gingembre: 'Floreale e pungente, stile artigianale',
      },
      cardamome: {
        cafe: 'Caffè al cardamomo, molto profumato',
        vanille: 'Rotondo e speziato, molto caldo',
        orange: 'Speziato e solare',
        rose: 'Floreale e speziato, aria orientale',
      },
      'piment-doux': {
        mangue: 'Un calore dolce che risveglia il mango',
        ananas: 'Dolce e speziato, molto di tendenza',
        chocolat: 'Caldo e speziato, stile maya',
        'citron-vert': 'Vivace e leggermente piccante',
      },
      concombre: {
        sureau: 'Il duo floreale e verde dei cordial inglesi',
        'citron-vert': 'Verde e vivace, molto rinfrescante',
        menthe: 'Doppia freschezza, stile spa',
        basilic: 'Erbaceo e croccante, aria d’orto',
        yuzu: 'Agrumato e verde, molto moderno',
      },
    },
    refs: {
      'SYN-FR-101': {
        g: 'p',
        n: 'Frutti rossi golosi',
        d: 'Aroma naturale di frutti rossi, rotondo e goloso, formulato per polveri da ricostituire.',
      },
      'SYN-FR-102': {
        g: 'p',
        n: 'Frutti rossi aciduli',
        d: 'Aroma naturale di frutti rossi, vivace, con lampone e ribes in primo piano.',
      },
      'SYN-FR-103': {
        g: 'f',
        n: 'Caramella alla fragola',
        d: 'Aroma di fragola delicato e dolce, stile caramella, per polveri da diluire.',
      },
      'SYN-FR-111': {
        n: 'Lampone fresco',
        d: 'Aroma naturale di lampone, pulito e succoso, per bevande pronte da bere.',
      },
      'SYN-FR-112': {
        g: 'f',
        n: 'Fragolina di bosco',
        d: 'Aroma naturale di fragola, delicato e profumato, pensato per basi lattiere e vegetali.',
      },
      'SYN-FR-113': {
        g: 'f',
        n: 'Amarena',
        d: 'Aroma di ciliegia intenso, stile amarena, per bibite gassate e bevande energetiche.',
      },
      'SYN-AG-201': {
        n: 'Limone e scorza',
        d: 'Aroma naturale di limone, vivace, con note di scorza fresca, per polveri da diluire.',
      },
      'SYN-AG-202': {
        g: 'f',
        n: 'Arancia dolce',
        d: 'Aroma naturale di arancia, rotondo e succoso, che addolcisce le polveri proteiche.',
      },
      'SYN-AG-203': {
        g: 'p',
        n: 'Agrumi tonici',
        d: 'Aroma di agrumi frizzante, limone e pompelmo, per bevande energetiche in polvere.',
      },
      'SYN-AG-211': {
        n: 'Limone di Sicilia',
        d: 'Aroma naturale di limone, fresco e deciso, per acque aromatizzate, bibite e tè freddi.',
      },
      'SYN-AG-212': {
        n: 'Yuzu e mandarino',
        d: 'Aroma naturale di yuzu delicato, esaltato dal mandarino, per bevande di alta gamma.',
      },
      'SYN-AG-213': {
        g: 'f',
        n: 'Aranciata',
        d: 'Aroma di arancia deciso e dolce, stile aranciata.',
      },
      'SYN-VA-301': {
        g: 'f',
        n: 'Vaniglia Bourbon',
        d: 'Aroma naturale di vaniglia Bourbon, rotondo e cremoso, formulato per polveri da ricostituire.',
      },
      'SYN-VA-302': {
        g: 'f',
        n: 'Vaniglia dolce',
        d: 'Aroma di vaniglia delicato e dolce, economico, per polveri da ricostituire.',
      },
      'SYN-VA-303': {
        g: 'f',
        n: 'Vaniglia in bacca',
        d: 'Aroma naturale di vaniglia con note di bacca, legnoso e poco dolce, per polveri di alta gamma.',
      },
      'SYN-VA-311': {
        g: 'f',
        n: 'Crema alla vaniglia',
        d: 'Aroma naturale di vaniglia cremoso, per bevande al latte e vegetali pronte da bere.',
      },
      'SYN-VA-312': {
        g: 'f',
        n: 'Vaniglia al latte',
        d: 'Aroma di vaniglia delicato, stile latte alla vaniglia, per bevande pronte da bere.',
      },
      'SYN-VA-313': {
        g: 'f',
        n: 'Vaniglia floreale',
        d: 'Aroma naturale di vaniglia delicato e floreale, per infusi e bevande leggere.',
      },
      'SYN-CH-401': {
        n: 'Cioccolato fondente intenso',
        d: 'Aroma naturale di cacao potente e rotondo, formulato per polveri proteiche.',
      },
      'SYN-CH-402': {
        n: 'Cioccolato al latte',
        d: 'Aroma di cioccolato al latte delicato e goloso, per polveri da ricostituire.',
      },
      'SYN-CH-403': {
        n: 'Cioccolato e nocciola',
        d: 'Aroma naturale di cacao e nocciola tostata, goloso, per polveri da ricostituire.',
      },
      'SYN-CH-411': {
        n: 'Cacao puro',
        d: 'Aroma naturale di cacao deciso, poco dolce, per bevande al latte e vegetali pronte da bere.',
      },
      'SYN-CH-412': {
        n: 'Cioccolato cremoso',
        d: 'Aroma di cioccolato al latte cremoso, per bevande al latte pronte da bere.',
      },
      'SYN-CH-413': {
        n: 'Cacao e nocciola',
        d: 'Aroma naturale di cacao e nocciola, rotondo e goloso, per bevande vegetali pronte da bere.',
      },
      'SYN-TR-501': {
        n: 'Mango e frutto della passione',
        d: 'Aroma naturale di mango maturo e frutto della passione, rotondo e solare, per polveri da ricostituire.',
      },
      'SYN-TR-502': {
        n: 'Ananas e cocco',
        d: 'Aroma di ananas e cocco, delicato e dolce, per polveri da diluire.',
      },
      'SYN-TR-503': {
        n: 'Frutto della passione',
        d: 'Aroma naturale di frutto della passione, vivace e acidulo, per polveri da diluire.',
      },
      'SYN-TR-511': {
        n: 'Mango maturo',
        d: 'Aroma naturale di mango succoso e dolce, per bevande pronte da bere.',
      },
      'SYN-TR-512': {
        n: 'Frutto della passione e litchi',
        d: 'Aroma naturale di frutto della passione e litchi, fresco e profumato, per acque aromatizzate e tè freddi.',
      },
      'SYN-TR-513': {
        n: 'Punch tropicale',
        d: 'Aroma di mango, ananas e arancia, deciso e dolce, per bibite gassate e bevande energetiche.',
      },
      'SYN-VE-601': {
        g: 'f',
        n: 'Mela verde',
        d: 'Aroma naturale di mela verde, croccante e acidulo, per polveri da diluire.',
      },
      'SYN-VE-602': {
        g: 'f',
        n: 'Pesca e albicocca',
        d: 'Aroma naturale di pesca e albicocca, rotondo e vellutato, per polveri da ricostituire.',
      },
      'SYN-VE-611': {
        g: 'f',
        n: 'Pesca bianca',
        d: 'Aroma naturale di pesca bianca succosa, pensato per tè freddi e acque aromatizzate.',
      },
      'SYN-VE-612': {
        g: 'f',
        n: 'Mela e pera',
        d: 'Aroma naturale di mela e pera, delicato e fine, per acque aromatizzate e bevande vegetali.',
      },
      'SYN-VE-613': {
        g: 'f',
        n: 'Mela frizzante',
        d: 'Aroma di mela verde deciso e dolce, stile bibita gassata.',
      },
      'SYN-CC-701': {
        n: 'Caffè arabica',
        d: 'Aroma naturale di caffè tostato, intenso e pulito, per polveri da ricostituire.',
      },
      'SYN-CC-702': {
        n: 'Caramello al burro salato',
        d: 'Aroma di caramello goloso con una punta di burro salato, per polveri da ricostituire.',
      },
      'SYN-CC-703': {
        n: 'Caramello dorato',
        d: 'Aroma naturale di caramello biondo e rotondo, per polveri al latte e vegetali.',
      },
      'SYN-CC-711': {
        n: 'Caffellatte',
        d: 'Aroma naturale di caffè delicato e cremoso, per bevande al latte pronte da bere.',
      },
      'SYN-CC-712': {
        n: 'Caramello toffee',
        d: 'Aroma di caramello dolce, stile toffee, per bevande pronte da bere.',
      },
      'SYN-CC-713': {
        n: 'Caffè cold brew',
        d: 'Aroma naturale di caffè estratto a freddo, poco amaro, per bevande pronte da bere.',
      },
      'SYN-MP-801': {
        g: 'f',
        n: 'Menta fresca',
        d: 'Aroma naturale di menta verde, fresco e pulito, per polveri da diluire.',
      },
      'SYN-MP-802': {
        g: 'f',
        n: 'Menta glaciale',
        d: 'Aroma di menta freschissimo, effetto ghiaccio, per polveri energetiche e proteiche.',
      },
      'SYN-MP-803': {
        g: 'f',
        n: 'Verbena delicata',
        d: 'Aroma naturale di verbena odorosa, delicato e rilassante, per infusi istantanei.',
      },
      'SYN-MP-811': {
        g: 'f',
        n: 'Menta e verbena',
        d: 'Aroma naturale di menta e verbena, fresco e leggero, per tè freddi e acque aromatizzate.',
      },
      'SYN-MP-812': {
        n: 'Fiore di ibisco',
        d: 'Aroma naturale di ibisco, floreale e acidulo, per infusi e acque aromatizzate.',
      },
      'SYN-MP-813': {
        g: 'f',
        n: 'Menta ghiacciata',
        d: 'Aroma di menta ghiacciata, molto rinfrescante, per bibite gassate e bevande energetiche.',
      },
      'SYN-FR-121': {
        g: 'f',
        n: 'Fragola e basilico',
        d: 'Aroma naturale di fragola succosa esaltata dal basilico fresco, per bevande frizzanti e acque aromatizzate.',
      },
      'SYN-FR-122': {
        g: 'f',
        n: 'Fragola e vaniglia',
        d: 'Aroma naturale di fragola e vaniglia, rotondo e cremoso, stile frappè, per polveri al latte e vegetali.',
      },
      'SYN-FR-123': {
        n: 'Lampone e rosa',
        d: 'Aroma naturale di lampone e petalo di rosa, delicato e profumato, per acque aromatizzate e tè freddi.',
      },
      'SYN-FR-124': {
        n: 'Ribes nero e violetta',
        d: 'Aroma naturale di ribes nero e violetta, profondo e floreale, per bibite artigianali e acque aromatizzate.',
      },
      'SYN-FR-125': {
        g: 'f',
        n: 'Fragola e rabarbaro',
        d: 'Aroma naturale di fragola e rabarbaro, acidulo e fruttato, per bibite gassate e acque aromatizzate.',
      },
      'SYN-AG-221': {
        n: 'Limone e zenzero',
        d: 'Aroma naturale di limone e zenzero fresco, vivace e pungente, per bevande energetiche, bibite e infusi.',
      },
      'SYN-AG-222': {
        n: 'Lime e menta',
        d: 'Aroma naturale di lime e menta, stile mojito analcolico, per bibite gassate e acque aromatizzate.',
      },
      'SYN-AG-223': {
        n: 'Yuzu e tè verde',
        d: 'Aroma naturale di yuzu agrumato su una nota di tè verde, fine e rinfrescante, per tè freddi di alta gamma.',
      },
      'SYN-VE-621': {
        g: 'f',
        n: 'Pesca e tè verde',
        d: 'Aroma naturale di pesca bianca su una nota di tè verde, per tè freddi e acque aromatizzate.',
      },
      'SYN-VE-622': {
        g: 'f',
        n: 'Mela e cannella',
        d: 'Aroma naturale di mela cotta e cannella, caldo, per infusi istantanei e bevande vegetali.',
      },
      'SYN-CC-721': {
        n: 'Caffè e caramello',
        d: 'Aroma naturale di caffè tostato e caramello biondo, rotondo e goloso, per bevande al latte e vegetali pronte da bere.',
      },
      'SYN-CC-722': {
        n: 'Caffè e nocciola',
        d: 'Aroma naturale di caffè e nocciola tostata, rotondo e tostato, per polveri da ricostituire.',
      },
      'SYN-TR-522': {
        n: 'Cocco e ananas',
        d: 'Aroma di cocco e ananas, delicato ed esotico, stile cocktail delle isole, per bibite gassate e bevande vegetali.',
      },
      'SYN-TR-523': {
        n: 'Mango e peperoncino dolce',
        d: 'Aroma naturale di mango maturo con una punta di peperoncino dolce, per bibite gassate e bevande energetiche.',
      },
      'SYN-VA-304': {
        g: 'f',
        n: 'Vaniglia leggera',
        d: 'Aroma naturale di vaniglia Bourbon più secca, meno dolce in bocca, per polveri da ricostituire.',
      },
      'SYN-VA-305': {
        g: 'f',
        n: 'Vaniglia del Madagascar',
        d: 'Aroma naturale di vaniglia del Madagascar, intenso e profondo, con note legnose, per polveri da ricostituire.',
      },
      'SYN-FR-104': {
        g: 'p',
        n: 'Frutti rossi intensi',
        d: 'Aroma naturale di frutti rossi concentrato, più fruttato e più intenso, per polveri da ricostituire.',
      },
      'SYN-FR-105': {
        g: 'p',
        n: 'Frutti rossi leggeri',
        d: 'Aroma naturale di frutti rossi più leggero e meno dolce in bocca, per polveri da ricostituire.',
      },
    },
    desc: {
      fraise: 'fragola',
      framboise: 'lampone',
      cassis: 'ribes nero',
      sucre: 'dolce',
      groseille: 'ribes rosso',
      cranberry: 'mirtillo rosso',
      acidule: 'acidulo',
      bonbon: 'caramella',
      vanille: 'vaniglia',
      'fruit-frais': 'frutta fresca',
      'legerement-acidule': 'leggermente acidulo',
      'fraise-des-bois': 'fragolina di bosco',
      creme: 'panna',
      cerise: 'ciliegia',
      griotte: 'amarena',
      'amande-amere': 'mandorla amara',
      citron: 'limone',
      zeste: 'scorza',
      'citron-vert': 'lime',
      orange: 'arancia',
      mandarine: 'mandarino',
      pamplemousse: 'pompelmo',
      'amertume-legere': 'leggero amaro',
      'citron-jaune': 'limone',
      frais: 'fresco',
      yuzu: 'yuzu',
      floral: 'floreale',
      petillant: 'frizzante',
      'vanille-bourbon': 'vaniglia Bourbon',
      'caramel-leger': 'caramello leggero',
      'sucre-glace': 'zucchero a velo',
      biscuit: 'biscotto',
      'gousse-de-vanille': 'bacca di vaniglia',
      boise: 'legnoso',
      epice: 'speziato',
      'creme-anglaise': 'crema inglese',
      'lait-sucre': 'latte dolce',
      caramel: 'caramello',
      fleur: 'fiore',
      'amande-douce': 'mandorla dolce',
      cacao: 'cacao',
      'chocolat-noir': 'cioccolato fondente',
      torrefie: 'tostato',
      'chocolat-au-lait': 'cioccolato al latte',
      lacte: 'lattico',
      'noisette-grillee': 'nocciola tostata',
      praline: 'pralinato',
      feve: 'fava di cacao',
      noisette: 'nocciola',
      mangue: 'mango',
      'fruit-de-la-passion': 'frutto della passione',
      peche: 'pesca',
      ananas: 'ananas',
      'noix-de-coco': 'cocco',
      agrumes: 'agrumi',
      litchi: 'litchi',
      rose: 'rosa',
      'pomme-verte': 'mela verde',
      abricot: 'albicocca',
      miel: 'miele',
      'peche-blanche': 'pesca bianca',
      pomme: 'mela',
      poire: 'pera',
      'fleur-de-sureau': 'fiori di sambuco',
      cafe: 'caffè',
      'cacao-leger': 'cacao leggero',
      beurre: 'burro',
      'fleur-de-sel': 'fior di sale',
      'sucre-roux': 'zucchero di canna',
      toffee: 'toffee',
      'fruit-sec': 'frutta secca',
      'menthe-verte': 'menta verde',
      chlorophylle: 'clorofilla',
      'menthe-poivree': 'menta piperita',
      menthol: 'mentolo',
      eucalyptus: 'eucalipto',
      verveine: 'verbena',
      citronnelle: 'citronella',
      menthe: 'menta',
      hibiscus: 'ibisco',
      'fruits-rouges': 'frutti rossi',
      basilic: 'basilico',
      'note-verte': 'nota verde',
      'litchi-leger': 'litchi leggero',
      violette: 'violetta',
      rhubarbe: 'rabarbaro',
      gingembre: 'zenzero',
      'the-vert': 'tè verde',
      cannelle: 'cannella',
      'piment-doux': 'peperoncino dolce',
      'creme-legere': 'panna leggera',
      'vanille-de-madagascar': 'vaniglia del Madagascar',
      mure: 'mora',
    },
    mentions: {
      'arome-naturel-de-fruits-rouges': 'Aroma naturale di frutti rossi',
      'arome-naturel-de-framboise': 'Aroma naturale di lampone',
      'arome-naturel-de-fraise': 'Aroma naturale di fragola',
      'arome-naturel-de-citron': 'Aroma naturale di limone',
      'arome-naturel-d-orange': 'Aroma naturale di arancia',
      'arome-naturel-d-agrumes': 'Aroma naturale di agrumi',
      'arome-naturel-de-vanille': 'Aroma naturale di vaniglia',
      'arome-naturel-de-cacao': 'Aroma naturale di cacao',
      'arome-naturel-de-fruit-de-la-passion':
        'Aroma naturale di frutto della passione',
      'arome-naturel-de-mangue': 'Aroma naturale di mango',
      'arome-naturel-de-pomme': 'Aroma naturale di mela',
      'arome-naturel-de-peche': 'Aroma naturale di pesca',
      'arome-naturel-de-cafe': 'Aroma naturale di caffè',
      'arome-naturel-de-caramel': 'Aroma naturale di caramello',
      'arome-naturel-de-menthe': 'Aroma naturale di menta',
      'arome-naturel-de-verveine': 'Aroma naturale di verbena',
      'arome-naturel-d-hibiscus': 'Aroma naturale di ibisco',
      'arome-naturel-de-fraise-et-basilic':
        'Aroma naturale di fragola e basilico',
      'arome-naturel-de-fraise-et-vanille':
        'Aroma naturale di fragola e vaniglia',
      'arome-naturel-de-framboise-et-rose': 'Aroma naturale di lampone e rosa',
      'arome-naturel-de-cassis-et-violette':
        'Aroma naturale di ribes nero e violetta',
      'arome-naturel-de-fraise-et-rhubarbe':
        'Aroma naturale di fragola e rabarbaro',
      'arome-naturel-de-citron-et-gingembre':
        'Aroma naturale di limone e zenzero',
      'arome-naturel-de-citron-vert-et-menthe':
        'Aroma naturale di lime e menta',
      'arome-naturel-de-yuzu-et-the-vert': 'Aroma naturale di yuzu e tè verde',
      'arome-naturel-de-peche-et-the-vert':
        'Aroma naturale di pesca e tè verde',
      'arome-naturel-de-pomme-et-cannelle': 'Aroma naturale di mela e cannella',
      'arome-naturel-de-cafe-et-caramel': 'Aroma naturale di caffè e caramello',
      'arome-naturel-de-cafe-et-noisette': 'Aroma naturale di caffè e nocciola',
      'arome-naturel-de-mangue-et-piment':
        'Aroma naturale di mango e peperoncino',
    },
    companies: {
      'pme-boissons': 'Produzione di bevande',
      'kinea-nutrition': 'Nutrizione sportiva',
      'laiterie-val-fleuri': 'Produzione lattiero-casearia',
      'atelier-the-clair': 'Bevande al tè biologiche',
      'sources-reunies': 'Imbottigliamento per marchi del distributore',
      'brasserie-quai-nord': 'Birrificio e limonate artigianali',
      'avena-vegetal': 'Produzione di bevande vegetali',
      'maison-solene': 'Sciroppi e infusi',
      'pulpe-et-zeste': 'Succhi e bevande alla frutta',
      'biscuiterie-moulin-vert': 'Biscottificio',
      'nectars-des-alpes': 'Succhi e nettari di frutta',
      'cidrerie-du-bocage': 'Sidri e bevande frizzanti',
      'vitalis-boissons': 'Bevande funzionali',
      'fermente-et-cie': 'Kombucha e bevande fermentate',
    },
    reps: {
      'camille-roux': 'Responsabile grandi clienti',
      'thomas-nguyen': 'Responsabile grandi clienti',
      'lea-bernard': 'Esperta applicazioni bevande',
    },
    repRegions: {
      'camille-roux': 'Sud-Est',
      'thomas-nguyen': 'Nord',
      'lea-bernard': 'Francia',
    },
    units: {
      'sachet-30g': 'Bustina da 30 g',
      'pot-500g': 'Barattolo da 500 g',
      'pot-1kg': 'Barattolo da 1 kg',
      'canette-25cl': 'Lattina da 25 cl',
      'bouteille-33cl': 'Bottiglia da 33 cl',
      'bouteille-50cl': 'Bottiglia da 50 cl',
      'bouteille-1l': 'Bottiglia da 1 L',
    },
    unitNouns: {
      sachet: { s: 'bustina', p: 'bustine' },
      pot: { s: 'barattolo', p: 'barattoli' },
      canette: { s: 'lattina', p: 'lattine' },
      bouteille: { s: 'bottiglia', p: 'bottiglie' },
      brique: { s: 'brick', p: 'brick' },
      gourde: { s: 'pouch', p: 'pouch' },
      stick: { s: 'stick', p: 'stick' },
      dosette: { s: 'capsula', p: 'capsule' },
      shaker: { s: 'shaker', p: 'shaker' },
      boite: { s: 'scatola', p: 'scatole' },
      unite: { s: 'unità', p: 'unità' },
      piece: { s: 'pezzo', p: 'pezzi' },
      dose: { s: 'dose', p: 'dosi' },
      portion: { s: 'porzione', p: 'porzioni' },
      litre: { s: 'litro', p: 'litri' },
      hectolitre: { s: 'ettolitro', p: 'ettolitri' },
    },
    months: {
      0: 'gennaio',
      1: 'febbraio',
      2: 'marzo',
      3: 'aprile',
      4: 'maggio',
      5: 'giugno',
      6: 'luglio',
      7: 'agosto',
      8: 'settembre',
      9: 'ottobre',
      10: 'novembre',
      11: 'dicembre',
    },
    msg: {
      mention: { natural: 'Aroma naturale', plain: 'Aroma' },
      formatShort: { poudre: 'Polvere', 'pret-a-boire': 'Pronto da bere' },
      refSource: 'Catalogo sintetico dimostrativo, scheda {id}',
      headcount: { one: '{n} dipendente', other: '{n} dipendenti' },
      registry: {
        none: 'Registro delle imprese (simulato): azienda non trovata',
        line: 'Registro delle imprese (simulato): {activity} · {headcount} · {city}',
      },
      word: { or: 'o', and: 'e', fruity: 'fruttato' },
      termNote: {
        parfum:
          'Nell’alimentare si dice «aroma», non «profumo»: è proprio ciò che cerco per Lei.',
        gout: 'Ciò che dà il gusto al Suo prodotto è un aroma alimentare: è questo che cerco.',
        truc: 'Ho capito: cerca un aroma alimentare.',
        ados: 'Includo adolescenti e giovani adulti nel pubblico «Grande pubblico».',
      },
      understood: {
        choices: '{list} (da precisare)',
        without: 'Senza {family}',
        profile: 'Profilo {profile}',
        accord: 'Abbinamento {taste}',
        custom: 'Su misura: {text}',
        boisson: 'Bevanda',
      },
      volume: {
        perPeriod: '{stated} {unit} al {period}, cioè {units} all’anno',
        perYear: '{units} {unit} all’anno',
        plain: '{units} {unit}',
      },
      period: {
        mois: 'mese',
        semaine: 'settimana',
        jour: 'giorno',
        trimestre: 'trimestre',
      },
      mentionOf: 'aroma naturale di {x}',
      poss: { f: 'la Sua', m: 'il Suo', p: 'i Suoi', reference: 'aroma' },
      suggest: {
        juice: 'Succhi e nettari: gli stessi aromi delle acque aromatizzate',
        smoothie: 'Smoothie: raggruppato con i prodotti lattiero-caseari',
        vegan: 'Vegano: un criterio di ricetta, pubblico Premium e benessere',
      },
      eyebrow: 'ANCORA {n} DOMANDE',
      possNear: { f: 'alla Sua', m: 'al Suo', p: 'ai Suoi' },
      route: {
        referenceUnknown:
          'Aroma fuori catalogo: lo verificherà un commerciale.',
        quantityInvalid: 'Quantità da precisare prima di qualsiasi conferma.',
        amountThreshold:
          'Importo di {amount} IVA esclusa: raggiunge la soglia di verifica commerciale ({threshold} IVA esclusa).',
        packOffSize:
          'Confezione da {pack} kg fuori scheda: {id} è consegnato in {packs}.',
        packOff: 'Confezione fuori scheda: {id} è consegnato in {packs}.',
        notMultiple:
          'Quantità di {qty} kg: non è un multiplo della confezione da {pack} kg.',
        underMoq:
          'Quantità inferiore al minimo d’ordine della scheda ({moq} kg).',
        autoAmount:
          'Importo di {amount} IVA esclusa, sotto la soglia di verifica commerciale ({threshold} IVA esclusa).',
        autoPack: 'Confezione standard della scheda {id} ({pack} kg).',
      },
      vol: {
        basisRef: 'scheda {id}',
        basisAvg: 'media del catalogo',
        basisDetail: 'Dosaggio {dosage} e prezzo {price} della scheda {id}',
        noFormat: 'Formato del prodotto da precisare per convertire in kg',
        averageMany: 'Media di {n} schede compatibili ({format})',
        averageOne: 'Media di {n} scheda compatibile ({format})',
        desc: '{units} {unit} da {size}',
        descNoSize: '{units} {unit}',
      },
      pot: {
        label: {
          value: 'Volume annuo stimato',
          stage: 'Fase del progetto',
          company: 'Dimensione dell’azienda',
          horizon: 'Orizzonte di lancio',
          category: 'Categoria in crescita',
          history: 'Storico ordini',
        },
        valueDetail:
          '≈ {eur} all’anno a prezzo di catalogo: {description}{assumed}, cioè {kg} kg di aroma ({basis})',
        assumed: ' (formato presunto)',
        valuePhrase: 'circa {eur} all’anno a prezzo di catalogo',
        valueUnknown: 'Volume da precisare: per ora non conteggiato',
        stageUnknown: 'Fase non indicata',
        stagePhrase: {
          launchIn: 'lancio previsto entro {horizon}',
          launch: 'lancio in corso',
          production: 'prodotto già in produzione',
          test: 'progetto in fase di prova',
        },
        companyNone: 'Azienda non trovata nel registro (simulato)',
        companyDetail:
          '{headcount} secondo il registro delle imprese (simulato)',
        companyPhrase: 'azienda con {headcount}',
        horizonProduction: 'Già in produzione: bisogno immediato',
        horizonDetail: 'Lancio previsto entro {horizon}',
        horizonPhrase: 'orizzonte di {horizon}',
        horizonNone: 'Data di lancio non indicata',
        categoryTop:
          'Scheda {id}: l’aroma più riordinato del catalogo (su {n})',
        categoryRank:
          'Scheda {id}: {r}° tra gli aromi più riordinati del catalogo (su {n})',
        categoryPhraseTop: 'uno degli aromi più riordinati del catalogo',
        categoryPhrase: 'un aroma riordinato regolarmente',
        categoryNone: 'Aroma non identificato',
        historyNone: 'Nessun ordine precedente: nuovo cliente',
        historyOne: '1 ordine precedente',
        historyMany: '{n} ordini precedenti',
        historyPhrase: 'cliente già attivo',
        brakeTest: 'progetto ancora in fase di prova',
        brakeVolume: 'volume da precisare',
        brakeModest: 'volume annuo ancora modesto',
        head: {
          strategique: 'Potenziale strategico',
          croissance: 'Potenziale di crescita',
          decouverte: 'Potenziale da esplorare',
        },
        sentence: '{head} ({score}/100): {body}.',
        but: ', ma {brakes}',
        fewSignals: 'pochi segnali per ora',
      },
      email: {
        hello: 'Buongiorno,',
        thanks: 'Grazie in anticipo. Cordiali saluti,',
        subject: 'Richiesta di informazioni sui vostri aromi',
        ask: 'Potreste indicarmi cosa potete propormi e a quale prezzo?',
        empty: 'Cerco un aroma per uno dei miei prodotti.',
        lookingFor: 'Cerco {x}.',
        lookingForThis: 'Cerco quanto segue: {x}.',
        reorderSubject: 'Nuovo ordine: {name}',
        reorder: 'Vorrei riordinare {name} ({id}).',
        reorderQty: 'Vorrei riordinare {qty} kg di {name} ({id}).',
        confirm: 'Potreste confermarmi prezzo e data di consegna?',
        reorderMissing: 'Prezzo e data di consegna, confermati via e-mail',
        estimate: 'stima',
        reorderBasis: 'Ipotesi: uno scambio per confermare prezzo e data.',
        reorderTrips: '≈ 1 scambio per confermare prezzo e data',
        basis: 'Ipotesi: circa due punti chiariti per ogni scambio di e-mail.',
        tripsNone: 'Bisogno già chiaro: nessuno scambio necessario',
        tripsOne: '≈ {n} scambio prima di avere un bisogno chiaro',
        tripsMany: '≈ {n} scambi prima di avere un bisogno chiaro',
      },
      need: {
        accord: 'Abbinamento {taste}',
        accordNat: 'Abbinamento {taste}, aroma naturale',
        note: 'Aroma di {taste}',
        noteNat: 'Aroma naturale di {taste}',
        fruity: 'Aroma fruttato, famiglia da precisare',
        fruityNat: 'Aroma naturale fruttato, famiglia da precisare',
        none: 'Aroma, gusto da precisare',
        noneNat: 'Aroma naturale, gusto da precisare',
        drink: 'bevanda, tipo da precisare',
        target: 'pubblico: {target}',
      },
      doc: {
        sheet: 'Scheda tecnica',
        allergens: 'Dichiarazione allergeni',
        contains: 'Contiene: {list}',
        certificates: 'Certificati',
        noCertificate: 'Nessun certificato su questa scheda',
        mention: 'Dicitura in etichetta',
      },
      allergen: {
        lait: 'latte',
        'fruits-a-coque': 'frutta a guscio',
        gluten: 'glutine',
      },
      assignee: {
        commercialF: 'La Sua commerciale: {name}',
        commercialM: 'Il Suo commerciale: {name}',
        expertF: 'La Sua esperta: {name}',
        expertM: 'Il Suo esperto: {name}',
      },
      dossier: {
        fromAnswer: 'risposta del cliente',
        fromText: 'compreso dal testo',
        previewAuto:
          'Se il cliente ordina la quantità consigliata ({qty} kg, {amount} IVA esclusa): conferma automatica.',
        previewReview:
          'Se il cliente ordina la quantità consigliata ({qty} kg, {amount} IVA esclusa): verifica commerciale.',
        expertRule:
          'Il cliente ha chiesto di parlare con un esperto: la richiesta arriva con il suo riepilogo.',
        expertReason:
          'Richiesta ripresa da un esperto, senza richiedere nulla al cliente.',
        autoRule:
          'Importo sotto la soglia di {threshold} IVA esclusa e confezione standard: conferma senza intervento.',
        reviewRule: 'Regola applicata: {reason}',
        sampleRule:
          'I campioni sono sempre ad accesso libero: nessuna convalida.',
        sampleReason:
          'Richiesta di campione: gestita senza intervento commerciale.',
        feedback: 'Parere del cliente sul campione',
        smallHigh: 'Richiesta piccola, potenziale alto: {rest}',
        reorderNeed: 'Nuovo ordine · {name} · {id}',
        historyNew: 'Nuovo cliente: nessun ordine precedente',
        samplesOne: '{n} campione richiesto',
        samplesMany: '{n} campioni richiesti',
        lastOrder: 'ultimo ordine: {label}',
        since: 'azienda fondata nel {year}',
        next: {
          validate: {
            label: 'Approvare l’ordine o proporre condizioni di volume',
            detail:
              'Risposta promessa al cliente entro 24 ore lavorative. La pratica è completa: nulla da richiedere.',
          },
          expert: {
            label: 'Riprendere la richiesta con il suo riepilogo',
            detail:
              'Criteri, deduzioni e punti aperti sono già raccolti: il cliente non ripete nulla.',
          },
          callOrder: {
            label: 'Chiamare il cliente: ordine confermato, potenziale alto',
            detail:
              'Nessuna approvazione necessaria, ma il progetto merita subito un seguito commerciale.',
          },
          callRequest: {
            label: 'Chiamare il cliente: richiesta piccola, potenziale alto',
            detail:
              'Nessuna approvazione necessaria, ma il progetto merita subito un seguito commerciale.',
          },
          followOrder: {
            label: 'Ricontattare dopo la prima consegna',
            detail:
              'Ordine confermato senza intervento. Il progetto può crescere: si consiglia un seguito.',
          },
          followSample: {
            label: 'Ricontattare dopo la ricezione del campione',
            detail:
              'Nessuna approvazione necessaria. Da ricontattare quando il cliente avrà dato il suo parere.',
          },
          none: {
            label: 'Nessuna azione necessaria',
            detail: 'Richiesta gestita senza intervento.',
          },
        },
        action: {
          validate: 'Approvare al prezzo di catalogo',
          conditions: 'Proporre condizioni di volume',
          call: 'Pianificare una chiamata',
        },
      },
      reason: {
        family: 'Famiglia: {family}',
        format: {
          poudre: 'Adatto ai prodotti in polvere',
          'pret-a-boire': 'Adatto alle bevande pronte da bere',
        },
        natural: 'Aroma naturale',
        usage: 'Studiato per: {product}',
        masksProtein: 'Maschera la nota proteica',
        profile: 'Profilo {list}',
        target: 'Adatto al Suo pubblico: {target}',
        noAllergen: 'Nessun allergene dichiarato',
        claim: 'Secondo la scheda: {claim}',
        note: 'Gusto {note}',
      },
      anchor: {
        yours: 'Il Suo aroma, ordinato {ago} (n. {number})',
        delta: '{delta} rispetto {possNear} {name} ({to}/5 invece di {from}/5)',
        near: 'Vicino {possNear} {name}: {delta} ({to}/5 invece di {from}/5)',
        noShift:
          'Nessuna scheda vicina va in questa direzione: Le propongo il Suo aroma, e un esperto può regolarlo.',
      },
      rec: {
        customNone:
          'Gusto su misura {q}: un esperto confermerà la formula più vicina.',
        unknown:
          'Né il gusto né il tipo di prodotto sono noti: la richiesta passa a un esperto invece di una proposta a caso.',
        none: 'Nessuna scheda del catalogo riunisce questo gusto, questo formato e l’esigenza di naturalità: un esperto riprende la richiesta.',
        accordNote:
          'Abbinamento da affinare con un esperto: nessuna scheda riunisce ancora {a} e {b} in questo formato.',
        customNote:
          'Gusto su misura {q}: Le propongo il più vicino del catalogo, un esperto lo confermerà.',
        relaxedProduct: 'il tipo di prodotto',
        relaxedClaims: 'una dicitura richiesta',
        relaxedNote: 'Per proporLe due aromi ho allentato: {list}.',
      },
      order: {
        label: 'Ordine n. {number} · {name}',
        labelNoRef: 'Ordine n. {number}',
      },
      mod: { more: 'Più {adj}', less: 'Meno {adj}' },
      modAdj: {
        sucre: { m: 'dolce', f: 'dolce', p: 'dolci' },
        fruite: { m: 'fruttato', f: 'fruttato', p: 'fruttati' },
        intensite: { m: 'intenso', f: 'intenso', p: 'intensi' },
        acidite: { m: 'acidulo', f: 'acidulo', p: 'aciduli' },
        fraicheur: { m: 'fresco', f: 'fresco', p: 'freschi' },
        gourmand: { m: 'goloso', f: 'goloso', p: 'golosi' },
        naturel: { m: 'naturale', f: 'naturale', p: 'naturali' },
      },
      taste: {
        withCustom: '{note} e {custom}',
        accordSaid: 'Cita due note. ',
        accordPlain: 'Due note che si completano. ',
        accord: {
          label: 'Abbinamento {taste}',
          because:
            'Cerco prima le schede che riuniscono {a} e {b}; altrimenti la migliore scheda di {base}, da affinare con un esperto.',
        },
        accordCustom: {
          label: 'Abbinamento {note} e {custom}',
          because:
            '{q} non è una nota del catalogo: parto dalle schede di {note} e un esperto confermerà l’abbinamento.',
        },
        accordOpen: {
          label: 'Un abbinamento attorno a {phrase}',
          because:
            'Desidera un abbinamento: Le proporrò le note che si abbinano {a} nelle bevande.',
        },
        blend: {
          label: 'Gusto scelto: mix di frutti rossi',
          because:
            'Un mix di frutti rossi: cerco le schede che uniscono più frutti rossi.',
        },
        unique: {
          label: 'Gusto scelto: {note}',
          because: 'Ha scelto {phrase}: cerco prima le schede in cui domina.',
        },
        uniqueSaid: {
          label: 'Gusto scelto: {note}',
          because: 'Dice {w}: cerco prima le schede in cui domina {phrase}.',
        },
        custom: {
          label: 'Gusto su misura: {custom}',
          because:
            '{q} non è una nota del catalogo: un esperto confermerà la formula più vicina.',
        },
        customFamily: {
          label: 'Gusto su misura: {custom}',
          because:
            '{q} non è una nota del catalogo: cerco nella famiglia più vicina ({family}), e un esperto lo confermerà.',
        },
        anchor: {
          label: 'Dal Suo ordine del {date}',
          because:
            'Parte dal Suo ordine n. {number} ({name}, {qty} kg): riprendo gusto, formato e uso, senza rifarLe le domande.',
        },
        anchorNoQty: {
          label: 'Dal Suo ordine del {date}',
          because:
            'Parte dal Suo ordine n. {number} ({name}): riprendo gusto, formato e uso, senza rifarLe le domande.',
        },
        modifier: {
          label: '{delta} rispetto {possNear} {name}',
          because:
            'Chiede {w}: tra gli aromi vicini al Suo, cerco quelli che sono {deltaFp}.',
        },
        modifierStrong: {
          label: '{delta} rispetto {possNear} {name}',
          because:
            'Chiede {w}: tra gli aromi vicini al Suo, cerco quelli che sono decisamente {deltaFp}.',
        },
      },
      hist: {
        comme: 'Riferimento a un ordine precedente',
        habitual: 'Il Suo aroma abituale',
        same: 'Come l’ultima volta',
        last: 'Il Suo ultimo ordine',
        inProgress: 'Il Suo ordine in corso',
        order: 'Uno dei Suoi ordini',
        ago: '{x} fa',
        lastMonth: 'Il mese scorso',
        lastWeek: 'La settimana scorsa',
        inMonth: 'A {month}',
        fromMonth: 'Di {month}',
        noMatchCue:
          'Nessun ordine di {cue} nel Suo storico: inizio una nuova richiesta.',
      },
      deduce: {
        youSay: 'Dice {w}. ',
        termeArome: {
          label: 'Cerca un aroma alimentare',
          because:
            'Dice {w}: nell’alimentare, ciò che dà il gusto si chiama aroma. È ciò che contiene il catalogo.',
        },
        famillePrecisee: {
          label: 'Famiglia scelta: {family}',
          because:
            '{generic} è ampio; {specific} precisa la famiglia. Cerco tra le {n} schede {family} del catalogo.',
        },
        familleFruitee: {
          label: 'Gusto fruttato: quattro famiglie da scegliere',
          because:
            '{w} comprende frutti rossi, agrumi, frutta tropicale e frutta del frutteto. Le chiederò quale preferisce.',
        },
        familleAChoisir: {
          label: 'Più gusti citati: {list}',
          because:
            'Ogni aroma del catalogo appartiene a una sola famiglia di gusto. Le chiederò quale deve dominare.',
        },
        familleEcartee: {
          label: 'Escluso: {list}',
          because: 'L’ha escluso: tolgo queste schede dalla ricerca.',
        },
        masquerProteines: {
          label: 'Mascherare la nota proteica',
          because:
            'Le proteine lasciano spesso un retrogusto. Privilegio gli aromi la cui scheda indica che lo coprono.',
        },
        formatPoudre: {
          label: 'Aroma in polvere, da miscelare a secco',
          said: 'Parla di {w}: il Suo prodotto è una polvere. ',
          plain: 'Il Suo prodotto è una polvere. ',
          because:
            'Anche l’aroma deve esserlo, per miscelarsi a secco con gli altri ingredienti.',
        },
        formatPab: {
          label: 'Aroma liquido, da sciogliere nella bevanda',
          said: 'Parla di {w}: il Suo prodotto è già liquido. ',
          plain: 'Il Suo prodotto è già liquido. ',
          because: 'Serve un aroma liquido che si sciolga nella bevanda.',
        },
        bioNaturel: {
          label: 'Biologico: aroma naturale obbligatorio',
          because:
            'Parla di {w}: un prodotto biologico può contenere solo aromi naturali. Considero quindi il naturale obbligatorio.',
        },
        mentionNaturel: {
          label: 'Dicitura possibile: «{mention}»',
          because:
            'Esige il naturale: tengo solo schede di aromi naturali. La dicitura esatta per l’etichetta è indicata su ogni scheda.',
        },
        mentionNaturelGeneric: {
          label: 'Etichetta: dicitura «aroma naturale» possibile',
        },
        naturelLibre: {
          label: 'Tutto il catalogo resta aperto',
          because:
            'Non esige il naturale: confronto aromi naturali e non, la scelta è più ampia.',
        },
        cibleFamille: {
          label: 'Profilo delicato, senza allergeni',
          because:
            'Per famiglie e bambini, privilegio gusti delicati e schede senza allergeni dichiarati.',
        },
        cibleSportifs: {
          label: 'Profilo fresco o intenso',
          because:
            'Per gli sportivi, privilegio gusti puliti, freschi o intensi e schede pensate per questo pubblico.',
        },
        cibleGrandPublic: {
          label: 'Profilo rotondo, facile da apprezzare',
          said: '{w}: includo questo pubblico nel grande pubblico. ',
          because:
            'Per piacere al maggior numero, privilegio gusti rotondi, golosi o freschi.',
        },
        ciblePremium: {
          label: 'Profilo sottile e autentico',
          because:
            'Per un posizionamento premium o benessere, privilegio gusti sottili, fedeli al frutto o alla pianta.',
        },
        profil: {
          label: 'Profilo desiderato: {profile}',
          because: 'Dice {w}: privilegio le schede con un profilo {profile}.',
        },
        critere: {
          label: 'Criterio considerato: {claim}',
          because: 'Indica {w}: cerco le schede le cui diciture lo consentono.',
        },
        stadeLancement: {
          label: 'Nuovo lancio: campione prima di qualsiasi ordine',
          because:
            'Per un nuovo prodotto si convalida prima il gusto nella propria ricetta, con un campione.',
        },
        stadeTest: {
          label: 'Fase di prova: iniziare con un campione',
          because:
            'Per provare un’idea basta un campione: nessun impegno di volume.',
        },
        stadeProduction: {
          label: 'Già in produzione: tempi e confezioni prima di tutto',
          because:
            'Quando si produce già, i tempi di consegna e le confezioni della scheda contano quanto il gusto.',
        },
        volumeAnnonce: {
          label: 'Volume indicato: {volume}',
          because:
            'L’ha quantificato: lo uso per stimare la quantità di aroma e orientarLa, senza richiederlo.',
        },
        candidats: {
          label: '{n} aromi del catalogo da scegliere',
          because:
            'Su {total} schede del catalogo, {n} corrispondono a ciò che ha detto. Le Sue risposte decideranno tra loro.',
        },
        candidatsOne: {
          label: '1 aroma del catalogo corrisponde già',
          because:
            'Su {total} schede del catalogo, una sola soddisfa tutti i Suoi criteri. Cercherò anche la più vicina, perché possa scegliere.',
        },
        candidatsNone: {
          label: 'Nessuna scheda soddisfa tutti i Suoi criteri',
          because:
            'Cercherò gli aromi più vicini e Le dirò quale criterio è stato allentato.',
        },
      },
    },
  });
  TR_REGION['fr-CA'] = {
    notes: { myrtille: { l: 'Bleuet', p: 'le bleuet' } },
    desc: {},
  };

  /* ====================================================================== *
   * 15. Export
   * ====================================================================== */

  TR.fr = buildFrenchTable();
  FLAT = resolvedTable('fr-FR');
  VIEWS['fr-FR'] = {
    LABELS: LABELS,
    QUESTIONS: QUESTIONS,
    NOTE_TITLES: NOTE_TITLES,
    COPY: COPY,
    ASK_BACK: ASK_BACK,
    FEEDBACK_TAGS: FEEDBACK_TAGS,
    GLOSSARY: GLOSSARY,
  };

  deepFreeze(CATALOG);
  deepFreeze(LABELS);
  deepFreeze(GLOSSARY);
  deepFreeze(COMPANIES);
  deepFreeze(QUESTIONS);
  deepFreeze(COPY);
  deepFreeze(FEEDBACK_TAGS);
  deepFreeze(VOCAB);
  deepFreeze(GROUPS);
  deepFreeze(PRECISION_V3);
  deepFreeze(SCORE_WEIGHTS);
  deepFreeze(NOTES);
  deepFreeze(GROUP_META);
  deepFreeze(FAMILY_META);
  deepFreeze(PRODUCT_META);
  deepFreeze(TARGET_META);
  deepFreeze(FORMAT_META);
  deepFreeze(REPS);
  deepFreeze(TASTE_POINTS);

  var NotaEngine = {
    VERSION: '4.0.0',
    // data (LABELS, GLOSSARY, QUESTIONS, COPY, FEEDBACK_TAGS: getters of the current language, defined below)
    CATALOG: CATALOG,
    COMPANIES: COMPANIES,
    VOCAB: VOCAB,
    GROUPS: GROUPS,
    QUESTION_SLOTS: QUESTION_SLOTS.slice(),
    PRECISION_WEIGHTS: PRECISION_V3,
    GENERIC_FACTOR: GENERIC_FACTOR,
    TASTE_POINTS: TASTE_POINTS,
    CUSTOM_FACTOR: CUSTOM_FACTOR,
    TASTE_SLOTS: TASTE_SLOTS.slice(),
    // V3 data
    NOTES: NOTES,
    FAMILY_META: FAMILY_META,
    PRODUCT_META: PRODUCT_META,
    TARGET_META: TARGET_META,
    FORMAT_META: FORMAT_META,
    SENSORY: SENSORY.slice(),
    REPS: REPS,
    TRENDS: TRENDS,
    GROUP_META: GROUP_META,
    STATUS_THRESHOLDS: STATUS_THRESHOLDS,
    SCORE_WEIGHTS: SCORE_WEIGHTS,
    DEFAULT_THRESHOLD_EUR: DEFAULT_THRESHOLD,
    REASON_RULES: REASON_RULES.map(function (r) {
      return { id: r.id, field: r.field };
    }).concat([
      { id: 'note', field: 'noteIds' },
      { id: 'accord', field: 'noteIds' },
      { id: 'delta', field: 'sensory' },
      { id: 'anchor', field: 'id' },
    ]),
    // SPEC §5.2 API
    searchCompanies: searchCompanies,
    analyze: analyze,
    createState: createState,
    nextQuestion: nextQuestion,
    answer: answer,
    summary: summary,
    recommend: recommend,
    unitFormats: unitFormats,
    estimateVolume: estimateVolume,
    scorePotential: scorePotential,
    route: route,
    emailBefore: emailBefore,
    buildDossier: buildDossier,
    // V3 API (SPEC_V3 §B)
    contrastInk: contrastInk,
    contrastRatio: contrastRatio,
    note: noteOf,
    pairings: pairings,
    suggest: suggest,
    answerCustom: answerCustom,
    resolveHistory: resolveHistory,
    createStateFromOrder: createStateFromOrder,
    assignRep: assignRep,
    rep: repById,
    assigneeLabel: assigneeLabel,
    taste: function (state) {
      var s = normaliseState(state);
      return tasteInfo(s.slots, s.skipped);
    },
    precisionOf: precisionOf,
    bestPack: bestPack,
    trends: trends,
    detectLang: function (text) {
      return detectLang(text);
    },
    agoLabel: function (date, now) {
      return agoLabel(date, now ? new Date(now) : today());
    },
    dateLabel: function (date, now) {
      return dateLabel(date, now ? new Date(now) : today());
    },
    // additions (never required by the contract, safe to ignore)
    getRef: getRef,
    addRefSource: addRefSource,
    registryLine: registryLine,
    defaultProject: defaultProject,
    slotImpact: function (state, slot) {
      var r = slotImpact(normaliseState(state).slots, slot);
      return {
        slot: slot,
        impact: r.impact,
        candidates: r.pool,
        options: r.options,
        counts: r.counts,
      };
    },
    candidates: function (state) {
      return candidatesFor(normaliseState(state).slots);
    },
    suggestOrder: function (ref, needKg) {
      var r = getRef(ref);
      return r
        ? suggestOrder(needKg, r.packsKg, r.moqKg)
        : suggestOrder(needKg, STANDARD_PACKS, 1);
    },
    isValid: isValid,
    statusOf: statusOf,
    tierOf: tierOf,
    today: today,
    setToday: setToday,
    addBusinessDays: addBusinessDays,
    fr: fr,
    plain: plain,
    // V4 (SPEC_V4 §1, §2)
    setLang: setLang,
    onLang: onLang,
    typo: function (str) {
      return ty(str);
    },
    formatKg: function (n) {
      return nfKg(n);
    },
    formatMoney: function (n) {
      return money(n);
    },
    LANGS: LANGS.slice(),
    translationReport: translationReport,
    translationTable: translationTable,
  };
  Object.defineProperty(NotaEngine, 'LABELS', {
    get: function () {
      return LABELS;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'QUESTIONS', {
    get: function () {
      return QUESTIONS;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'COPY', {
    get: function () {
      return COPY;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'GLOSSARY', {
    get: function () {
      return GLOSSARY;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'FEEDBACK_TAGS', {
    get: function () {
      return FEEDBACK_TAGS;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'lang', {
    get: function () {
      return LANG;
    },
    enumerable: true,
  });
  Object.defineProperty(NotaEngine, 'locale', {
    get: function () {
      return LOCALE;
    },
    enumerable: true,
  });
  if (I18N && typeof I18N.onChange === 'function') {
    // NotaI18n drives the engine language (the engine listener runs first)
    setLang(I18N.region);
    I18N.onChange(function (e) {
      setLang(e.region);
    });
  }

  root.NotaEngine = NotaEngine;
})(typeof window !== 'undefined' ? window : globalThis);
