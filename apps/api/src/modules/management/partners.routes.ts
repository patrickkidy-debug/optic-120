import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PaymentStatus, SaleStatus, SaleType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { requirePermission } from '../../middlewares/rbac-guard.js';
import { badRequest } from '../../lib/http-error.js';
import { recordAudit, requestMeta } from '../../lib/audit.js';

/**
 * Part des associés : résultat net d'un mois (toute l'entreprise, tous
 * magasins) et somme à verser à chaque associé selon son pourcentage.
 *
 * Net = encaissé auprès des clients + part assurances − dépenses du mois
 * (même formule que le « CA du mois net » du tableau de bord, sans plancher :
 * une perte est montrée telle quelle, et rien n'est alors à verser).
 */

const PAID_LIKE = [SaleStatus.PAID, SaleStatus.PARTIALLY_PAID, SaleStatus.CONFIRMED];

const partnerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  percent: z.number().min(0).max(100),
});
const partnersBodySchema = z.object({ partners: z.array(partnerSchema).max(20) });
type Partner = z.infer<typeof partnerSchema>;

function readPartners(raw: unknown): Partner[] {
  const parsed = z.array(partnerSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/** « 2026-12 » -> [1er décembre, 1er janvier[. Mois en cours par défaut. */
function monthRange(month?: string): { key: string; from: Date; to: Date } {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth();
  if (month) {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) throw badRequest('Mois invalide (format AAAA-MM)');
    y = Number(match[1]);
    m = Number(match[2]) - 1;
    if (m < 0 || m > 11) throw badRequest('Mois invalide (format AAAA-MM)');
  }
  const from = new Date(y, m, 1);
  const to = new Date(y, m + 1, 1);
  return { key: `${y}-${String(m + 1).padStart(2, '0')}`, from, to };
}

export async function partnersRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: requirePermission('finance.reports.view') }, async (req, reply) => {
    const tenantId = req.auth!.tenantId;
    const { key, from, to } = monthRange((req.query as { month?: string }).month);

    const [tenant, paidAgg, insuranceAgg, expenseAgg, byCategory] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { partners: true } }),
      prisma.payment.aggregate({
        where: {
          tenantId,
          status: PaymentStatus.SUCCESS,
          createdAt: { gte: from, lt: to },
          sale: { type: SaleType.SALE, status: { in: PAID_LIKE } },
        },
        _sum: { amount: true },
      }),
      prisma.sale.aggregate({
        where: { tenantId, type: SaleType.SALE, status: { in: PAID_LIKE }, createdAt: { gte: from, lt: to } },
        _sum: { insuranceAmount: true },
      }),
      prisma.expense.aggregate({
        where: { tenantId, date: { gte: from, lt: to }, cancelledAt: null },
        _sum: { amount: true },
      }),
      prisma.expense.groupBy({
        by: ['category'],
        where: { tenantId, date: { gte: from, lt: to }, cancelledAt: null },
        _sum: { amount: true },
      }),
    ]);

    const collected = Number(paidAgg._sum.amount ?? 0);
    const insurance = Number(insuranceAgg._sum.insuranceAmount ?? 0);
    const expenses = Number(expenseAgg._sum.amount ?? 0);
    const net = collected + insurance - expenses;
    const base = Math.max(0, net);
    const partners = readPartners(tenant?.partners).map((p) => ({
      ...p,
      amount: Math.round((base * p.percent) / 100),
    }));
    const totalPercent = partners.reduce((s, p) => s + p.percent, 0);
    const totalShares = partners.reduce((s, p) => s + p.amount, 0);

    return reply.send({
      month: key,
      collected,
      insurance,
      revenue: collected + insurance,
      expenses,
      byCategory: byCategory
        .map((c) => ({ category: c.category, total: Number(c._sum.amount ?? 0) }))
        .sort((a, b) => b.total - a.total),
      net,
      partners,
      totalPercent,
      totalShares,
      // Ce qui reste à l'entreprise après versement aux associés.
      remaining: base - totalShares,
    });
  });

  app.put('/', { preHandler: requirePermission('settings.branches.update') }, async (req, reply) => {
    const { partners } = partnersBodySchema.parse(req.body);
    const total = partners.reduce((s, p) => s + p.percent, 0);
    if (total > 100) throw badRequest('Le total des parts dépasse 100 %');
    await prisma.tenant.update({ where: { id: req.auth!.tenantId }, data: { partners } });
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PARTNERS_UPDATED',
      entity: 'Tenant',
      entityId: req.auth!.tenantId,
      metadata: { partners },
      ...requestMeta(req),
    });
    return reply.send({ partners });
  });
}
