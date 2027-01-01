import { SubscriptionStatus, SubInvoiceStatus } from '@oculo/shared-types';
import { prisma } from '../../lib/prisma.js';
import { notFound, conflict, badRequest } from '../../lib/http-error.js';
import { invalidateOperatorCache, getOperatorEmails, FOUNDER_EMAILS } from '../../lib/operators.js';
import { hashPassword, generateTempPassword } from '../../lib/password.js';
import { mailer } from '../../lib/mailer.js';
import { logger } from '../../lib/logger.js';

/* --------------------- Équipe (opérateurs de la console) --------------------- */

export async function listOperators() {
  const rows = await prisma.platformOperator.findMany({ orderBy: { createdAt: 'asc' } });
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    createdAt: r.createdAt,
  }));
}

export async function addOperator(email: string, name: string | undefined, addedById: string): Promise<{ id: string; email: string; name: string | null; createdAt: Date }> {
  // La console est réservée au fondateur : on ne donne plus d'accès à d'autres.
  void name;
  void addedById;
  throw badRequest(`La console fondateur est réservée au super administrateur (${email.trim().toLowerCase()} refusé).`);
}

export async function removeOperator(id: string) {
  const row = await prisma.platformOperator.findUnique({ where: { id } });
  if (!row) throw notFound('Opérateur introuvable');
  // Les lignes de la table n'ouvrent plus la console : les retirer est sans risque.
  await prisma.platformOperator.delete({ where: { id } });
  invalidateOperatorCache();
}

/* --------------------------------- Finances --------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Indicateurs financiers consolidés (revenu total, MRR, ARPU, churn 30j). */
export async function getFinanceSummary() {
  const [allTimePaid, subs, cancelled30d] = await Promise.all([
    prisma.subscriptionInvoice.aggregate({
      where: { status: SubInvoiceStatus.PAID },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.subscription.findMany({ include: { plan: { select: { priceMonthly: true } } } }),
    prisma.subscription.count({
      where: {
        status: SubscriptionStatus.CANCELLED,
        cancelledAt: { gte: new Date(Date.now() - 30 * DAY_MS) },
      },
    }),
  ]);

  const active = subs.filter((s) => s.status === SubscriptionStatus.ACTIVE);
  const mrr = active.reduce((acc, s) => acc + Number(s.plan.priceMonthly), 0);
  const arpu = active.length > 0 ? mrr / active.length : 0;
  const churnRate30d = subs.length > 0 ? (cancelled30d / subs.length) * 100 : 0;

  return {
    totalRevenue: Number(allTimePaid._sum.amount ?? 0),
    paidInvoicesCount: allTimePaid._count,
    mrr,
    arpu: Math.round(arpu),
    activeCount: active.length,
    churnRate30d: Math.round(churnRate30d * 10) / 10,
  };
}

/** Série du revenu encaissé (factures payées) jour par jour, sur `days` derniers jours. */
export async function getRevenueSeries(days = 30) {
  const since = new Date(Date.now() - (days - 1) * DAY_MS);
  since.setHours(0, 0, 0, 0);

  const invoices = await prisma.subscriptionInvoice.findMany({
    where: { status: SubInvoiceStatus.PAID, paidAt: { gte: since } },
    select: { amount: true, paidAt: true },
  });

  const byDay = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * DAY_MS);
    byDay.set(d.toISOString().slice(0, 10), 0);
  }
  for (const inv of invoices) {
    if (!inv.paidAt) continue;
    const key = inv.paidAt.toISOString().slice(0, 10);
    if (byDay.has(key)) byDay.set(key, (byDay.get(key) ?? 0) + Number(inv.amount));
  }
  return [...byDay.entries()].map(([date, revenue]) => ({ date, revenue }));
}

