import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  planUpsertSchema,
  SubscriptionStatus,
  operatorCreateSchema,
  userActiveSchema,
  userEmailSchema,
  type PartnerStatus,
  type PartnerCommissionStatus,
  partnerUpdateStatusSchema,
  partnerUpdateTierSchema,
  partnerCommissionRuleUpsertSchema,
  partnerCommissionActionSchema,
  renewalTemplateSchema,
  announcementUpsertSchema,
} from '@oculo/shared-types';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { forbidden, notFound, badRequest } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { recordAudit, requestMeta } from '../../lib/audit.js';
import * as billing from './billing.service.js';
import * as platform from './platform.service.js';
import { invoicingRoutes } from './invoicing.routes.js';
import * as console_ from './console.service.js';
import * as renewalsService from './renewals.service.js';
import { getPaymentProviderStatus } from './platform-provider.js';
import * as announcements from '../announcements/announcements.service.js';
import * as partners from '../partners/partner.service.js';
import * as support from '../support/support.service.js';
import { getEngagementForFounder } from '../demo/demo-video.service.js';
import { getOperatorEmails, isEnvOperator } from '../../lib/operators.js';
import { getAllTenantsSummary } from '../store-setup/store-setup.service.js';

/** Garde opérateur : réservé aux emails déclarés comme administrateurs plateforme. */
async function requirePlatformOperator(req: FastifyRequest): Promise<void> {
  const email = req.auth?.email?.toLowerCase();
  if (!email || !getOperatorEmails().has(email)) {
    throw forbidden('Réservé aux opérateurs de la plateforme');
  }
}

/** Action d'audit tracant la diffusion WhatsApp d'une annonce a un etablissement. */
const ANNOUNCEMENT_NOTIFIED_ACTION = 'PLATFORM_ANNOUNCEMENT_NOTIFIED';

