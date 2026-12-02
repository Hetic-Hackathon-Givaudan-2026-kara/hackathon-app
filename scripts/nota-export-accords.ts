// Génère db/init/005-accords.sql à partir de api/src/nota/accords.js (ADR 0005, Nota v2).
// accords.js est la source de vérité : on ne modifie jamais une senteur ou un accord à la main dans la base,
// on modifie accords.js puis on relance :  npm run nota:accords
import { writeFileSync } from 'node:fs';

type Row = {
  id: string;
  note: string;
  covers: string[];
  name: string;
  family: string;
  color: string;
  feel: string[];
  sucre: number;
  fruite: number;
  intensite: number;
  acidite: number;
  fraicheur: number;
  gourmand: number;
  universes: string[];
  masksProtein: boolean;
  sugarFree: boolean;
  natural: boolean;
  premiumOrigin: boolean;
  format: string;
  pricePerKg: number;
  leadDays: number;
  existingCatalogue: boolean;
};
type Reason = { k: string; v: Record<string, unknown> };
type Combo = {
  id: string;
  dir: string;
  members: { id: string; pct: number }[];
  reasons: Reason[];
};
type Accords = {
  VERSION: string;
  scents(): { id: string }[];
  scentRow(scent: { id: string }): Row;
  scentName(id: string): string;
  noteLabel(id: string): string;
  recommend(input: {
    notes: string[];
    text: string;
    slots: unknown;
    universe?: string;
  }): { combos: Combo[] } | null;
  tagText(combo: Combo): string;
  reasonText(reason: Reason): string;
};
type Ref = {
  accordName: string;
  pricePerKg: number;
  natural: boolean;
  masksProtein: boolean;
  claims: string[];
};
type Engine = {
  setLang(lang: string): void;
  analyze(text: string): unknown;
  createState(analysis: unknown): { slots: unknown };
  getRef(id: string): Ref | null;
};

const scope = globalThis as unknown as {
  NotaEngine: Engine;
  NotaAccords: Accords;
};
for (const file of ['i18n', 'engine', 'accords']) {
  await import(new URL(`../api/src/nota/${file}.js`, import.meta.url).href);
}
const engine = scope.NotaEngine;
const accords = scope.NotaAccords;

const LANGS = ['fr', 'en', 'de', 'es', 'it'] as const;
const names = new Map<string, Record<string, string>>();
for (const lang of LANGS) {
  engine.setLang(lang);
  for (const scent of accords.scents()) {
    names.set(scent.id, {
      ...names.get(scent.id),
      [lang]: accords.scentName(scent.id),
    });
  }
}
engine.setLang('fr');

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
const list = (values: string[]) =>
  values.length
    ? `ARRAY[${values.map(text).join(', ')}]::text[]`
    : 'ARRAY[]::text[]';
const bool = (value: boolean) => (value ? 'true' : 'false');

const values = accords.scents().map((scent) => {
  const row = accords.scentRow(scent);
  return `  (${[
    text(row.id),
    text(row.note),
    list(row.covers),
    text(row.name),
    `${text(JSON.stringify(names.get(row.id)))}::jsonb`,
    text(row.family),
    text(row.color),
    list(row.feel),
    list(row.universes),
    row.sucre,
    row.fruite,
    row.intensite,
    row.acidite,
    row.fraicheur,
    row.gourmand,
    bool(row.masksProtein),
    bool(row.sugarFree),
    bool(row.natural),
    bool(row.premiumOrigin),
    text(row.format),
    row.pricePerKg,
    row.leadDays,
    bool(row.existingCatalogue),
  ].join(', ')})`;
});

/* Cas d'usage de démonstration : [notes, ce que le client écrit (contexte), univers].
   Repris du kit nota-pack (tools/export-accords.cjs) ; les propositions sont recalculées par accords.js. */
