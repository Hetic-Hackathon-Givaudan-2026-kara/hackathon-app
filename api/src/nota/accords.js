/* src/accords.js */
/* Nota · V6.4 — Senteurs & accords
 *
 * A combination request (« fraise + vanille + menthe ») is not answered by one catalogue product: it is answered by
 * a COMBO of 2–3 specific SCENTS (« Fraise des bois » + « Vanille de Tahiti »), chosen for the context of the request
 * (fresh or indulgent, sugar, protein, universe, natural, the words the client used).
 *
 *  - SENTEURS: specific scents, several per note (fraise des bois, Gariguette, verte, bonbon…). 30 of them are the
 *    catalogue references that already exist (same id, same name, same colour); the others are new references.
 *    A « merge » scent covers several notes at once (Fruits rouges acidulé = framboise + groseille): with it, a
 *    3-note request can be answered with 2 scents when two notes taste alike.
 *  - recommend(input): up to 3 combos, each 2–3 scents with a split, a mood name and its reasons. Deterministic: the
 *    same request always gives the same combos (the database export is produced by this very function).
 *  - Combo ids are self-describing: ACC-FR112x60-VA313x40 = SYN-FR-112 at 60 % + SYN-VA-313 at 40 %. The engine
 *    resolves them (and the new scent ids) through E.addRefSource, so samples, orders and the sales view use them as
 *    ordinary references.
 *  - At most 3 scents per accord.
 */