export async function platformRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', requirePlatformOperator);

  // Facturation (§3). Greffon ENFANT : il herite des deux gardes ci-dessus,
  // donc aucune de ses routes n'est accessible hors console fondateur.
  await app.register(invoicingRoutes, { prefix: '/billing' });

  /**
   * Vue d'ensemble du fondateur : tous les compteurs de la page d'accueil en
   * UNE requete. Les repartir en cinq appels donnerait cinq instantanes
   * differents, donc des chiffres qui ne s'additionnent pas.
   */
  app.get('/overview', async (req, reply) => {
    const { from, to } = req.query as { from?: string; to?: string };
    return reply.send({ overview: await console_.getFounderOverview({ from, to }) });
  });

  // Recherche transversale de la console (§27).
  app.get('/search', async (req, reply) => {
    const { q } = req.query as { q?: string };
    return reply.send({ results: await console_.searchPlatform(q ?? '') });
  });

  // Etablissements : liste paginee et fiche.
  app.get('/tenants', async (req, reply) => {
    const q = req.query as { search?: string; state?: string; page?: string; pageSize?: string };
    return reply.send(
      await console_.listPlatformTenants({
        search: q.search,
        state: q.state as never,
        page: q.page ? Number(q.page) : undefined,
        pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      }),
    );
  });

  app.get('/tenants/:tenantId', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const tenant = await console_.getPlatformTenant(tenantId);
    if (!tenant) throw notFound('Etablissement introuvable');
    return reply.send({ tenant });
  });

  // Indicateurs clés (console fondateur).
  app.get('/stats', async (_req, reply) => {
    const stats = await billing.getPlatformStats();
    return reply.send({ stats });
  });

  // Progression de l'assistant "Configuration boutique" pour tous les tenants
  // (hors démo) : qui a configuré sa boutique, à quelle étape / quel pourcentage.
  app.get('/store-setup', async (_req, reply) => {
    const tenants = await getAllTenantsSummary();
    return reply.send({ tenants });
  });

  // Notifications de la console fondateur (ex. nouvel établissement).
  app.get('/notifications', async (_req, reply) => {
    return reply.send(await platform.listNotifications());
  });

  app.post('/notifications/read', async (req, reply) => {
    const { ids } = (req.body ?? {}) as { ids?: string[] };
    await platform.markNotificationsRead(ids);
    return reply.send({ ok: true });
  });

  // Durée de l'essai gratuit offert aux nouveaux inscrits (réglable, effet immédiat).
  app.get('/settings/trial', async (_req, reply) => {
    return reply.send({ minutes: await billing.getTrialDurationMinutes() });
  });

  app.patch('/settings/trial', async (req, reply) => {
    const { minutes } = (req.body ?? {}) as { minutes?: number };
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) {
      throw badRequest('minutes doit être un nombre positif');
    }
    const saved = await billing.setTrialDurationMinutes(Math.round(minutes));
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_TRIAL_DURATION_UPDATED',
      metadata: { minutes: saved },
      ...requestMeta(req),
    });
    return reply.send({ minutes: saved });
  });

  // Liste des utilisateurs de toute la plateforme (suivi).
  /**
   * Liste paginee cote serveur. Les anciens appels sans parametre recoivent la
   * premiere page : la reponse porte desormais `users`, `total`, `page` et
   * `pageSize` la ou elle ne portait que `users`, donc l'ancien lecteur
   * continue de fonctionner.
   */
  app.get('/users/paged', async (req, reply) => {
    const q = req.query as { search?: string; filter?: string; page?: string; pageSize?: string; sort?: string };
    return reply.send(
      await console_.listPlatformUsers({
        search: q.search,
        filter: q.filter as never,
        sort: q.sort === 'activity' ? 'activity' : 'recent',
        page: q.page ? Number(q.page) : undefined,
        pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      }),
    );
  });

  // Activité en temps réel (en ligne maintenant, fil des connexions).
  app.get('/users/activity', async (_req, reply) => {
    return reply.send(await console_.getUsersActivity());
  });

  app.get('/users', async (_req, reply) => {
    const users = await billing.listAllUsers();
    return reply.send({ users });
  });

  // Paiements manuels en attente de confirmation.
  app.get('/payments/pending', async (_req, reply) => {
    return reply.send({ payments: await billing.listPendingManualPayments() });
  });

  app.post('/payments/:id/confirm', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await billing.confirmManualPayment(id);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_CONFIRM_PAYMENT',
      entity: 'SubscriptionPayment',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ ok: true, status: result?.status });
  });

  // Réservations de démonstration gratuite (suivi commercial).
  app.get('/demo-requests', async (_req, reply) => {
    const demos = await prisma.demoRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return reply.send({ demos });
  });

  // Engagement sur les vidéos de démonstration : qui rappeler en priorité.
  app.get('/demo-engagement', async (_req, reply) => {
    const rows = await getEngagementForFounder();
    return reply.send({ rows });
  });

  app.patch('/demo-requests/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = (req.body ?? {}) as { status?: string };
    const allowed = ['PENDING', 'CONFIRMED', 'DONE', 'CANCELLED'];
    const next = allowed.includes(status ?? '') ? (status as string) : 'PENDING';
    const demo = await prisma.demoRequest.update({ where: { id }, data: { status: next } });
    return reply.send({ demo });
  });

  // Tickets de support (console fondateur).
  app.get('/support', async (_req, reply) => {
    return reply.send({ tickets: await support.listTickets() });
  });

  app.patch('/support/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = (req.body ?? {}) as { status?: string };
    const next = status === 'CLOSED' ? 'CLOSED' : 'OPEN';
    const ticket = await support.setTicketStatus(id, next);
    return reply.send({ ticket });
  });

  /** Etat de la passerelle d'encaissement des abonnements. Aucun secret renvoye. */
  app.get('/payment-provider', async (_req, reply) => {
    return reply.send(getPaymentProviderStatus());
  });

  // Liste de tous les abonnements (cross-tenant).
  app.get('/subscriptions', async (_req, reply) => {
    const subscriptions = await billing.listAllSubscriptions();
    return reply.send({ subscriptions });
  });

  /* ------------------------- Relances de renouvellement ------------------------- */

  // Abonnements arrivant à échéance (et, sur demande, récemment échus).
  app.get('/renewals', async (req, reply) => {
    const q = req.query as { within?: string; expired?: string };
    // Bornes serrées : une fenêtre démesurée transformerait l'écran de relance
    // en liste de tous les clients, et le fondateur relancerait des gens dont
    // l'abonnement court encore pour des mois.
    const within = Math.min(90, Math.max(0, Number.parseInt(q.within ?? '7', 10) || 0));
    const expired = Math.min(90, Math.max(0, Number.parseInt(q.expired ?? '0', 10) || 0));
    const renewals = await renewalsService.listRenewals(within, expired);
    return reply.send({ renewals, within, expired });
  });

  /**
   * Consigne qu'une relance a été lancée. Appelé quand le fondateur ouvre
   * WhatsApp : c'est la seule chose que l'on sait, l'envoi final restant un
   * geste manuel dans WhatsApp. Sert à afficher « relancé il y a 2 jours » et à
   * éviter de relancer deux fois le même établissement dans la journée.
   */
  app.post('/renewals/:tenantId/reminder', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const body = (req.body ?? {}) as { msLeft?: number };
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) throw notFound('Établissement introuvable');

    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: renewalsService.RENEWAL_REMINDER_ACTION,
      entity: 'Subscription',
      metadata: {
        channel: 'whatsapp',
        daysLeft: typeof body.msLeft === 'number' ? Math.round(body.msLeft / 86_400_000) : null,
      },
      ...requestMeta(req),
    });
    return reply.send({ ok: true, remindedAt: new Date() });
  });

  /* ----------------------- Annonces produit (nouveautés) ----------------------- */

  // Brouillons compris : c'est l'écran de rédaction.
  app.get('/announcements', async (_req, reply) => {
    return reply.send({ announcements: await announcements.listAll() });
  });

  app.post('/announcements', async (req, reply) => {
    const input = announcementUpsertSchema.parse(req.body);
    const announcement = await announcements.create(input);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_ANNOUNCEMENT_CREATED',
      entity: 'Announcement',
      entityId: announcement.id,
      ...requestMeta(req),
    });
    return reply.status(201).send({ announcement });
  });

  app.patch('/announcements/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = announcementUpsertSchema.parse(req.body);
    return reply.send({ announcement: await announcements.update(id, input) });
  });

  app.post('/announcements/:id/publish', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { published } = (req.body ?? {}) as { published?: boolean };
    const announcement = await announcements.setPublished(id, published !== false);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: published === false ? 'PLATFORM_ANNOUNCEMENT_UNPUBLISHED' : 'PLATFORM_ANNOUNCEMENT_PUBLISHED',
      entity: 'Announcement',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ announcement });
  });

  app.delete('/announcements/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await announcements.remove(id);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_ANNOUNCEMENT_DELETED',
      entity: 'Announcement',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ ok: true });
  });

  /**
   * Consigne qu'un établissement a été prévenu d'une annonce sur WhatsApp.
   * Même principe que les relances : on sait que la conversation a été
   * ouverte, pas que le message a été lu. Permet de reprendre une diffusion
   * interrompue sans redemander deux fois aux mêmes.
   */
  app.post('/announcements/:id/notified/:tenantId', async (req, reply) => {
    const { id, tenantId } = req.params as { id: string; tenantId: string };
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) throw notFound('Établissement introuvable');
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: ANNOUNCEMENT_NOTIFIED_ACTION,
      entity: 'Announcement',
      entityId: id,
      metadata: { channel: 'whatsapp' },
      ...requestMeta(req),
    });
    return reply.send({ ok: true });
  });

  /** Lecture d'une annonce : lecteurs, établissements touchés, rappels vus. */
  app.get('/announcements/:id/reads', async (req, reply) => {
    const { id } = req.params as { id: string };
    return reply.send(await announcements.readStats(id));
  });

  /** Établissements déjà prévenus pour cette annonce. */
  app.get('/announcements/:id/notified', async (req, reply) => {
    const { id } = req.params as { id: string };
    const rows = await prisma.auditLog.findMany({
      where: { action: ANNOUNCEMENT_NOTIFIED_ACTION, entityId: id },
      select: { tenantId: true },
      distinct: ['tenantId'],
    });
    return reply.send({ tenantIds: rows.map((r) => r.tenantId) });
  });

  app.get('/settings/renewal-template', async (_req, reply) => {
    return reply.send(await renewalsService.getRenewalTemplate());
  });

  app.put('/settings/renewal-template', async (req, reply) => {
    const body = (req.body ?? {}) as { template?: string | null; reset?: boolean };
    const result = body.reset
      ? await renewalsService.setRenewalTemplate(null)
      : await renewalsService.setRenewalTemplate(renewalTemplateSchema.parse(body).template);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_RENEWAL_TEMPLATE_UPDATED',
      metadata: { reset: Boolean(body.reset) },
      ...requestMeta(req),
    });
    return reply.send(result);
  });

  app.post('/subscriptions/:tenantId/suspend', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const sub = await billing.setSubscriptionStatus(tenantId, SubscriptionStatus.SUSPENDED);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_SUSPEND',
      ...requestMeta(req),
    });
    return reply.send({ subscription: sub });
  });

  app.post('/subscriptions/:tenantId/reactivate', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const sub = await billing.setSubscriptionStatus(tenantId, SubscriptionStatus.ACTIVE);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_REACTIVATE',
      ...requestMeta(req),
    });
    return reply.send({ subscription: sub });
  });

  // Activation MANUELLE (paiement reçu en direct) : rend l'accès sans Moneroo.
  app.post('/subscriptions/:tenantId/activate', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const { months, planCode } = (req.body ?? {}) as { months?: number; planCode?: string };
    const sub = await billing.activateSubscriptionManually(tenantId, months ?? 1, planCode);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_ACTIVATE_MANUAL',
      entity: 'Subscription',
      metadata: { months: months ?? 1, planCode },
      ...requestMeta(req),
    });
    return reply.send({ subscription: sub });
  });

  // Reconduit l'essai gratuit d'un tenant précis, à la demande (statut TRIALING,
  // sans paiement — distinct de l'activation manuelle payante ci-dessus).
  app.post('/subscriptions/:tenantId/extend-trial', async (req, reply) => {
    const { tenantId } = req.params as { tenantId: string };
    const { minutes } = (req.body ?? {}) as { minutes?: number };
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
      throw badRequest('minutes doit être un nombre positif');
    }
    const result = await billing.extendTrial(tenantId, Math.round(minutes));
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_TRIAL_EXTENDED',
      entity: 'Subscription',
      metadata: { minutes: Math.round(minutes) },
      ...requestMeta(req),
    });
    return reply.send(result);
  });

  // Déclenche le cycle de facturation (past-due / suspension).
  app.post('/billing/run', async (_req, reply) => {
    const result = await billing.runBillingCycle();
    return reply.send(result);
  });

  // Gestion des offres.
  app.get('/plans', async (_req, reply) => {
    const plans = await billing.listPlans(false);
    return reply.send({ plans });
  });

  app.patch('/plans/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = planUpsertSchema.partial().parse(req.body);
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!plan) throw notFound('Offre introuvable');
    const updated = await prisma.subscriptionPlan.update({
      where: { id },
      data: {
        name: input.name ?? undefined,
        description: input.description ?? undefined,
        priceMonthly: input.priceMonthly ?? undefined,
        trialDays: input.trialDays ?? undefined,
        maxUsers: input.maxUsers === undefined ? undefined : input.maxUsers,
        maxBranches: input.maxBranches === undefined ? undefined : input.maxBranches,
        maxPatients: input.maxPatients === undefined ? undefined : input.maxPatients,
        maxSales: input.maxSales === undefined ? undefined : input.maxSales,
        features: input.features ?? undefined,
        isActive: input.isActive ?? undefined,
      },
    });
    return reply.send({ plan: updated });
  });

  /* --------------------------- Équipe & accès --------------------------- */

  // Liste complète : emails env (bootstrap, lecture seule) + équipe ajoutée via la console.
  app.get('/operators', async (_req, reply) => {
    const [envEmails, team] = [
      [...getOperatorEmails()].filter((e) => isEnvOperator(e)),
      await platform.listOperators(),
    ];
    return reply.send({
      operators: [
        ...envEmails.map((email) => ({ id: email, email, name: null, readOnly: true, createdAt: null })),
        ...team.map((o) => ({ ...o, readOnly: false })),
      ],
    });
  });

  app.post('/operators', async (req, reply) => {
    const input = operatorCreateSchema.parse(req.body);
    const row = await platform.addOperator(input.email, input.name, req.auth!.userId);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_OPERATOR_ADDED',
      entity: 'PlatformOperator',
      entityId: row.id,
      metadata: { email: row.email },
      ...requestMeta(req),
    });
    return reply.status(201).send({ operator: row });
  });

  app.delete('/operators/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await platform.removeOperator(id);
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_OPERATOR_REMOVED',
      entity: 'PlatformOperator',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ ok: true });
  });

  /* ------------------------------- Finances ------------------------------- */

  app.get('/finance/summary', async (_req, reply) => {
    return reply.send({ summary: await platform.getFinanceSummary() });
  });

  app.get('/finance/revenue', async (req, reply) => {
    const { days } = req.query as { days?: string };
    const n = Math.min(180, Math.max(7, Number(days) || 30));
    return reply.send({ series: await platform.getRevenueSeries(n) });
  });

  app.get('/finance/invoices', async (req, reply) => {
    const { status } = req.query as { status?: string };
    return reply.send({ invoices: await platform.listAllInvoices(status, 150) });
  });

  /* ----------------------- Utilisateurs (cross-tenant) ----------------------- */

  app.patch('/users/:id/active', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (id === req.auth!.userId) throw forbidden('Vous ne pouvez pas vous désactiver vous-même');
    const { isActive } = userActiveSchema.parse(req.body);
    const { tenantId } = await platform.setUserActiveCrossTenant(id, isActive);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: isActive ? 'PLATFORM_USER_REACTIVATED' : 'PLATFORM_USER_DEACTIVATED',
      entity: 'User',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ ok: true });
  });

  app.patch('/users/:id/email', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { email } = userEmailSchema.parse(req.body);
    const result = await platform.changeUserEmailCrossTenant(id, email);
    await recordAudit({
      tenantId: result.tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_USER_EMAIL_CHANGED',
      entity: 'User',
      entityId: id,
      metadata: { from: result.previousEmail, to: result.email },
      ...requestMeta(req),
    });
    return reply.send({ email: result.email });
  });

  app.post('/users/:id/force-logout', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { tenantId } = await platform.forceLogoutUser(id);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_USER_FORCE_LOGOUT',
      entity: 'User',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ ok: true });
  });

  // Débloque un compte (page de connexion, mot de passe oublié...) même sans
  // admin actif côté tenant — sans dépendre de l'envoi d'email.
  app.post('/users/:id/reset-password', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { tenantId, tempPassword } = await platform.resetUserPasswordCrossTenant(id);
    await recordAudit({
      tenantId,
      userId: req.auth!.userId,
      action: 'PLATFORM_USER_PASSWORD_RESET',
      entity: 'User',
      entityId: id,
      ...requestMeta(req),
    });
    return reply.send({ tempPassword });
  });

  // Réinitialise l'historique de vente + clients d'un établissement (stock
  // conservé). confirm=false (par défaut) : aperçu des compteurs seulement.
  // Action irréversible une fois confirm=true — journalisée.
  app.post('/tenants/reset-history', async (req, reply) => {
    const { email, confirm } = (req.body ?? {}) as { email?: string; confirm?: boolean };
    if (!email) throw badRequest('email requis');
    const result = await platform.resetTenantHistoryByEmail(email, confirm === true);
    if (result.executed) {
      await recordAudit({
        tenantId: result.tenantId,
        userId: req.auth!.userId,
        action: 'PLATFORM_TENANT_HISTORY_RESET',
        entity: 'Tenant',
        entityId: result.tenantId,
        metadata: { email, counts: result.counts },
        ...requestMeta(req),
      });
    }
    return reply.send(result);
  });

  // Supprime ventes + clients d'un établissement AVANT une date (stock conservé).
  // confirm=false : aperçu des compteurs. confirm=true : irréversible, journalisé.
  app.post('/tenants/:id/purge-before', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { before, confirm } = (req.body ?? {}) as { before?: string; confirm?: boolean };
    if (!before) throw badRequest('date requise');
    const result = await platform.purgeTenantHistoryBefore(id, before, confirm === true);
    if (result.executed) {
      await recordAudit({
        tenantId: id,
        userId: req.auth!.userId,
        action: 'PLATFORM_TENANT_HISTORY_PURGE_BEFORE',
        entity: 'Tenant',
        entityId: id,
        metadata: { before, counts: result.counts },
        ...requestMeta(req),
      });
    }
    return reply.send(result);
  });

  /* ------------------------------ OculoPartners ----------------------------- */

  app.get('/partners', async (req, reply) => {
    const { status } = req.query as { status?: string };
    const rows = await partners.listPartnersForAdmin(status as PartnerStatus | undefined);
    return reply.send({ partners: rows });
  });

  app.patch('/partners/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = partnerUpdateStatusSchema.parse(req.body);
    const partner = await partners.setPartnerStatus(id, status, req.auth!.userId, requestMeta(req));
    return reply.send({ partner });
  });

  app.patch('/partners/:id/tier', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { tier } = partnerUpdateTierSchema.parse(req.body);
    const partner = await partners.setPartnerTier(id, tier, req.auth!.userId, requestMeta(req));
    return reply.send({ partner });
  });

  app.get('/partners/commission-rules', async (_req, reply) => {
    const rules = await partners.listCommissionRules();
    return reply.send({ rules });
  });

  app.put('/partners/commission-rules', async (req, reply) => {
    const input = partnerCommissionRuleUpsertSchema.parse(req.body);
    const rule = await partners.upsertCommissionRule(input, req.auth!.userId, requestMeta(req));
    return reply.status(201).send({ rule });
  });

  app.get('/partners/commissions', async (req, reply) => {
    const { status } = req.query as { status?: string };
    const commissions = await partners.listAllCommissionsForAdmin(status as PartnerCommissionStatus | undefined);
    return reply.send({ commissions });
  });

  app.post('/partners/commissions/:id/action', async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = partnerCommissionActionSchema.parse(req.body);
    const commission = await partners.applyCommissionAction(id, input, req.auth!.userId, requestMeta(req));
    return reply.send({ commission });
  });
}
