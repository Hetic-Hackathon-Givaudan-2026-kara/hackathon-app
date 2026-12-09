// Interface Nota (ADR 0005) côté serveur : le moteur de règles et le store du prototype tournent ici,
// sur le catalogue et l'état de PostgreSQL. Qwen (service ia/) comprend et rédige ; les règles calculent.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import type {
  AiCriteria,
  FlavorRow,
  NotaEngineApi,
  NotaRecord,
  NotaStoreApi,
  StoreSnapshot,
} from '../nota/types.js';
import { DataAiError, postDataAi } from './data-ai.service.js';

// Mêmes chemins relatifs depuis api/src/services (tsx) et api/dist/services (node) :
// les modules Nota restent en JavaScript dans api/src/nota, partagés avec le front.
const NOTA_DIR = new URL('../../src/nota/', import.meta.url);
// Schémas appliqués dans l'ordre à chaque démarrage (idempotents) : catalogue et état, puis accords de senteurs
const SCHEMA_FILES = ['004-nota.sql', '005-accords.sql'].map(
  (file) => new URL(`../../../db/init/${file}`, import.meta.url),
);

/** Actions du store que le front et la vue Givaudan peuvent demander. */
export const ACTIONS = [
  'createSample',
  'createExpert',
  'setFeedback',
  'advance',
  'createOrder',
  'salesDecision',
  'setThreshold',
  'assign',
] as const;
export type Action = (typeof ACTIONS)[number];

type AiUnderstand = AiCriteria & {
  rejected: string[];
  model: string;
  elapsed_ms: number;
};

export type AiOutcome =
  | {
      used: true;
      model: string;
      elapsedMs: number;
      slots: Record<string, unknown>;
      evidence: Record<string, string>;
      rejected: string[];
      corrected: string[];
    }
  | { used: false; error: string };

const SINGLE_SLOTS = [
  'family',
  'product',
  'format',
  'natural',
  'target',
  'stage',
] as const;

/** Univers produit de la v2 (accords.js) : le libellé guide le modèle avec des exemples de produits. */
const UNIVERSES = [
  {
    id: 'boissons',
    label: 'Boissons (eau aromatisée, soda, thé glacé, jus, café glacé)',
  },
  {
    id: 'laitier',
    label:
      'Produits laitiers et desserts (yaourt, glace, crème dessert, boisson végétale)',
  },
  {
    id: 'nutrition',
    label:
      'Nutrition sportive (shake ou barre protéinée, boisson énergisante, gummies)',
  },
  {
    id: 'confiserie',
    label:
      'Confiserie et biscuiterie (bonbons, chocolat, biscuits, chewing-gum)',
  },
  { id: 'sale', label: 'Salé (sauces, chips, marinades, plats)' },
];

/** Univers compatibles avec un type de produit du moteur : un univers lu par Qwen qui contredit le produit
 *  que les règles reconnaissent dans la même citation est écarté. */
const PRODUCT_UNIVERSES: Record<string, string[]> = {
  'eau-aromatisee': ['boissons'],
  soda: ['boissons'],
  'the-infusion': ['boissons'],
  'produit-laitier': ['laitier'],
  'boisson-vegetale': ['laitier', 'boissons'],
  'boisson-proteinee': ['nutrition', 'boissons'],
  'boisson-energisante': ['nutrition', 'boissons'],
};

