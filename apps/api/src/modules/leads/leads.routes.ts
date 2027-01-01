import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { forTenant } from '../../lib/prisma-tenant.js';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { requirePermission, assertBranchAccess } from '../../middlewares/rbac-guard.js';
import { badRequest, forbidden, notFound } from '../../lib/http-error.js';
import { normalizePhone } from '../crm/prospect.utils.js';
import { FOUNDER_EMAILS } from '../../lib/operators.js';
import { sendConversionEvent } from '../../lib/meta-capi.js';
import { appOrigin } from '../../config/env.js';
import { notifyLeadCreated } from '../push/push.service.js';
import { logger } from '../../lib/logger.js';

/**
 * Prospects venus des publicités. Le magasin partage un lien public
 * (« test de vue gratuit ») dans ses pubs Facebook, Instagram, TikTok,
 * WhatsApp ou sur un flyer ; chaque personne qui laisse son numéro arrive
 * dans la liste d'appels de la commerciale.
 */

export const LEAD_SOURCES = ['FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'WHATSAPP', 'GOOGLE', 'FLYER', 'MANUEL', 'AUTRE'] as const;
export const LEAD_STATUSES = ['NEW', 'NO_ANSWER', 'CALLBACK', 'APPOINTMENT', 'CAME', 'NOT_INTERESTED', 'CONVERTED'] as const;
const PREFERRED_TIMES = ['MATIN', 'APRES_MIDI', 'SOIR'] as const;

/** utm_source libre (« fb », « ig », « Facebook Ads »…) vers une source connue. */
export function leadSourceOf(raw: string | null | undefined): (typeof LEAD_SOURCES)[number] {
  const s = String(raw ?? '').toLowerCase();
  if (!s) return 'AUTRE';
  if (/insta|\big\b/.test(s)) return 'INSTAGRAM';
  if (/face|\bfb\b|meta|messenger/.test(s)) return 'FACEBOOK';
  if (/tiktok|\btt\b/.test(s)) return 'TIKTOK';
  if (/whats|\bwa\b|statut/.test(s)) return 'WHATSAPP';
  if (/google|gmb|maps|youtube/.test(s)) return 'GOOGLE';
  if (/flyer|qr|affiche|prospectus/.test(s)) return 'FLYER';
  const upper = s.toUpperCase();
  return (LEAD_SOURCES as readonly string[]).includes(upper) ? (upper as (typeof LEAD_SOURCES)[number]) : 'AUTRE';
}

const text = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));

/** Mots que les gens tapent à la place d'un vrai nom. */
const FAKE_NAMES = new Set(['test', 'nom', 'prenom', 'name', 'xxx', 'xx', 'azerty', 'qwerty', 'moi', 'toi', 'jsp', 'rien', 'personne', 'anonyme', 'anonymous', 'inconnu', 'client', 'aucun', 'non', 'oui', 'ok', 'lol', 'mdr', 'hello', 'bonjour', 'salut', 'abc', 'asdf', 'null', 'undefined', 'nan', 'na']);

/**
 * Vrai prénom ou nom : des lettres (accents, tiret, apostrophe et espace permis),
 * au moins 2 lettres et une voyelle, pas trois fois la même lettre d'affilée,
 * pas un mot bidon. « N'Guessan », « Aya-Marie », « Kouamé » passent ; « aaa »,
 * « 12345 », « test », « .. » ne passent pas.
 */
export function isRealName(raw: string | null | undefined): boolean {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 2 || s.length > 40) return false;
  if (!/^\p{L}[\p{L}\p{M}' .’-]*$/u.test(s)) return false;
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2) return false;
  const plain = letters.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!/[aeiouy]/.test(plain)) return false;
  if (/(.)\1\1/.test(plain)) return false;
  return !s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[ '’.-]+/).every((w) => !w || FAKE_NAMES.has(w));
}
/**
 * Créneau de passage choisi par le visiteur (heure de Daloa = GMT).
 * Lundi–vendredi 9 h–18 h, samedi 9 h–14 h, fermé le dimanche, par demi-heure,
 * au plus tôt dans 1 h et au plus tard dans 15 jours. Même règle que l'écran
 * (web/src/lib/visit-slots.ts).
 */