type Universe = 'boissons' | 'laitier' | 'nutrition' | 'confiserie' | 'sale';
const CASES: [string[], string, Universe | null][] = [
  // Boissons
  [
    ['fraise', 'basilic'],
    'pour une eau pétillante premium, peu sucrée',
    'boissons',
  ],
  [
    ['citron', 'menthe'],
    'pour une eau aromatisée sans sucre, très fraîche',
    'boissons',
  ],
  [
    ['citron', 'menthe', 'gingembre'],
    'pour une eau pétillante sans sucre',
    'boissons',
  ],
  [['yuzu', 'the-vert'], 'pour un thé glacé premium, peu sucré', 'boissons'],
  [
    ['peche', 'the-vert'],
    'pour un thé glacé prêt à boire, naturel',
    'boissons',
  ],
  [
    ['framboise', 'rose'],
    'pour une eau aromatisée florale et premium',
    'boissons',
  ],
  [['litchi', 'rose'], 'pour une boisson sans alcool florale', 'boissons'],
  [['coco', 'ananas'], 'pour une boisson d’hydratation fraîche', 'boissons'],
  [
    ['citron-vert', 'menthe'],
    'pour un soda zéro sucre esprit mojito',
    'boissons',
  ],
  [
    ['pamplemousse', 'gingembre'],
    'pour une boisson énergisante tonique sans sucre',
    'boissons',
  ],
  [['mangue', 'passion'], 'pour un soda exotique', 'boissons'],
  [['mangue', 'passion', 'coco'], 'pour un smoothie exotique', 'boissons'],
  [['pomme', 'cannelle'], 'pour une infusion gourmande d’automne', 'boissons'],
  [['concombre', 'menthe'], 'pour une eau détox très fraîche', 'boissons'],
  [['verveine', 'citron'], 'pour une infusion froide peu sucrée', 'boissons'],
  [['cassis', 'violette'], 'pour un soda premium floral', 'boissons'],
  [['hibiscus', 'framboise'], 'pour une infusion glacée acidulée', 'boissons'],
  [['sureau', 'citron'], 'pour une limonade artisanale naturelle', 'boissons'],
  [['bergamote', 'the-vert'], 'pour un thé glacé premium', 'boissons'],
  [
    ['cafe', 'caramel'],
    'pour un café glacé prêt à boire, gourmand',
    'boissons',
  ],
  [['orange-sanguine', 'gingembre'], 'pour un soda adulte intense', 'boissons'],
  [
    ['pamplemousse', 'citron-vert', 'menthe'],
    'pour une boisson du sportif, fraîche et sans sucre',
    'boissons',
  ],
  [
    ['fraise', 'framboise', 'menthe'],
    'pour une eau aromatisée fraîche',
    'boissons',
  ],
  // Produits laitiers et desserts
  [['fraise', 'vanille'], 'pour un yaourt à boire gourmand', 'laitier'],
  [
    ['fraise', 'vanille'],
    'pour un yaourt à boire protéiné, frais et peu sucré',
    'laitier',
  ],
  [['fraise', 'framboise', 'vanille'], 'pour une glace gourmande', 'laitier'],
  [['mangue', 'passion'], 'pour un yaourt exotique', 'laitier'],
  [['peche', 'abricot'], 'pour un yaourt aux fruits, doux', 'laitier'],
  [
    ['cerise', 'chocolat'],
    'pour un dessert lacté façon forêt noire',
    'laitier',
  ],
  [['caramel', 'vanille'], 'pour une crème dessert gourmande', 'laitier'],
  [['myrtille', 'vanille'], 'pour un yaourt peu sucré', 'laitier'],
  [['coco', 'vanille'], 'pour une boisson végétale crémeuse', 'laitier'],
  [['chocolat', 'noisette'], 'pour une crème dessert', 'laitier'],
  [
    ['citron', 'vanille'],
    'pour un dessert lacté façon tarte au citron',
    'laitier',
  ],
  [['fraise', 'rhubarbe'], 'pour un yaourt de saison acidulé', 'laitier'],
  [['chocolat', 'menthe'], 'pour une glace chocolat blanc menthe', 'laitier'],
  // Nutrition sportive
  [['chocolat', 'noisette'], 'pour une barre protéinée', 'nutrition'],
  [['chocolat', 'cafe'], 'pour un shake protéiné moka', 'nutrition'],
  [
    ['vanille', 'caramel'],
    'pour une boisson protéinée gourmande sans sucre ajouté',
    'nutrition',
  ],
  [['fraise', 'coco'], 'pour un shake protéiné', 'nutrition'],
  [['mangue', 'ananas'], 'pour une boisson protéinée fruitée', 'nutrition'],
  [
    ['peche', 'the-vert'],
    'pour une boisson de récupération légère',
    'nutrition',
  ],
  [
    ['cacao', 'noisette'],
    'pour une barre de céréales protéinée, naturelle',
    'nutrition',
  ],
  [
    ['citron', 'gingembre'],
    'pour une boisson énergisante naturelle, sans sucre',
    'nutrition',
  ],
  [
    ['chocolat', 'noisette', 'caramel'],
    'pour une barre protéinée gourmande',
    'nutrition',
  ],
  // Confiserie et biscuiterie
  [
    ['chocolat', 'framboise'],
    'pour des biscuits au chocolat blanc',
    'confiserie',
  ],
  [['fraise', 'vanille'], 'pour des bonbons pour enfants', 'confiserie'],
  [['menthe', 'chocolat'], 'pour une confiserie chocolat menthe', 'confiserie'],
  [['citron', 'gingembre'], 'pour un bonbon gingembre citron', 'confiserie'],
  [
    ['caramel', 'noisette', 'chocolat'],
    'pour une barre chocolatée gourmande',
    'confiserie',
  ],
  [
    ['orange', 'chocolat'],
    'pour un chocolat noir à l’orange amère',
    'confiserie',
  ],
  [['pomme', 'cannelle'], 'pour un biscuit pomme cannelle', 'confiserie'],
  [['violette', 'cassis'], 'pour une pastille violette cassis', 'confiserie'],
  [['abricot', 'vanille'], 'pour un biscuit fourré', 'confiserie'],
  // Salé
  [['mangue', 'piment-doux'], 'pour une sauce mangue pimentée', 'sale'],
  [['tamarin', 'piment-doux'], 'pour une sauce barbecue', 'sale'],
  [['citron', 'basilic'], 'pour des chips aromatisées', 'sale'],
  [['concombre', 'citron-vert'], 'pour une sauce fraîche', 'sale'],
  [['gingembre', 'citron-vert'], 'pour une marinade asiatique', 'sale'],
  // Sans univers précisé
  [['fraise', 'rhubarbe'], 'frais et acidulé', null],
  [['pomme', 'poire'], 'naturel, esprit verger', null],
  [['orange', 'vanille'], 'gourmand, pour les enfants', null],
];

