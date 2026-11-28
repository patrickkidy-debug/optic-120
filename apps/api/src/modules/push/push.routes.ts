import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { forbidden } from '../../lib/http-error.js';
import * as push from './push.service.js';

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
    const allowed = req.auth!.roleCode === push.PUSH_ROLE;
    return reply.send({
      enabled: push.pushEnabled(),
      publicKey: push.pushPublicKey(),
      allowed,
      devices: allowed ? await push.countDevices(req.auth!.userId) : 0,
    });
  });

  app.post('/subscribe', async (req, reply) => {
    if (req.auth!.roleCode !== push.PUSH_ROLE) {
      throw forbidden("Seul l'administrateur reçoit les notifications de vente");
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
    if (req.auth!.roleCode !== push.PUSH_ROLE) {
      throw forbidden("Seul l'administrateur reçoit les notifications de vente");
    }
    const sent = await push.sendTest(req.auth!.userId);
    return reply.send({ sent });
  });
}
