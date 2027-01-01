import { prisma } from '../../lib/prisma.js';
import { forTenant, type TenantPrisma } from '../../lib/prisma-tenant.js';
import { FOUNDER_EMAILS } from '../../lib/operators.js';
import { logger } from '../../lib/logger.js';
import { getOpticalSettings } from '../../lib/optical-settings.js';
import { normalizePhone } from '../crm/prospect.utils.js';
import { notifyLeadTeam } from '../push/push.service.js';

/**
 * Automatismes des prospects LUNEO :
 *  1. un prospect devient « Venu » puis « Client » tout seul quand sa fiche
 *     client est créée ou qu'il achète (même numéro de téléphone) ;
 *  2. la liste « À faire aujourd'hui » (relances prospects et clients) ;
 *  3. le résumé du matin envoyé sur le téléphone de l'équipe.
 */

const DAY = 86_400_000;

/* ------------------------------ Accès LUNEO ------------------------------ */

const luneoWhere = {
  name: { contains: 'luneo', mode: 'insensitive' as const },
  users: { some: { email: { in: FOUNDER_EMAILS, mode: 'insensitive' as const } } },
};

/**
 * Réservé à la boutique LUNEO du fondateur : un établissement nommé « LUNEO »
 * où le compte du fondateur est inscrit. Tous les comptes affectés à cette
 * boutique y ont accès (selon leur rôle) ; les autres clients d'OculoSaaS
 * n'ont ni le menu, ni le formulaire, ni le pixel.
 */
export async function leadsEnabled(tenantId: string): Promise<boolean> {
  return (await prisma.tenant.count({ where: { id: tenantId, ...luneoWhere } })) > 0;
}

/** Ajoute une ligne datée à l'historique du prospect. */
export function appendNote(notes: string | null, line: string): string {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return [notes, `${stamp} · ${line}`].filter(Boolean).join('\n').slice(-4000);
}

/* ------------------------- 1. Prospect → client -------------------------- */

const BEFORE_VISIT = ['NEW', 'NO_ANSWER', 'CALLBACK', 'APPOINTMENT', 'NOT_INTERESTED'];

/** Numéros E.164 d'une fiche client (téléphone et mobile). */
function customerNumbers(phones: (string | null | undefined)[], countryCode: string): string[] {
  const out = new Set<string>();
  for (const raw of phones) {
    if (!raw?.trim()) continue;
    const n = normalizePhone(raw, countryCode);
    if (n.valid && n.e164) out.add(n.e164);
  }
  return [...out];
}

/**
 * Relie un prospect à son client par le numéro de téléphone.
 *  - `CAME` : la fiche client vient d'être créée → « Venu au magasin ».
 *  - `SALE` : il vient d'acheter → « Client ».
 * Ne fait rien hors LUNEO, ni si aucun prospect n'a ce numéro. Jamais bloquant.
 */
export async function linkLeadToCustomer(
  tenantId: string,
  customerId: string,
  event: { kind: 'CAME' } | { kind: 'SALE'; saleNumber: string },
): Promise<void> {
  const tenant = await prisma.tenant.findFirst({ where: { id: tenantId, ...luneoWhere }, select: { countryCode: true } });
  if (!tenant) return;
  const db = forTenant(tenantId);
  const customer = await db.customer.findFirst({ where: { id: customerId }, select: { phone: true, mobilePhone: true } });
  if (!customer) return;
  const numbers = customerNumbers([customer.phone, customer.mobilePhone], (tenant.countryCode ?? 'CI').toUpperCase());
  if (numbers.length === 0) return;
  const lead = await db.shopLead.findFirst({
    where: { phoneNormalized: { in: numbers } },
    select: { id: true, status: true, notes: true, customerId: true },
  });
  if (!lead) return;

  if (event.kind === 'CAME') {
    if (!BEFORE_VISIT.includes(lead.status)) return;
    await db.shopLead.update({
      where: { id: lead.id },
      data: {
        status: 'CAME',
        customerId: lead.customerId ?? customerId,
        notes: appendNote(lead.notes, 'Venu au magasin (fiche client créée, automatique)'),
      },
    });
    return;
  }
  await db.shopLead.update({
    where: { id: lead.id },
    data: {
      status: 'CONVERTED',
      customerId: lead.customerId ?? customerId,
      notes: appendNote(lead.notes, `Achat ${event.saleNumber} (automatique)`),
    },
  });
}

/* -------------------------- 2. À faire aujourd'hui ------------------------ */

export type TodayKind = 'LEAD_NO_ANSWER' | 'LEAD_MISSED' | 'GLASSES_READY' | 'RENEWAL';