const nullable = (value: string | null) =>
  value == null ? 'NULL' : text(value);
const useCases: string[] = [];
const recos: string[] = [];
const compositions = new Map<string, string[]>();
CASES.forEach(([notes, context, universe], k) => {
  const labels = notes.map((n) => accords.noteLabel(n));
  const phrase = `${labels.join(' ').toLowerCase()} ${context}`;
  const state = engine.createState(engine.analyze(phrase));
  const result = accords.recommend({
    notes,
    text: phrase,
    slots: state.slots,
    universe: universe ?? undefined,
  });
  if (!result) return;
  const id = `UC-${String(k + 1).padStart(3, '0')}`;
  useCases.push(
    `  (${[text(id), text(labels.join(' + ')), text(context), nullable(universe), list(notes)].join(', ')})`,
  );
  result.combos.forEach((combo, i) => {
    const ref = engine.getRef(combo.id);
    if (!ref) throw new Error(`Accord ${combo.id} introuvable`);
    recos.push(
      `  (${[
        text(id),
        i + 1,
        text(accords.tagText(combo)),
        text(combo.id),
        text(ref.accordName),
        ref.pricePerKg,
        bool(ref.natural),
        bool(ref.claims.includes('sans-sucre')),
        bool(ref.masksProtein),
        text(combo.reasons.map((r) => accords.reasonText(r)).join(' | ')),
      ].join(', ')})`,
    );
    compositions.set(
      combo.id,
      combo.members.map(
        (m, j) => `  (${text(combo.id)}, ${j + 1}, ${text(m.id)}, ${m.pct})`,
      ),
    );
  });
});

