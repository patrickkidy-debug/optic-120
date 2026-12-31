import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import { corsOrigins, env } from './config/env.js';
import { errorHandler } from './middlewares/error-handler.js';
import { prisma } from './lib/prisma.js';

import { authRoutes } from './modules/auth/auth.routes.js';
import { rbacRoutes } from './modules/rbac/rbac.routes.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { branchesRoutes } from './modules/branches/branches.routes.js';
import { productsRoutes } from './modules/products/products.routes.js';
import { productsImportRoutes } from './modules/products/products-import.routes.js';
import { stockRoutes } from './modules/stock/stock.routes.js';
import { syncRoutes } from './modules/sync/sync.routes.js';
import { inventoryRoutes } from './modules/inventory/inventory.routes.js';
import { customersRoutes } from './modules/customers/customers.routes.js';
import { measurementsRoutes } from './modules/customers/measurements.routes.js';
import { salesRoutes } from './modules/sales/sales.routes.js';
import { anomaliesRoutes } from './modules/anomalies/anomalies.routes.js';
import { optiqueRoutes } from './modules/optique/optique.routes.js';
import { cashRegisterRoutes } from './modules/cashregister/cashregister.routes.js';
import { paymentsRoutes, paymentWebhookRoutes } from './modules/payments/payments.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { clinicRoutes } from './modules/clinic/clinic.routes.js';
import { managementRoutes } from './modules/management/management.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { billingRoutes, billingWebhookRoutes } from './modules/billing/billing.routes.js';
import { platformRoutes } from './modules/billing/platform.routes.js';
import { announcementsRoutes } from './modules/announcements/announcements.routes.js';
import { activationRoutes } from './modules/activation/activation.routes.js';
import { advisorPublicRoutes, advisorPlatformRoutes } from './modules/advisor/advisor.routes.js';
import { settingsRoutes } from './modules/settings/settings.routes.js';
import { storeSetupRoutes } from './modules/store-setup/store-setup.routes.js';
import { accountDeletionRoutes, supportRoutes } from './modules/support/support.routes.js';
import { whatsappWebhookRoutes } from './modules/whatsapp/whatsapp.routes.js';
import { demoRoutes } from './modules/demo/demo.routes.js';
import { crmRoutes } from './modules/crm/crm.routes.js';
import { partnerRoutes } from './modules/partners/partner.routes.js';
import { oculotrackRoutes } from './modules/oculotrack/track.routes.js';
import { oculolabRoutes } from './modules/oculolab/oculolab.routes.js';
import { oculorxRoutes } from './modules/oculorx/rx.routes.js';
import { portalRoutes } from './modules/oculotrack/portal.routes.js';
import { trackPublicRoutes } from './modules/oculotrack/public.routes.js';
import { leadsRoutes, leadsPublicRoutes } from './modules/leads/leads.routes.js';
import { rateLimitKey } from './lib/rate-limit-key.js';

/** Horodatage de démarrage : distingue un redéploiement d'un simple réveil. */
const startedAt = new Date();

// Durcissement contre la pollution de prototype (ex. CVE non corrigée de la
// dépendance `xlsx`, utilisée pour l'import Excel des produits — voir
// products-import.service.ts) : gèle Object.prototype une fois pour toutes
// au démarrage. Une bibliothèque vulnérable qui tente d'ajouter/modifier une
// propriété sur le prototype global échoue silencieusement (mode non strict)
// au lieu de corrompre tout le processus — partagé entre tous les tenants.
// N'affecte aucun code de l'application : personne ici n'écrit sur
// Object.prototype par ailleurs.
Object.freeze(Object.prototype);