/** Ligne SQL → fiche au format du catalogue d'origine du moteur. */
function toSource(row: FlavorRow): Record<string, unknown> {
  return {
    id: row.id,
    s: row.sensory,
    name: row.name,
    family: row.family,
    format: row.format,
    natural: row.is_natural,
    description: row.description,
    notes: row.notes,
    usages: row.usages,
    ...(row.label_mention ? { labelMention: row.label_mention } : {}),
    profile: row.profile,
    targets: row.targets,
    masksProtein: row.masks_protein,
    claims: row.claims,
    ...(row.allergens.length ? { allergens: row.allergens } : {}),
    dosage: Number(row.dosage_pct),
    packs: row.packs_kg.map(Number),
    moq: Number(row.moq_kg),
    price: Number(row.price_eur_kg),
    lead: row.lead_days,
    color: row.color,
    rank: row.reorder_rank,
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class NotaService {
  private queue: Promise<unknown> = Promise.resolve();
  private version = 0;

  private constructor(
    private readonly db: Pool,
    readonly engine: NotaEngineApi,
    readonly store: NotaStoreApi,
    readonly catalog: Record<string, unknown>[],
  ) {}

  /** Crée les tables si besoin, charge le catalogue de la base dans le moteur, puis l'état du store. */
  static async start(db: Pool): Promise<NotaService> {
    for (const file of SCHEMA_FILES) {
      if (existsSync(file)) await db.query(await readFile(file, 'utf8'));
    }
    const { rows } = await db.query<FlavorRow>(
      'SELECT * FROM nota_flavors ORDER BY position',
    );
    if (!rows.length) {
      throw new Error(
        'Catalogue Nota vide : appliquez db/init/004-nota.sql à la base.',
      );
    }
    const catalog = rows.map(toSource);
    const scope = globalThis as unknown as {
      NotaCatalogSource: unknown;
      NotaEngine: NotaEngineApi;
      NotaStore: NotaStoreApi;
    };
    scope.NotaCatalogSource = catalog;
    await import(new URL('i18n.js', NOTA_DIR).href);
    await import(new URL('engine.js', NOTA_DIR).href);
    // Accords de senteurs : enregistrés dans le moteur avant le store, pour que les demandes et commandes
    // portant sur un ACC-… se retrouvent à la relecture de la base
    await import(new URL('accords.js', NOTA_DIR).href);
    await import(new URL('store.js', NOTA_DIR).href);
    scope.NotaEngine.setLang('fr');
    const service = new NotaService(
      db,
      scope.NotaEngine,
      scope.NotaStore,
      catalog,
    );
    await service.load();
    return service;
  }

  /** État en base ; au premier démarrage, les données de démonstration du prototype y sont écrites. */
  private async load(): Promise<void> {
    const settings = await this.db.query<{ key: string; value: unknown }>(
      'SELECT key, value FROM nota_settings',
    );
    if (!settings.rows.length) {
      await this.persist();
      return;
    }
    const requests = await this.db.query<{ data: { id: string } }>(
      'SELECT data FROM nota_requests ORDER BY number',
    );
    const orders = await this.db.query<{ data: { id: string } }>(
      'SELECT data FROM nota_orders ORDER BY number',
    );
    const snapshot: StoreSnapshot = {
      ...Object.fromEntries(settings.rows.map((r) => [r.key, r.value])),
      account: settings.rows.find((r) => r.key === 'account')?.value,
      requests: requests.rows.map((r) => r.data),
      orders: orders.rows.map((r) => r.data),
    };
    if (!this.store.importState(snapshot)) {
      throw new Error(
        'État Nota illisible dans la base (table nota_settings).',
      );
    }
  }

  /** Écrit tout l'état (quelques dizaines de lignes) dans une transaction. */
  private async persist(): Promise<void> {
    const state = this.store.exportState();
    const client = await this.db.connect();
    let failed = false;
    try {
      await client.query('BEGIN');
      for (const [key, value] of Object.entries(state)) {
        if (key === 'requests' || key === 'orders') continue;
        await client.query(
          `INSERT INTO nota_settings (key, value) VALUES ($1, $2)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
          [key, JSON.stringify(value)],
        );
      }
      for (const raw of state.requests) {
        const r = raw as unknown as NotaRecord;
        await client.query(
          `INSERT INTO nota_requests (id, number, kind, owner, status, ref_id, created_at, data)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data, updated_at = now()`,
          [
            r.id,
            r.number,
            r.kind,
            r.owner,
            r.status,
            r.refId ?? null,
            r.createdAt,
            JSON.stringify(raw),
          ],
        );
      }
      for (const raw of state.orders) {
        const o = raw as unknown as NotaRecord;
        await client.query(
          `INSERT INTO nota_orders (id, number, request_id, owner, status, ref_id, qty_kg, amount_eur, mode, created_at, data)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data, updated_at = now()`,
          [
            o.id,
            o.number,
            o.requestId ?? null,
            o.owner,
            o.status,
            o.refId,
            o.qtyKg,
            o.amountEur,
            o.mode,
            o.createdAt,
            JSON.stringify(raw),
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      failed = true;
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release(failed);
    }
  }

  /** Les actions passent une par une : le store est synchrone, l'écriture en base ne l'est pas. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  snapshot(): { state: StoreSnapshot; version: number } {
    return { state: this.store.exportState(), version: this.version };
  }

  /** Applique une action du store, l'enregistre, et renvoie l'identifiant créé ou modifié. */
  apply(
    action: Action,
    args: unknown[],
  ): Promise<{ id: string | null; state: StoreSnapshot; version: number }> {
    return this.exclusive(async () => {
      const fn = this.store[action];
      if (typeof fn !== 'function')
        throw new Error(`Action inconnue : ${action}`);
      const before = JSON.stringify(this.store.exportState());
      const result: unknown = fn(...args);
      try {
        await this.persist();
      } catch (error) {
        // La base a refusé : on revient à l'état d'avant pour rester cohérent avec elle
        this.store.importState(JSON.parse(before) as StoreSnapshot);
        throw error;
      }
      this.version++;
      const id =
        result && typeof result === 'object' && 'id' in result
          ? String((result as { id: unknown }).id)
          : null;
      if (action === 'createExpert' && id) void this.writeSynthesis(id);
      return { id, ...this.snapshot() };
    });
  }

  /** Synthèse rédigée par Qwen pour l'expert ; écrite après coup, sans retarder la réponse au client. */
  private async writeSynthesis(id: string): Promise<void> {
    const request = this.store.request(id);
    if (!request) return;
    const label = (x: unknown) =>
      x && typeof x === 'object' && 'label' in x
        ? String((x as { label: unknown }).label)
        : String(x);
    let outcome: NotaRecord['aiSynthesis'];
    try {
      const data = await postDataAi<{ text: string; model: string }>(
        '/nota/synthesis',
        {
          verbatim: request.text ?? '',
          lang: request.verbatimLang ?? 'fr',
          understood: (request.synthesis?.understood ?? []).map(label),
          // identifiants → libellés : « natural » se lirait comme un souhait du client
          missing: (request.synthesis?.missing ?? []).map(
            (slot) => this.engine.LABELS.missing?.[String(slot)] ?? label(slot),
          ),
          considered: (request.synthesis?.consideredRefIds ?? []).map(
            (id) => this.engine.getRef(id)?.name ?? id,
          ),
        },
      );
      outcome = { text: data.text, model: data.model };
    } catch (error) {
      outcome = { error: message(error) };
      console.warn(`Synthèse IA de ${id} non rédigée :`, message(error));
    }
    await this.exclusive(async () => {
      const current = this.store.request(id);
      if (!current) return;
      current.aiSynthesis = outcome;
      await this.persist();
      this.version++;
    });
  }

  /** Vocabulaires du moteur, envoyés au modèle : il ne peut répondre qu'avec ces valeurs. */
  private vocab(): Record<string, { id: string; label: string }[]> {
    const { LABELS, NOTES } = this.engine;
    const list = (table: Record<string, string> = {}) =>
      Object.entries(table).map(([id, label]) => ({ id, label }));
    return {
      universe: UNIVERSES,
      notes: NOTES.map((n) => ({ id: n.id, label: n.label })),
      family: list(LABELS.family),
      product: list(LABELS.product),
      format: list(LABELS.format),
      natural: list(LABELS.natural),
      target: list(LABELS.target),
      stage: list(LABELS.stage),
      claims: list(LABELS.claims),
      profile: list(LABELS.profile),
    };
  }

  /**
   * Qwen lit la demande. Chaque critère est revérifié : les mots que le modèle cite sont relus par les
   * règles (qui connaissent les 5 langues) ; si elles y reconnaissent une valeur, c'est la leur qui compte.
   */
  async understand(text: string, lang: string | null): Promise<AiOutcome> {
    let ai: AiUnderstand;
    try {
      ai = await postDataAi<AiUnderstand>('/nota/understand', {
        text,
        lang,
        vocab: this.vocab(),
      });
    } catch (error) {
      return { used: false, error: message(error) };
    }
    const slots: Record<string, unknown> = {};
    const corrected: string[] = [];
    const unconfirmed: string[] = [];
    const ruledSlots = new Set<string>();
    for (const [slot, value] of Object.entries(ai.slots)) {
      const quote = ai.evidence[slot];
      if (slot === 'unitsPerYear' || !quote) {
        slots[slot] = value;
        continue;
      }
      const reading = this.engine.analyze(quote, lang ? { lang } : {});
      const ruled = reading.slots;
      // L'univers n'est pas un critère des règles : gardé (citation littérale déjà vérifiée par le service IA)
      // sauf si la citation ne nomme qu'une saveur (« du chocolat » n'est pas une confiserie), ou si les règles
      // y lisent un produit d'un autre univers (« yaourt » → laitier).
      if (slot === 'universe') {
        const product =
          typeof ruled.product === 'string' ? ruled.product : null;
        const fits = product ? PRODUCT_UNIVERSES[product] : undefined;
        const rest = reading.spans
          .filter((s) => s.slot === 'family')
          .sort((a, b) => b.start - a.start)
          .reduce((t, s) => t.slice(0, s.start) + t.slice(s.end), quote);
        const flavourOnly = !/\p{L}{4,}/u.test(
          rest.replace(/\b(?:des|une|pour|avec|with|and)\b/giu, ''),
        );
        if (flavourOnly || (fits && !fits.includes(String(value))))
          unconfirmed.push(slot);
        else slots[slot] = value;
        continue;
      }
      const fromRules =
        slot === 'notes'
          ? ruled.taste?.notes?.length
            ? ruled.taste.notes
            : undefined
          : (SINGLE_SLOTS as readonly string[]).includes(slot)
            ? ruled[slot]
            : Array.isArray(ruled[slot]) && (ruled[slot] as unknown[]).length
              ? ruled[slot] // allégations, profil : les règles relisent la citation
              : undefined;
      // Cible et stade du projet sont les critères où un petit modèle se trompe le plus (« grand-mère »
      // lu comme « grand public ») : sa valeur n'est gardée que si les règles la confirment.
      if (
        (slot === 'target' || slot === 'stage') &&
        JSON.stringify(fromRules) !== JSON.stringify(value)
      ) {
        unconfirmed.push(slot);
        continue;
      }
      if (fromRules !== undefined) ruledSlots.add(slot);
      if (
        fromRules !== undefined &&
        JSON.stringify(fromRules) !== JSON.stringify(value)
      ) {
        corrected.push(slot);
        slots[slot] = fromRules;
      } else {
        slots[slot] = value;
      }
    }
    // Produit et univers doivent aller ensemble (un « biscuit » n'est pas une boisson protéinée) : en cas de
    // conflit, le critère confirmé par les règles l'emporte ; à défaut, c'est l'univers (lu à part) qui fait foi.
    const fits =
      typeof slots.product === 'string'
        ? PRODUCT_UNIVERSES[slots.product]
        : undefined;
    if (slots.universe && fits && !fits.includes(String(slots.universe))) {
      const dropped = ruledSlots.has('product') ? 'universe' : 'product';
      delete slots[dropped];
      unconfirmed.push(dropped);
    }
    return {
      used: true,
      model: ai.model,
      elapsedMs: ai.elapsed_ms,
      slots,
      evidence: Object.fromEntries(
        Object.entries(ai.evidence).filter(
          ([slot]) => !unconfirmed.includes(slot),
        ),
      ),
      rejected: [...ai.rejected, ...unconfirmed],
      corrected,
    };
  }

  /** « Autre… » : Qwen rapproche la saisie libre d'une option du critère, ou de rien. */
  async suggest(
    slot: string,
    text: string,
    lang: string | null,
  ): Promise<
    | { used: true; value: string | null; confident: boolean; model: string }
    | { used: false; error: string }
  > {
    const options = this.vocab()[slot === 'note' ? 'notes' : slot];
    if (!options) return { used: false, error: `Critère inconnu : ${slot}` };
    try {
      const data = await postDataAi<{
        value: string | null;
        confident: boolean;
        model: string;
      }>('/nota/suggest', { slot, text, lang, options });
      return { used: true, ...data };
    } catch (error) {
      return {
        used: false,
        error: error instanceof DataAiError ? error.message : message(error),
      };
    }
  }
}