export function visitSlot(day: string | undefined, time: string | undefined, now = new Date()): Date | null {
  if (!day && !time) return null;
  const bad = () => badRequest('Choisissez un jour et une heure d\'ouverture du magasin.');
  if (!day || !time || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:(00|30)$/.test(time)) throw bad();
  const at = new Date(`${day}T${time}:00Z`);
  if (Number.isNaN(at.getTime())) throw bad();
  const wd = at.getUTCDay();
  const minutes = at.getUTCHours() * 60 + at.getUTCMinutes();
  const close = wd === 6 ? 14 * 60 : 18 * 60;
  if (wd === 0 || minutes < 9 * 60 || minutes + 30 > close) throw bad();
  if (at.getTime() < now.getTime() + 55 * 60_000 || at.getTime() > now.getTime() + 15 * 86_400_000) throw bad();
  return at;
}

const NAME_ERROR = 'Écrivez votre vrai prénom (des lettres seulement, ex : Awa, Konan).';
const LAST_NAME_ERROR = 'Écrivez votre vrai nom (des lettres seulement) ou laissez la case vide.';

/**
 * Numéro sans indicatif : on ajoute celui du pays du magasin (+225 en Côte
 * d'Ivoire) pour que WhatsApp marche directement. En Côte d'Ivoire un numéro
 * local fait 10 chiffres ; « 225… » tapé sans « + » est aussi reconnu.
 */
export function leadPhone(raw: string, countryCode: string | null) {
  const cc = (countryCode ?? 'CI').toUpperCase();
  let input = raw.trim();
  const digits = input.replace(/\D/g, '');
  const hasPlus = /^(\+|00)/.test(input);
  if (cc === 'CI' && !hasPlus) {
    if (digits.length === 13 && digits.startsWith('225')) input = `+${digits}`;
    else if (digits.length !== 10) return { ok: false as const, error: 'Numéro ivoirien : 10 chiffres, ex. 07 12 34 56 78' };
  }
  const n = normalizePhone(input, cc);
  if (!n.valid || !n.e164) return { ok: false as const, error: 'Numéro de téléphone invalide' };
  return { ok: true as const, e164: n.e164, pretty: prettyPhone(n.e164) };
}

/** « +2250712345678 » → « +225 07 12 34 56 78 » (lisible, et WhatsApp le comprend). Autres pays : tel quel. */
export function prettyPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+225(\d{10})$/.exec(e164);
  if (!m) return e164;
  return `+225 ${m[1]!.replace(/(\d{2})(?=\d)/g, '$1 ')}`;
}

const publicLeadSchema = z.object({
  firstName: z.string().trim().min(1, 'Votre prénom est obligatoire').max(60).refine(isRealName, NAME_ERROR),
  lastName: text(60).refine((v) => !v || isRealName(v), LAST_NAME_ERROR),
  phone: z.string().trim().min(6, 'Votre numéro est obligatoire').max(30),
  area: text(80),
  preferredTime: z.enum(PREFERRED_TIMES).optional().or(z.literal('')),
  /** Jour (AAAA-MM-JJ) et heure (HH:MM) où la personne veut passer au magasin. */
  visitDay: text(10),
  visitTime: text(5),
  message: text(500),
  source: text(40),
  campaign: text(80),
  /** Piège à robots : un humain ne voit pas ce champ et le laisse vide. */
  website: text(200),
  /** Pixel Meta : même identifiant que l'événement navigateur (déduplication). */
  eventId: text(80),
  /** Le visiteur a accepté les cookies publicitaires. */
  consent: z.boolean().optional(),
  fbp: text(200),
  fbc: text(300),
  /** « J'ai déjà une ordonnance » : la personne vient pour ses lunettes. */
  hasPrescription: z.boolean().optional(),
  /** Photo de l'ordonnance, réduite par le navigateur (JPEG/PNG/WebP). */
  prescriptionPhoto: z
    .string()
    .max(1_500_000, 'Photo trop lourde')
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Photo invalide')
    .optional()
    .or(z.literal('')),
});

const empty = (v: string | undefined) => (v ? v : null);

type Db = ReturnType<typeof forTenant>;

/**
 * Enregistre un prospect, ou met à jour celui qui a déjà ce numéro : la même
 * personne qui remplit deux fois le formulaire n'est appelée qu'une fois.
 */
