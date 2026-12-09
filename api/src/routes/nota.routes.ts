// Interface Nota (ADR 0005) : catalogue et état pour le front, compréhension par Qwen, actions du store.
// Contrat : openapi.yaml (tag « nota »).
import { Router, type Request, type Response } from 'express';
import {
  ACTIONS,
  type Action,
  type NotaService,
} from '../services/nota.service.js';

const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;

function text(value: unknown, max: number): string | null {
  const t = typeof value === 'string' ? value.trim() : '';
  return t && t.length <= max ? t : null;
}

function lang(value: unknown): string | null {
  return typeof value === 'string' && LANG.test(value)
    ? value.slice(0, 2)
    : null;
}

function isDbConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code =
    'code' in error && typeof error.code === 'string' ? error.code : '';
  if (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '57P03' ||
    code.startsWith('08')
  ) {
    return true;
  }
  return error instanceof Error && /timeout/i.test(error.message);
}

export type NotaAvailability = () => {
  service: NotaService | null;
  error: string | null;
};

export function createNotaRouter(getNota: NotaAvailability): Router {
  const router = Router();

  // Tant que le service n'a pas chargé la base, les routes répondent 503 avec la raison
  function service(res: Response): NotaService | null {
    const { service: nota, error } = getNota();
    if (!nota) {
      res.status(503).json({
        error: `Nota indisponible : ${error ?? 'en attente de la base.'}`,
      });
      return null;
    }
    return nota;
  }

  router.get('/nota/bootstrap', async (_req: Request, res: Response) => {
    const nota = service(res);
    if (!nota) return;
    res.json({ catalog: nota.catalog, ...nota.snapshot() });
  });

  router.get('/nota/state', async (_req: Request, res: Response) => {
    const nota = service(res);
    if (!nota) return;
    res.json(nota.snapshot());
  });

  router.post('/nota/understand', async (req: Request, res: Response) => {
    const nota = service(res);
    if (!nota) return;
    const demand = text(req.body?.text, 2000);
    if (!demand) {
      res.status(400).json({
        error: 'Demande vide ou trop longue (2000 caractères au plus).',
      });
      return;
    }
    res.json({ ai: await nota.understand(demand, lang(req.body?.lang)) });
  });

  router.post('/nota/suggest', async (req: Request, res: Response) => {
    const nota = service(res);
    if (!nota) return;
    const slot = text(req.body?.slot, 30);
    const value = text(req.body?.text, 200);
    if (!slot || !value) {
      res.status(400).json({ error: 'Critère et saisie obligatoires.' });
      return;
    }
    res.json({ ai: await nota.suggest(slot, value, lang(req.body?.lang)) });
  });

  router.post('/nota/actions', async (req: Request, res: Response) => {
    const nota = service(res);
    if (!nota) return;
    const action = req.body?.action as Action;
    const args: unknown = req.body?.args ?? [];
    if (!ACTIONS.includes(action) || !Array.isArray(args) || args.length > 4) {
      res.status(400).json({
        error: `Action refusée. Actions permises : ${ACTIONS.join(', ')}.`,
      });
      return;
    }
    try {
      res.json(await nota.apply(action, args));
    } catch (error) {
      if (isDbConnectionError(error)) {
        res.status(503).json({
          error: `Enregistrement impossible : ${error instanceof Error ? error.message : String(error)}`,
        });
        return;
      }
      throw error;
    }
  });

  return router;
}