/** Factures de toute la plateforme (cross-tenant), filtrables par statut. */
export async function listAllInvoices(status?: string, limit = 100) {
  const invoices = await prisma.subscriptionInvoice.findMany({
    where: status ? { status: status as SubInvoiceStatus } : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { tenant: { select: { name: true, slug: true } } },
  });
  const planIds = [...new Set(invoices.map((i) => i.planId))];
  const plans = await prisma.subscriptionPlan.findMany({
    where: { id: { in: planIds } },
    select: { id: true, name: true },
  });
  const planNames = new Map(plans.map((p) => [p.id, p.name]));

  return invoices.map((i) => ({
    id: i.id,
    number: i.number,
    tenantName: i.tenant.name,
    tenantSlug: i.tenant.slug,
    planName: planNames.get(i.planId) ?? '—',
    amount: Number(i.amount),
    currency: i.currency,
    status: i.status,
    periodStart: i.periodStart,
    periodEnd: i.periodEnd,
    paidAt: i.paidAt,
    createdAt: i.createdAt,
  }));
}

/* ----------------------- Utilisateurs (cross-tenant) ----------------------- */

/** Active/désactive un compte depuis la console fondateur (toutes les sessions sont révoquées à la désactivation). */
export async function setUserActiveCrossTenant(userId: string, isActive: boolean): Promise<{ tenantId: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  await prisma.user.update({ where: { id: userId }, data: { isActive } });
  if (!isActive) {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  return { tenantId: user.tenantId };
}

/**
 * Réinitialisation de mot de passe sans email, depuis la console fondateur :
 * débloque un compte même si son tenant n'a plus aucun administrateur actif
 * pour le faire lui-même (ex. fondateur testant son propre compte, client
 * dont le seul admin est hors-jeu...).
 */
export async function resetUserPasswordCrossTenant(userId: string): Promise<{ tenantId: string; tempPassword: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  return { tenantId: user.tenantId, tempPassword };
}

/**
 * Change l'email (identifiant de connexion) d'un utilisateur depuis la console
 * fondateur. Les emails opérateurs sont exclus dans les deux sens : donner un
 * email opérateur à un compte client lui ouvrirait la console, et renommer un
 * compte opérateur lui en couperait l'accès. Les liens de réinitialisation et
 * de confirmation en cours (envoyés à l'ancienne adresse) sont invalidés, et
 * les sessions révoquées puisque le jeton d'accès porte l'email.
 */
export async function changeUserEmailCrossTenant(
  userId: string,
  newEmail: string,
): Promise<{ tenantId: string; previousEmail: string; email: string }> {
  const email = newEmail.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  if (user.email.toLowerCase() === email) throw badRequest("C'est déjà l'email de ce compte");

  const operators = getOperatorEmails();
  if (operators.has(user.email.toLowerCase())) {
    throw badRequest("L'email d'un compte opérateur ne peut pas être modifié ici");
  }
  if (operators.has(email)) throw conflict('Cet email est réservé.');

  const taken = await prisma.user.findFirst({
    where: { tenantId: user.tenantId, email: { equals: email, mode: 'insensitive' }, NOT: { id: userId } },
    select: { id: true },
  });
  if (taken) throw conflict('Un utilisateur avec cet email existe déjà');

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        email,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        verifyTokenHash: null,
        verifyTokenExpiresAt: null,
      },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  return { tenantId: user.tenantId, previousEmail: user.email, email };
}

/** Révoque toutes les sessions actives d'un utilisateur (déconnexion forcée immédiate). */
export async function forceLogoutUser(userId: string): Promise<{ tenantId: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return { tenantId: user.tenantId };
}

/**
 * Réinitialisation de l'historique de vente + clients d'un établissement,
 * en conservant intégralement le stock (produits, quantités, mouvements).
 *
 * Supprime définitivement : Payment, SaleItem, Sale, OpticalPrescription,
 * Customer. Détache (sans supprimer) : LensOrder.customerId, Repair.customerId.
 * Ne touche jamais Product/StockItem/StockMovement.
 *
 * `confirm: false` (par défaut) renvoie uniquement les compteurs, sans rien
 * supprimer — sert d'aperçu avant l'action réelle, irréversible.
 */