async function saveLead(
  db: Db,
  countryCode: string | null,
  input: z.infer<typeof publicLeadSchema>,
  source: string,
): Promise<{ lead: { id: string }; created: boolean }> {
  const phone = leadPhone(input.phone, countryCode);
  if (!phone.ok) throw badRequest(phone.error);
  const visitAt = visitSlot(input.visitDay || undefined, input.visitTime || undefined);
  const existing = await db.shopLead.findFirst({ where: { phoneNormalized: phone.e164 } });
  const fields = {
    firstName: input.firstName.trim().replace(/\s+/g, ' '),
    lastName: empty(input.lastName?.trim().replace(/\s+/g, ' ')),
    phone: phone.pretty,
    area: empty(input.area),
    preferredTime: empty(input.preferredTime),
    message: empty(input.message),
    campaign: empty(input.campaign),
    prescriptionPhoto: empty(input.prescriptionPhoto),
    appointmentAt: visitAt,
  };
  if (existing) {
    // Seuls les champs remplis cette fois remplacent les anciens.
    const filled = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== null && k !== 'phone'));
    const lead = await db.shopLead.update({
      where: { id: existing.id },
      data: {
        ...filled,
        ...(input.hasPrescription ? { hasPrescription: true } : {}),
        submissions: { increment: 1 },
        // Il redemande : on le remet dans la liste à appeler, sauf s'il est déjà venu.
        ...(['NO_ANSWER', 'NOT_INTERESTED'].includes(existing.status) ? { status: 'NEW' } : {}),
      },
      select: { id: true },
    });
    return { lead, created: false };
  }
  const lead = await db.shopLead.create({
    data: { ...fields, hasPrescription: Boolean(input.hasPrescription), phoneNormalized: phone.e164, source } as never,
    select: { id: true },
  });
  return { lead, created: true };
}

/**
 * Réservé à la boutique LUNEO du fondateur : un établissement nommé « LUNEO »
 * où le compte du fondateur est inscrit. Tous les comptes affectés à cette
 * boutique y ont accès (selon leur rôle) ; les autres clients d'OculoSaaS
 * n'ont ni le menu, ni le formulaire, ni le pixel.
 */
async function leadsEnabled(tenantId: string): Promise<boolean> {
  const n = await prisma.tenant.count({
    where: {
      id: tenantId,
      name: { contains: 'luneo', mode: 'insensitive' },
      users: { some: { email: { in: FOUNDER_EMAILS, mode: 'insensitive' } } },
    },
  });
  return n > 0;
}

function newFormKey(): string {
  return randomBytes(9).toString('base64url');
}

