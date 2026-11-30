import { Router } from 'express';
import type { Response } from 'express';
import { DataAiError, postDataAi } from '../services/data-ai.service.js';

const briefFields = [
  'application',
  'profil_olfactif',
  'volume',
  'prix_cible',
  'allergenes',
  'contraintes',
] as const;

// Assistant conversationnel : l'intelligence est déléguée au service IA (ia/)
export function createAssistantRouter() {
  const router = Router();

  router.post('/brief', async (request, response) => {
    const body = isRecord(request.body) ? request.body : {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      response.status(400).json({ error: 'Le champ message est requis.' });
      return;
    }
    const brief = parseBrief(body.brief);
    if (!brief) {
      response.status(400).json({ error: 'Le brief est invalide.' });
      return;
    }
    await forward(response, '/brief', { message, brief });
  });

  router.post('/match', async (request, response) => {
    const body = isRecord(request.body) ? request.body : {};
    const brief = parseBrief(body.brief);
    if (!brief) {
      response.status(400).json({ error: 'Le brief est invalide.' });
      return;
    }
    await forward(response, '/match', { brief });
  });

  return router;
}

async function forward(response: Response, path: string, body: unknown) {
  try {
    response.json(await postDataAi(path, body));
  } catch (error) {
    if (error instanceof DataAiError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
}

function parseBrief(value: unknown): Record<string, string | null> | null {
  if (value === undefined) value = {};
  if (!isRecord(value)) return null;
  const brief: Record<string, string | null> = {};
  for (const field of briefFields) {
    const fieldValue = value[field];
    if (
      fieldValue !== undefined &&
      fieldValue !== null &&
      typeof fieldValue !== 'string'
    ) {
      return null;
    }
    brief[field] = fieldValue ?? null;
  }
  return brief;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