export async function resetTenantHistoryByEmail(email: string, confirm: boolean) {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, email: true, tenantId: true, tenant: { select: { name: true } } },
  });
  if (!user) throw notFound(`Aucun utilisateur pour l'email "${email}"`);
  const { tenantId } = user;

  const counts = async () => {
    const [sales, saleItems, payments, prescriptions, customers, lensOrders, repairs] = await Promise.all([
      prisma.sale.count({ where: { tenantId } }),
      prisma.saleItem.count({ where: { sale: { tenantId } } }),
      prisma.payment.count({ where: { tenantId } }),
      prisma.opticalPrescription.count({ where: { tenantId } }),
      prisma.customer.count({ where: { tenantId } }),
      prisma.lensOrder.count({ where: { tenantId, customerId: { not: null } } }),
      prisma.repair.count({ where: { tenantId, customerId: { not: null } } }),
    ]);
    return { sales, saleItems, payments, prescriptions, customers, lensOrdersDetached: lensOrders, repairsDetached: repairs };
  };

  const before = await counts();

  if (!confirm) {
    return { tenantId, tenantName: user.tenant.name, executed: false, counts: before };
  }

  await prisma.$transaction(async (tx) => {
    await tx.payment.deleteMany({ where: { tenantId } });
    await tx.saleItem.deleteMany({ where: { sale: { tenantId } } });
    await tx.sale.deleteMany({ where: { tenantId } });
    await tx.opticalPrescription.deleteMany({ where: { tenantId } });
    await tx.lensOrder.updateMany({ where: { tenantId, customerId: { not: null } }, data: { customerId: null } });
    await tx.repair.updateMany({ where: { tenantId, customerId: { not: null } }, data: { customerId: null } });
    await tx.customer.deleteMany({ where: { tenantId } });
  });

  return { tenantId, tenantName: user.tenant.name, executed: true, counts: before };
}

/**
 * Supprime les ventes et les clients d'un établissement enregistrés AVANT une
 * date (ex. les essais avant l'ouverture). Le stock n'est jamais touché.
 *
 *  - Ventes (et devis, factures…) créées avant la date, avec leurs lignes et
 *    leurs paiements.
 *  - Clients créés avant la date qui n'ont AUCUNE vente à partir de cette
 *    date : un client qui a acheté après est conservé.
 *  - Ordonnances, mesures, commentaires et documents de ces clients.
 * Détache sans supprimer : commandes de verres, réparations, prises en charge
 * mutuelle, prospects, retours/avoirs plus récents liés à une vente supprimée.
 *
 * `confirm: false` : compteurs seulement, rien n'est supprimé.
 */