export interface TodayItem {
  kind: TodayKind;
  /** Prospect (LEAD_*), commande (GLASSES_READY) ou client (RENEWAL). */
  id: string;
  customerId: string | null;
  firstName: string;
  name: string;
  phone: string | null;
  /** Date utile : dernier appel, rendez-vous, commande prête, dernier achat. */
  at: string | null;
  /** Numéro de commande (GLASSES_READY) ou de vente (RENEWAL). */
  reference: string | null;
  /** Fiche prospect complète (sans la photo) pour noter l'appel. */
  lead?: Record<string, unknown>;
}

const fullName = (first: string | null | undefined, last: string | null | undefined) =>
  [first, last].filter((s) => s?.trim()).join(' ').trim();

/**
 * Ce que l'équipe doit relancer aujourd'hui. Chaque ligne reste dans la liste
 * tant que la situation n'a pas changé (prospect rappelé, lunettes remises,
 * rappel WhatsApp envoyé il y a moins de 3 jours…).
 *  - prospect sans réponse depuis 2 jours ou plus ;
 *  - rendez-vous passé depuis plus de 3 heures sans venue notée ;
 *  - lunettes prêtes depuis 3 jours ou plus, pas encore récupérées ;
 *  - client dont le dernier achat fête ses N mois cette semaine (renouvellement).
 */
export async function todayList(db: TenantPrisma, tenantId: string, now = new Date()): Promise<TodayItem[]> {
  const threeDaysAgo = new Date(now.getTime() - 3 * DAY);
  const [noAnswer, missed, ready] = await Promise.all([
    db.shopLead.findMany({
      where: { status: 'NO_ANSWER', OR: [{ lastCallAt: { lte: new Date(now.getTime() - 2 * DAY) } }, { lastCallAt: null }] },
      omit: { prescriptionPhoto: true },
      orderBy: { lastCallAt: 'asc' },
      take: 100,
    }),
    db.shopLead.findMany({
      where: { status: 'APPOINTMENT', appointmentAt: { lt: new Date(now.getTime() - 3 * 3_600_000) } },
      omit: { prescriptionPhoto: true },
      orderBy: { appointmentAt: 'asc' },
      take: 100,
    }),
    db.lensOrder.findMany({
      where: {
        status: 'READY',
        updatedAt: { lte: threeDaysAgo },
        OR: [{ notifiedAt: null }, { notifiedAt: { lte: threeDaysAgo } }],
        customerId: { not: null },
      },
      select: {
        id: true,
        number: true,
        updatedAt: true,
        customerId: true,
        customer: { select: { firstName: true, lastName: true, phone: true, mobilePhone: true, deceased: true, messagingOptOut: true } },
      },
      orderBy: { updatedAt: 'asc' },
      take: 100,
    }),
  ]);

  // Renouvellement : le dernier achat a eu lieu il y a N mois, à 7 jours près.
  const settings = await getOpticalSettings(tenantId);
  const months = settings.purchaseReminderMonths;
  const from = new Date(now);
  from.setUTCMonth(from.getUTCMonth() - months);
  const windowStart = new Date(from.getTime() - 7 * DAY);
  const recent = await db.sale.groupBy({
    by: ['customerId'],
    where: { type: 'SALE', status: { not: 'CANCELLED' }, customerId: { not: null } },
    _max: { createdAt: true },
  });
  const dueIds = recent
    .filter((g) => g.customerId && g._max.createdAt && g._max.createdAt >= windowStart && g._max.createdAt <= from)
    .map((g) => ({ id: g.customerId as string, at: g._max.createdAt as Date }));
  const renewalCustomers = dueIds.length
    ? await db.customer.findMany({
        where: { id: { in: dueIds.map((d) => d.id) }, deceased: false, messagingOptOut: false },
        select: { id: true, firstName: true, lastName: true, phone: true, mobilePhone: true },
      })
    : [];
  const lastSaleAt = new Map(dueIds.map((d) => [d.id, d.at]));

  const items: TodayItem[] = [
    ...missed.map((l) => ({
      kind: 'LEAD_MISSED' as const,
      id: l.id,
      customerId: l.customerId,
      firstName: l.firstName,
      name: fullName(l.firstName, l.lastName),
      phone: l.phoneNormalized ?? l.phone,
      at: l.appointmentAt?.toISOString() ?? null,
      reference: null,
      lead: l,
    })),
    ...noAnswer.map((l) => ({
      kind: 'LEAD_NO_ANSWER' as const,
      id: l.id,
      customerId: l.customerId,
      firstName: l.firstName,
      name: fullName(l.firstName, l.lastName),
      phone: l.phoneNormalized ?? l.phone,
      at: l.lastCallAt?.toISOString() ?? null,
      reference: null,
      lead: l,
    })),
    ...ready
      .filter((o) => o.customer && !o.customer.deceased && !o.customer.messagingOptOut)
      .map((o) => ({
        kind: 'GLASSES_READY' as const,
        id: o.id,
        customerId: o.customerId,
        firstName: o.customer!.firstName,
        name: fullName(o.customer!.firstName, o.customer!.lastName),
        phone: o.customer!.mobilePhone || o.customer!.phone || null,
        at: o.updatedAt.toISOString(),
        reference: o.number,
      })),
    ...renewalCustomers.map((c) => ({
      kind: 'RENEWAL' as const,
      id: c.id,
      customerId: c.id,
      firstName: c.firstName,
      name: fullName(c.firstName, c.lastName),
      phone: c.mobilePhone || c.phone || null,
      at: lastSaleAt.get(c.id)?.toISOString() ?? null,
      reference: null,
    })),
  ];
  return items;
}

