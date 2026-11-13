import { Router } from 'express';
import type { Pool } from 'pg';

export const orderStatuses = ['Envoyée', 'Confirmée', 'Expédiée', 'Livrée'];

const orderColumns = `o.id, o.reference_id, o.client_name, o.quantity_kg, o.packaging,
  o.shipping_address, o.internal_reference, o.status, o.created_at,
  c.ref_code AS reference_code, c.name AS reference_name`;

// Commandes de production, passées après la validation d'un échantillon
export function createOrdersRouter(db: Pool) {
  const router = Router();

  router.get('/', async (_request, response) => {
    const { rows } = await db.query(
      `SELECT ${orderColumns}
         FROM orders o JOIN catalog_items c ON c.id = o.reference_id
        ORDER BY o.id DESC
        LIMIT 20`,
    );
    response.json(rows);
  });

  router.post('/', async (request, response) => {
    const body = isRecord(request.body) ? request.body : {};
    const allowed = [
      'reference_id',
      'client_name',
      'quantity_kg',
      'packaging',
      'shipping_address',
      'internal_reference',
    ];
    if (Object.keys(body).some((field) => !allowed.includes(field))) {
      response
        .status(400)
        .json({ error: 'La requête contient des champs inconnus.' });
      return;
    }
    const referenceId = body.reference_id;
    const quantity = body.quantity_kg;
    const packaging = text(body.packaging, 200);
    const address = text(body.shipping_address, 300);
    const clientName = text(body.client_name, 100);
    const internalReference = text(body.internal_reference, 100);

    if (!isPositiveInteger(referenceId)) {
      response
        .status(400)
        .json({ error: 'reference_id doit être un entier positif.' });
      return;
    }
    if (!isPositiveInteger(quantity) || quantity > 1_000_000) {
      response.status(400).json({
        error: 'quantity_kg doit être un entier positif (en kg).',
      });
      return;
    }
    if (!packaging || !address) {
      response.status(400).json({
        error: 'packaging et shipping_address sont requis.',
      });
      return;
    }

    const { rows: references } = await db.query(
      'SELECT id FROM catalog_items WHERE id = $1',
      [referenceId],
    );
    if (references.length === 0) {
      response.status(404).json({ error: 'Référence catalogue introuvable.' });
      return;
    }

    const { rows } = await db.query(
      `WITH created AS (
         INSERT INTO orders
           (reference_id, client_name, quantity_kg, packaging, shipping_address, internal_reference)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *
       )
       SELECT ${orderColumns.replaceAll('o.', 'created.')}
         FROM created JOIN catalog_items c ON c.id = created.reference_id`,
      [
        referenceId,
        clientName,
        quantity,
        packaging,
        address,
        internalReference,
      ],
    );
    response.status(201).json(rows[0]);
  });

  router.patch('/:id/status', async (request, response) => {
    const id = /^[1-9]\d*$/.test(request.params.id)
      ? Number(request.params.id)
      : null;
    const status = isRecord(request.body) ? request.body.status : undefined;
    if (id === null) {
      response.status(400).json({ error: 'id doit être un entier positif.' });
      return;
    }
    if (typeof status !== 'string' || !orderStatuses.includes(status)) {
      response.status(400).json({
        error: `status doit valoir ${orderStatuses.join(', ')}.`,
      });
      return;
    }
    const { rows } = await db.query(
      'UPDATE orders SET status = $1 WHERE id = $2 RETURNING id, status',
      [status, id],
    );
    if (rows.length === 0) {
      response.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    response.json(rows[0]);
  });

  return router;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