export async function buildApp() {
  const app = Fastify({
    logger: false,
    // Nombre EXACT de proxys devant l'API (Render : 1). `true` ferait confiance
    // à tout X-Forwarded-For fourni par le client : IP falsifiable (quotas,
    // audit, traces de connexion). Réglable via TRUST_PROXY_HOPS.
    trustProxy: (_addr: string, hop: number) => hop < env.TRUST_PROXY_HOPS,
    // Les images (logo, photo de profil, QR d'encaissement) transitent en base64
    // dans le corps JSON : la limite par défaut de 1 Mo ferait échouer ces uploads.
    bodyLimit: 6 * 1024 * 1024, // 6 Mo
  });

  app.setErrorHandler(errorHandler);

  // PayTech envoie ses IPN en application/x-www-form-urlencoded : on les parse
  // en objet (Fastify ne gère nativement que le JSON).
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => {
      try {
        done(null, Object.fromEntries(new URLSearchParams(body as string)));
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: corsOrigins, credentials: true });
  await app.register(cookie);
  /**
   * Quota compté par UTILISATEUR pour les appels authentifiés (toute une
   * boutique partage la même IP publique : à 300/min par IP, dix employés se
   * bloquaient mutuellement). L'identité n'est retenue qu'après VÉRIFICATION
   * de la signature du jeton : un faux jeton à `sub` aléatoire ne doit pas
   * offrir un nouveau quota à chaque requête.
   *
   * Les routes publiques /auth/* (connexion, 2FA, mot de passe oublié) et les
   * appels sans jeton valide sont toujours comptés par IP.
   */
  await app.register(rateLimit, {
    max: Number(process.env.RATE_LIMIT_MAX ?? 300),
    timeWindow: '1 minute',
    keyGenerator: rateLimitKey,
  });
  // Import Excel/CSV de produits : fichier tableur, distinct de bodyLimit (JSON).
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });

  app.get('/health', async () => ({ status: 'ok', time: new Date().toISOString() }));

  /**
   * État du déploiement : révision livrée et présence des colonnes récentes.
   * Sert à trancher « le code est-il vraiment en ligne ? » quand une
   * fonctionnalité ne se comporte pas comme en local — sans exposer de donnée
   * métier. La lecture porte sur le catalogue système, pas sur un tenant.
   */
  app.get('/version', async () => {
    let productPhotoColumns: string[] = [];
    try {
      const rows = await prisma.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'Product' AND column_name IN ('photoUrl', 'photos')
      `;
      productPhotoColumns = rows.map((r) => r.column_name).sort();
    } catch {
      productPhotoColumns = [];
    }
    return {
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'local',
      startedAt: startedAt.toISOString(),
      productPhotoColumns,
    };
  });

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(rbacRoutes, { prefix: '/rbac' });
  await app.register(usersRoutes, { prefix: '/users' });
  await app.register(branchesRoutes, { prefix: '/branches' });
  await app.register(productsRoutes, { prefix: '/products' });
  await app.register(productsImportRoutes, { prefix: '/products/import' });
  await app.register(stockRoutes, { prefix: '/stock' });
  await app.register(syncRoutes, { prefix: '/sync' });
  await app.register(inventoryRoutes, { prefix: '/inventory-counts' });
  await app.register(customersRoutes, { prefix: '/customers' });
  await app.register(measurementsRoutes, { prefix: '/measurements' });
  // Prospects des publicités : liste d'appels (connecté) et formulaire public.
  await app.register(leadsRoutes, { prefix: '/leads' });
  await app.register(leadsPublicRoutes, { prefix: '/public/leads' });
  await app.register(salesRoutes, { prefix: '/sales' });
  await app.register(anomaliesRoutes, { prefix: '/anomalies' });
  await app.register(optiqueRoutes, { prefix: '/optique' });
  await app.register(cashRegisterRoutes, { prefix: '/cashregister' });
  await app.register(paymentsRoutes, { prefix: '/payments' });
  await app.register(paymentWebhookRoutes, { prefix: '/webhooks' });
  await app.register(dashboardRoutes, { prefix: '/dashboard' });
  await app.register(auditRoutes, { prefix: '/audit' });
  await app.register(clinicRoutes);
  await app.register(managementRoutes);
  await app.register(billingRoutes, { prefix: '/billing' });
  await app.register(pushRoutes, { prefix: '/push' });
  await app.register(billingWebhookRoutes, { prefix: '/webhooks' });
  await app.register(announcementsRoutes, { prefix: '/announcements' });
  // Tunnel commercial : public, aucun compte requis pour le parcourir.
  await app.register(activationRoutes, { prefix: '/activation' });
  await app.register(advisorPublicRoutes, { prefix: '/advisor' });
  await app.register(advisorPlatformRoutes, { prefix: '/platform/advisor' });
  await app.register(platformRoutes, { prefix: '/platform' });
  await app.register(settingsRoutes, { prefix: '/settings' });
  await app.register(storeSetupRoutes, { prefix: '/store-setup' });
  await app.register(supportRoutes, { prefix: '/support' });
  await app.register(accountDeletionRoutes, { prefix: '/public/account-deletion' });
  await app.register(whatsappWebhookRoutes, { prefix: '/webhooks' });
  await app.register(demoRoutes, { prefix: '/demo' });
  await app.register(crmRoutes, { prefix: '/crm' });
  await app.register(partnerRoutes, { prefix: '/partners' });
  // OculoTrack : magasin, portail fournisseurs / transporteurs, suivi public.
  await app.register(oculotrackRoutes, { prefix: '/oculotrack' });
  await app.register(oculolabRoutes, { prefix: '/oculolab' });
  await app.register(oculorxRoutes, { prefix: '/oculorx' });
  await app.register(portalRoutes, { prefix: '/portal' });
  await app.register(trackPublicRoutes, { prefix: '/public/track' });

  return app;
}
