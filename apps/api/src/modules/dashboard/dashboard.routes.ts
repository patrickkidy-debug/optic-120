import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { requirePermission, assertBranchAccess, isUnrestricted } from '../../middlewares/rbac-guard.js';
import { prisma } from '../../lib/prisma.js';
import { FOUNDER_EMAILS } from '../../lib/operators.js';
import { z } from 'zod';
import { getOpticalSettings } from '../../lib/optical-settings.js';
import {
  getDashboard,
  getAdminDashboard,
  getSeries,
  getActivity,
  getMonthTarget,
  type DashboardRange,
} from './dashboard.service.js';
import { getForecast } from './forecast.service.js';

async function canSeeGrossRevenue(req: FastifyRequest): Promise<boolean> {
  if (isUnrestricted(req)) return true;
  if (!req.auth!.permissions.has('finance.reports.view')) return false;
  const founder = await prisma.user.findFirst({
    where: { tenantId: req.auth!.tenantId, email: { in: FOUNDER_EMAILS, mode: 'insensitive' } },
    select: { id: true },
  });
  return !!founder;
}

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/', { preHandler: requirePermission('dashboard.view') }, async (req, reply) => {
    const q = req.query as { branchId?: string };
    if (q.branchId) assertBranchAccess(req, q.branchId);
    // Sans branchId : agrégat tous magasins (réservé aux rôles multi-magasin).
    const branchId = q.branchId ?? (req.auth!.allBranches ? undefined : req.auth!.branchIds[0]);
    const data = await getDashboard(req.auth!.tenantId, branchId);
    // CA brut du mois (avant dépenses) : réservé au fondateur et, dans ses
    // propres établissements, aux rôles ayant accès aux rapports financiers.
    const seesGross = await canSeeGrossRevenue(req);
    if (!seesGross) {
      delete (data as { monthRevenueGross?: number }).monthRevenueGross;
      delete (data as { monthExpenses?: number }).monthExpenses;
    }
    // Objectif du mois (CA brut, tous magasins) : mêmes personnes que le CA brut.
    const monthTarget = seesGross ? await getMonthTarget(req.auth!.tenantId) : null;
    const canEditTarget = isUnrestricted(req) || req.auth!.permissions.has('settings.branches.update');
    return reply.send({
      dashboard: {
        ...data,
        ...(monthTarget && (monthTarget.target > 0 || canEditTarget) ? { monthTarget, canEditTarget } : {}),
      },
    });
  });

  // Fixe l'objectif de CA d'un mois précis (0 = retour à l'objectif par défaut).
  const targetBody = z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    amount: z.number().min(0).max(10_000_000_000),
  });
  app.put('/monthly-target', { preHandler: requirePermission('settings.branches.update') }, async (req, reply) => {
    const { month, amount } = targetBody.parse(req.body);
    const tenantId = req.auth!.tenantId;
    const current = await getOpticalSettings(tenantId);
    const monthlyTargets = { ...(current.monthlyTargets ?? {}) };
    if (amount > 0) monthlyTargets[month] = Math.round(amount);
    else delete monthlyTargets[month];
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { opticalSettings: true } });
    const stored = (tenant?.opticalSettings ?? {}) as Record<string, unknown>;
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { opticalSettings: { ...stored, monthlyTargets } },
    });
    return reply.send({ monthTarget: await getMonthTarget(tenantId) });
  });

  const RANGES: DashboardRange[] = ['7d', '30d', '3m', '12m'];

  // Série multi-métrique (CA/ventes/encaissé/marge) pour le graphique interactif.
  app.get('/series', { preHandler: requirePermission('dashboard.view') }, async (req, reply) => {
    const q = req.query as { branchId?: string; range?: string };
    if (q.branchId) assertBranchAccess(req, q.branchId);
    const branchId = q.branchId ?? (req.auth!.allBranches ? undefined : req.auth!.branchIds[0]);
    const range = RANGES.includes(q.range as DashboardRange) ? (q.range as DashboardRange) : '7d';
    const series = await getSeries(req.auth!.tenantId, branchId, range);
    return reply.send({ series });
  });

  // Fil d'activité du jour (ventes, paiements, commandes labo, consultations, stock).
  app.get('/activity', { preHandler: requirePermission('dashboard.view') }, async (req, reply) => {
    const q = req.query as { branchId?: string };
    if (q.branchId) assertBranchAccess(req, q.branchId);
    const branchId = q.branchId ?? (req.auth!.allBranches ? undefined : req.auth!.branchIds[0]);
    const activity = await getActivity(req.auth!.tenantId, branchId);
    return reply.send({ activity });
  });

  // Analyse prédictive (prévision du CA, tendance, ruptures de stock à venir).
  app.get('/forecast', { preHandler: requirePermission('dashboard.view') }, async (req, reply) => {
    const q = req.query as { branchId?: string };
    if (q.branchId) assertBranchAccess(req, q.branchId);
    const branchId = q.branchId ?? (req.auth!.allBranches ? undefined : req.auth!.branchIds[0]);
    const forecast = await getForecast(req.auth!.tenantId, branchId);
    return reply.send({ forecast });
  });

  // Vue enrichie administrateur (par magasin, vendeurs, équipe, finance).
  app.get('/admin', { preHandler: requirePermission('finance.expenses.view') }, async (req, reply) => {
    const data = await getAdminDashboard(req.auth!.tenantId, {
      allBranches: req.auth!.allBranches,
      branchIds: req.auth!.branchIds,
    });
    return reply.send({ admin: data });
  });
}
