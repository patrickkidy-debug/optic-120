import webpush from 'web-push';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';

/**
 * Notifications sur téléphone (Web Push).
 *
 * Seuls les ADMINISTRATEURS de la boutique (rôle « admin ») reçoivent une
 * notification à chaque vente. Chaque appareil s'abonne une fois (le
 * téléphone demande l'autorisation), puis tout est automatique.
 *
 * Sans clés VAPID configurées sur le serveur, la fonction est désactivée :
 * aucune erreur, aucun envoi.
 */

/** Seul rôle autorisé à recevoir les ventes sur son téléphone. */
/** Rôles qui reçoivent les notifications (administrateur et super administrateur). */
export const PUSH_ROLES = ['admin', 'super_admin'];
export const canPush = (roleCode: string | null | undefined): boolean => PUSH_ROLES.includes(String(roleCode));

let configured: boolean | null = null;

export function pushEnabled(): boolean {
  if (configured === null) {
    configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
    if (configured) {
      try {
        webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
      } catch (err) {
        logger.error({ err }, 'Clés VAPID invalides : notifications désactivées');
        configured = false;
      }
    }
  }
  return configured;
}

export function pushPublicKey(): string {
  return pushEnabled() ? env.VAPID_PUBLIC_KEY : '';
}

export interface BrowserSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Enregistre (ou rattache à cet utilisateur) l'abonnement d'un appareil. */
export async function saveSubscription(
  tenantId: string,
  userId: string,
  sub: BrowserSubscription,
  userAgent?: string,
): Promise<void> {
  const data = {
    tenantId,
    userId,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    userAgent: userAgent?.slice(0, 300) ?? null,
  };
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { endpoint: sub.endpoint, ...data },
    update: data,
  });
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

export async function countDevices(userId: string): Promise<number> {
  return prisma.pushSubscription.count({ where: { userId } });
}

interface Payload {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Reste à l'écran jusqu'à ce qu'on la touche (nouveau prospect). */
  sticky?: boolean;
}

/**
 * Envoie à une liste d'appareils. Un abonnement que le service déclare
 * disparu (404/410 : application désinstallée, autorisation retirée) est
 * supprimé ; les autres erreurs sont seulement journalisées.
 */
async function sendTo(
  subs: { id: string; endpoint: string; p256dh: string; auth: string }[],
  payload: Payload,
): Promise<number> {
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 6 * 3600, urgency: 'high' },
        );
        sent += 1;
        await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastSentAt: new Date() } }).catch(() => undefined);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
        } else {
          logger.warn({ status, err: (err as Error).message }, 'Notification non envoyée');
        }
      }
    }),
  );
  return sent;
}

type Lang = 'fr' | 'en' | 'pt';

const TEXT: Record<Lang, { sale: string; by: string; testTitle: string; testBody: string }> = {
  fr: { sale: 'Nouvelle vente', by: 'par', testTitle: 'Notifications activées', testBody: 'Vous recevrez ici les notifications de votre boutique : ventes (administrateurs), nouveaux prospects et programme du matin.' },
  en: { sale: 'New sale', by: 'by', testTitle: 'Notifications on', testBody: 'You will get your store notifications here: sales (admins), new leads and the morning plan.' },
  pt: { sale: 'Nova venda', by: 'por', testTitle: 'Notificações ativadas', testBody: 'Vai receber aqui as notificações da sua loja: vendas (administradores), novos contactos e o plano da manhã.' },
};
const NUMBER_LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', pt: 'pt-PT' };

function langOf(preferences: unknown): Lang {
  const l = (preferences as { locale?: string } | null)?.locale;
  return l === 'en' || l === 'pt' ? l : 'fr';
}

