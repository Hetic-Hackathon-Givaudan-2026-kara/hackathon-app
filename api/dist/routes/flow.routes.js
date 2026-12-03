// Parcours client (écran de référence) : comprendre la demande, proposer, échantillon, commande, suivi.
// Contrat identique au prototype validé par l'équipe ; l'intelligence vient du service IA (ia/).
import { Router } from 'express';
import { APPLICATIONS, FAMILIES, STATUSES, applyAnswer, emptyCriteria, expertSummary, extractCriteria, mergeCriteria, nextQuestion, precision, questionCount, rank, } from '../assistant.js';
import { postDataAi } from '../services/data-ai.service.js';
const CLIENT_ID = 1; // Démo : un seul client connecté, Julien
const REQUEST_SQL = `SELECT r.*, f.code AS flavor_code, f.name AS flavor_name,
  (SELECT json_agg(e ORDER BY e.created_at) FROM status_events e
    WHERE e.subject = 'request' AND e.subject_id = r.id) AS events
  FROM requests r LEFT JOIN flavors f ON f.id = r.flavor_id`;
const ORDER_SQL = `SELECT o.*, f.code AS flavor_code, f.name AS flavor_name,
  (SELECT json_agg(e ORDER BY e.created_at) FROM status_events e
    WHERE e.subject = 'order' AND e.subject_id = o.id) AS events
  FROM orders o JOIN flavors f ON f.id = o.flavor_id`;