/** Formulaire public : aucune session, limité en débit, ne renvoie rien de sensible. */
export async function leadsPublicRoutes(app: FastifyInstance): Promise<void> {
  const limit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  async function tenantByKey(key: string) {
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(key)) throw notFound('Lien invalide');
    const tenant = await prisma.tenant.findFirst({
      where: { leadFormKey: key },
      select: { id: true, name: true, logoUrl: true, location: true, contactPhone: true, countryCode: true, invoiceSettings: true },
    });
    if (!tenant || !(await leadsEnabled(tenant.id))) throw notFound('Lien invalide');
    return tenant;
  }

  /** Pixel OculoSaaS : même domaine, même compte publicitaire que le fondateur. */
  const pixelAllowed = leadsEnabled;

  app.get('/:key', limit, async (req, reply) => {
    const t = await tenantByKey((req.params as { key: string }).key);
    const accent = (t.invoiceSettings as { accentColor?: string } | null)?.accentColor ?? null;
    return reply.send({
      store: {
        name: t.name,
        logoUrl: t.logoUrl,
        location: t.location,
        phone: t.contactPhone,
        accentColor: accent,
        pixel: await pixelAllowed(t.id),
      },
    });
  });

  app.post('/:key', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const t = await tenantByKey((req.params as { key: string }).key);
    const input = publicLeadSchema.parse(req.body);
    // « J'ai une ordonnance » : la photo est obligatoire sur la page publique.
    if (input.hasPrescription && !input.prescriptionPhoto) throw badRequest('Ajoutez la photo de votre ordonnance.');
    // Robot : on fait comme si tout allait bien, sans rien enregistrer.
    if (input.website) return reply.status(201).send({ ok: true });
    const db = forTenant(t.id);
    const { created, lead: saved } = await saveLead(db, t.countryCode, input, leadSourceOf(input.source));
    // Signal « Prospect » à Meta (serveur), seulement avec l'accord du visiteur.
    if (created && input.consent && (await pixelAllowed(t.id))) {
      void sendConversionEvent({
        eventName: 'Lead',
        eventId: input.eventId || undefined,
        eventSourceUrl: `${appOrigin}/test-de-vue/${(req.params as { key: string }).key}`,
        user: {
          phone: (() => { const p = leadPhone(input.phone, t.countryCode); return p.ok ? p.e164 : null; })(),
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          fbp: input.fbp || null,
          fbc: input.fbc || null,
        },
        customData: { content_name: 'Test de vue gratuit', content_category: t.name },
      });
    }
    if (created) {
      await db.tenantNotification.create({
        data: {
          kind: 'LEAD_NEW',
          title: 'Nouveau prospect',
          body:
            `${input.firstName} ${input.lastName ?? ''}`.trim() +
            (input.hasPrescription ? ' a une ordonnance et veut ses lunettes.' : ' demande un test de vue gratuit.'),
          link: '/optique/prospects',
        } as never,
      });
      // Notification sur le téléphone des administrateurs (sans attendre).
      const p = leadPhone(input.phone, t.countryCode);
      void notifyLeadCreated(t.id, {
        id: saved.id,
        name: `${input.firstName} ${input.lastName ?? ''}`.trim(),
        phone: p.ok ? p.pretty : input.phone,
        hasPrescription: Boolean(input.hasPrescription),
        visitAt: input.visitDay && input.visitTime ? new Date(`${input.visitDay}T${input.visitTime}:00Z`) : null,
      }).catch((err) => logger.warn({ err }, 'Notification prospect non envoyée'));
    }
    return reply.status(201).send({ ok: true });
  });
}

const callSchema = z.object({
  outcome: z.enum(['NO_ANSWER', 'CALLBACK', 'APPOINTMENT', 'NOT_INTERESTED', 'CAME']),
  nextCallAt: z.string().datetime({ offset: true }).optional().or(z.literal('')),
  appointmentAt: z.string().datetime({ offset: true }).optional().or(z.literal('')),
  note: text(500),
});

const patchSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().max(2000).optional(),
  nextCallAt: z.string().datetime({ offset: true }).nullable().optional(),
  appointmentAt: z.string().datetime({ offset: true }).nullable().optional(),
});

const toDate = (v?: string | null) => (v ? new Date(v) : null);

/** Ajoute une ligne datée aux notes du prospect (historique des appels). */
function appendNote(notes: string | null, line: string): string {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return [notes, `${stamp} · ${line}`].filter(Boolean).join('\n').slice(-4000);
}

const OUTCOME_LABEL: Record<z.infer<typeof callSchema>['outcome'], string> = {
  NO_ANSWER: 'Pas de réponse',
  CALLBACK: 'À rappeler',
  APPOINTMENT: 'Rendez-vous pris',
  NOT_INTERESTED: 'Pas intéressé',
  CAME: 'Venu au magasin',
};