/** « 186 000 FCFA », « 152,40 € »… dans la langue de l'administrateur. */
export function formatAmount(amount: number, currency: string, lang: Lang): string {
  if (currency === 'XOF' || currency === 'XAF') {
    return `${new Intl.NumberFormat(NUMBER_LOCALE[lang], { maximumFractionDigits: 0 }).format(amount)} FCFA`;
  }
  try {
    return new Intl.NumberFormat(NUMBER_LOCALE[lang], { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/**
 * Prévient les administrateurs de la boutique qu'une vente vient d'être
 * enregistrée. Ne bloque jamais la vente : à appeler sans attendre.
 * L'administrateur qui fait lui-même la vente n'est pas notifié.
 */
export async function notifySaleCreated(tenantId: string, saleId: string): Promise<void> {
  if (!pushEnabled()) return;
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, tenantId },
    select: {
      number: true,
      type: true,
      totalAmount: true,
      currency: true,
      cashierId: true,
      branch: { select: { name: true } },
      cashier: { select: { firstName: true, lastName: true } },
    },
  });
  if (!sale || sale.type !== 'SALE') return;

  const admins = await prisma.user.findMany({
    where: { tenantId, isActive: true, role: { code: { in: PUSH_ROLES } }, id: { not: sale.cashierId } },
    select: { preferences: true, pushSubscriptions: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
  });

  const seller = `${sale.cashier.firstName} ${sale.cashier.lastName}`.trim();
  await Promise.all(
    admins
      .filter((a) => a.pushSubscriptions.length > 0)
      .map((a) => {
        const lang = langOf(a.preferences);
        const t = TEXT[lang];
        return sendTo(a.pushSubscriptions, {
          title: `🛒 ${t.sale} · ${formatAmount(Number(sale.totalAmount), sale.currency, lang)}`,
          body: `${sale.branch.name} · ${t.by} ${seller} · ${sale.number}`,
          url: '/optique/ventes',
          tag: `sale-${saleId}`,
        });
      }),
  );
}

const LEAD_TEXT: Record<Lang, { title: string; test: string; rx: string; visit: string }> = {
  fr: { title: 'Nouveau prospect', test: 'veut un test de vue gratuit', rx: 'a une ordonnance', visit: 'Passage souhaité' },
  en: { title: 'New lead', test: 'wants a free eye test', rx: 'has a prescription', visit: 'Wants to come' },
  pt: { title: 'Novo contacto', test: 'quer um exame de vista grátis', rx: 'tem receita', visit: 'Quer passar' },
};

/**
 * Nouveau prospect venu de la page « test de vue » : notification sur le
 * téléphone des administrateurs (son et vibration du téléphone, reste à
 * l'écran jusqu'à ce qu'on la touche). Ne bloque jamais l'inscription.
 */
export async function notifyLeadCreated(
  tenantId: string,
  lead: { id: string; name: string; phone: string; hasPrescription: boolean; visitAt: Date | null },
): Promise<void> {
  if (!pushEnabled()) return;
  const admins = await leadTeam(tenantId);
  await Promise.all(
    admins
      .filter((a) => a.pushSubscriptions.length > 0)
      .map((a) => {
        const lang = langOf(a.preferences);
        const t = LEAD_TEXT[lang];
        const when = lead.visitAt
          ? ` · ${t.visit} : ${new Intl.DateTimeFormat(NUMBER_LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' }).format(lead.visitAt)}`
          : '';
        return sendTo(a.pushSubscriptions, {
          title: `🔔 ${t.title} · ${lead.name}`,
          body: `${lead.hasPrescription ? t.rx : t.test} · ${lead.phone}${when}`,
          url: '/optique/prospects',
          tag: `lead-${lead.id}`,
          sticky: true,
        });
      }),
  );
}

/**
 * Équipe des prospects : les administrateurs, et les comptes dont le rôle
 * voit les clients (la commerciale). Les ventes restent réservées aux
 * administrateurs.
 */
export const LEAD_PERMISSION = { module: 'optique.customers', action: 'view' };

async function leadTeam(tenantId: string) {
  return prisma.user.findMany({
    where: {
      tenantId,
      isActive: true,
      OR: [
        { role: { code: { in: PUSH_ROLES } } },
        { role: { permissions: { some: { permission: LEAD_PERMISSION } } } },
      ],
    },
    select: { preferences: true, pushSubscriptions: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
  });
}

/** Message à toute l'équipe des prospects (résumé du matin). */
export async function notifyLeadTeam(tenantId: string, payload: Payload): Promise<void> {
  if (!pushEnabled()) return;
  const team = await leadTeam(tenantId);
  await Promise.all(team.filter((u) => u.pushSubscriptions.length > 0).map((u) => sendTo(u.pushSubscriptions, payload)));
}

/** Notification d'essai sur les appareils de l'utilisateur. */
export async function sendTest(userId: string): Promise<number> {
  if (!pushEnabled()) return 0;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { preferences: true, pushSubscriptions: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
  });
  if (!user) return 0;
  const t = TEXT[langOf(user.preferences)];
  return sendTo(user.pushSubscriptions, { title: `✅ ${t.testTitle}`, body: t.testBody, url: '/dashboard', tag: 'push-test' });
}