const sql = `-- Accords de senteurs (Nota v2, ADR 0005). FICHIER GÉNÉRÉ par \`npm run nota:accords\` : ne pas modifier à la main.
-- Source de vérité : api/src/nota/accords.js (version ${accords.VERSION}). Idempotent : rejoué au démarrage de l'API
-- (api/src/services/nota.service.ts), même sur une base déjà créée.
--
-- Le site calcule les accords en direct avec accords.js ; ces tables en sont l'export (équipe data, démonstration,
-- contrôle de cohérence). Elles ne sont pas relues à l'exécution, sauf les 36 senteurs déjà au catalogue, dont le
-- nom, le prix et le profil viennent de nota_flavors (colonne deja_au_catalogue).

-- Une demande ou une commande peut porter sur un accord (ACC-…) ou une nouvelle senteur, absents de nota_flavors :
-- la clé étrangère de la v1 est retirée, la référence reste un identifiant libre résolu par accords.js.
ALTER TABLE nota_requests DROP CONSTRAINT IF EXISTS nota_requests_ref_id_fkey;
ALTER TABLE nota_orders DROP CONSTRAINT IF EXISTS nota_orders_ref_id_fkey;

-- ${values.length} senteurs : 36 déjà au catalogue (nota_flavors, reliées par l'identifiant) et 48 nouvelles
CREATE TABLE IF NOT EXISTS senteurs (
  id TEXT PRIMARY KEY,
  note TEXT NOT NULL,
  couvre TEXT[] NOT NULL,
  nom TEXT NOT NULL,
  nom_i18n JSONB NOT NULL,
  famille TEXT NOT NULL,
  couleur TEXT NOT NULL CHECK (couleur ~ '^#[0-9A-Fa-f]{6}$'),
  tags TEXT[] NOT NULL,
  univers TEXT[] NOT NULL,
  sucre SMALLINT NOT NULL CHECK (sucre BETWEEN 0 AND 5),
  fruite SMALLINT NOT NULL CHECK (fruite BETWEEN 0 AND 5),
  intensite SMALLINT NOT NULL CHECK (intensite BETWEEN 0 AND 5),
  acidite SMALLINT NOT NULL CHECK (acidite BETWEEN 0 AND 5),
  fraicheur SMALLINT NOT NULL CHECK (fraicheur BETWEEN 0 AND 5),
  gourmand SMALLINT NOT NULL CHECK (gourmand BETWEEN 0 AND 5),
  masque_proteine BOOLEAN NOT NULL,
  sans_sucre BOOLEAN NOT NULL,
  naturel BOOLEAN NOT NULL,
  origine_premium BOOLEAN NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('poudre', 'pret-a-boire')),
  prix_eur_kg NUMERIC NOT NULL CHECK (prix_eur_kg > 0),
  delai_jours INTEGER NOT NULL CHECK (delai_jours > 0),
  deja_au_catalogue BOOLEAN NOT NULL
);

-- Cas d'usage de démonstration (phrase du client, contexte, univers, notes lues) et leurs 3 propositions
CREATE TABLE IF NOT EXISTS use_cases (
  use_case TEXT PRIMARY KEY,
  entree TEXT NOT NULL,
  contexte TEXT,
  univers TEXT CHECK (univers IN ('boissons', 'laitier', 'nutrition', 'confiserie', 'sale')),
  -- notes passées à NotaAccords.recommend : sans elles, le calcul ne peut pas être rejoué
  notes TEXT[] NOT NULL DEFAULT ARRAY[]::text[]
);

CREATE TABLE IF NOT EXISTS recommandations (
  use_case TEXT NOT NULL REFERENCES use_cases (use_case) ON DELETE CASCADE,
  rang SMALLINT NOT NULL CHECK (rang BETWEEN 1 AND 3),
  etiquette TEXT,
  accord_id TEXT NOT NULL CHECK (accord_id ~ '^ACC-'),
  accord_nom TEXT NOT NULL,
  prix_eur_kg NUMERIC,
  naturel BOOLEAN,
  sans_sucre BOOLEAN,
  masque_proteine BOOLEAN,
  raisons TEXT,
  PRIMARY KEY (use_case, rang)
);

-- Composition d'un accord : redondante avec son code (ACC-FR152x60-VA304x40), utile pour les jointures SQL
CREATE TABLE IF NOT EXISTS recommandation_senteurs (
  accord_id TEXT NOT NULL CHECK (accord_id ~ '^ACC-'),
  ordre SMALLINT NOT NULL CHECK (ordre BETWEEN 1 AND 3),
  senteur_id TEXT NOT NULL REFERENCES senteurs (id),
  part SMALLINT NOT NULL CHECK (part BETWEEN 10 AND 100),
  PRIMARY KEY (accord_id, ordre)
);

INSERT INTO senteurs (id, note, couvre, nom, nom_i18n, famille, couleur, tags, univers, sucre, fruite, intensite,
  acidite, fraicheur, gourmand, masque_proteine, sans_sucre, naturel, origine_premium, format, prix_eur_kg,
  delai_jours, deja_au_catalogue) VALUES
${values.join(',\n')}
ON CONFLICT (id) DO UPDATE SET
  note = EXCLUDED.note, couvre = EXCLUDED.couvre, nom = EXCLUDED.nom, nom_i18n = EXCLUDED.nom_i18n,
  famille = EXCLUDED.famille, couleur = EXCLUDED.couleur, tags = EXCLUDED.tags, univers = EXCLUDED.univers,
  sucre = EXCLUDED.sucre, fruite = EXCLUDED.fruite, intensite = EXCLUDED.intensite, acidite = EXCLUDED.acidite,
  fraicheur = EXCLUDED.fraicheur, gourmand = EXCLUDED.gourmand, masque_proteine = EXCLUDED.masque_proteine,
  sans_sucre = EXCLUDED.sans_sucre, naturel = EXCLUDED.naturel, origine_premium = EXCLUDED.origine_premium,
  format = EXCLUDED.format, prix_eur_kg = EXCLUDED.prix_eur_kg, delai_jours = EXCLUDED.delai_jours,
  deja_au_catalogue = EXCLUDED.deja_au_catalogue;

-- ${useCases.length} cas d'usage, ${recos.length} propositions, ${compositions.size} accords distincts. Export recalculé par
-- accords.js : il est rechargé en entier (rien n'est saisi à la main dans ces trois tables).
DELETE FROM recommandation_senteurs;
DELETE FROM use_cases;

INSERT INTO use_cases (use_case, entree, contexte, univers, notes) VALUES
${useCases.join(',\n')};

INSERT INTO recommandations (use_case, rang, etiquette, accord_id, accord_nom, prix_eur_kg, naturel, sans_sucre,
  masque_proteine, raisons) VALUES
${recos.join(',\n')};

INSERT INTO recommandation_senteurs (accord_id, ordre, senteur_id, part) VALUES
${[...compositions.values()].flat().join(',\n')};
`;

const target = new URL('../db/init/005-accords.sql', import.meta.url);
writeFileSync(target, sql);
console.log(
  `${target.pathname} : ${values.length} senteurs (${accords.scents().filter((s) => accords.scentRow(s).existingCatalogue).length} déjà au catalogue), ${useCases.length} cas d'usage, ${recos.length} propositions.`,
);
