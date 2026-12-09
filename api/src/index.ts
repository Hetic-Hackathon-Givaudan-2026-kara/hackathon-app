import express from 'express';
import pg from 'pg';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAssistantRouter } from './routes/assistant.routes.js';
import { createFlowRouter } from './routes/flow.routes.js';
import { createNotaRouter } from './routes/nota.routes.js';
import { DataAiError, postDataAi } from './services/data-ai.service.js';
import { NotaService } from './services/nota.service.js';
import { OllamaUnavailableError } from './services/ollama.service.js';

// En dev, la configuration vient de api/.env ; en production, de l'hébergeur
try {
  process.loadEnvFile();
} catch {
  // Pas de .env : on garde l'environnement tel quel
}

const { DATABASE_URL, AI_BASE_URL, AI_MODEL, AI_API_KEY = '' } = process.env;
// L'API de l'équipe Data/IA (ia/) : si elle est configurée, elle remplace le fournisseur
const { DATA_AI_URL } = process.env;
const PORT = Number(process.env.PORT ?? 3000);

const db = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15_000,
});
db.on('error', (error) => {
  console.error('Erreur pool PostgreSQL :', error.message);
});

const app = express();
const openApiDocument = YAML.load(
  fileURLToPath(new URL('../../openapi.yaml', import.meta.url)),
);
app.use(express.json());
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
// Interface Nota (ADR 0005) : moteur de règles et store du prototype sur PostgreSQL, Qwen via ia/
let notaService: NotaService | null = null;
let notaError: string | null = 'Initialisation en cours.';
const RETRY_DELAYS_MS = [5_000, 10_000, 20_000];

async function startNotaWithRetry(): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      notaService = await NotaService.start(db);
      notaError = null;
      console.log(`Nota prêt (tentative ${attempt}).`);
      return;
    } catch (error) {
      notaError = error instanceof Error ? error.message : String(error);
      const delayMs = RETRY_DELAYS_MS[attempt - 1] ?? 30_000;
      console.warn(
        `Nota indisponible (tentative ${attempt}), nouvel essai dans ${delayMs / 1000} s : ${notaError}`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
void startNotaWithRetry();
app.use(
  '/api',
  createNotaRouter(() => ({ service: notaService, error: notaError })),
);
// Parcours client : demande, propositions, échantillon, commande, suivi
app.use('/api', createFlowRouter(db));
// Ancien parcours conversationnel (/api/brief, /api/match), utilisé par npm run demo:check
app.use('/api', createAssistantRouter());

// En production, l'API sert aussi le front compilé (une seule adresse à donner au jury)
const { WEB_DIST } = process.env;
if (WEB_DIST && existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/health/db', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', db: true });
  } catch (error) {
    console.error('Erreur santé DB :', error);
    res.status(503).json({ status: 'error', db: false });
  }
});

app.get('/api/questions', async (_req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM questions ORDER BY id DESC LIMIT 10',
  );
  res.json(rows);
});

app.post('/api/questions', async (req, res) => {
  const question = String(req.body?.question ?? '').trim();
  if (!question) {
    res.status(400).json({ error: 'Question manquante' });
    return;
  }
  const answer = DATA_AI_URL
    ? await askDataTeam(question)
    : await ask(question);
  const { rows } = await db.query(
    'INSERT INTO questions (question, answer) VALUES ($1, $2) RETURNING *',
    [question, answer],
  );
  res.status(201).json(rows[0]);
});

// Même appel pour Ollama, Mistral, OpenAI… : seule la configuration change
async function ask(question: string): Promise<string> {
  if (!AI_BASE_URL || !AI_MODEL) {
    throw new DataAiError('Service IA indisponible.', 503);
  }
  const response = await fetch(`${AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [{ role: 'user', content: question }],
    }),
  });
  if (!response.ok) {
    throw new Error(`IA : ${response.status} ${await response.text()}`);
  }
  const data = await response.json();
  return data.choices[0].message.content;
}
// Le service IA de l'équipe Data répond à partir de sa base de connaissances (RAG)
async function askDataTeam(question: string): Promise<string> {
  const data = await postDataAi<{ answer: string }>('/answer', { question });
  return data.answer;
}

app.use(
  (
    error: unknown,
    _request: express.Request,
    response: express.Response,
    next: express.NextFunction,
  ) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    const status =
      error instanceof OllamaUnavailableError || error instanceof DataAiError
        ? error.status
        : typeof error === 'object' &&
            error !== null &&
            'status' in error &&
            typeof error.status === 'number' &&
            error.status >= 400 &&
            error.status < 500
          ? error.status
          : 500;
    console.error('Erreur API :', error);
    response.status(status).json({
      error:
        error instanceof OllamaUnavailableError || error instanceof DataAiError
          ? error.message
          : status < 500
            ? 'Requête invalide.'
            : 'Erreur interne du serveur.',
    });
  },
);

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(PORT, '0.0.0.0', () =>
  console.log(`API sur http://0.0.0.0:${PORT}`),
);
