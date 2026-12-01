import express from 'express';
import pg from 'pg';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAssistantRouter } from './routes/assistant.routes.js';
import { createFlowRouter } from './routes/flow.routes.js';
import { createNotaRouter } from './routes/nota.routes.js';
import { postDataAi } from './services/data-ai.service.js';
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

const db = new pg.Pool({ connectionString: DATABASE_URL });
const app = express();
const openApiDocument = YAML.load(
  fileURLToPath(new URL('../../openapi.yaml', import.meta.url)),
);
app.use(express.json());
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
// Interface Nota (ADR 0005) : moteur de règles et store du prototype sur PostgreSQL, Qwen via ia/
const nota = NotaService.start(db);
nota.catch((error: unknown) => console.error('Nota indisponible :', error));
app.use('/api', createNotaRouter(nota));
// Parcours client : demande, propositions, échantillon, commande, suivi
app.use('/api', createFlowRouter(db));
// Ancien parcours conversationnel (/api/brief, /api/match), utilisé par npm run demo:check
app.use('/api', createAssistantRouter());

// En production, l'API sert aussi le front compilé (une seule adresse à donner au jury)
const { WEB_DIST } = process.env;
if (WEB_DIST && existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
}

app.get('/api/health', async (_req, res) => {
  const { rows } = await db.query('SELECT version()');
  res.json({ status: 'ok', db: rows[0].version, ai: Boolean(DATA_AI_URL) });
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
      error instanceof OllamaUnavailableError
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
        error instanceof OllamaUnavailableError
          ? error.message
          : status < 500
            ? 'Requête invalide.'
            : 'Erreur interne du serveur.',
    });
  },
);

// Sans adresse, Node écoute sur toutes les interfaces : joignable hors du conteneur
app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`));