function toCriteria(raw) {
    const c = (raw ?? {});
    return {
        ...emptyCriteria(),
        ...c,
        notes: Array.isArray(c.notes) ? c.notes.map(String) : [],
        skipped: Array.isArray(c.skipped) ? c.skipped : [],
        custom: Boolean(c.custom),
    };
}
// Qwen (via le service IA) complète la lecture par règles : famille confirmée par la
// recherche vectorielle, application. Sans service IA, la lecture par règles suffit.
async function extractWithAI(text) {
    try {
        const ai = await postDataAi('/criteria', {
            text,
            families: Object.keys(FAMILIES),
            applications: Object.keys(APPLICATIONS),
        });
        const out = {};
        if (ai.family && ai.family in FAMILIES)
            out.family = ai.family;
        if (ai.application && ai.application in APPLICATIONS)
            out.application = ai.application;
        return out;
    }
    catch (error) {
        console.warn('Service IA indisponible, lecture par règles seule :', error);
        return {};
    }
}
// Proximité sémantique demande / fiches (RAG) ; vide si le service IA ne répond pas
async function similarity(text, catalog) {
    if (!text)
        return {};
    try {
        return await postDataAi('/similarity', {
            text,
            codes: catalog.map((f) => f.code),
        });
    }
    catch (error) {
        console.warn('Similarité indisponible :', error);
        return {};
    }
}
export function createFlowRouter(db) {
    const router = Router();
    async function flavors() {
        const { rows } = await db.query('SELECT * FROM flavors ORDER BY id');
        return rows;
    }
    async function logStatus(subject, id, status) {
        await db.query('INSERT INTO status_events (subject, subject_id, status) VALUES ($1, $2, $3)', [subject, id, status]);
    }
    // Démo : simule l'avancement côté Givaudan (préparation, expédition…)
    async function advance(table, id) {
        const { rows } = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [
            id,
        ]);
        const row = rows[0];
        if (!row)
            return null;
        const steps = table === 'orders'
            ? STATUSES.order
            : STATUSES[row.kind];
        const next = steps[steps.indexOf(row.status) + 1];
        if (!next)
            return row;
        await db.query(`UPDATE ${table} SET status = $1, updated_at = now() WHERE id = $2`, [next, id]);
        await logStatus(table === 'orders' ? 'order' : 'request', id, next);
        return { ...row, status: next };
    }
    router.get('/client', async (_req, res) => {
        const { rows } = await db.query('SELECT * FROM clients WHERE id = $1', [
            CLIENT_ID,
        ]);
        res.json(rows[0]);
    });
    // Comprend la demande et renvoie la prochaine question (ou aucune)
    router.post('/assistant/analyze', async (req, res) => {
        const text = String(req.body?.text ?? '')
            .trim()
            .slice(0, 2000);
        let criteria = toCriteria(req.body?.criteria);
        if (text) {
            criteria = mergeCriteria(criteria, extractCriteria(text));
            criteria = mergeCriteria(criteria, await extractWithAI(text));
        }
        const answer = req.body?.answer;
        if (answer?.key) {
            criteria = applyAnswer(criteria, answer.key, answer.value ?? null);
        }
        res.json({
            criteria,
            precision: precision(criteria),
            question: nextQuestion(criteria),
            progress: questionCount(criteria),
        });
    });
    // Recherche dans le catalogue : critères + proximité sémantique (RAG)
    router.post('/catalog/search', async (req, res) => {
        const query = String(req.body?.query ?? '')
            .trim()
            .slice(0, 2000);
        let criteria = toCriteria(req.body?.criteria);
        if (query)
            criteria = mergeCriteria(criteria, extractCriteria(query));
        const catalog = await flavors();
        const references = criteria.custom
            ? []
            : rank(catalog, criteria, await similarity(query, catalog));
        res.json({
            criteria,
            references,
            // Nombre de fiches parcourues, affiché pendant l'animation du labo
            scanned: catalog.length,
            expert: references.length === 0,
            summary: expertSummary(query, criteria),
        });
    });
    router.get('/catalog/:code', async (req, res) => {
        const { rows } = await db.query('SELECT * FROM flavors WHERE code = $1', [
            req.params.code,
        ]);
        if (!rows[0]) {
            res.status(404).json({ error: 'Référence inconnue' });
            return;
        }
        res.json(rows[0]);
    });
    router.get('/requests', async (_req, res) => {
        const { rows } = await db.query(`${REQUEST_SQL} WHERE r.client_id = $1 ORDER BY r.created_at DESC`, [CLIENT_ID]);
        res.json(rows);
    });
    router.get('/requests/:id', async (req, res) => {
        const { rows } = await db.query(`${REQUEST_SQL} WHERE r.id = $1`, [
            Number(req.params.id),
        ]);
        if (!rows[0]) {
            res.status(404).json({ error: 'Demande introuvable' });
            return;
        }
        res.json(rows[0]);
    });
    // Demande d'échantillon (référence du catalogue) ou relais expert (création)
    router.post('/requests', async (req, res) => {
        const kind = req.body?.kind;
        const need = String(req.body?.need ?? '')
            .trim()
            .slice(0, 2000);
        const flavorId = req.body?.flavorId ? Number(req.body.flavorId) : null;
        if (!['sample', 'expert'].includes(kind) || !need) {
            res.status(400).json({ error: 'Type de demande ou besoin manquant' });
            return;
        }
        if (kind === 'sample' && !flavorId) {
            res
                .status(400)
                .json({ error: 'Référence manquante pour un échantillon' });
            return;
        }
        const status = STATUSES[kind][0];
        const { rows } = await db.query(`INSERT INTO requests (client_id, kind, need, criteria, flavor_id, address, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [
            CLIENT_ID,
            kind,
            need,
            JSON.stringify(toCriteria(req.body?.criteria)),
            flavorId,
            req.body?.address ?? null,
            status,
        ]);
        await logStatus('request', rows[0].id, status);
        const created = await db.query(`${REQUEST_SQL} WHERE r.id = $1`, [
            rows[0].id,
        ]);
        res.status(201).json(created.rows[0]);
    });
    // Avis du client sur l'échantillon reçu
    router.patch('/requests/:id', async (req, res) => {
        const feedback = Array.isArray(req.body?.feedback)
            ? req.body.feedback.map(String)
            : null;
        const { rowCount } = await db.query('UPDATE requests SET feedback = $1, updated_at = now() WHERE id = $2', [feedback, Number(req.params.id)]);
        if (!rowCount) {
            res.status(404).json({ error: 'Demande introuvable' });
            return;
        }
        const { rows } = await db.query(`${REQUEST_SQL} WHERE r.id = $1`, [
            Number(req.params.id),
        ]);
        res.json(rows[0]);
    });
    router.post('/requests/:id/advance', async (req, res) => {
        const row = await advance('requests', Number(req.params.id));
        if (!row) {
            res.status(404).json({ error: 'Demande introuvable' });
            return;
        }
        res.json(row);
    });
    router.get('/orders', async (_req, res) => {
        const { rows } = await db.query(`${ORDER_SQL} WHERE o.client_id = $1 ORDER BY o.created_at DESC`, [CLIENT_ID]);
        res.json(rows);
    });
    router.get('/orders/:id', async (req, res) => {
        const { rows } = await db.query(`${ORDER_SQL} WHERE o.id = $1`, [
            Number(req.params.id),
        ]);
        if (!rows[0]) {
            res.status(404).json({ error: 'Commande introuvable' });
            return;
        }
        res.json(rows[0]);
    });
    // Commande d'une référence. Prix et délai : jamais calculés ici, confirmés par Givaudan
    router.post('/orders', async (req, res) => {
        const flavorId = Number(req.body?.flavorId);
        const quantity = Number(req.body?.quantityKg);
        const packaging = String(req.body?.packaging ?? '')
            .trim()
            .slice(0, 200);
        const address = String(req.body?.address ?? '')
            .trim()
            .slice(0, 300);
        if (!flavorId || !(quantity > 0) || !packaging || !address) {
            res.status(400).json({
                error: 'Référence, quantité, conditionnement et adresse requis',
            });
            return;
        }
        const { rows } = await db.query(`INSERT INTO orders (client_id, request_id, flavor_id, quantity_kg, packaging, address, internal_ref, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [
            CLIENT_ID,
            req.body?.requestId ? Number(req.body.requestId) : null,
            flavorId,
            quantity,
            packaging,
            address,
            req.body?.internalRef || null,
            STATUSES.order[0],
        ]);
        await logStatus('order', rows[0].id, STATUSES.order[0]);
        const created = await db.query(`${ORDER_SQL} WHERE o.id = $1`, [
            rows[0].id,
        ]);
        res.status(201).json(created.rows[0]);
    });
    router.post('/orders/:id/advance', async (req, res) => {
        const row = await advance('orders', Number(req.params.id));
        if (!row) {
            res.status(404).json({ error: 'Commande introuvable' });
            return;
        }
        res.json(row);
    });
    return router;
}
