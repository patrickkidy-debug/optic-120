import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { forbidden } from '../../lib/http-error.js';
import * as push from './push.service.js';
import { leadsEnabled } from '../leads/lead-automation.js';
import type { FastifyRequest } from 'fastify';

/**
 * Administrateurs : ventes et prospects. Dans la boutique LUNEO, les comptes
 * qui voient les clients (la commerciale) reçoivent aussi les prospects et le
 * programme du matin.
 */
async function mayReceive(req: FastifyRequest): Promise<boolean> {
  if (push.canPush(req.auth!.roleCode)) return true;
  if (!req.auth!.permissions.has('optique.customers.view')) return false;
  return leadsEnabled(req.auth!.tenantId);
}

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(300),
    auth: z.string().min(8).max(100),
  }),
});

const endpointSchema = z.object({ endpoint: z.string().url().max(1000) });

/** Notifications de vente sur téléphone : réservées aux administrateurs. */
export async function pushRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/config', async (req, reply) => {
    const allowed = await mayReceive(req);
    return reply.send({
      enabled: push.pushEnabled(),
      publicKey: push.pushPublicKey(),
      allowed,
      devices: allowed ? await push.countDevices(req.auth!.userId) : 0,
    });
  });

  app.post('/subscribe', async (req, reply) => {
    if (!(await mayReceive(req))) {
      throw forbidden("Votre rôle ne reçoit pas les notifications");
    }
    const sub = subscriptionSchema.parse(req.body);
    await push.saveSubscription(req.auth!.tenantId, req.auth!.userId, sub, req.headers['user-agent']);
    return reply.status(201).send({ ok: true });
  });

  app.post('/unsubscribe', async (req, reply) => {
    const { endpoint } = endpointSchema.parse(req.body);
    await push.removeSubscription(req.auth!.userId, endpoint);
    return reply.send({ ok: true });
  });

  app.post('/test', async (req, reply) => {
    if (!(await mayReceive(req))) {
      throw forbidden("Votre rôle ne reçoit pas les notifications");
    }
    const sent = await push.sendTest(req.auth!.userId);
    return reply.send({ sent });
  });
}
