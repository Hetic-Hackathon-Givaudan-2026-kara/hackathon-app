// Contrôle de cohérence base ↔ code (Nota v2, ADR 0005) : à lancer avant une démonstration.
// Pour chaque cas d'usage de la base, accords.js recalcule les propositions ; les codes ACC, noms, prix,
// étiquettes, raisons et compositions doivent être identiques à ceux des tables. Un écart signifie que la base
// a été modifiée à la main, ou que accords.js a changé sans relancer  npm run nota:accords  (puis redémarrer l'API).
//   npm run nota:accords:check            (lit DATABASE_URL dans api/.env)
import pg from 'pg';

type Combo = { id: string; members: { id: string; pct: number }[] };
type Accords = {
  recommend(input: {
    notes: string[];
    text: string;
    slots: unknown;
    universe?: string;
  }): { combos: (Combo & { reasons: unknown[] })[] } | null;
  noteLabel(id: string): string;
  tagText(combo: Combo): string;
  reasonText(reason: unknown): string;
};
type Engine = {
  setLang(lang: string): void;
  analyze(text: string): unknown;
  createState(analysis: unknown): { slots: unknown };
  getRef(id: string): { accordName: string; pricePerKg: number } | null;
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
engine.setLang('fr');

if (!process.env.DATABASE_URL)
  throw new Error('DATABASE_URL manquante (api/.env)');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows: cases } = await client.query<{
    use_case: string;
    contexte: string;
    univers: string | null;
    notes: string[];
  }>(
    'SELECT use_case, contexte, univers, notes FROM use_cases ORDER BY use_case',
  );
  const { rows: recos } = await client.query<{
    use_case: string;
    line: string;
  }>(
    `SELECT r.use_case,
       concat_ws(' ; ', r.accord_id, r.accord_nom, r.prix_eur_kg::text, r.etiquette, r.raisons,
         (SELECT string_agg(rs.senteur_id || 'x' || rs.part, '+' ORDER BY rs.ordre)
            FROM recommandation_senteurs rs WHERE rs.accord_id = r.accord_id)) AS line
     FROM recommandations r ORDER BY r.use_case, r.rang`,
  );

  let gaps = 0;
  for (const uc of cases) {
    const text = `${uc.notes
      .map((n) => accords.noteLabel(n))
      .join(' ')
      .toLowerCase()} ${uc.contexte}`;
    const result = accords.recommend({
      notes: uc.notes,
      text,
      slots: engine.createState(engine.analyze(text)).slots,
      universe: uc.univers ?? undefined,
    });
    const computed = (result?.combos ?? []).map((c) => {
      const ref = engine.getRef(c.id);
      return [
        c.id,
        ref?.accordName,
        String(ref?.pricePerKg),
        accords.tagText(c),
        c.reasons.map((r) => accords.reasonText(r)).join(' | '),
        c.members.map((m) => `${m.id}x${m.pct}`).join('+'),
      ].join(' ; ');
    });
    const stored = recos
      .filter((r) => r.use_case === uc.use_case)
      .map((r) => r.line);
    if (JSON.stringify(computed) !== JSON.stringify(stored)) {
      gaps++;
      console.error(
        `✗ ${uc.use_case}\n  base   : ${stored.join('\n           ')}\n  calcul : ${computed.join('\n           ')}`,
      );
    }
  }
  console.log(
    `${cases.length} cas d'usage, ${recos.length} propositions : ${gaps ? `${gaps} écart(s)` : 'base et accords.js identiques'}.`,
  );
  if (gaps) process.exitCode = 1;
} finally {
  await client.end();
}
