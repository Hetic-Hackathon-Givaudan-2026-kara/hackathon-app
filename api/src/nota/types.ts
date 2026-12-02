// Types minimaux des modules Nota (JavaScript) utilisés par l'API. Seules les parties appelées ici sont typées.

export type Slots = Record<string, unknown> & {
  taste?: { mode?: string | null; notes?: string[] };
};

export interface Analysis {
  text: string;
  slots: Slots;
  /** Mots reconnus par les règles (positions dans le texte analysé). */
  spans: { start: number; end: number; slot: string }[];
  precision: number;
  lang: string;
}

export interface AiCriteria {
  slots: Record<string, unknown>;
  evidence: Record<string, string>;
  model?: string;
}

export interface NotaEngineApi {
  analyze(text: string, options?: Record<string, unknown>): Analysis;
  setLang(lang: string): void;
  getRef(id: string): { id: string; name: string } | null;
  NOTES: { id: string; label: string }[];
  VOCAB: Record<string, string[]>;
  LABELS: Record<string, Record<string, string>>;
}

export interface StoreSnapshot {
  account: unknown;
  requests: { id: string }[];
  orders: { id: string }[];
  [key: string]: unknown;
}

export interface NotaRecord {
  id: string;
  number: number;
  kind?: string;
  owner: string;
  status: string;
  refId?: string | null;
  requestId?: string | null;
  qtyKg?: number;
  amountEur?: number;
  mode?: string;
  createdAt: Date | string;
  text?: string;
  verbatimLang?: string | null;
  synthesis?: {
    understood?: unknown[];
    missing?: unknown[];
    consideredRefIds?: string[];
  } | null;
  aiSynthesis?: { text: string; model: string } | { error: string } | null;
}

export interface NotaStoreApi {
  exportState(): StoreSnapshot;
  importState(snapshot: StoreSnapshot): boolean;
  request(id: string): NotaRecord | null;
  [action: string]: unknown;
}

/** Ligne de la table nota_flavors (db/init/004-nota.sql). */
export interface FlavorRow {
  id: string;
  name: string;
  family: string;
  format: string;
  is_natural: boolean;
  description: string;
  notes: string[];
  usages: string[];
  label_mention: string | null;
  profile: string[];
  targets: string[];
  masks_protein: boolean;
  claims: string[];
  allergens: string[];
  sensory: number[];
  dosage_pct: string;
  packs_kg: string[];
  moq_kg: string;
  price_eur_kg: string;
  lead_days: number;
  color: string;
  reorder_rank: number;
  position: number;
}
