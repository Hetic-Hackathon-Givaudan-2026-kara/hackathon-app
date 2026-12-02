// Mesure ce que Qwen apporte à la lecture des demandes Nota (ADR 0005) : règles seules contre
// règles + Qwen, sur ia/data/evaluation_nota.jsonl. Lancer avec l'API et le service IA démarrés :
//   npm run nota:eval            (API sur http://localhost:3000)
//   NOTA_API_URL=http://api:3000 npm run nota:eval
import { readFileSync } from 'node:fs';

type Expected = {
  notes?: string[];
  custom?: boolean;
  claims?: string[];
  [slot: string]: unknown;
};
type Case = { lang: string; text: string; expected: Expected };
type Slots = Record<string, unknown> & {
  taste?: { notes?: string[]; custom?: string };
  claims?: string[];
};
type Engine = {
  analyze(text: string, options?: Record<string, unknown>): { slots: Slots };
};

const apiUrl = process.env.NOTA_API_URL ?? 'http://localhost:3000';
const cases: Case[] = readFileSync(
  new URL('../ia/data/evaluation_nota.jsonl', import.meta.url),
  'utf8',
)
  .split('\n')
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line) as Case);

await import(new URL('../api/src/nota/i18n.js', import.meta.url).href);
await import(new URL('../api/src/nota/engine.js', import.meta.url).href);
const engine = (globalThis as unknown as { NotaEngine: Engine }).NotaEngine;

/** Univers déduit par l'écran quand le client ne l'a pas dit : celui du type de produit (comme l'artefact). */
function universeOfProduct(slots: Slots): string | null {
  const product = typeof slots.product === 'string' ? slots.product : null;
  if (product === 'produit-laitier') return 'laitier';
  if (product && /boisson|eau|soda|the-|infusion/.test(product))
    return 'boissons';
  return slots.productGroup === 'boisson' ? 'boissons' : null;
}

/** Critères attendus retrouvés dans une analyse, critère par critère. L'univers (v2) n'est pas un critère du
 *  moteur : sans lecture de Qwen, c'est celui du type de produit. */
function check(
  expected: Expected,
  slots: Slots,
  universe: string | null = universeOfProduct(slots),
): boolean[] {
  return Object.entries(expected).map(([slot, want]) => {
    if (slot === 'universe') return universe === want;
    if (slot === 'notes')
      return (want as string[]).every((n) =>
        (slots.taste?.notes ?? []).includes(n),
      );
    if (slot === 'custom') return Boolean(slots.taste?.custom) === want;
    if (slot === 'claims')
      return (want as string[]).every((c) => (slots.claims ?? []).includes(c));
    return slots[slot] === want;
  });
}

let total = 0;
let rulesOk = 0;
let aiOk = 0;
let failures = 0;
for (const c of cases) {
  const rules = check(
    c.expected,
    engine.analyze(c.text, { lang: c.lang }).slots,
  );
  const response = await fetch(`${apiUrl}/api/nota/understand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: c.text, lang: c.lang }),
  });
  const { ai } = (await response.json()) as {
    ai: {
      used: boolean;
      error?: string;
      slots?: Record<string, unknown>;
      evidence?: Record<string, string>;
      elapsedMs?: number;
    };
  };
  if (!ai.used) {
    failures++;
    console.log(`✗ modèle indisponible (${ai.error}) : ${c.text}`);
    continue;
  }
  const mergedSlots = engine.analyze(c.text, { lang: c.lang, ai }).slots;
  const merged = check(
    c.expected,
    mergedSlots,
    typeof ai.slots?.universe === 'string'
      ? ai.slots.universe
      : universeOfProduct(mergedSlots),
  );
  total += rules.length;
  rulesOk += rules.filter(Boolean).length;
  aiOk += merged.filter(Boolean).length;
  const mark = (ok: boolean[]) => `${ok.filter(Boolean).length}/${ok.length}`;
  console.log(
    `${c.lang}  règles ${mark(rules)}  règles+Qwen ${mark(merged)}  ${ai.elapsedMs} ms  ${c.text}`,
  );
}
const pct = (n: number) => (total ? Math.round((100 * n) / total) : 0);
console.log(
  `\nCritères retrouvés sur ${total} : règles seules ${rulesOk} (${pct(rulesOk)} %), règles + Qwen ${aiOk} (${pct(aiOk)} %).`,
);
if (failures) {
  console.log(`${failures} demande(s) sans réponse du modèle.`);
  process.exitCode = 1;
}
