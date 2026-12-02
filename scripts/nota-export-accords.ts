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
type Accords = {
  VERSION: string;
  scents(): { id: string }[];
  scentRow(scent: { id: string }): Row;
  scentName(id: string): string;
};
type Engine = { setLang(lang: string): void };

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
`;

const target = new URL('../db/init/005-accords.sql', import.meta.url);
writeFileSync(target, sql);
console.log(
  `${target.pathname} : ${values.length} senteurs (${accords.scents().filter((s) => accords.scentRow(s).existingCatalogue).length} déjà au catalogue).`,
);