export async function leadsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);
  const view = { preHandler: requirePermission('optique.customers.view') };

  /** Le menu demande s'il doit s'afficher : seulement sur les boutiques du fondateur. */
  app.get('/todo-count', view, async (req, reply) => {
    if (!(await leadsEnabled(req.auth!.tenantId))) return reply.send({ count: 0, enabled: false });
    const count = await req.db!.shopLead.count({
      where: {
        OR: [
          { status: 'NEW' },
          { status: 'CALLBACK', nextCallAt: { lte: new Date() } },
        ],
      },
    });
    return reply.send({ count, enabled: true });
  });

  // Tout le reste : réservé aux boutiques du fondateur.
  app.addHook('preHandler', async (req) => {
    if (req.routeOptions.url?.endsWith('/todo-count')) return;
    if (!(await leadsEnabled(req.auth!.tenantId))) throw forbidden('Section réservée');
  });

  app.get('/', view, async (req, reply) => {
    const q = req.query as { status?: string; search?: string };
    const where: Record<string, unknown> = {};
    if (q.status === 'TODO') {
      // À appeler : nouveaux, sans réponse, et rappels arrivés à échéance.
      where.OR = [
        { status: { in: ['NEW', 'NO_ANSWER'] } },
        { status: 'CALLBACK', nextCallAt: { lte: new Date(Date.now() + 86_400_000) } },
        { status: 'CALLBACK', nextCallAt: null },
      ];
    } else if (q.status && (LEAD_STATUSES as readonly string[]).includes(q.status)) {
      where.status = q.status;
    }
    if (q.search?.trim()) {
      const s = q.search.trim();
      where.AND = [
        {
          OR: [
            { firstName: { contains: s, mode: 'insensitive' } },
            { lastName: { contains: s, mode: 'insensitive' } },
            { phone: { contains: s.replace(/\s/g, '') } },
            ...(s.replace(/\D/g, '').length >= 3 ? [{ phoneNormalized: { contains: s.replace(/\D/g, '').replace(/^0+/, '') } }] : []),
            { area: { contains: s, mode: 'insensitive' } },
          ],
        },
      ];
    }
    const [rows, grouped] = await Promise.all([
      // La photo d'ordonnance est lourde : elle se charge à part, à la demande.
      req.db!.shopLead.findMany({ where, orderBy: [{ createdAt: 'desc' }], take: 300, omit: { prescriptionPhoto: true } }),
      req.db!.shopLead.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const withPhoto = new Set(
      (
        await req.db!.shopLead.findMany({
          where: { id: { in: rows.map((r) => r.id) }, prescriptionPhoto: { not: null } },
          select: { id: true },
        })
      ).map((r) => r.id),
    );
    const leads = rows.map((r) => ({ ...r, hasPhoto: withPhoto.has(r.id) }));
    const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]));
    return reply.send({ leads, counts });
  });

  /** Lien du formulaire public (créé à la première demande). */
  app.get('/form', view, async (req, reply) => {
    const tenantId = req.auth!.tenantId;
    let t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { leadFormKey: true, location: true } });
    if (!t?.leadFormKey) {
      t = await prisma.tenant.update({ where: { id: tenantId }, data: { leadFormKey: newFormKey() }, select: { leadFormKey: true, location: true } });
    }
    return reply.send({ key: t.leadFormKey, location: t.location ?? '' });
  });

  /** Nouveau lien : l'ancien ne marche plus (pub arrêtée, lien abusé). */
  app.post('/form/regenerate', { preHandler: requirePermission('settings.branches.update') }, async (req, reply) => {
    const t = await prisma.tenant.update({
      where: { id: req.auth!.tenantId },
      data: { leadFormKey: newFormKey() },
      select: { leadFormKey: true },
    });
    return reply.send({ key: t.leadFormKey });
  });

  /** Ajout à la main (prospect reçu par message, au téléphone…). */
  app.post('/', { preHandler: requirePermission('optique.customers.create') }, async (req, reply) => {
    const input = publicLeadSchema.parse(req.body);
    const t = await prisma.tenant.findUnique({ where: { id: req.auth!.tenantId }, select: { countryCode: true } });
    const src = input.source && (LEAD_SOURCES as readonly string[]).includes(input.source) ? input.source : 'MANUEL';
    const { lead } = await saveLead(req.db!, t?.countryCode ?? null, input, src);
    return reply.status(201).send({ lead: await req.db!.shopLead.findFirst({ where: { id: lead.id }, omit: { prescriptionPhoto: true } }) });
  });

  /** Photo de l'ordonnance envoyée par le prospect. */
  app.get('/:id/photo', view, async (req, reply) => {
    const { id } = req.params as { id: string };
    const lead = await req.db!.shopLead.findFirst({ where: { id }, select: { prescriptionPhoto: true } });
    if (!lead?.prescriptionPhoto) throw notFound('Pas de photo');
    return reply.send({ photo: lead.prescriptionPhoto });
  });

  /** Résultat d'un appel : compte l'appel, change l'étape, garde une trace. */
  app.post('/:id/call', view, async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = callSchema.parse(req.body);
    const lead = await req.db!.shopLead.findFirst({ where: { id } });
    if (!lead) throw notFound('Prospect introuvable');
    if (input.outcome === 'CALLBACK' && !input.nextCallAt) throw badRequest('Choisissez quand rappeler');
    if (input.outcome === 'APPOINTMENT' && !input.appointmentAt) throw badRequest('Choisissez la date du rendez-vous');
    const who = `${req.auth!.firstName ?? ''}`.trim();
    const line = [OUTCOME_LABEL[input.outcome], input.note, who && `par ${who}`].filter(Boolean).join(' · ');
    const updated = await req.db!.shopLead.update({
      where: { id },
      data: {
        status: lead.status === 'CONVERTED' ? 'CONVERTED' : input.outcome,
        callCount: input.outcome === 'CAME' ? lead.callCount : { increment: 1 },
        lastCallAt: input.outcome === 'CAME' ? lead.lastCallAt : new Date(),
        nextCallAt: input.outcome === 'CALLBACK' ? toDate(input.nextCallAt) : null,
        ...(input.outcome === 'APPOINTMENT' ? { appointmentAt: toDate(input.appointmentAt) } : {}),
        notes: appendNote(lead.notes, line),
      },
      omit: { prescriptionPhoto: true },
    });
    return reply.send({ lead: updated });
  });

  app.patch('/:id', view, async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = patchSchema.parse(req.body);
    const res = await req.db!.shopLead.updateMany({
      where: { id },
      data: {
        ...(input.status ? { status: input.status } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.nextCallAt !== undefined ? { nextCallAt: toDate(input.nextCallAt) } : {}),
        ...(input.appointmentAt !== undefined ? { appointmentAt: toDate(input.appointmentAt) } : {}),
      },
    });
    if (res.count === 0) throw notFound('Prospect introuvable');
    return reply.send({ lead: await req.db!.shopLead.findFirst({ where: { id }, omit: { prescriptionPhoto: true } }) });
  });

  /**
   * Transforme le prospect en client. Si un client a déjà ce numéro, on s'y
   * rattache au lieu de créer un doublon.
   */
  app.post('/:id/convert', { preHandler: requirePermission('optique.customers.create') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { branchId } = z.object({ branchId: z.string().uuid().optional() }).parse(req.body ?? {});
    if (branchId) assertBranchAccess(req, branchId);
    const lead = await req.db!.shopLead.findFirst({ where: { id } });
    if (!lead) throw notFound('Prospect introuvable');

    let customerId = lead.customerId;
    if (!customerId) {
      const digits = lead.phone.replace(/\D/g, '').slice(-8);
      const same = digits.length >= 8
        ? (await req.db!.customer.findMany({ where: { phone: { contains: digits.slice(-4) } }, select: { id: true, phone: true }, take: 50 }))
            .find((c) => (c.phone ?? '').replace(/\D/g, '').endsWith(digits))
        : undefined;
      if (same) {
        customerId = same.id;
      } else {
        const created = await req.db!.customer.create({
          data: {
            firstName: lead.firstName,
            lastName: lead.lastName ?? '',
            phone: prettyPhone(lead.phoneNormalized) || lead.phone,
            address: lead.area,
            branchId: branchId ?? null,
            notes: `Prospect pub (${lead.source}${lead.campaign ? ` · ${lead.campaign}` : ''}) — test de vue gratuit`,
          } as never,
          select: { id: true },
        });
        customerId = created.id;
      }
    }
    // Ordonnance envoyée en photo : elle rejoint le dossier du nouveau client.
    if (lead.prescriptionPhoto && !lead.customerId) {
      await req.db!.opticalPrescription.create({
        data: {
          customerId,
          kind: 'ORDONNANCE',
          photoUrl: lead.prescriptionPhoto,
          notes: 'Photo envoyée par le client depuis le formulaire de la pub',
          createdById: req.auth!.userId,
        } as never,
      });
    }
    const updated = await req.db!.shopLead.update({
      where: { id },
      data: { status: 'CONVERTED', customerId, notes: appendNote(lead.notes, 'Devenu client') },
      omit: { prescriptionPhoto: true },
    });
    return reply.send({ lead: updated, customerId });
  });

  app.delete('/:id', { preHandler: requirePermission('optique.customers.update') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const res = await req.db!.shopLead.deleteMany({ where: { id } });
    if (res.count === 0) throw notFound('Prospect introuvable');
    return reply.status(204).send();
  });
}
