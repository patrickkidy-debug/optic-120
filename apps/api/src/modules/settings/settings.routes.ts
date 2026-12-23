import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { brandingUpdateSchema } from '@oculo/shared-types';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { isUnrestricted, requirePermission } from '../../middlewares/rbac-guard.js';
import { badRequest, forbidden } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { syncLensTypeProducts } from '../../lib/lens-types-sync.js';

/** Image de marque de l'établissement (nom + logo). Préfixe /settings. */
export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/branding', { preHandler: requirePermission('settings.branches.view') }, async (req, reply) => {
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
      select: {
        name: true,
        logoUrl: true,
        location: true,
        contactPhone: true,
        contactEmail: true,
        vatRate: true,
        invoiceSettings: true,
        lensPricing: true,
        initialInvestment: true,
        whatsappTemplates: true,
        opticalSettings: true,
      },
    });
    return reply.send({
      branding: {
        name: tenant?.name ?? '',
        logoUrl: tenant?.logoUrl ?? null,
        location: tenant?.location ?? null,
        contactPhone: tenant?.contactPhone ?? null,
        contactEmail: tenant?.contactEmail ?? null,
        vatRate: tenant?.vatRate ?? null,
        invoiceSettings: (tenant?.invoiceSettings as unknown) ?? null,
        lensPricing: (tenant?.lensPricing as unknown) ?? null,
        initialInvestment: tenant?.initialInvestment ?? null,
        whatsappTemplates: (tenant?.whatsappTemplates as unknown) ?? null,
        opticalSettings: (tenant?.opticalSettings as unknown) ?? null,
      },
    });
  });

  app.patch('/branding', { preHandler: requirePermission('settings.branches.update') }, async (req, reply) => {
    const input = brandingUpdateSchema.parse(req.body);
    const tenant = await prisma.tenant.update({
      where: { id: req.auth!.tenantId },
      data: {
        name: input.name ?? undefined,
        logoUrl: input.logoUrl === undefined ? undefined : input.logoUrl || null,
        location: input.location === undefined ? undefined : input.location || null,
        contactPhone: input.contactPhone === undefined ? undefined : input.contactPhone || null,
        contactEmail: input.contactEmail === undefined ? undefined : input.contactEmail || null,
        vatRate: input.vatRate === undefined ? undefined : input.vatRate,
        // Remplacement complet du bloc de personnalisation quand fourni ;
        // un objet vide efface les réglages (retour aux valeurs par défaut).
        invoiceSettings:
          input.invoiceSettings === undefined
            ? undefined
            : Object.keys(input.invoiceSettings).length === 0
              ? Prisma.DbNull
              : input.invoiceSettings,
        lensPricing: input.lensPricing === undefined ? undefined : input.lensPricing,
        initialInvestment:
          input.initialInvestment === undefined ? undefined : input.initialInvestment,
        whatsappTemplates:
          input.whatsappTemplates === undefined ? undefined : input.whatsappTemplates,
        opticalSettings:
          input.opticalSettings === undefined ? undefined : input.opticalSettings,
      },
      select: {
        name: true,
        logoUrl: true,
        location: true,
        contactPhone: true,
        contactEmail: true,
        vatRate: true,
        invoiceSettings: true,
        lensPricing: true,
        initialInvestment: true,
        whatsappTemplates: true,
        opticalSettings: true,
      },
    });
    // Types de verres : publiés comme fiches produit (Stock, Produits, caisse).
    if (input.lensPricing && req.db) await syncLensTypeProducts(req.db, req.auth!.tenantId, input.lensPricing);
    return reply.send({
      branding: {
        name: tenant.name,
        logoUrl: tenant.logoUrl,
        location: tenant.location,
        contactPhone: tenant.contactPhone,
        contactEmail: tenant.contactEmail,
        vatRate: tenant.vatRate ?? null,
        invoiceSettings: (tenant.invoiceSettings as unknown) ?? null,
        lensPricing: (tenant.lensPricing as unknown) ?? null,
        initialInvestment: tenant.initialInvestment ?? null,
        whatsappTemplates: (tenant.whatsappTemplates as unknown) ?? null,
        opticalSettings: (tenant.opticalSettings as unknown) ?? null,
      },
    });
  });

  /**
   * Supprime DÉFINITIVEMENT l'établissement connecté et tout ce qu'il contient
   * (magasins, comptes, clients, ventes, stock…). Réservé à l'administrateur ;
   * une seule confirmation : retaper le nom de l'établissement.
   */
  app.post('/establishment/delete', { preHandler: requirePermission('settings.branches.update') }, async (req, reply) => {
    const auth = req.auth!;
    if (auth.roleCode !== 'admin' && !isUnrestricted(req)) throw forbidden("Seul l'administrateur peut supprimer l'établissement.");
    const confirmName = String((req.body as { confirmName?: unknown } | undefined)?.confirmName ?? '');
    const tenant = await prisma.tenant.findUnique({ where: { id: auth.tenantId }, select: { id: true, name: true } });
    if (!tenant) throw badRequest('Établissement introuvable.');
    const norm = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!confirmName || norm(confirmName) !== norm(tenant.name)) throw badRequest("Le nom saisi ne correspond pas au nom de l'établissement.");
    try {
      await prisma.$transaction(async (tx) => {
        // Toutes les clés en RESTRICT sont levées dans l'ordre, enfants d'abord :
        // ventes (→ magasin, caissier, produits), anomalies (→ compte),
        // transferts et caisses (→ magasin), puis comptes (→ rôle) et rôles.
        // On ne dépend ainsi plus de l'ordre interne des cascades de Postgres,
        // qui peut différer d'une base à l'autre.
        await tx.anomaly.deleteMany({ where: { tenantId: tenant.id } });
        await tx.sale.deleteMany({ where: { tenantId: tenant.id } });
        await tx.stockTransfer.deleteMany({ where: { tenantId: tenant.id } });
        await tx.cashRegister.deleteMany({ where: { tenantId: tenant.id } });
        await tx.user.deleteMany({ where: { tenantId: tenant.id } });
        await tx.role.deleteMany({ where: { tenantId: tenant.id } });
        await tx.tenant.delete({ where: { id: tenant.id } });
      }, { timeout: 300_000, maxWait: 20_000 });
    } catch (err) {
      // Rien n'est effacé (transaction annulée) : on dit pourquoi, sans masquer.
      const e = err as { code?: string; meta?: Record<string, unknown>; message?: string };
      req.log.error({ err, tenantId: tenant.id, code: e.code, meta: e.meta }, 'Suppression d\'établissement échouée');
      const where = e.meta ? ` ${JSON.stringify(e.meta).slice(0, 200)}` : '';
      return reply.status(500).send({
        error: { code: 'DELETE_FAILED', message: `Suppression annulée, rien n'a été effacé. Cause : ${e.code ?? 'inconnue'}${where}` },
      });
    }
    // Le journal d'audit part avec l'établissement : trace côté serveur.
    req.log.warn({ tenantId: tenant.id, tenantName: tenant.name, by: auth.email }, 'Établissement supprimé par son administrateur');
    return reply.send({ deleted: true });
  });
}
