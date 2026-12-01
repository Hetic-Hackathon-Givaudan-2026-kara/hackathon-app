/* src/i18n.js */
/*!
 * Nota V4 — i18n.js
 * Regions (country · language), string tables per language with fr fallback, plural rules, and Intl formatters.
 * Zero dependency. Works in the browser (window.NotaI18n) and in Node (module.exports). Loaded first by build.mjs.
 * Contract: src/I18N_API.md.
 */
(function (root) {
  'use strict';

  var LANGS = ['fr', 'en', 'de', 'es', 'it'];
  var DEFAULT_REGION = 'fr-FR';
  var STORAGE_KEY = 'nota.region';

  var REGIONS = [
    ['fr-FR', 'FR', 'France', 'fr', 'Français'],
    ['fr-BE', 'BE', 'Belgique', 'fr', 'Français'],
    ['fr-CH', 'CH', 'Suisse', 'fr', 'Français'],
    ['fr-CA', 'CA', 'Canada', 'fr', 'Français'],
    ['en-GB', 'GB', 'United Kingdom', 'en', 'English'],
    ['en-US', 'US', 'United States', 'en', 'English'],
    ['de-DE', 'DE', 'Deutschland', 'de', 'Deutsch'],
    ['de-AT', 'AT', 'Österreich', 'de', 'Deutsch'],
    ['de-CH', 'CH', 'Schweiz', 'de', 'Deutsch'],
    ['es-ES', 'ES', 'España', 'es', 'Español'],
    ['es-MX', 'MX', 'México', 'es', 'Español'],
    ['it-IT', 'IT', 'Italia', 'it', 'Italiano'],
  ].map(function (r) {
    return Object.freeze({
      id: r[0],
      locale: r[0],
      country: r[1],
      countryLabel: r[2],
      lang: r[3],
      langLabel: r[4],
      label: r[2] + ' · ' + r[4],
    });
  });
  var REGION_BY_ID = {};
  REGIONS.forEach(function (r) {
    REGION_BY_ID[r.id] = r;
    REGION_BY_ID[r.id.toLowerCase()] = r;
  });
  var LANG_DEFAULT_REGION = {
    fr: 'fr-FR',
    en: 'en-GB',
    de: 'de-DE',
    es: 'es-ES',
    it: 'it-IT',
  };

  /** Country names in each language (deterministic, independent of the ICU version). */
  var COUNTRY_NAMES = {
    fr: {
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
    en: {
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
    de: {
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
    es: {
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
    it: {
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
  };

  /* ------------------------------------------------------------------ *
   * Typography
   * ------------------------------------------------------------------ */
  var NBSP = '\u00a0',
    NNBSP = '\u202f',
    APOS = '\u2019';

  /** French typography (same rules as NotaEngine.fr): ’, U+202F before : ; ? ! and inside « », thousands; U+00A0 number ↔ unit. */
  function frTypo(s) {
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
  /** Québec: no space before ? ! ; (OQLF), a no-break space before the colon and inside « ». */
  function frCaTypo(s) {
    return frTypo(s)
      .replace(/\u202f([?!;])/g, '$1')
      .replace(/\u202f:/g, NBSP + ':');
  }
  /** Typography of a locale: French rules for fr, typographic apostrophes elsewhere; Swiss digit grouping with ’. */
  function typoFor(s, locale) {
    var lang = String(locale || 'fr').slice(0, 2);
    var out =
      lang === 'fr'
        ? locale === 'fr-CA'
          ? frCaTypo(s)
          : frTypo(s)
        : String(s)
            .replace(/(\w)'(?=\w)/g, '$1' + APOS)
            .replace(/'/g, APOS);
    if (/-CH$/.test(locale || ''))
      out = out.replace(/(\d)'(?=\d)/g, '$1' + APOS);
    return out;
  }

  /* ---- regional spelling: written once in en-GB / de-DE, derived for en-US / de-CH ---- */
  var US_WORDS = {
    flavour: 'flavor',
    flavours: 'flavors',
    flavoured: 'flavored',
    flavouring: 'flavoring',
    flavourings: 'flavorings',
    flavourful: 'flavorful',
    colour: 'color',
    colours: 'colors',
    coloured: 'colored',
    favourite: 'favorite',
    favourites: 'favorites',
    behaviour: 'behavior',
    odour: 'odor',
    savoury: 'savory',
    neighbour: 'neighbor',
    neighbours: 'neighbors',
    honour: 'honor',
    fibre: 'fiber',
    catalogue: 'catalog',
    catalogues: 'catalogs',
    centre: 'center',
    centres: 'centers',
    programme: 'program',
    programmes: 'programs',
    litre: 'liter',
    litres: 'liters',
    hectolitre: 'hectoliter',
    hectolitres: 'hectoliters',
    millilitre: 'milliliter',
    centilitre: 'centiliter',
    analyse: 'analyze',
    analysed: 'analyzed',
    analyses: 'analyzes',
    personalise: 'personalize',
    personalised: 'personalized',
    organise: 'organize',
    organised: 'organized',
    optimise: 'optimize',
    optimised: 'optimized',
    recognise: 'recognize',
    recognised: 'recognized',
    prioritise: 'prioritize',
    prioritised: 'prioritized',
    summarise: 'summarize',
    summarised: 'summarized',
    realise: 'realize',
    minimise: 'minimize',
    maximise: 'maximize',
    stabilise: 'stabilize',
    harmonise: 'harmonize',
    specialise: 'specialize',
    specialised: 'specialized',
    emphasise: 'emphasize',
    standardise: 'standardize',
    standardised: 'standardized',
    finalise: 'finalize',
    finalised: 'finalized',
    labelled: 'labeled',
    labelling: 'labeling',
    cancelled: 'canceled',
    modelled: 'modeled',
    travelled: 'traveled',
    yoghurt: 'yogurt',
    yoghurts: 'yogurts',
    chilli: 'chili',
    chillies: 'chilies',
    grey: 'gray',
    aluminium: 'aluminum',
    practise: 'practice',
    defence: 'defense',
    licence: 'license',
  };
  function sameCase(src, word) {
    return src.charAt(0) === src.charAt(0).toUpperCase()
      ? word.charAt(0).toUpperCase() + word.slice(1)
      : word;
  }
  function usSpelling(s) {
    return String(s).replace(/[A-Za-z]+/g, function (w) {
      var r = US_WORDS[w.toLowerCase()];
      return r ? sameCase(w, r) : w;
    });
  }
  function swissGerman(s) {
    return String(s).replace(/ß/g, 'ss').replace(/ẞ/g, 'SS');
  }
  /** Spelling transform of a locale, applied to table strings (never to the user's words). */
  function spellingFor(locale) {
    if (locale === 'en-US') return usSpelling;
    if (locale === 'de-CH') return swissGerman;
    return null;
  }

  /* ------------------------------------------------------------------ *
   * State, listeners, persistence
   * ------------------------------------------------------------------ */
  var current = REGION_BY_ID[DEFAULT_REGION];
  var listeners = [];
  var warned = {};

  function regionInfo(id) {
    return id
      ? REGION_BY_ID[id] || REGION_BY_ID[String(id).toLowerCase()] || null
      : current;
  }
  function resolveRegion(id) {
    if (!id) return null;
    var r = regionInfo(id);
    if (r) return r;
    var l = String(id).slice(0, 2).toLowerCase();
    return LANG_DEFAULT_REGION[l] ? REGION_BY_ID[LANG_DEFAULT_REGION[l]] : null;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function off() {
      listeners = listeners.filter(function (l) {
        return l !== fn;
      });
    };
  }

  function setRegion(id, opts) {
    var next = resolveRegion(id);
    if (!next) return false;
    if (next === current) return false;
    var prev = current;
    current = next;
    cache = {};
    if (!(opts && opts.persist === false)) {
      try {
        if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, next.id);
      } catch {
        /* private mode */
      }
    }
    try {
      if (root.document && root.document.documentElement)
        root.document.documentElement.lang = next.locale;
    } catch {
      /* no DOM */
    }
    var evt = {
      region: next.id,
      lang: next.lang,
      locale: next.locale,
      country: next.country,
      prevRegion: prev.id,
      prevLang: prev.lang,
      langChanged: prev.lang !== next.lang,
      countryChanged: prev.country !== next.country,
    };
    listeners.slice().forEach(function (fn) {
      try {
        fn(evt);
      } catch (err) {
        if (api.dev && root.console) root.console.error(err);
      }
    });
    return true;
  }

  /* ------------------------------------------------------------------ *
   * String tables
   * ------------------------------------------------------------------ */
  var TABLES = {}; // namespace → { fr: {flat}, en: {flat}, …, 'en-US': {flat} }
  var cache = {}; // locale → key → resolved template (spelling applied)

  function flatten(obj, prefix, out) {
    out = out || {};
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k],
        key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v) && !isPlural(v))
        flatten(v, key, out);
      else out[key] = v;
    });
    return out;
  }
  function isPlural(v) {
    return (
      v &&
      typeof v === 'object' &&
      typeof v.other === 'string' &&
      Object.keys(v).every(function (k) {
        return /^(zero|one|two|few|many|other)$/.test(k);
      })
    );
  }

  /** register(namespace, {fr:{…}, en:{…}, de:{…}, es:{…}, it:{…}, 'en-US'?:{…}}) — merges with what the namespace already holds. */
  function register(ns, tables) {
    if (!ns || !tables) return api;
    var t = (TABLES[ns] = TABLES[ns] || {});
    Object.keys(tables).forEach(function (loc) {
      var flat = flatten(tables[loc], '');
      t[loc] = t[loc] || {};
      Object.keys(flat).forEach(function (k) {
        t[loc][k] = flat[k];
      });
    });
    cache = {};
    return api;
  }

  function lookup(key, locale) {
    var c = (cache[locale] = cache[locale] || {});
    if (Object.prototype.hasOwnProperty.call(c, key)) return c[key];
    var dot = key.indexOf('.');
    var ns = dot === -1 ? key : key.slice(0, dot),
      rest = dot === -1 ? '' : key.slice(dot + 1);
    var t = TABLES[ns],
      lang = locale.slice(0, 2),
      val;
    if (t) {
      if (t[locale] && t[locale][rest] != null) val = t[locale][rest];
      else if (t[lang] && t[lang][rest] != null) val = t[lang][rest];
      else if (t.fr && t.fr[rest] != null) {
        val = t.fr[rest];
        if (lang !== 'fr' && api.dev && !warned[locale + key] && root.console) {
          warned[locale + key] = 1;
          root.console.warn('[NotaI18n] missing ' + lang + ' key: ' + key);
        }
      }
    }
    if (val == null) val = null;
    var sp = spellingFor(locale);
    if (sp && val != null && lang !== 'fr') {
      if (typeof val === 'string') val = sp(val);
      else {
        var o = {};
        Object.keys(val).forEach(function (k) {
          o[k] = sp(val[k]);
        });
        val = o;
      }
    }
    c[key] = val;
    return val;
  }

  function interpolate(s, vars, locale) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, name) {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) return m;
      var v = vars[name];
      return typeof v === 'number' ? num(v, null, locale) : String(v);
    });
  }
  function pluralPick(forms, n, locale) {
    var cat;
    try {
      cat = new Intl.PluralRules(locale).select(Number(n));
    } catch {
      cat = Number(n) === 1 ? 'one' : 'other';
    }
    if (Number(n) === 0 && forms.zero != null) cat = 'zero';
    var s = forms[cat] != null ? forms[cat] : forms.other;
    return s.replace(/#/g, num(Number(n), null, locale));
  }

  function t(key, vars) {
    var locale = current.locale;
    var v = lookup(String(key), locale);
    if (v == null) return String(key);
    var s =
      typeof v === 'string'
        ? v
        : pluralPick(
            v,
            vars && vars.n != null
              ? vars.n
              : vars && vars.count != null
                ? vars.count
                : 0,
            locale,
          );
    return typoFor(interpolate(s, vars, locale), locale);
  }
  function tn(key, n, vars) {
    var o = {};
    Object.keys(vars || {}).forEach(function (k) {
      o[k] = vars[k];
    });
    o.n = n;
    return t(key, o);
  }
  function has(key) {
    return lookup(String(key), current.locale) != null;
  }

  /* ------------------------------------------------------------------ *
   * Formatters
   * ------------------------------------------------------------------ */
  function toDate(d) {
    var x = d instanceof Date ? new Date(d.getTime()) : new Date(d);
    return isNaN(x.getTime()) ? null : x;
  }
  function swiss(s, locale) {
    if (!/-CH$/.test(locale)) return s;
    return s
      .replace(/(\d)'(?=\d)/g, '$1' + APOS)
      .replace(/EUR\u00a0?/, '€' + NBSP);
  }
  function num(n, opts, locale) {
    locale = locale || current.locale;
    var v = Number(n);
    if (!isFinite(v)) return '';
    try {
      return swiss(
        new Intl.NumberFormat(locale, opts || undefined).format(v),
        locale,
      );
    } catch {
      return String(v);
    }
  }
  /** money(1450) → « 1 450 € » / « €1,450 » / « 1.450 € » ; money(48, {unit:'kg'}) → « 48 €/kg ». EUR only, never converted. */
  function money(eur, opts) {
    opts = opts || {};
    var locale = current.locale,
      v = Number(eur);
    if (!isFinite(v)) return '';
    var whole = Math.abs(v - Math.round(v)) < 0.005;
    var digits = opts.decimals != null ? opts.decimals : whole ? 0 : 2;
    var s;
    try {
      s = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EUR',
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(v);
    } catch {
      s = v.toFixed(digits) + ' €';
    }
    s = swiss(s, locale);
    return opts.unit ? s + '/' + opts.unit : s;
  }
  function pct(n, decimals) {
    var d =
      decimals == null
        ? Math.abs(n - Math.round(n)) < 1e-9
          ? 0
          : 1
        : decimals;
    return num(Number(n) / 100, {
      style: 'percent',
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }
  var DATE_PRESETS = {
    short: { day: 'numeric', month: 'short' },
    long: { day: 'numeric', month: 'long', year: 'numeric' },
    full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    time: { hour: 'numeric', minute: '2-digit' },
    dateTime: {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    },
  };
  function date(d, preset) {
    var x = toDate(d);
    if (!x) return '';
    var locale = current.locale;
    var opts =
      typeof preset === 'object' && preset
        ? preset
        : DATE_PRESETS[preset || 'short'] || DATE_PRESETS.short;
    if (
      (!preset || preset === 'short' || preset === 'dateTime') &&
      x.getFullYear() !== new Date().getFullYear()
    ) {
      var o = {};
      Object.keys(opts).forEach(function (k) {
        o[k] = opts[k];
      });
      o.year = 'numeric';
      opts = o;
    }
    try {
      return typoFor(new Intl.DateTimeFormat(locale, opts).format(x), locale);
    } catch {
      return x.toDateString();
    }
  }
  /** « il y a 3 mois » / « 3 months ago » / « vor 3 Monaten » — buckets: today, yesterday, days < 14, weeks < 45 days, months, years. */
  function relative(d, now) {
    var x = toDate(d),
      n = toDate(now || new Date());
    if (!x || !n) return '';
    var a = new Date(x.getTime());
    a.setHours(0, 0, 0, 0);
    var b = new Date(n.getTime());
    b.setHours(0, 0, 0, 0);
    var days = Math.round((b - a) / 86400000),
      sign = days < 0 ? 1 : -1,
      ad = Math.abs(days);
    var locale = current.locale,
      value,
      unit,
      numeric = 'always';
    if (ad <= 1) {
      value = ad * sign;
      unit = 'day';
      numeric = 'auto';
    } else if (ad < 14) {
      value = ad * sign;
      unit = 'day';
    } else if (ad < 45) {
      value = Math.round(ad / 7) * sign;
      unit = 'week';
    } else if (ad < 365) {
      value = Math.max(1, Math.round(ad / 30.44)) * sign;
      unit = 'month';
    } else {
      value = Math.round(ad / 365) * sign;
      unit = 'year';
    }
    try {
      return typoFor(
        new Intl.RelativeTimeFormat(locale, { numeric: numeric }).format(
          value,
          unit,
        ),
        locale,
      );
    } catch {
      return String(value) + ' ' + unit;
    }
  }
  function list(items, type) {
    var arr = (items || []).map(String);
    try {
      return new Intl.ListFormat(current.locale, {
        type: type === 'or' ? 'disjunction' : 'conjunction',
      }).format(arr);
    } catch {
      return arr.join(', ');
    }
  }
  var QUOTES = {
    fr: ['«\u202f', '\u202f»'],
    en: ['\u201c', '\u201d'],
    de: ['\u201e', '\u201c'],
    es: ['«', '»'],
    it: ['«', '»'],
  };
  function quote(text) {
    var q =
      current.locale === 'de-CH'
        ? ['«', '»']
        : current.locale === 'fr-CA'
          ? ['«\u00a0', '\u00a0»']
          : QUOTES[current.lang];
    return q[0] + String(text) + q[1];
  }
  function fold(s) {
    return String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss');
  }

  function countryName(code, lang) {
    var t = COUNTRY_NAMES[lang || current.lang] || COUNTRY_NAMES.fr;
    return t[String(code || '').toUpperCase()] || String(code || '');
  }
  function groups() {
    return LANGS.map(function (l) {
      var regs = REGIONS.filter(function (r) {
        return r.lang === l;
      });
      return { lang: l, langLabel: regs[0].langLabel, regions: regs };
    });
  }
  function search(query) {
    var q = fold(query || '').trim();
    if (!q) return REGIONS.slice();
    return REGIONS.filter(function (r) {
      var names = [r.countryLabel, r.langLabel, r.id].concat(
        LANGS.map(function (l) {
          return COUNTRY_NAMES[l][r.country];
        }),
      );
      return names.some(function (n) {
        return (
          fold(n)
            .split(/[^a-z0-9]+/)
            .some(function (w) {
              return w.indexOf(q) === 0;
            }) || fold(n).indexOf(q) === 0
        );
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Shared terminology (namespace « term ») — the words both UIs and the engine use
   * ------------------------------------------------------------------ */
  register('term', {
    fr: {
      directOrder: 'Commande directe',
      directOrderSub: 'Confirmée sans intervention',
      assistedOrder: 'Commande accompagnée',
      assistedOrderSub: 'Assignée à un commercial',
      expertRequest: "Demande d'expert",
      expertRequestSub: 'Assignée à un expert application',
      directOrders: 'Commandes directes',
      assistedOrders: 'Commandes accompagnées',
      expertRequests: "Demandes d'expert",
      singleFlavour: 'Saveur unique',
      flavourPairing: 'Accord de saveurs',
      tasteModeQuestion: 'Une saveur ou un accord ?',
      flavouring: 'Arôme',
      naturalFlavouring: 'Arôme naturel',
      sample: 'Échantillon',
      samples: 'Échantillons',
      requestSample: 'Demander un échantillon',
      specSheet: 'Fiche',
      listPrice: 'Tarif catalogue',
      exclVat: 'HT',
      powder: 'Poudre à mélanger',
      readyToDrink: 'Prêt à boire',
      packSize: 'Conditionnement',
      minimumOrder: 'Minimum de commande',
      leadTime: 'Délai',
      labelDeclaration: "Mention d'étiquette",
      salesRep: 'Commercial',
      applicationExpert: 'Expert application',
      approve: 'Valider',
      toApprove: 'À valider',
      approved: 'Validée',
      orderAgain: 'Commander à nouveau',
      adjust: 'Ajuster',
      reorderSame: "Recommander à l'identique",
      yourFlavour: 'Votre référence',
      bestMatch: 'Meilleure correspondance',
      option2: 'Option 2',
      other: 'Autre…',
      custom: 'Personnalisé',
      precision: 'Précision',
      ready: 'Prête',
      almostReady: 'Presque prête',
      toClarify: 'À préciser',
      trends: 'Tendances',
      world: 'Monde',
      demoData: 'Sélection de démonstration · données fictives',
      prototype: 'Prototype',
      simulation: 'Simulation',
      platform: "Plateforme de commande d'arômes",
      salesSpace: 'Espace commercial',
      clientView: 'Vue client',
      region: 'Pays et langue',
      searchRegion: 'Rechercher un pays',
    },
    en: {
      directOrder: 'Direct order',
      directOrderSub: 'Confirmed automatically',
      assistedOrder: 'Assisted order',
      assistedOrderSub: 'Assigned to a sales rep',
      expertRequest: 'Expert request',
      expertRequestSub: 'Assigned to an application expert',
      directOrders: 'Direct orders',
      assistedOrders: 'Assisted orders',
      expertRequests: 'Expert requests',
      singleFlavour: 'Single flavour',
      flavourPairing: 'Flavour pairing',
      tasteModeQuestion: 'One flavour or a pairing?',
      flavouring: 'Flavouring',
      naturalFlavouring: 'Natural flavouring',
      sample: 'Sample',
      samples: 'Samples',
      requestSample: 'Request a sample',
      specSheet: 'Spec sheet',
      listPrice: 'List price',
      exclVat: 'excl. VAT',
      powder: 'Dry-mix powder',
      readyToDrink: 'Ready to drink',
      packSize: 'Pack size',
      minimumOrder: 'Minimum order',
      leadTime: 'Lead time',
      labelDeclaration: 'Label declaration',
      salesRep: 'Sales rep',
      applicationExpert: 'Application expert',
      approve: 'Approve',
      toApprove: 'To approve',
      approved: 'Approved',
      orderAgain: 'Order again',
      adjust: 'Adjust',
      reorderSame: 'Reorder as is',
      yourFlavour: 'Your flavour',
      bestMatch: 'Best match',
      option2: 'Option 2',
      other: 'Other…',
      custom: 'Custom',
      precision: 'Precision',
      ready: 'Ready',
      almostReady: 'Almost ready',
      toClarify: 'Needs detail',
      trends: 'Trends',
      world: 'World',
      demoData: 'Demo selection · fictional data',
      prototype: 'Prototype',
      simulation: 'Simulation',
      platform: 'Flavour ordering platform',
      salesSpace: 'Sales workspace',
      clientView: 'Client view',
      region: 'Country and language',
      searchRegion: 'Search for a country',
    },
    de: {
      directOrder: 'Direktbestellung',
      directOrderSub: 'Ohne Rückfrage bestätigt',
      assistedOrder: 'Begleitete Bestellung',
      assistedOrderSub: 'Vom Vertrieb betreut',
      expertRequest: 'Expertenanfrage',
      expertRequestSub: 'Von der Anwendungsberatung betreut',
      directOrders: 'Direktbestellungen',
      assistedOrders: 'Begleitete Bestellungen',
      expertRequests: 'Expertenanfragen',
      singleFlavour: 'Einzelnes Aroma',
      flavourPairing: 'Aromen-Duo',
      tasteModeQuestion: 'Ein Aroma oder ein Duo?',
      flavouring: 'Aroma',
      naturalFlavouring: 'Natürliches Aroma',
      sample: 'Muster',
      samples: 'Muster',
      requestSample: 'Muster anfordern',
      specSheet: 'Datenblatt',
      listPrice: 'Listenpreis',
      exclVat: 'netto',
      powder: 'Pulver zum Anrühren',
      readyToDrink: 'Trinkfertig',
      packSize: 'Gebinde',
      minimumOrder: 'Mindestbestellmenge',
      leadTime: 'Lieferzeit',
      labelDeclaration: 'Kennzeichnung auf dem Etikett',
      salesRep: 'Vertrieb',
      applicationExpert: 'Anwendungsberatung',
      approve: 'Freigeben',
      toApprove: 'Zur Freigabe',
      approved: 'Freigegeben',
      orderAgain: 'Erneut bestellen',
      adjust: 'Anpassen',
      reorderSame: 'Unverändert nachbestellen',
      yourFlavour: 'Ihr Aroma',
      bestMatch: 'Beste Übereinstimmung',
      option2: 'Option 2',
      other: 'Andere…',
      custom: 'Individuell',
      precision: 'Präzision',
      ready: 'Bereit',
      almostReady: 'Fast bereit',
      toClarify: 'Noch offen',
      trends: 'Trends',
      world: 'Welt',
      demoData: 'Demo-Auswahl · fiktive Daten',
      prototype: 'Prototyp',
      simulation: 'Simulation',
      platform: 'Plattform für Aromabestellungen',
      salesSpace: 'Vertriebsbereich',
      clientView: 'Kundenansicht',
      region: 'Land und Sprache',
      searchRegion: 'Land suchen',
    },
    es: {
      directOrder: 'Pedido directo',
      directOrderSub: 'Confirmado sin intervención',
      assistedOrder: 'Pedido acompañado',
      assistedOrderSub: 'Asignado a un comercial',
      expertRequest: 'Consulta a un experto',
      expertRequestSub: 'Asignada a un experto en aplicación',
      directOrders: 'Pedidos directos',
      assistedOrders: 'Pedidos acompañados',
      expertRequests: 'Consultas a expertos',
      singleFlavour: 'Sabor único',
      flavourPairing: 'Combinación de sabores',
      tasteModeQuestion: '¿Un sabor o una combinación?',
      flavouring: 'Aroma',
      naturalFlavouring: 'Aroma natural',
      sample: 'Muestra',
      samples: 'Muestras',
      requestSample: 'Pedir una muestra',
      specSheet: 'Ficha técnica',
      listPrice: 'Precio de catálogo',
      exclVat: 'sin IVA',
      powder: 'Polvo para mezclar',
      readyToDrink: 'Listo para beber',
      packSize: 'Envase',
      minimumOrder: 'Pedido mínimo',
      leadTime: 'Plazo de entrega',
      labelDeclaration: 'Denominación en etiqueta',
      salesRep: 'Comercial',
      applicationExpert: 'Experto en aplicación',
      approve: 'Aprobar',
      toApprove: 'Por aprobar',
      approved: 'Aprobado',
      orderAgain: 'Volver a pedir',
      adjust: 'Ajustar',
      reorderSame: 'Repetir el pedido tal cual',
      yourFlavour: 'Su aroma',
      bestMatch: 'Mejor coincidencia',
      option2: 'Opción 2',
      other: 'Otro…',
      custom: 'Personalizado',
      precision: 'Precisión',
      ready: 'Lista',
      almostReady: 'Casi lista',
      toClarify: 'Por precisar',
      trends: 'Tendencias',
      world: 'Mundo',
      demoData: 'Selección de demostración · datos ficticios',
      prototype: 'Prototipo',
      simulation: 'Simulación',
      platform: 'Plataforma de pedidos de aromas',
      salesSpace: 'Espacio comercial',
      clientView: 'Vista cliente',
      region: 'País e idioma',
      searchRegion: 'Buscar un país',
    },
    it: {
      directOrder: 'Ordine diretto',
      directOrderSub: 'Confermato senza intervento',
      assistedOrder: 'Ordine assistito',
      assistedOrderSub: 'Affidato a un commerciale',
      expertRequest: 'Richiesta all’esperto',
      expertRequestSub: 'Affidata a un esperto applicativo',
      directOrders: 'Ordini diretti',
      assistedOrders: 'Ordini assistiti',
      expertRequests: 'Richieste all’esperto',
      singleFlavour: 'Gusto singolo',
      flavourPairing: 'Abbinamento di gusti',
      tasteModeQuestion: 'Un gusto o un abbinamento?',
      flavouring: 'Aroma',
      naturalFlavouring: 'Aroma naturale',
      sample: 'Campione',
      samples: 'Campioni',
      requestSample: 'Richiedi un campione',
      specSheet: 'Scheda tecnica',
      listPrice: 'Prezzo di catalogo',
      exclVat: 'IVA esclusa',
      powder: 'Polvere da miscelare',
      readyToDrink: 'Pronto da bere',
      packSize: 'Confezione',
      minimumOrder: 'Ordine minimo',
      leadTime: 'Tempi di consegna',
      labelDeclaration: 'Dicitura in etichetta',
      salesRep: 'Commerciale',
      applicationExpert: 'Esperto applicativo',
      approve: 'Approva',
      toApprove: 'Da approvare',
      approved: 'Approvato',
      orderAgain: 'Ordina di nuovo',
      adjust: 'Modifica',
      reorderSame: 'Riordina identico',
      yourFlavour: 'Il Suo aroma',
      bestMatch: 'Miglior corrispondenza',
      option2: 'Opzione 2',
      other: 'Altro…',
      custom: 'Personalizzato',
      precision: 'Precisione',
      ready: 'Pronta',
      almostReady: 'Quasi pronta',
      toClarify: 'Da precisare',
      trends: 'Tendenze',
      world: 'Mondo',
      demoData: 'Selezione dimostrativa · dati fittizi',
      prototype: 'Prototipo',
      simulation: 'Simulazione',
      platform: 'Piattaforma per ordinare aromi',
      salesSpace: 'Area commerciale',
      clientView: 'Vista cliente',
      region: 'Paese e lingua',
      searchRegion: 'Cerca un paese',
    },
  });

  /* ------------------------------------------------------------------ *
   * Initial region: ?region=xx-XX in the URL, then localStorage, else fr-FR
   * ------------------------------------------------------------------ */
  (function init() {
    var id = null;
    try {
      var m =
        root.location &&
        /[?&#]region=([A-Za-z]{2}-[A-Za-z]{2})/.exec(
          String(root.location.search || '') + String(root.location.hash || ''),
        );
      if (m) id = m[1];
    } catch {
      /* no location */
    }
    if (!id) {
      try {
        id = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
      } catch {
        id = null;
      }
    }
    var r = resolveRegion(id);
    if (r) current = r;
    try {
      if (root.document && root.document.documentElement)
        root.document.documentElement.lang = current.locale;
    } catch {
      /* no DOM */
    }
  })();

  var api = {
    VERSION: '4.0.0',
    LANGS: LANGS.slice(),
    REGIONS: REGIONS,
    get region() {
      return current.id;
    },
    get lang() {
      return current.lang;
    },
    get locale() {
      return current.locale;
    },
    get country() {
      return current.country;
    },
    dev: false,
    regionInfo: regionInfo,
    groups: groups,
    search: search,
    countryName: countryName,
    setRegion: setRegion,
    onChange: onChange,
    register: register,
    t: t,
    tn: tn,
    has: has,
    num: function (n, opts) {
      return num(n, opts);
    },
    money: money,
    pct: pct,
    date: date,
    relative: relative,
    list: list,
    quote: quote,
    typo: function (s) {
      return typoFor(s, current.locale);
    },
    fr: function (s) {
      return current.lang === 'fr' ? typoFor(s, current.locale) : String(s);
    },
    /** Helpers shared with the engine (same rules everywhere). */
    typoFor: typoFor,
    spellingFor: spellingFor,
    fold: fold,
  };

  root.NotaI18n = api;
})(typeof window !== 'undefined' ? window : globalThis);