/* --------------------------- 3. Résumé du matin -------------------------- */

const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Prospects à appeler et rendez-vous du jour (heure de Daloa = GMT). */
export async function morningCounts(db: TenantPrisma, tenantId: string, now = new Date()) {
  const start = startOfDay(now);
  const end = new Date(start.getTime() + DAY);
  const [toCall, appointments, today] = await Promise.all([
    db.shopLead.count({
      where: {
        OR: [
          { status: { in: ['NEW', 'NO_ANSWER'] } },
          { status: 'CALLBACK', nextCallAt: { lt: end } },
          { status: 'CALLBACK', nextCallAt: null },
        ],
      },
    }),
    db.shopLead.count({ where: { status: 'APPOINTMENT', appointmentAt: { gte: start, lt: end } } }),
    todayList(db, tenantId, now),
  ]);
  const followUps = today.filter((i) => i.kind === 'GLASSES_READY' || i.kind === 'RENEWAL' || i.kind === 'LEAD_MISSED').length;
  return { toCall, appointments, followUps };
}

/** Une seule fois par jour et par boutique, même après un redémarrage. */
const sentToday = new Set<string>();

/**
 * Envoie le résumé du matin (cloche + téléphone) à partir de 8 h, du lundi au
 * samedi, s'il y a quelque chose à faire. Appelée par la minuterie du serveur
 * et à chaque ouverture du logiciel (si le serveur dormait à 8 h).
 */
export async function maybeSendMorningSummary(tenantId: string, now = new Date()): Promise<void> {
  if (now.getUTCDay() === 0 || now.getUTCHours() < 8 || now.getUTCHours() >= 13) return;
  const key = `${tenantId}:${startOfDay(now).toISOString().slice(0, 10)}`;
  if (sentToday.has(key)) return;
  sentToday.add(key);
  if (!(await leadsEnabled(tenantId))) return;
  const db = forTenant(tenantId);
  const already = await db.tenantNotification.count({ where: { kind: 'LEAD_MORNING', createdAt: { gte: startOfDay(now) } } });
  if (already > 0) return;

  const c = await morningCounts(db, tenantId, now);
  if (c.toCall + c.appointments + c.followUps === 0) return;
  const parts = [
    c.toCall ? `${c.toCall} prospect${c.toCall > 1 ? 's' : ''} à appeler` : '',
    c.appointments ? `${c.appointments} rendez-vous aujourd'hui` : '',
    c.followUps ? `${c.followUps} relance${c.followUps > 1 ? 's' : ''} client${c.followUps > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  const body = parts.join(' · ');
  await db.tenantNotification.create({
    data: { kind: 'LEAD_MORNING', title: '☀️ Programme du jour', body, link: '/optique/prospects?tab=TODAY' } as never,
  });
  await notifyLeadTeam(tenantId, {
    title: '☀️ Programme du jour',
    body,
    url: '/optique/prospects?tab=TODAY',
    tag: `morning-${key}`,
  });
}

/** Minuterie : toutes les 10 minutes, chaque boutique LUNEO reçoit son résumé. */
export function startLeadJobs(): void {
  const run = async () => {
    try {
      const tenants = await prisma.tenant.findMany({ where: luneoWhere, select: { id: true } });
      for (const t of tenants) await maybeSendMorningSummary(t.id);
    } catch (err) {
      logger.warn({ err }, 'Résumé du matin non envoyé');
    }
  };
  setTimeout(() => void run(), 60_000).unref();
  setInterval(() => void run(), 10 * 60_000).unref();
}
