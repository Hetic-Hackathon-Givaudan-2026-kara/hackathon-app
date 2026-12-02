// Appels à l'API Express (contrat : openapi.yaml, tag Nota). Le proxy Vite envoie /api vers le port 3000.

export type StoreSnapshot = {
  account: unknown;
  requests: { id: string }[];
  orders: { id: string }[];
  [key: string]: unknown;
};

export type Bootstrap = {
  catalog: Record<string, unknown>[];
  state: StoreSnapshot;
  version: number;
};

export type AiCriteria =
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

export type AiSuggestion =
  | { used: true; value: string | null; confident: boolean; model: string }
  | { used: false; error: string };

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

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error =
      data && typeof data === 'object' && 'error' in data
        ? String(data.error)
        : `Erreur ${response.status}`;
    throw new Error(error);
  }
  return data as T;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const getBootstrap = () => request<Bootstrap>('/nota/bootstrap');

export const getState = () =>
  request<{ state: StoreSnapshot; version: number }>('/nota/state');

export const runAction = (action: Action, args: unknown[]) =>
  request<{ id: string | null; state: StoreSnapshot; version: number }>(
    '/nota/actions',
    { action, args },
  );

/* ADR 0005 — client du modèle (Qwen via l'API), exposé à l'interface sous window.NotaAI.
   Une même demande n'est lue qu'une fois ; un échec est gardé 20 s puis la lecture est retentée. */
const FAILURE_TTL = 20_000;
const readings = new Map<string, { result: AiCriteria; at: number }>();
const pending = new Map<string, Promise<AiCriteria>>();
let modelName = 'Qwen';

function peek(text: string): AiCriteria | null {
  const hit = readings.get(text.trim());
  if (!hit) return null;
  if (!hit.result.used && Date.now() - hit.at > FAILURE_TTL) {
    readings.delete(text.trim());
    return null;
  }
  return hit.result;
}

function understand(text: string, lang: string): Promise<AiCriteria> {
  const key = text.trim();
  const known = peek(key);
  if (known) return Promise.resolve(known);
  const running = pending.get(key);
  if (running) return running;
  const call = request<{ ai: AiCriteria }>('/nota/understand', {
    text: key,
    lang,
  })
    .then((data) => data.ai)
    .catch((error: unknown): AiCriteria => ({
      used: false,
      error: message(error),
    }))
    .then((result) => {
      if (result.used) modelName = result.model;
      else console.warn('Lecture par le modèle impossible :', result.error);
      readings.set(key, { result, at: Date.now() });
      pending.delete(key);
      return result;
    });
  pending.set(key, call);
  return call;
}

function suggest(
  slot: string,
  text: string,
  lang: string,
): Promise<AiSuggestion> {
  return request<{ ai: AiSuggestion }>('/nota/suggest', { slot, text, lang })
    .then((data) => {
      if (data.ai.used) modelName = data.ai.model;
      return data.ai;
    })
    .catch((error: unknown) => ({ used: false, error: message(error) }));
}

export const notaAI = {
  model: () => modelName,
  peek,
  understand,
  suggest,
};