export async function purgeTenantHistoryBefore(tenantId: string, beforeDay: string, confirm: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(beforeDay)) throw badRequest('Date invalide (AAAA-MM-JJ)');
  const before = new Date(`${beforeDay}T00:00:00.000Z`);
  if (Number.isNaN(before.getTime())) throw badRequest('Date invalide');
  if (before.getTime() > Date.now()) throw badRequest('La date doit être passée');
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } });
  if (!tenant) throw notFound('Établissement introuvable');

  const saleWhere = { tenantId, createdAt: { lt: before } };
  const customerWhere = {
    tenantId,
    createdAt: { lt: before },
    sales: { none: { createdAt: { gte: before } } },
  };

  const [sales, payments, customers, prescriptions, firstSale, lastSale] = await Promise.all([
    prisma.sale.count({ where: saleWhere }),
    prisma.payment.count({ where: { tenantId, sale: { createdAt: { lt: before } } } }),
    prisma.customer.count({ where: customerWhere }),
    prisma.opticalPrescription.count({ where: { tenantId, customer: customerWhere } }),
    prisma.sale.findFirst({ where: saleWhere, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.sale.findFirst({ where: saleWhere, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ]);
  const keptCustomers = await prisma.customer.count({ where: { tenantId, createdAt: { lt: before }, sales: { some: { createdAt: { gte: before } } } } });
  const counts = {
    sales,
    payments,
    customers,
    prescriptions,
    keptCustomers,
    firstSaleAt: firstSale?.createdAt ?? null,
    lastSaleAt: lastSale?.createdAt ?? null,
  };
  if (!confirm) return { tenantId, tenantName: tenant.name, before: beforeDay, executed: false, counts };

  await prisma.$transaction(
    async (tx) => {
      const saleIds = (await tx.sale.findMany({ where: saleWhere, select: { id: true } })).map((s) => s.id);
      const customerIds = (await tx.customer.findMany({ where: customerWhere, select: { id: true } })).map((c) => c.id);
      if (saleIds.length) {
        await tx.sale.updateMany({ where: { tenantId, originalSaleId: { in: saleIds }, id: { notIn: saleIds } }, data: { originalSaleId: null } });
        await tx.insuranceClaim.updateMany({ where: { tenantId, saleId: { in: saleIds } }, data: { saleId: null } });
        await tx.rxOrder.updateMany({ where: { tenantId, saleId: { in: saleIds } }, data: { saleId: null } });
        await tx.payment.deleteMany({ where: { tenantId, saleId: { in: saleIds } } });
        await tx.saleItem.deleteMany({ where: { saleId: { in: saleIds } } });
        await tx.sale.deleteMany({ where: { tenantId, id: { in: saleIds } } });
      }
      if (customerIds.length) {
        await tx.lensOrder.updateMany({ where: { tenantId, customerId: { in: customerIds } }, data: { customerId: null } });
        await tx.repair.updateMany({ where: { tenantId, customerId: { in: customerIds } }, data: { customerId: null } });
        await tx.insuranceClaim.updateMany({ where: { tenantId, customerId: { in: customerIds } }, data: { customerId: null } });
        await tx.shopLead.updateMany({ where: { tenantId, customerId: { in: customerIds } }, data: { customerId: null } });
        await tx.customer.deleteMany({ where: { tenantId, id: { in: customerIds } } });
      }
    },
    { timeout: 120_000 },
  );
  return { tenantId, tenantName: tenant.name, before: beforeDay, executed: true, counts };
}

/* ------------------------------ Notifications ------------------------------ */

/**
 * Notifie le fondateur (in-app + email) qu'un nouvel établissement vient
 * d'être créé. Non bloquant : appelé après la transaction d'inscription, une
 * panne d'email ne doit jamais faire échouer la création du compte.
 */
export async function notifyFounderNewTenant(tenant: { id: string; name: string }, admin: {
  firstName: string;
  lastName: string;
  email: string;
  whatsapp: string;
  planCode?: string;
}): Promise<void> {
  const title = `Nouvel établissement : ${tenant.name}`;
  const body = `${admin.firstName} ${admin.lastName} (${admin.email}, WhatsApp ${admin.whatsapp}) vient de créer « ${tenant.name} »${admin.planCode ? ` — offre ${admin.planCode}` : ''}.`;

  try {
    await prisma.platformNotification.create({
      data: { type: 'TENANT_SIGNUP', tenantId: tenant.id, tenantName: tenant.name, title, body },
    });
  } catch (err) {
    logger.error({ err }, 'Enregistrement notification fondateur (nouvel établissement) échoué');
  }

  await Promise.all(
    FOUNDER_EMAILS.map((to) =>
      mailer
        .send({
          to,
          subject: title,
          html: `<p>${body}</p>`,
          text: body,
        })
        .catch((err) => logger.error({ err, to }, 'Email fondateur (nouvel établissement) échoué')),
    ),
  );
}

/** Notifications de la console fondateur, plus récentes en premier. */
export async function listNotifications(limit = 50) {
  const [notifications, unreadCount] = await Promise.all([
    prisma.platformNotification.findMany({ orderBy: { createdAt: 'desc' }, take: limit }),
    prisma.platformNotification.count({ where: { readAt: null } }),
  ]);
  return { notifications, unreadCount };
}

/** Marque des notifications comme lues (ou toutes les non lues si `ids` omis). */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  await prisma.platformNotification.updateMany({
    where: ids && ids.length > 0 ? { id: { in: ids } } : { readAt: null },
    data: { readAt: new Date() },
  });
}