(function (root) {
  'use strict';
  var E = root.NotaEngine;
  if (!E) return;

  var LANGS = ['fr', 'en', 'de', 'es', 'it'];
  function li() {
    var i = LANGS.indexOf(String(E.lang || 'fr'));
    return i < 0 ? 1 : i;
  }
  function pickL(v) {
    return Array.isArray(v) ? v[li()] || v[1] || v[0] : v;
  }
  function fill(s, vars) {
    return String(s).replace(/\{(\w+)\}/g, function (m, k) {
      return vars && vars[k] != null ? vars[k] : m;
    });
  }
  function fold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'-]/g, ' ')
      .replace(/\s+/g, ' ');
  }

  /* ───────── words (5 languages) ───────── */
  var W = {
    family: [
      'Accord de senteurs',
      'Scent accord',
      'Duftakkord',
      'Acorde de aromas',
      'Accordo di aromi',
    ],
    name: [
      'Accord {mood}',
      '{mood} accord',
      'Akkord {mood}',
      'Acorde {mood}',
      'Accordo {mood}',
    ],
    desc: [
      'Accord de {n} senteurs : {list}.',
      'Accord of {n} scents: {list}.',
      'Akkord aus {n} Düften: {list}.',
      'Acorde de {n} aromas: {list}.',
      'Accordo di {n} aromi: {list}.',
    ],
    mentionN: [
      'Arômes naturels',
      'Natural flavourings',
      'Natürliche Aromen',
      'Aromas naturales',
      'Aromi naturali',
    ],
    mention: ['Arômes', 'Flavourings', 'Aromen', 'Aromas', 'Aromi'],
    source: [
      'Accord {id}, composé à partir des fiches {list}',
      'Accord {id}, built from data sheets {list}',
      'Akkord {id}, aus den Datenblättern {list}',
      'Acorde {id}, a partir de las fichas {list}',
      'Accordo {id}, dalle schede {list}',
    ],
    senteurSrc: [
      'Fiche senteur {id}',
      'Scent data sheet {id}',
      'Duft-Datenblatt {id}',
      'Ficha de aroma {id}',
      'Scheda aroma {id}',
    ],
    senteurDesc: [
      'Senteur {name} : {tags}.',
      'Scent {name}: {tags}.',
      'Duft {name}: {tags}.',
      'Aroma {name}: {tags}.',
      'Aroma {name}: {tags}.',
    ],
    'r.lead': [
      '{name} porte l’accord ({pct})',
      '{name} leads the accord ({pct})',
      '{name} trägt den Akkord ({pct})',
      '{name} lidera el acorde ({pct})',
      '{name} guida l’accordo ({pct})',
    ],
    'r.merge': [
      '{name} réunit {notes} en une seule senteur : l’accord tient en {n} senteurs',
      '{name} brings {notes} together in one scent: the accord needs only {n} scents',
      '{name} vereint {notes} in einem Duft: der Akkord kommt mit {n} Düften aus',
      '{name} reúne {notes} en un solo aroma: el acorde se hace con {n} aromas',
      '{name} unisce {notes} in un solo aroma: l’accordo si fa con {n} aromi',
    ],
    'r.kw': [
      '{name}, comme vous l’avez précisé',
      '{name}, as you specified',
      '{name}, wie von Ihnen angegeben',
      '{name}, como lo precisó',
      '{name}, come ha indicato',
    ],
    'r.sugar': [
      'Peu sucré : chaque senteur reste à 2/5 ou moins en sucre',
      'Low in sugar: every scent stays at 2/5 or less for sweetness',
      'Wenig süß: jeder Duft bleibt bei höchstens 2/5 Süße',
      'Poco dulce: cada aroma se queda en 2/5 o menos de dulzor',
      'Poco dolce: ogni aroma resta a 2/5 o meno di dolcezza',
    ],
    'r.sugarFree': [
      'Toutes les senteurs fonctionnent sans sucre ajouté',
      'Every scent works without added sugar',
      'Alle Düfte funktionieren ohne Zuckerzusatz',
      'Todos los aromas funcionan sin azúcar añadido',
      'Tutti gli aromi funzionano senza zuccheri aggiunti',
    ],
    'r.protein': [
      '{name} masque les notes de protéine',
      '{name} masks protein off-notes',
      '{name} überdeckt Proteinnoten',
      '{name} enmascara las notas de proteína',
      '{name} maschera le note di proteina',
    ],
    'r.natural': [
      'Uniquement des arômes naturels',
      'Natural flavourings only',
      'Ausschließlich natürliche Aromen',
      'Solo aromas naturales',
      'Solo aromi naturali',
    ],
    'r.fresh': [
      'Fraîcheur {v}/5 : la direction demandée',
      'Freshness {v}/5: the direction you asked for',
      'Frische {v}/5: die gewünschte Richtung',
      'Frescor {v}/5: la dirección pedida',
      'Freschezza {v}/5: la direzione richiesta',
    ],
    'r.gourmand': [
      'Gourmandise {v}/5 : la direction demandée',
      'Indulgence {v}/5: the direction you asked for',
      'Genuss {v}/5: die gewünschte Richtung',
      'Golosidad {v}/5: la dirección pedida',
      'Golosità {v}/5: la direzione richiesta',
    ],
    'r.acid': [
      'Acidité {v}/5, vive comme demandé',
      'Tanginess {v}/5, lively as asked',
      'Säure {v}/5, lebendig wie gewünscht',
      'Acidez {v}/5, viva como se pidió',
      'Acidità {v}/5, vivace come richiesto',
    ],
    'r.intense': [
      'Intensité {v}/5 : un goût affirmé',
      'Intensity {v}/5: a bold taste',
      'Intensität {v}/5: ein kräftiger Geschmack',
      'Intensidad {v}/5: un sabor marcado',
      'Intensità {v}/5: un gusto deciso',
    ],
    'r.light': [
      'Intensité {v}/5 : un goût délicat',
      'Intensity {v}/5: a delicate taste',
      'Intensität {v}/5: ein feiner Geschmack',
      'Intensidad {v}/5: un sabor delicado',
      'Intensità {v}/5: un gusto delicato',
    ],
    'r.uni': [
      'Pensé pour {label}',
      'Designed for {label}',
      'Gedacht für {label}',
      'Pensado para {label}',
      'Pensato per {label}',
    ],
    'r.balance': [
      'Profil équilibré : aucune senteur n’écrase les autres',
      'Balanced profile: no scent overpowers the others',
      'Ausgewogenes Profil: kein Duft überdeckt die anderen',
      'Perfil equilibrado: ningún aroma tapa a los demás',
      'Profilo equilibrato: nessun aroma copre gli altri',
    ],
    'r.swap': [
      '{name} au lieu de {other}',
      '{name} instead of {other}',
      '{name} statt {other}',
      '{name} en lugar de {other}',
      '{name} invece di {other}',
    ],
    'r.alt': [
      '{name} au lieu de {other} : {dir}',
      '{name} instead of {other}: {dir}',
      '{name} statt {other}: {dir}',
      '{name} en lugar de {other}: {dir}',
      '{name} invece di {other}: {dir}',
    ],
    'tag.best': [
      'Accord recommandé',
      'Recommended accord',
      'Empfohlener Akkord',
      'Acorde recomendado',
      'Accordo consigliato',
    ],
    'tag.fresher': [
      'Plus frais',
      'Fresher',
      'Frischer',
      'Más fresco',
      'Più fresco',
    ],
    'tag.richer': [
      'Plus gourmand',
      'More indulgent',
      'Genussvoller',
      'Más goloso',
      'Più goloso',
    ],
    'tag.bolder': [
      'Plus intense',
      'Bolder',
      'Intensiver',
      'Más intenso',
      'Più intenso',
    ],
    'tag.lighter': [
      'Plus léger',
      'Lighter',
      'Leichter',
      'Más ligero',
      'Più leggero',
    ],
    'tag.tangier': [
      'Plus acidulé',
      'Tangier',
      'Spritziger',
      'Más ácido',
      'Più acidulo',
    ],
    'tag.lessSweet': [
      'Moins sucré',
      'Less sweet',
      'Weniger süß',
      'Menos dulce',
      'Meno dolce',
    ],
    'tag.sweeter': ['Plus doux', 'Sweeter', 'Süßer', 'Más dulce', 'Più dolce'],
    'tag.fruitier': [
      'Plus fruité',
      'Fruitier',
      'Fruchtiger',
      'Más afrutado',
      'Più fruttato',
    ],
    'tag.simpler': [
      'En {n} senteurs',
      'In {n} scents',
      'In {n} Düften',
      'En {n} aromas',
      'In {n} aromi',
    ],
    'tag.variant': ['Variante', 'Variant', 'Variante', 'Variante', 'Variante'],
    count: [
      '{n} senteurs',
      '{n} scents',
      '{n} Düfte',
      '{n} aromas',
      '{n} aromi',
    ],
    countAcc: [
      '{n} accords de senteurs',
      '{n} scent accords',
      '{n} Duftakkorde',
      '{n} acordes de aromas',
      '{n} accordi di aromi',
    ],
    why: [
      'Pourquoi cet accord',
      'Why this accord',
      'Warum dieser Akkord',
      'Por qué este acorde',
      'Perché questo accordo',
    ],
    maxPair: [
      'Deux arômes complémentaires maximum avec {base} : votre accord est complet',
      'Two complementary flavours at most with {base}: your pairing is complete',
      'Höchstens zwei ergänzende Aromen zu {base}: Ihre Kombination ist vollständig',
      'Dos sabores complementarios como máximo con {base}: su combinación está completa',
      'Al massimo due gusti complementari con {base}: il Suo abbinamento è completo',
    ],
    max: [
      '3 senteurs maximum par accord',
      '3 scents maximum per accord',
      'Höchstens 3 Düfte pro Akkord',
      '3 aromas como máximo por acorde',
      'Al massimo 3 aromi per accordo',
    ],
    kept: [
      'Accord limité à 3 senteurs : {list}',
      'Accord limited to 3 scents: {list}',
      'Akkord auf 3 Düfte begrenzt: {list}',
      'Acorde limitado a 3 aromas: {list}',
      'Accordo limitato a 3 aromi: {list}',
    ],
    'u.boissons': [
      'les boissons',
      'beverages',
      'Getränke',
      'las bebidas',
      'le bevande',
    ],
    'u.laitier': [
      'les produits laitiers et desserts',
      'dairy and desserts',
      'Milchprodukte und Desserts',
      'los lácteos y postres',
      'latticini e dessert',
    ],
    'u.nutrition': [
      'la nutrition sportive',
      'sports nutrition',
      'Sporternährung',
      'la nutrición deportiva',
      'la nutrizione sportiva',
    ],
    'u.confiserie': [
      'la confiserie et la biscuiterie',
      'confectionery and bakery',
      'Süßwaren und Gebäck',
      'la confitería y galletería',
      'dolciumi e prodotti da forno',
    ],
    'u.sale': ['le salé', 'savoury', 'Herzhaftes', 'lo salado', 'il salato'],
  };
  function t(key, vars) {
    return fill(pickL(W[key] || [key]), vars);
  }

  /* feelings a scent gives — shown as text chips, never as icons */
  var TAGS = {
    frais: ['Frais', 'Fresh', 'Frisch', 'Fresco', 'Fresco'],
    gourmand: ['Gourmand', 'Indulgent', 'Genussvoll', 'Goloso', 'Goloso'],
    acidule: ['Acidulé', 'Tangy', 'Spritzig', 'Ácido', 'Acidulo'],
    doux: ['Doux', 'Mellow', 'Mild', 'Suave', 'Morbido'],
    intense: ['Intense', 'Bold', 'Intensiv', 'Intenso', 'Intenso'],
    leger: ['Léger', 'Light', 'Leicht', 'Ligero', 'Leggero'],
    vert: ['Vert', 'Green', 'Grün', 'Verde', 'Verde'],
    floral: ['Floral', 'Floral', 'Blumig', 'Floral', 'Floreale'],
    cremeux: ['Crémeux', 'Creamy', 'Cremig', 'Cremoso', 'Cremoso'],
    tonique: ['Tonique', 'Zesty', 'Belebend', 'Tónico', 'Tonico'],
    epice: ['Épicé', 'Spiced', 'Würzig', 'Especiado', 'Speziato'],
    exotique: ['Exotique', 'Exotic', 'Exotisch', 'Exótico', 'Esotico'],
    juteux: ['Juteux', 'Juicy', 'Saftig', 'Jugoso', 'Succoso'],
    confit: ['Confit', 'Candied', 'Kandiert', 'Confitado', 'Candito'],
    torrefie: ['Torréfié', 'Roasted', 'Geröstet', 'Tostado', 'Tostato'],
    givre: ['Givré', 'Icy', 'Eisig', 'Helado', 'Ghiacciato'],
  };
  function tagLabel(k) {
    return pickL(TAGS[k] || [k]);
  }
  /* the mood of an accord gives its name: « Accord Rosée » */
  var MOODS = {
    rosee: ['Rosée', 'Dew', 'Tau', 'Rocío', 'Rugiada'],
    velours: ['Velours', 'Velvet', 'Samt', 'Terciopelo', 'Velluto'],
    eclat: ['Éclat', 'Spark', 'Funke', 'Destello', 'Scintilla'],
    nocturne: ['Nocturne', 'Nocturne', 'Nocturne', 'Nocturno', 'Notturno'],
    voile: ['Voile', 'Veil', 'Schleier', 'Velo', 'Velo'],
    verger: ['Verger', 'Orchard', 'Obstgarten', 'Huerto', 'Frutteto'],
    nuage: ['Nuage', 'Cloud', 'Wolke', 'Nube', 'Nuvola'],
    jardin: ['Jardin', 'Garden', 'Garten', 'Jardín', 'Giardino'],
    ambre: ['Ambre', 'Amber', 'Bernstein', 'Ámbar', 'Ambra'],
    soleil: ['Soleil', 'Sun', 'Sonne', 'Sol', 'Sole'],
    equilibre: ['Équilibre', 'Balance', 'Balance', 'Equilibrio', 'Equilibrio'],
  };

  /* V6.6 — each accord carries an invented name, the way a flavour house names a creation. The name follows the accord's
     mood and is drawn from its id (so it never changes); the three proposals of one request always carry three names. */
  var NAMES = {
    rosee: [
      'Rosée de Mai',
      'Aube Verte',
      'Source Vive',
      'Brise Claire',
      'Perle de Rosée',
      'Onde Fraîche',
      'Matin Clair',
      'Souffle d’Avril',
      'Givre Tendre',
      'Eau de Jardin',
      'Rive Claire',
      'Aube Marine',
    ],
    velours: [
      'Velours d’Ambre',
      'Caresse Lactée',
      'Soie Gourmande',
      'Cœur Fondant',
      'Tendre Velours',
      'Crème de Minuit',
      'Douceur d’Atelier',
      'Satin Doré',
      'Velours Pâtissier',
      'Lait d’Or',
      'Délice Soyeux',
      'Praliné Rêvé',
    ],
    eclat: [
      'Éclat Vif',
      'Zeste d’Aube',
      'Étincelle Pourpre',
      'Pétillance',
      'Vif-Argent',
      'Trait de Lumière',
      'Éclat Solaire',
      'Prisme',
      'Fulgurance',
      'Étoile Acidulée',
      'Vive Clarté',
      'Éclat Rubis',
    ],
    nocturne: [
      'Nuit Profonde',
      'Encre de Nuit',
      'Minuit Noir',
      'Éclipse',
      'Ombre Torréfiée',
      'Noir Absolu',
      'Velours Noir',
      'Feu Sombre',
      'Ébène',
      'Abysse',
      'Heure Bleue',
      'Grand Cru Noir',
    ],
    voile: [
      'Voile Blanc',
      'Plume d’Été',
      'Brume Légère',
      'Nuée',
      'Soie Blanche',
      'Murmure',
      'Ciel Pâle',
      'Écume',
      'Souffle Léger',
      'Pétale de Soie',
      'Aquarelle',
      'Lin Blanc',
    ],
    verger: [
      'Verger d’Été',
      'Cueillette',
      'Récolte Dorée',
      'Fruit Défendu',
      'Pulpe Vive',
      'Verger Secret',
      'Panier d’Été',
      'Fruit d’Or',
      'Grand Verger',
      'Jardin Fruité',
      'Pomone',
      'Cueillette Rare',
    ],
    nuage: [
      'Nuage Sucré',
      'Douce Heure',
      'Coton Rose',
      'Rêve Sucré',
      'Tendresse',
      'Bonbon d’Antan',
      'Mousse Légère',
      'Sucre d’Aube',
      'Guimauve Blanche',
      'Douceur Céleste',
      'Pastel',
      'Doux Songe',
    ],
    jardin: [
      'Jardin Secret',
      'Roseraie',
      'Fleur de Pluie',
      'Bouquet d’Aube',
      'Jardin Suspendu',
      'Herbier',
      'Floraison',
      'Pétale Rare',
      'Jardin d’Hiver',
      'Fleur Blanche',
      'Parterre',
      'Jardin de Thé',
    ],
    ambre: [
      'Ambre Chaud',
      'Route des Épices',
      'Braise Douce',
      'Or Épicé',
      'Ambre Noir',
      'Comptoir d’Orient',
      'Épice d’Or',
      'Ambre Sacré',
      'Caravane',
      'Feu Doux',
      'Cuivre Ardent',
      'Terre d’Épices',
    ],
    soleil: [
      'Soleil Levant',
      'Île Dorée',
      'Lagon',
      'Alizé',
      'Horizon Doré',
      'Été Indien',
      'Paradis Vert',
      'Tropique',
      'Soleil d’Or',
      'Mangrove',
      'Cap Soleil',
      'Atoll',
    ],
    equilibre: [
      'Signature',
      'Juste Note',
      'Équinoxe',
      'Point d’Or',
      'Ligne Claire',
      'Grand Accord',
      'Contrepoint',
      'Harmonie',
      'Diapason',
      'Clé de Voûte',
      'Accord Parfait',
      'Haute Couture',
    ],
  };
  function hash(str) {
    var x = 2166136261;
    for (var i = 0; i < str.length; i++) {
      x ^= str.charCodeAt(i);
      x = Math.imul(x, 16777619) >>> 0;
    }
    return x;
  }
  function nameOf(id, mood) {
    var bank = NAMES[mood] || NAMES.equilibre;
    return bank[hash(String(id)) % bank.length];
  }

  /* ───────── data ───────── */
  var DIMS = [
    'sucre',
    'fruite',
    'intensite',
    'acidite',
    'fraicheur',
    'gourmand',
  ];
  var FAMILY_PRICE = {
    'fruits-rouges': 46,
    agrumes: 40,
    vanille: 58,
    chocolat: 44,
    'fruits-tropicaux': 44,
    'fruits-du-verger': 40,
    'cafe-caramel': 42,
    'menthe-plantes': 38,
  };
  /* S(): a new scent reference. s = sucre, fruité, intensité, acidité, fraîcheur, gourmand (0–5).
     uni: b boissons · l laitier & desserts · n nutrition · c confiserie & biscuiterie · s salé.
     flags: N naturel · P masque la protéine · 0 tient sans sucre ajouté · R origine / premium. */
  function S(id, note, names, color, s, tags, uni, flags, kw, covers) {
    return {
      id: id,
      note: note,
      names: names.split('|'),
      color: color,
      s: s,
      tags: tags,
      uni: uni,
      flags: flags,
      kw: kw || '',
      covers: covers || null,
    };
  }
  /* X(): an existing catalogue reference used as a scent (its name, colour, profile and price come from the catalogue) */
  function X(id, uni, tags, kw, covers) {
    return {
      id: id,
      ref: true,
      uni: uni,
      tags: tags,
      kw: kw || '',
      covers: covers || null,
    };
  }

  var ROWS = [
    /* ── Fruits rouges ── */
    X('SYN-FR-112', 'blnc', 'gourmand doux', 'des bois'),
    S(
      'SYN-FR-151',
      'fraise',
      'Fraise Gariguette|Gariguette strawberry|Gariguette-Erdbeere|Fresa Gariguette|Fragola Gariguette',
      '#E3415B',
      '353332',
      'juteux frais',
      'blc',
      'NR',
      'gariguette',
    ),
    S(
      'SYN-FR-152',
      'fraise',
      'Fraise verte|Green strawberry|Grüne Erdbeere|Fresa verde|Fragola verde',
      '#E06A6E',
      '142440',
      'vert frais',
      'bnl',
      'N0',
      'fraise verte|fraises vertes',
    ),
    X('SYN-FR-103', 'lc', 'gourmand confit', 'bonbon|guimauve'),
    X('SYN-FR-111', 'bn', 'frais juteux', 'framboise fraiche'),
    S(
      'SYN-FR-153',
      'framboise',
      'Framboise confite|Candied raspberry|Kandierte Himbeere|Frambuesa confitada|Lampone candito',
      '#B4305F',
      '443214',
      'gourmand confit',
      'lcn',
      'NP',
      'framboise confite',
    ),
    S(
      'SYN-FR-154',
      'cassis',
      'Cassis de Bourgogne|Burgundy blackcurrant|Burgunder Cassis|Grosella negra de Borgoña|Ribes nero di Borgogna',
      '#5A2149',
      '245421',
      'intense acidule',
      'bcl',
      'NR',
      'bourgogne',
    ),
    X('SYN-FR-113', 'bc', 'intense acidule', 'griotte'),
    S(
      'SYN-FR-155',
      'cerise',
      'Cerise noire|Black cherry|Schwarzkirsche|Cereza negra|Ciliegia nera',
      '#5E0A24',
      '444114',
      'gourmand intense',
      'lcn',
      'NP',
      'cerise noire',
    ),
    S(
      'SYN-FR-156',
      'groseille',
      'Groseille perlée|Pearled redcurrant|Perlende Johannisbeere|Grosella perlada|Ribes perlato',
      '#EC5C64',
      '143540',
      'acidule frais',
      'b',
      'N0',
    ),
    S(
      'SYN-FR-157',
      'mure',
      'Mûre sauvage|Wild blackberry|Wilde Brombeere|Mora silvestre|Mora selvatica',
      '#3A2342',
      '244322',
      'intense juteux',
      'bl',
      'N',
      'mure sauvage',
    ),
    S(
      'SYN-FR-158',
      'myrtille',
      'Myrtille des bois|Wild blueberry|Waldheidelbeere|Arándano silvestre|Mirtillo selvatico',
      '#3E4A8C',
      '343223',
      'doux gourmand',
      'lnb',
      'NP',
    ),
    S(
      'SYN-FR-159',
      'rhubarbe',
      'Rhubarbe acidulée|Tangy rhubarb|Spritziger Rhabarber|Ruibarbo ácido|Rabarbaro acidulo',
      '#E58A99',
      '133540',
      'acidule vert',
      'bl',
      'N0',
    ),
    X('SYN-FR-101', 'lnc', 'gourmand doux', '', [
      'fruits-rouges-melange',
      'fraise',
      'framboise',
      'cassis',
    ]),
    X('SYN-FR-102', 'bn', 'acidule frais', '', [
      'fruits-rouges-melange',
      'framboise',
      'groseille',
    ]),
    X('SYN-FR-105', 'bl', 'leger frais', '', [
      'fruits-rouges-melange',
      'fraise',
      'framboise',
      'groseille',
    ]),
    /* ── Agrumes ── */
    X('SYN-AG-211', 'bnl', 'frais acidule', 'sicile'),
    S(
      'SYN-AG-251',
      'citron',
      'Citron confit|Candied lemon|Kandierte Zitrone|Limón confitado|Limone candito',
      '#F2CF4A',
      '333323',
      'confit gourmand',
      'lc',
      'N',
      'citron confit',
    ),
    X('SYN-AG-201', 'bn', 'tonique frais', 'zeste', ['citron', 'citron-vert']),
    S(
      'SYN-AG-252',
      'citron-vert',
      'Citron vert de Tahiti|Tahiti lime|Tahiti-Limette|Lima de Tahití|Lime di Tahiti',
      '#6FAA3C',
      '134550',
      'frais tonique',
      'bn',
      'N0',
    ),
    X('SYN-AG-202', 'nlb', 'doux juteux', 'orange douce'),
    X('SYN-AG-213', 'b', 'gourmand juteux', 'soda'),
    S(
      'SYN-AG-253',
      'orange',
      'Orange amère|Bitter orange|Bitterorange|Naranja amarga|Arancia amara',
      '#D9661F',
      '134321',
      'intense tonique',
      'bc',
      'NR',
      'amere|bigarade',
    ),
    S(
      'SYN-AG-254',
      'pamplemousse',
      'Pamplemousse rose|Pink grapefruit|Rosa Grapefruit|Pomelo rosado|Pompelmo rosa',
      '#EF8573',
      '243440',
      'frais acidule',
      'bn',
      'N0',
    ),
    S(
      'SYN-AG-255',
      'yuzu',
      'Yuzu de Kōchi|Kōchi yuzu|Kōchi-Yuzu|Yuzu de Kōchi|Yuzu di Kōchi',
      '#CDBD35',
      '144450',
      'frais tonique',
      'b',
      'N0R',
      'kochi',
    ),
    X('SYN-AG-212', 'b', 'frais floral', '', ['yuzu', 'orange']),
    S(
      'SYN-AG-256',
      'orange-sanguine',
      'Orange sanguine de Sicile|Sicilian blood orange|Sizilianische Blutorange|Naranja sanguina de Sicilia|Arancia rossa di Sicilia',
      '#B3332D',
      '344332',
      'juteux intense',
      'bl',
      'NR',
    ),
    S(
      'SYN-AG-257',
      'bergamote',
      'Bergamote de Calabre|Calabrian bergamot|Kalabrische Bergamotte|Bergamota de Calabria|Bergamotto di Calabria',
      '#BFC867',
      '133340',
      'floral frais',
      'b',
      'N0R',
    ),
    /* ── Vanille ── */
    X('SYN-VA-301', 'lnc', 'cremeux gourmand', 'bourbon'),
    X('SYN-VA-305', 'lnc', 'intense gourmand', 'madagascar'),
    X('SYN-VA-311', 'lnc', 'cremeux doux', 'vanille creme'),
    X('SYN-VA-313', 'bl', 'floral leger', 'tahiti|florale'),
    X('SYN-VA-304', 'nbl', 'leger doux', 'vanille legere'),
    X('SYN-VA-302', 'lc', 'doux gourmand', 'vanille douce'),
    X('SYN-VA-303', 'lc', 'intense torrefie', 'gousse'),
    /* ── Chocolat, cacao ── */
    X('SYN-CH-401', 'nlc', 'intense torrefie', 'chocolat noir', [
      'chocolat',
      'cacao',
    ]),
    X('SYN-CH-402', 'lnc', 'gourmand cremeux', 'au lait'),
    S(
      'SYN-CH-451',
      'chocolat',
      'Chocolat blanc|White chocolate|Weiße Schokolade|Chocolate blanco|Cioccolato bianco',
      '#EFE3CF',
      '502005',
      'cremeux gourmand',
      'lcn',
      'P',
      'chocolat blanc',
    ),
    S(
      'SYN-CH-452',
      'chocolat',
      'Chocolat protéiné|Protein chocolate|Protein-Schokolade|Chocolate proteico|Cioccolato proteico',
      '#6E4330',
      '204104',
      'gourmand intense',
      'n',
      'P0',
      'proteine|whey',
    ),
    X('SYN-CH-411', 'nlb', 'intense torrefie', 'cacao pur'),
    S(
      'SYN-CH-453',
      'cacao',
      'Cacao cru|Raw cacao|Rohkakao|Cacao crudo|Cacao crudo',
      '#4A2E22',
      '015202',
      'intense torrefie',
      'nb',
      'N0R',
      'cacao cru',
    ),
    X('SYN-CH-403', 'lnc', 'gourmand torrefie', 'praline', [
      'chocolat',
      'noisette',
    ]),
    /* ── Noisette, café, caramel ── */
    S(
      'SYN-CC-751',
      'noisette',
      'Noisette grillée|Roasted hazelnut|Geröstete Haselnuss|Avellana tostada|Nocciola tostata',
      '#A47448',
      '203004',
      'torrefie gourmand',
      'lcn',
      'NP',
      'grillee',
    ),
    X('SYN-CC-701', 'nlb', 'torrefie intense', 'arabica|espresso'),
    X('SYN-CC-713', 'b', 'frais torrefie', 'cold brew|froid'),
    X('SYN-CC-702', 'lc', 'gourmand confit', 'beurre sale'),
    X('SYN-CC-703', 'lcb', 'doux gourmand', 'caramel dore'),
    S(
      'SYN-CC-752',
      'caramel',
      'Caramel léger|Light caramel|Leichtes Karamell|Caramelo ligero|Caramello leggero',
      '#D7A35A',
      '202013',
      'leger doux',
      'nb',
      'P0',
      'caramel leger',
    ),
    /* ── Exotiques ── */
    S(
      'SYN-TR-551',
      'mangue',
      'Mangue Alphonso|Alphonso mango|Alphonso-Mango|Mango Alphonso|Mango Alphonso',
      '#F6A03A',
      '454123',
      'juteux exotique',
      'bln',
      'NPR',
      'alphonso',
    ),
    S(
      'SYN-TR-552',
      'mangue',
      'Mangue verte|Green mango|Grüne Mango|Mango verde|Mango verde',
      '#C9C04A',
      '143440',
      'vert acidule',
      'bs',
      'N0',
      'mangue verte',
    ),
    X('SYN-TR-511', 'lb', 'gourmand juteux', 'mangue mure'),
    X('SYN-TR-503', 'bn', 'acidule exotique', ''),
    S(
      'SYN-TR-553',
      'passion',
      'Passion confite|Candied passion fruit|Kandierte Passionsfrucht|Maracuyá confitado|Frutto della passione candito',
      '#EFA23F',
      '443214',
      'gourmand exotique',
      'lc',
      'N',
      'passion confite',
    ),
    S(
      'SYN-TR-554',
      'ananas',
      'Ananas Victoria|Victoria pineapple|Victoria-Ananas|Piña Victoria|Ananas Victoria',
      '#F5CF55',
      '353340',
      'juteux frais',
      'bl',
      'N',
      'victoria',
    ),
    S(
      'SYN-TR-555',
      'ananas',
      'Ananas rôti|Roasted pineapple|Geröstete Ananas|Piña asada|Ananas arrostito',
      '#E0A43E',
      '443114',
      'gourmand confit',
      'lc',
      'N',
      'roti',
    ),
    S(
      'SYN-TR-556',
      'coco',
      'Noix de coco lactée|Creamy coconut|Cremige Kokosnuss|Coco cremoso|Cocco cremoso',
      '#EFE7D6',
      '322014',
      'cremeux doux',
      'lnb',
      'NP',
      'lait de coco|lactee',
    ),
    S(
      'SYN-TR-557',
      'coco',
      'Eau de coco|Coconut water|Kokoswasser|Agua de coco|Acqua di cocco',
      '#DDE8D7',
      '121140',
      'frais leger',
      'bn',
      'N0',
      'eau de coco',
    ),
    S(
      'SYN-TR-558',
      'litchi',
      'Litchi rose|Rose lychee|Rosen-Litschi|Lichi rosa|Litchi rosa',
      '#F2C4CF',
      '342231',
      'floral exotique',
      'bl',
      'N',
    ),
    S(
      'SYN-TR-559',
      'tamarin',
      'Tamarin acidulé|Tangy tamarind|Spritzige Tamarinde|Tamarindo ácido|Tamarindo acidulo',
      '#7C4B2F',
      '234421',
      'epice acidule',
      'bs',
      'N',
    ),
    /* ── Verger ── */
    X('SYN-VE-611', 'bl', 'juteux leger', 'peche blanche', [
      'peche',
      'abricot',
    ]),
    S(
      'SYN-VE-651',
      'peche',
      'Pêche de vigne|Vineyard peach|Weinbergpfirsich|Melocotón de viña|Pesca di vigna',
      '#E7957F',
      '443213',
      'gourmand juteux',
      'lnb',
      'NP',
      'vigne',
    ),
    S(
      'SYN-VE-652',
      'abricot',
      'Abricot du Roussillon|Roussillon apricot|Roussillon-Aprikose|Albaricoque del Rosellón|Albicocca del Roussillon',
      '#EE9852',
      '343322',
      'juteux doux',
      'lcb',
      'NR',
    ),
    X('SYN-VE-613', 'b', 'tonique juteux', 'petillante'),
    X('SYN-VE-601', 'bn', 'vert acidule', 'pomme verte|granny', [
      'pomme',
      'citron-vert',
    ]),
    S(
      'SYN-VE-653',
      'pomme',
      'Pomme cuite|Baked apple|Bratapfel|Manzana asada|Mela cotta',
      '#C99A52',
      '432014',
      'gourmand epice',
      'lc',
      'N',
      'pomme cuite|tatin',
    ),
    S(
      'SYN-VE-654',
      'poire',
      'Poire Williams|Williams pear|Williams-Birne|Pera Williams|Pera Williams',
      '#D3C86F',
      '343232',
      'juteux doux',
      'blc',
      'NR',
      'williams',
    ),
    /* ── Herbes, fleurs, épices ── */
    X('SYN-MP-801', 'bn', 'frais tonique', 'menthe fraiche'),
    X('SYN-MP-802', 'nb', 'givre intense', 'glaciale|givree'),
    S(
      'SYN-MP-851',
      'menthe',
      'Menthe verte douce|Sweet spearmint|Milde Grüne Minze|Hierbabuena suave|Menta verde dolce',
      '#6CC79A',
      '212141',
      'doux frais',
      'lcb',
      'N',
      'menthe douce|menthe verte',
    ),
    S(
      'SYN-MP-852',
      'basilic',
      'Basilic grand vert|Genovese basil|Genoveser Basilikum|Albahaca genovesa|Basilico genovese',
      '#3E7B46',
      '013140',
      'vert frais',
      'bs',
      'N0',
    ),
    S(
      'SYN-MP-853',
      'gingembre',
      'Gingembre frais|Fresh ginger|Frischer Ingwer|Jengibre fresco|Zenzero fresco',
      '#D2AE68',
      '114240',
      'tonique epice',
      'bns',
      'N0',
      'gingembre frais',
    ),
    S(
      'SYN-MP-854',
      'gingembre',
      'Gingembre confit|Candied ginger|Kandierter Ingwer|Jengibre confitado|Zenzero candito',
      '#C98F45',
      '413113',
      'confit epice',
      'cl',
      'N',
      'gingembre confit',
    ),
    S(
      'SYN-MP-855',
      'rose',
      'Rose de Damas|Damask rose|Damaszener Rose|Rosa de Damasco|Rosa damascena',
      '#D77AA3',
      '212121',
      'floral doux',
      'blc',
      'NR',
      'damas',
    ),
    S(
      'SYN-MP-856',
      'the-vert',
      'Thé vert sencha|Sencha green tea|Sencha-Grüntee|Té verde sencha|Tè verde sencha',
      '#7EA458',
      '012240',
      'vert leger',
      'bn',
      'N0',
      'sencha',
    ),
    S(
      'SYN-MP-857',
      'the-vert',
      'Thé matcha|Matcha tea|Matcha-Tee|Té matcha|Tè matcha',
      '#5E8C3A',
      '104122',
      'vert intense',
      'lnb',
      'NP',
      'matcha',
    ),
    S(
      'SYN-MP-858',
      'cannelle',
      'Cannelle de Ceylan|Ceylon cinnamon|Ceylon-Zimt|Canela de Ceilán|Cannella di Ceylon',
      '#8E4B2C',
      '203003',
      'epice gourmand',
      'lcb',
      'NR',
      'ceylan',
    ),
    S(
      'SYN-MP-859',
      'violette',
      'Violette de Toulouse|Toulouse violet|Toulouser Veilchen|Violeta de Toulouse|Violetta di Tolosa',
      '#7B5DA6',
      '312121',
      'floral doux',
      'cb',
      'N',
    ),
    X('SYN-MP-812', 'b', 'floral acidule', ''),
    X('SYN-MP-803', 'bl', 'doux floral', 'verveine douce'),
    S(
      'SYN-MP-860',
      'verveine',
      'Verveine citronnée|Lemon verbena|Zitronenverbene|Hierbaluisa|Verbena odorosa',
      '#A6C672',
      '122350',
      'frais vert',
      'b',
      'N0',
      'citronnee',
    ),
    S(
      'SYN-MP-861',
      'sureau',
      'Fleur de sureau|Elderflower|Holunderblüte|Flor de saúco|Fiori di sambuco',
      '#E4DCA8',
      '222240',
      'floral frais',
      'b',
      'N0',
    ),
    S(
      'SYN-MP-862',
      'cardamome',
      'Cardamome verte|Green cardamom|Grüner Kardamom|Cardamomo verde|Cardamomo verde',
      '#A0A578',
      '103131',
      'epice frais',
      'bl',
      'NR',
    ),
    S(
      'SYN-MP-863',
      'piment-doux',
      'Piment d’Espelette|Espelette pepper|Espelette-Pfeffer|Pimiento de Espelette|Peperoncino di Espelette',
      '#C8432E',
      '113100',
      'epice',
      'sb',
      'NR',
      'espelette',
    ),
    S(
      'SYN-MP-864',
      'concombre',
      'Concombre frais|Fresh cucumber|Frische Gurke|Pepino fresco|Cetriolo fresco',
      '#9AD2AE',
      '021150',
      'frais vert',
      'bs',
      'N0',
    ),
  ];

  var UNI_PRODUCTS = {
    b: ['eau-aromatisee', 'soda', 'the-infusion'],
    l: ['produit-laitier'],
    n: ['boisson-proteinee'],
    c: [],
    s: [],
  };
  var UNI_LETTER = {
    boissons: 'b',
    laitier: 'l',
    nutrition: 'n',
    confiserie: 'c',
    sale: 's',
  };
  var LETTER_UNI = {
    b: 'boissons',
    l: 'laitier',
    n: 'nutrition',
    c: 'confiserie',
    s: 'sale',
  };

  /* one scent, fully resolved (catalogue values when it exists, own values otherwise) */
  var BY_ID = {},
    BY_NOTE = {},
    LIST = [];
  function noteObj(id) {
    return (
      safe(function () {
        return E.note(id);
      }) ||
      (E.NOTES || []).find(function (n) {
        return n.id === id;
      }) ||
      null
    );
  }
  function safe(fn) {
    try {
      return fn();
    } catch {
      return null;
    }
  }
  ROWS.forEach(function (row, i) {
    var sc;
    if (row.ref) {
      var r = (E.CATALOG || []).find(function (x) {
        return x.id === row.id;
      });
      if (!r) return;
      var sn = r.sensory || {};
      sc = {
        id: r.id,
        existing: true,
        note: (row.covers && row.covers[0]) || r.noteIds[0],
        family: r.family,
        color: r.color,
        s: DIMS.map(function (d) {
          return +sn[d] || 0;
        }),
        tags: row.tags.split(' '),
        uni: row.uni,
        P: !!r.masksProtein,
        S0: (r.claims || []).indexOf('sans-sucre') >= 0,
        natural: !!r.natural,
        R: /madagascar|bourbon|sicile|tahiti/i.test(r.name),
        format: r.formats[0],
        price: r.pricePerKg,
        lead: r.leadDays,
        dosage: (r.dosagePct || {})[r.formats[0]] || 1,
        name: function () {
          var x = E.getRef(r.id);
          return x ? x.name : r.name;
        },
      };
    } else {
      var n = noteObj(row.note) || {};
      var fmt =
        /[ln]/.test(row.uni) || /c/.test(row.uni) ? 'poudre' : 'pret-a-boire';
      sc = {
        id: row.id,
        existing: false,
        note: row.note,
        family: n.family || 'menthe-plantes',
        color: row.color,
        s: row.s.split('').map(Number),
        tags: row.tags.split(' '),
        uni: row.uni,
        P: row.flags.indexOf('P') >= 0,
        S0: row.flags.indexOf('0') >= 0,
        natural: row.flags.indexOf('N') >= 0,
        R: row.flags.indexOf('R') >= 0,
        format: fmt,
        price:
          (FAMILY_PRICE[n.family] || 42) +
          (row.flags.indexOf('R') >= 0 ? 8 : 0) +
          (row.flags.indexOf('P') >= 0 ? 4 : 0),
        lead: row.flags.indexOf('R') >= 0 ? 10 : 7,
        dosage:
          fmt === 'poudre'
            ? +row.s[2] >= 4
              ? 0.8
              : 1.1
            : +row.s[2] >= 4
              ? 0.08
              : 0.12,
        names: row.names,
        name: null,
      };
      (function (names) {
        sc.name = function () {
          return names[li()] || names[1] || names[0];
        };
      })(row.names);
    }
    sc.covers = row.covers ? row.covers.slice() : [sc.note];
    if (sc.covers.indexOf(sc.note) < 0) sc.covers.unshift(sc.note);
    sc.merge =
      sc.covers.filter(function (c) {
        return c !== 'fruits-rouges-melange';
      }).length > 1;
    sc.kw = row.kw ? row.kw.split('|').map(fold) : [];
    sc.order = i;
    sc.code = sc.id.replace(/^SYN-/, '').replace('-', '');
    BY_ID[sc.id] = sc;
    BY_ID[sc.code] = sc;
    LIST.push(sc);
    sc.covers.forEach(function (c) {
      (BY_NOTE[c] = BY_NOTE[c] || []).push(sc);
    });
  });

  /* ───────── context of the request ───────── */
  var LOW_SUGAR =
    /\b(peu sucre|moins sucre|pas trop sucre|sans sucre|zero sucre|0 sucre|faible en sucre|light|allege|less sweet|low sugar|sugar free|no sugar|not too sweet|weniger suss|zuckerfrei|wenig zucker|sin azucar|menos dulce|poco dulce|senza zucchero|meno dolce|poco dolce)/;
  var PROTEIN = /prot[eé]in|whey|\bsport/;
  var KIDS = /\b(enfant|kids?|children|kinder|ninos|bambini)\b/;
  var FRESH_USE =
    /(the glace|cafe glace|glacee|infusion froide|infuse a froid|detox|hydratation|desalter|iced|cold brew|refresh|erfrisch|refrescante|rinfrescante)/;
  /* the classic variant of a note wins when the context says nothing about it */
  var CANON = {
    'SYN-FR-151': 1,
    'SYN-TR-551': 1,
    'SYN-VA-301': 1,
    'SYN-AG-211': 1,
    'SYN-MP-801': 1,
    'SYN-CH-402': 1,
    'SYN-TR-554': 1,
    'SYN-VE-611': 1,
    'SYN-MP-856': 1,
    'SYN-CC-701': 1,
    'SYN-CC-703': 1,
    'SYN-TR-503': 1,
    'SYN-TR-556': 1,
    'SYN-AG-202': 1,
    'SYN-FR-111': 1,
    'SYN-VE-601': 1,
  };
  function slotVal(v) {
    return v && typeof v === 'object'
      ? v.value || (v.values && v.values[0]) || v.custom || null
      : v;
  }
  function context(input) {
    var sl = input.slots || {},
      text = fold(input.text || '');
    var prod = slotVal(sl.product);
    var uni =
      input.universe && input.universe !== 'any'
        ? UNI_LETTER[input.universe]
        : null;
    if (!uni && prod)
      uni =
        prod === 'produit-laitier'
          ? 'l'
          : prod === 'boisson-proteinee'
            ? 'n'
            : /boisson|eau|soda|the-|infusion/.test(prod)
              ? 'b'
              : null;
    var prof = [].concat(sl.profile || []).map(slotVal);
    var claims = [].concat(sl.claims || []).map(slotVal);
    var target = slotVal(sl.target);
    var c = {
      uni: uni,
      product: prod,
      text: text,
      protein:
        !!sl.protein || prod === 'boisson-proteinee' || PROTEIN.test(text),
      lowSugar: claims.indexOf('sans-sucre') >= 0 || LOW_SUGAR.test(text),
      sugarFree:
        claims.indexOf('sans-sucre') >= 0 ||
        /sans sucre|zero sucre|sugar free|zuckerfrei|sin azucar|senza zucchero/.test(
          text,
        ),
      natural: slotVal(sl.natural) === 'exige',
      format: slotVal(sl.format),
      target: target || (KIDS.test(text) ? 'famille' : null),
      profile: prof,
      want: {},
    };
    var w = c.want;
    function want(d, v, k) {
      w[d] = { v: v, k: k || 1 };
    }
    prof.forEach(function (p) {
      if (p === 'frais') {
        want('fraicheur', 5, 1.6);
        if (!w.acidite) want('acidite', 3, 0.5);
      } else if (p === 'gourmand') {
        want('gourmand', 5, 1.6);
        if (!c.lowSugar) want('sucre', 3, 0.5);
      } else if (p === 'acidulé' || p === 'acidule') want('acidite', 5, 1.5);
      else if (p === 'doux') {
        want('acidite', 1, 1);
        want('intensite', 2, 0.6);
      } else if (p === 'intense') want('intensite', 5, 1.5);
      else if (p === 'subtil') want('intensite', 2, 1.2);
      else if (p === 'crémeux' || p === 'cremeux') want('gourmand', 4, 1.2);
      else if (p === 'rond') {
        want('gourmand', 3, 0.8);
        want('acidite', 1, 0.6);
      } else if (p === 'juteux') want('fruite', 5, 1.3);
    });
    if (c.lowSugar) want('sucre', 1, 2);
    if (!w.fraicheur && FRESH_USE.test(text)) want('fraicheur', 4, 1);
    if (c.target === 'famille' && !w.gourmand) want('gourmand', 4, 0.8);
    if (c.target === 'sportifs' && !w.fraicheur) want('fraicheur', 4, 0.6);
    return c;
  }

  /* ───────── scoring ───────── */
  function scoreScent(sc, c) {
    var s = 10,
      why = [];
    Object.keys(c.want).forEach(function (d) {
      var i = DIMS.indexOf(d),
        x = c.want[d];
      s += x.k * (2 - Math.abs(sc.s[i] - x.v));
    });
    if (c.uni) s += sc.uni.indexOf(c.uni) >= 0 ? 2 : -2.5;
    if (c.protein) s += sc.P ? 2.5 : sc.s[5] >= 4 ? 0.3 : -0.5;
    if (c.lowSugar) {
      if (sc.s[0] <= 2) s += 2;
      if (sc.s[0] >= 4) s -= 5;
    }
    if (c.sugarFree) s += sc.S0 ? 3 : -2;
    if (c.natural && !sc.natural) s -= 20;
    if (c.target === 'premium' && sc.R) s += 2;
    if (c.target === 'sportifs' && sc.P) s += 1.5;
    if (c.profile.indexOf('crémeux') >= 0 && sc.tags.indexOf('cremeux') >= 0)
      s += 1;
    var kw = sc.kw.some(function (k) {
      return (
        k &&
        new RegExp('(^|\\s)' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(
          c.text,
        )
      );
    });
    if (kw) {
      s += 8;
      why.push('kw');
    }
    if (sc.existing) s += 0.3; // a proven catalogue reference wins ties
    if (CANON[sc.id]) s += 1.2;
    return { s: s, kw: kw };
  }

  /* split of a combo: the first requested note leads; a bold secondary scent is dosed lower */
  var ROLE = { 1: [100], 2: [60, 40], 3: [50, 30, 20] };
  function shares(members, c, notes, split) {
    var out;
    if (split) {
      var raw = members.map(function (m) {
        return m.covered.reduce(function (a, n) {
          return a + (+split[n] || 0);
        }, 0);
      });
      var tot = raw.reduce(function (a, b) {
        return a + b;
      }, 0);
      if (tot > 0)
        out = raw.map(function (v) {
          return (v / tot) * 100;
        });
    }
    if (!out) {
      out = (ROLE[members.length] || ROLE[3]).slice();
      for (var i = 1; i < members.length; i++) {
        if (members[i].sc.s[2] >= 4 && out[i] > 15) {
          out[i] -= 5;
          out[0] += 5;
        } else if (members[0].sc.s[2] >= 4 && members[i].sc.s[2] <= 2) {
          out[i] += 5;
          out[0] -= 5;
        }
      }
    }
    // to the nearest 5 %, the lead scent takes the rounding
    var r = out.map(function (v) {
      return Math.max(10, Math.round(v / 5) * 5);
    });
    var diff =
      100 -
      r.reduce(function (a, b) {
        return a + b;
      }, 0);
    r[0] += diff;
    return r;
  }
  function profileOf(members, pcts) {
    return DIMS.map(function (d, i) {
      return members.reduce(function (a, m, k) {
        return a + (m.sc.s[i] * pcts[k]) / 100;
      }, 0);
    });
  }
  function sd(arr) {
    var m =
      arr.reduce(function (a, b) {
        return a + b;
      }, 0) / arr.length;
    return Math.sqrt(
      arr.reduce(function (a, b) {
        return a + (b - m) * (b - m);
      }, 0) / arr.length,
    );
  }
  function moodOf(prof, members) {
    var tags = {};
    members.forEach(function (m) {
      m.sc.tags.forEach(function (x) {
        tags[x] = (tags[x] || 0) + 1;
      });
    });
    var half = members.length / 2;
    if ((tags.floral || 0) >= half && prof[4] < 4) return 'jardin';
    if ((tags.epice || 0) >= half) return 'ambre';
    if (
      (tags.exotique || 0) >= half ||
      members.filter(function (m) {
        return m.sc.family === 'fruits-tropicaux';
      }).length > half
    )
      return 'soleil';
    var cand = [
      ['rosee', prof[4] - 3.2],
      ['velours', prof[5] - 3.2],
      ['eclat', prof[3] - 3.2],
      ['nocturne', prof[2] - 3.8],
      ['voile', 2.2 - prof[2]],
      ['verger', prof[1] - 3.8],
      ['nuage', prof[0] - 3.8],
    ];
    cand.sort(function (a, b) {
      return b[1] - a[1];
    });
    return cand[0][1] > 0 ? cand[0][0] : 'equilibre';
  }

  /* ───────── ids ───────── */
  function comboId(members, pcts) {
    return (
      'ACC-' +
      members
        .map(function (m, i) {
          return m.sc.code + 'x' + pcts[i];
        })
        .join('-')
    );
  }
  function parseId(id) {
    var m =
      /^ACC-((?:[A-Z]{2}\d{3}x\d{1,3})(?:-[A-Z]{2}\d{3}x\d{1,3}){1,2})$/.exec(
        String(id || ''),
      );
    if (!m) return null;
    var parts = m[1].split('-').map(function (p) {
      var q = p.split('x');
      return { sc: BY_ID[q[0]], pct: +q[1] };
    });
    return parts.every(function (p) {
      return p.sc && p.pct > 0;
    })
      ? parts
      : null;
  }

  /* ───────── recommend ───────── */
  function recommend(input) {
    input = input || {};
    var notes = [];
    (input.notes || []).forEach(function (n) {
      if (BY_NOTE[n] && notes.indexOf(n) < 0) notes.push(n);
    });
    var dropped = notes.slice(3);
    notes = notes.slice(0, 3);
    if (notes.length < 2) return null;
    var c = context(input);
    var scored = {};
    LIST.forEach(function (sc) {
      scored[sc.id] = scoreScent(sc, c);
    });
    function top(n, k) {
      return BY_NOTE[n]
        .filter(function (sc) {
          return sc.note === n && !sc.merge;
        })
        .concat(
          BY_NOTE[n].filter(function (sc) {
            return sc.note === n && sc.merge;
          }),
        )
        .sort(function (a, b) {
          return scored[b.id].s - scored[a.id].s || a.order - b.order;
        })
        .slice(0, k);
    }
    var opts = [],
      seen = {};
    function add(members, merged) {
      if (members.length < 2) return;
      var ids = members.map(function (m) {
        return m.sc.id;
      });
      if (
        ids.some(function (x, i) {
          return ids.indexOf(x) !== i;
        })
      )
        return;
      members.sort(function (a, b) {
        return a.first - b.first;
      });
      var key = members
        .map(function (m) {
          return m.sc.id;
        })
        .join('+');
      if (seen[key]) return;
      seen[key] = 1;
      var pcts = shares(members, c, notes, input.split);
      var prof = profileOf(members, pcts);
      var base =
        members.reduce(function (a, m) {
          return a + scored[m.sc.id].s;
        }, 0) / members.length;
      var harm =
        -0.35 *
        (sd(
          members.map(function (m) {
            return m.sc.s[4];
          }),
        ) +
          sd(
            members.map(function (m) {
              return m.sc.s[5];
            }),
          ));
      if (
        members.filter(function (m) {
          return m.sc.s[2] >= 5;
        }).length >= 2
      )
        harm -= 1.5;
      else if (
        members.filter(function (m) {
          return m.sc.s[2] >= 4;
        }).length >= 2
      )
        harm -= 0.4;
      if (merged) harm -= 0.6;
      opts.push({
        members: members,
        pcts: pcts,
        prof: prof,
        score: base + harm,
        merged: !!merged,
      });
    }
    // one scent per note: every mix of the 3 best variants
    var tops = notes.map(function (n) {
      return top(n, 3).filter(function (sc) {
        return (
          !sc.merge ||
          sc.covers.filter(function (x) {
            return notes.indexOf(x) >= 0;
          }).length < 2
        );
      });
    });
    (function walk(i, acc) {
      if (i === notes.length) {
        add(
          acc.map(function (m) {
            return m;
          }),
          false,
        );
        return;
      }
      tops[i].forEach(function (sc) {
        walk(i + 1, acc.concat([{ sc: sc, covered: [notes[i]], first: i }]));
      });
    })(0, []);
    // merges: one scent stands for two requested notes that taste alike
    LIST.forEach(function (sc) {
      if (!sc.merge) return;
      var cov = notes.filter(function (n) {
        return sc.covers.indexOf(n) >= 0;
      });
      if (cov.length < 2 || cov.length === notes.length) return;
      var rest = notes.filter(function (n) {
        return cov.indexOf(n) < 0;
      });
      var head = { sc: sc, covered: cov, first: notes.indexOf(cov[0]) };
      (function walk(i, acc) {
        if (i === rest.length) {
          add([head].concat(acc), true);
          return;
        }
        top(rest[i], 2).forEach(function (x) {
          if (!x.merge)
            walk(
              i + 1,
              acc.concat([
                { sc: x, covered: [rest[i]], first: notes.indexOf(rest[i]) },
              ]),
            );
        });
      })(0, []);
    });
    if (!opts.length) return null;
    opts.sort(function (a, b) {
      return b.score - a.score || a.members.length - b.members.length;
    });
    var best = opts[0],
      picks = [best];
    best.dir = 'best';
    // two alternatives, each with its own direction (fresher, more indulgent, in fewer scents…)
    var used = { best: 1 };
    var dirs = opts.slice(1).map(function (o) {
      o.dir = dirOf(o, best);
      return o;
    });
    var simpler = dirs.filter(function (o) {
      return o.merged && o.members.length < best.members.length;
    })[0];
    if (simpler && simpler.score > best.score - 4) {
      simpler.dir = 'simpler';
      picks.push(simpler);
      used.simpler = 1;
    }
    dirs.forEach(function (o) {
      if (picks.length >= 3 || picks.indexOf(o) >= 0 || used[o.dir]) return;
      if (o.score < best.score - 7) return;
      picks.push(o);
      used[o.dir] = 1;
    });
    dirs.forEach(function (o) {
      if (
        picks.length < 3 &&
        picks.indexOf(o) < 0 &&
        o.score >= best.score - 7
      ) {
        o.dir = 'variant';
        picks.push(o);
      }
    });
    // three proposals, three names: a pick whose name is already taken gives way to the next good option
    var taken = {},
      final = [];
    function nm(o) {
      return nameOf(comboId(o.members, o.pcts), moodOf(o.prof, o.members));
    }
    picks.slice(0, 3).forEach(function (o) {
      if (!taken[nm(o)]) {
        taken[nm(o)] = 1;
        final.push(o);
        return;
      }
      var alt = dirs.filter(function (x) {
        return (
          picks.indexOf(x) < 0 &&
          final.indexOf(x) < 0 &&
          x.score >= best.score - 7 &&
          !taken[nm(x)]
        );
      })[0];
      if (alt) {
        if (!alt.dir || alt.dir === 'best') alt.dir = 'variant';
        taken[nm(alt)] = 1;
        final.push(alt);
      }
    });
    var out = final.map(function (o, k) {
      return describe(o, c, notes, k ? best : null, scored);
    });
    return {
      combos: out,
      notes: notes,
      dropped: dropped,
      considered: LIST.length,
      candidates: opts.length,
      context: c,
    };
  }
  function dirOf(o, best) {
    var d = o.prof.map(function (v, i) {
      return v - best.prof[i];
    });
    var cand = [
      ['fresher', d[4]],
      ['richer', d[5]],
      ['bolder', d[2]],
      ['lighter', -d[2]],
      ['tangier', d[3]],
      ['lessSweet', -d[0]],
      ['sweeter', d[0]],
      ['fruitier', d[1]],
    ];
    cand.sort(function (a, b) {
      return b[1] - a[1];
    });
    return cand[0][1] >= 0.35 ? cand[0][0] : 'variant';
  }
  function describe(o, c, notes, best, scored) {
    var members = o.members.map(function (m, i) {
      return {
        id: m.sc.id,
        code: m.sc.code,
        note: m.sc.note,
        covered: m.covered.slice(),
        pct: o.pcts[i],
        color: m.sc.color,
        tags: m.sc.tags.slice(),
        s: m.sc.s.slice(),
        existing: m.sc.existing,
        merge: m.covered.length > 1,
        kw: scored[m.sc.id].kw,
      };
    });
    var id = comboId(o.members, o.pcts);
    var mood = moodOf(o.prof, o.members);
    var reasons = [];
    var lead = members[0];
    var mergeM = members.filter(function (m) {
      return m.merge;
    })[0];
    if (mergeM)
      reasons.push({
        k: 'r.merge',
        v: { id: mergeM.id, notes: mergeM.covered, n: members.length },
      });
    members
      .filter(function (m) {
        return m.kw;
      })
      .slice(0, 1)
      .forEach(function (m) {
        reasons.push({ k: 'r.kw', v: { id: m.id } });
      });
    if (best) {
      var swap = members.filter(function (m) {
        return (
          best.members.every(function (b) {
            return b.sc.id !== m.id;
          }) && !m.merge
        );
      })[0];
      var other =
        swap &&
        best.members.filter(function (b) {
          return b.covered.indexOf(swap.covered[0]) >= 0;
        })[0];
      if (swap && other)
        reasons.push({
          k: o.dir === 'variant' ? 'r.swap' : 'r.alt',
          // n : nombre de senteurs, lu par l'étiquette « En {n} senteurs » (sans lui : « en  senteurs »)
          v: { id: swap.id, other: other.sc.id, dir: o.dir, n: members.length },
        });
    }
    if (c.protein) {
      var p = members.filter(function (m) {
        return BY_ID[m.id].P;
      })[0];
      if (p) reasons.push({ k: 'r.protein', v: { id: p.id } });
    }
    if (
      c.lowSugar &&
      members.every(function (m) {
        return m.s[0] <= 2;
      })
    )
      reasons.push({ k: 'r.sugar', v: {} });
    else if (
      c.sugarFree &&
      members.every(function (m) {
        return BY_ID[m.id].S0;
      })
    )
      reasons.push({ k: 'r.sugarFree', v: {} });
    var pr = o.prof.map(function (v) {
      return Math.round(v * 10) / 10;
    });
    if (c.want.fraicheur && pr[4] >= 3)
      reasons.push({ k: 'r.fresh', v: { v: fmt1(pr[4]) } });
    if (c.want.gourmand && pr[5] >= 3)
      reasons.push({ k: 'r.gourmand', v: { v: fmt1(pr[5]) } });
    if (c.want.acidite && c.want.acidite.v >= 4 && pr[3] >= 3)
      reasons.push({ k: 'r.acid', v: { v: fmt1(pr[3]) } });
    if (c.want.intensite && c.want.intensite.v >= 4)
      reasons.push({ k: 'r.intense', v: { v: fmt1(pr[2]) } });
    if (c.want.intensite && c.want.intensite.v <= 2)
      reasons.push({ k: 'r.light', v: { v: fmt1(pr[2]) } });
    if (
      c.natural &&
      members.every(function (m) {
        return BY_ID[m.id].natural;
      })
    )
      reasons.push({ k: 'r.natural', v: {} });
    if (
      c.uni &&
      members.every(function (m) {
        return BY_ID[m.id].uni.indexOf(c.uni) >= 0;
      })
    )
      reasons.push({ k: 'r.uni', v: { uni: LETTER_UNI[c.uni] } });
    reasons.push({ k: 'r.lead', v: { id: lead.id, pct: lead.pct } });
    if (reasons.length < 3) reasons.push({ k: 'r.balance', v: {} });
    return {
      id: id,
      name: nameOf(id, mood),
      members: members,
      mood: mood,
      dir: o.dir,
      merged: o.merged,
      score: Math.round(o.score * 100) / 100,
      profile: pr,
      reasons: reasons.slice(0, 4),
    };
  }
  function fmt1(v) {
    var s = String(Math.round(v * 10) / 10);
    return li() === 1 ? s : s.replace('.', ',');
  }

  /* ───────── text of a combo, in the current language ───────── */
  function scentName(id) {
    var sc = BY_ID[id];
    return sc ? sc.name() : id;
  }
  function noteLabel(id) {
    var n = noteObj(id);
    return n ? n.label : id;
  }
  function pctTxt(v) {
    return li() === 1 ? v + '%' : v + ' %';
  }
  function and(list) {
    var a = ['et', 'and', 'und', 'y', 'e'][li()];
    return list.length < 2
      ? list[0] || ''
      : list.slice(0, -1).join(', ') + ' ' + a + ' ' + list[list.length - 1];
  }
  function reasonText(r) {
    var v = r.v || {},
      vars = {};
    Object.keys(v).forEach(function (k) {
      vars[k] = v[k];
    });
    if (v.id) vars.name = scentName(v.id);
    if (v.other) vars.other = scentName(v.other);
    if (v.notes)
      vars.notes = and(
        v.notes.map(function (n) {
          return noteLabel(n).toLowerCase();
        }),
      );
    if (v.pct != null) vars.pct = pctTxt(v.pct);
    if (v.dir)
      vars.dir = t('tag.' + v.dir, { n: v.n != null ? v.n : '' }).toLowerCase();
    if (v.uni) vars.label = t('u.' + v.uni);
    return t(r.k, vars);
  }
  function tagText(combo) {
    return combo.dir === 'best'
      ? t('tag.best')
      : combo.dir === 'simpler'
        ? t('tag.simpler', { n: combo.members.length })
        : t('tag.' + combo.dir);
  }
  function moodName(m) {
    return t('name', { mood: pickL(MOODS[m] || MOODS.equilibre) });
  }

  /* ───────── references (resolved by the engine) ───────── */
  var REF_CACHE = {};
  function defineGetters(o, map) {
    Object.keys(map).forEach(function (k) {
      Object.defineProperty(o, k, {
        get: map[k],
        enumerable: true,
        configurable: true,
      });
    });
  }
  var STD = ['vegan', 'halal', 'casher', 'sans-allergenes'];
  function usagesOf(uni) {
    var u = [];
    uni.split('').forEach(function (l) {
      (UNI_PRODUCTS[l] || []).forEach(function (p) {
        if (u.indexOf(p) < 0) u.push(p);
      });
    });
    return u.length ? u : ['produit-laitier'];
  }
  function targetsOf(sc) {
    var t2 = [];
    if (sc.P) t2.push('sportifs');
    if (sc.s[5] >= 4) t2.push('famille');
    if (sc.R) t2.push('premium');
    t2.push('grand-public');
    return t2;
  }
  function inkOf(hex) {
    return E.contrastInk ? E.contrastInk(hex) : '#0B1215';
  }
  function scentRef(sc) {
    if (REF_CACHE[sc.id]) return REF_CACHE[sc.id];
    var ref = {
      id: sc.id,
      family: sc.family,
      scent: true,
      formats: [sc.format],
      form: sc.format === 'poudre' ? 'poudre' : 'liquide',
      usages: usagesOf(sc.uni),
      natural: sc.natural,
      profile: sc.tags.slice(),
      targets: targetsOf(sc),
      masksProtein: sc.P,
      claims: STD.concat(sc.S0 ? ['sans-sucre'] : []),
      allergens: [],
      dosagePct: {},
      packsKg: [1, 5, 25],
      moqKg: 1,
      pricePerKg: sc.price,
      leadDays: sc.lead,
      color: sc.color,
      reorderRank: 90 + sc.order,
      noteIds: [sc.note],
      sensory: {},
      ink: inkOf(sc.color),
      icon: sc.note,
      gender: 'f',
    };
    ref.dosagePct[sc.format] = sc.dosage;
    DIMS.forEach(function (d, i) {
      ref.sensory[d] = sc.s[i];
    });
    defineGetters(ref, {
      name: function () {
        return sc.name();
      },
      familyLabel: function () {
        return ((E.LABELS || {}).family || {})[sc.family] || sc.family;
      },
      description: function () {
        return t('senteurDesc', {
          name: sc.name(),
          tags: sc.tags.map(tagLabel).join(', ').toLowerCase(),
        });
      },
      notes: function () {
        return [noteLabel(sc.note)].concat(sc.tags.map(tagLabel));
      },
      formatLabels: function () {
        return [
          String(((E.LABELS || {}).format || {})[sc.format] || sc.format),
        ];
      },
      usageLabels: function () {
        return ref.usages.map(function (u) {
          return String(((E.LABELS || {}).product || {})[u] || u).toLowerCase();
        });
      },
      labelMention: function () {
        return sc.natural ? t('mentionN') : t('mention');
      },
      source: function () {
        return t('senteurSrc', { id: sc.id });
      },
    });
    REF_CACHE[sc.id] = ref;
    return ref;
  }
  function comboRef(id) {
    if (REF_CACHE[id]) return REF_CACHE[id];
    var parts = parseId(id);
    if (!parts) return null;
    var scs = parts.map(function (p) {
        return p.sc;
      }),
      pcts = parts.map(function (p) {
        return p.pct;
      });
    var members = scs.map(function (sc, i) {
      return { sc: sc, covered: sc.covers.slice(0, 1), first: i };
    });
    var prof = profileOf(members, pcts);
    var mood = moodOf(prof, members);
    var fmts = {};
    scs.forEach(function (sc, i) {
      fmts[sc.format] = (fmts[sc.format] || 0) + pcts[i];
    });
    var fmt = Object.keys(fmts).sort(function (a, b) {
      return fmts[b] - fmts[a];
    })[0];
    var uniAll =
      'blncs'
        .split('')
        .filter(function (l) {
          return scs.every(function (sc) {
            return sc.uni.indexOf(l) >= 0;
          });
        })
        .join('') || scs[0].uni;
    var notes = [];
    scs.forEach(function (sc) {
      sc.covers.forEach(function (n) {
        if (n !== 'fruits-rouges-melange' && notes.indexOf(n) < 0)
          notes.push(n);
      });
    });
    var ref = {
      id: id,
      accord: true,
      family: scs[0].family,
      formats: [fmt],
      form: fmt === 'poudre' ? 'poudre' : 'liquide',
      usages: usagesOf(uniAll),
      natural: scs.every(function (sc) {
        return sc.natural;
      }),
      profile: [],
      targets: [],
      masksProtein: scs.some(function (sc) {
        return sc.P;
      }),
      claims: STD.concat(
        scs.every(function (sc) {
          return sc.S0;
        })
          ? ['sans-sucre']
          : [],
      ),
      allergens: [],
      dosagePct: {},
      packsKg: [1, 5, 25],
      moqKg: 5,
      pricePerKg: Math.round(
        scs.reduce(function (a, sc, i) {
          return a + (sc.price * pcts[i]) / 100;
        }, 0) * 1.08,
      ),
      leadDays:
        Math.max.apply(
          null,
          scs.map(function (sc) {
            return sc.lead;
          }),
        ) + 3,
      color: scs[0].color,
      reorderRank: 99,
      noteIds: notes,
      sensory: {},
      ink: inkOf(scs[0].color),
      icon: notes[0],
      gender: 'm',
      mood: mood,
      members: scs.map(function (sc, i) {
        return { id: sc.id, pct: pcts[i], color: sc.color, note: sc.note };
      }),
    };
    ref.dosagePct[fmt] =
      Math.round(
        scs.reduce(function (a, sc, i) {
          return (
            a +
            ((sc.format === fmt ? sc.dosage : fmt === 'poudre' ? 1 : 0.1) *
              pcts[i]) /
              100
          );
        }, 0) * 1000,
      ) / 1000;
    DIMS.forEach(function (d, i) {
      ref.sensory[d] = Math.round(prof[i] * 10) / 10;
    });
    scs.forEach(function (sc) {
      sc.tags.forEach(function (x) {
        if (ref.profile.indexOf(x) < 0) ref.profile.push(x);
      });
      targetsOf(sc).forEach(function (x) {
        if (ref.targets.indexOf(x) < 0) ref.targets.push(x);
      });
    });
    defineGetters(ref, {
      name: function () {
        return scs
          .map(function (sc) {
            return sc.name();
          })
          .join(' & ');
      },
      accordName: function () {
        return nameOf(id, mood);
      },
      familyLabel: function () {
        return t('family');
      },
      description: function () {
        return t('desc', {
          n: scs.length,
          list: scs
            .map(function (sc, i) {
              return sc.name() + ' ' + pctTxt(pcts[i]);
            })
            .join(', '),
        });
      },
      notes: function () {
        return scs.map(function (sc, i) {
          return sc.name() + ' ' + pctTxt(pcts[i]);
        });
      },
      formatLabels: function () {
        return [String(((E.LABELS || {}).format || {})[fmt] || fmt)];
      },
      usageLabels: function () {
        return ref.usages.map(function (u) {
          return String(((E.LABELS || {}).product || {})[u] || u).toLowerCase();
        });
      },
      labelMention: function () {
        return ref.natural ? t('mentionN') : t('mention');
      },
      source: function () {
        return t('source', {
          id: id,
          list: scs
            .map(function (sc) {
              return sc.id;
            })
            .join(', '),
        });
      },
    });
    REF_CACHE[id] = ref;
    return ref;
  }
  function resolve(id) {
    if (typeof id !== 'string') return null;
    if (id.indexOf('ACC-') === 0) return comboRef(id);
    var sc = BY_ID[id];
    return sc && !sc.existing ? scentRef(sc) : null;
  }
  if (typeof E.addRefSource === 'function') E.addRefSource(resolve);

  /* ───────── database export: the scents, and « A + B (context) = combo » use cases ───────── */
  function scentRow(sc) {
    return {
      id: sc.id,
      note: sc.note,
      noteLabel: noteLabel(sc.note),
      covers: sc.covers.filter(function (n) {
        return n !== 'fruits-rouges-melange';
      }),
      name: sc.name(),
      family: sc.family,
      color: sc.color,
      feel: sc.tags.map(tagLabel),
      sucre: sc.s[0],
      fruite: sc.s[1],
      intensite: sc.s[2],
      acidite: sc.s[3],
      fraicheur: sc.s[4],
      gourmand: sc.s[5],
      universes: sc.uni.split('').map(function (l) {
        return LETTER_UNI[l];
      }),
      masksProtein: sc.P,
      sugarFree: sc.S0,
      natural: sc.natural,
      premiumOrigin: sc.R,
      format: sc.format,
      pricePerKg: sc.price,
      leadDays: sc.lead,
      existingCatalogue: sc.existing,
    };
  }

  root.NotaAccords = {
    VERSION: '6.4',
    MAX: 3,
    recommend: recommend,
    resolve: resolve,
    parseId: parseId,
    scent: function (id) {
      return BY_ID[id] || null;
    },
    scents: function () {
      return LIST.slice();
    },
    scentsOf: function (note) {
      return (BY_NOTE[note] || []).slice();
    },
    scentName: scentName,
    scentRow: scentRow,
    reasonText: reasonText,
    tagText: tagText,
    tagLabel: tagLabel,
    moodName: moodName,
    noteLabel: noteLabel,
    pct: pctTxt,
    t: t,
  };
})(typeof window !== 'undefined' ? window : globalThis);
