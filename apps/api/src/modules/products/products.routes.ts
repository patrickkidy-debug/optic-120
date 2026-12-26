import type { FastifyInstance } from 'fastify';
import { recordAudit, requestMeta } from '../../lib/audit.js';
import { Prisma, ProductCategory } from '@prisma/client';
import {
  productCreateSchema,
  productUpdateSchema,
  productsRecategorizeSchema,
  productsBulkEditSchema,
  productsMergeCategorySchema,
  lensProductSchema,
  computeLensPrice,
  lensLabel,
  lensBaseOptions,
  DEFAULT_LENS_PRICING,
  MADE_TO_ORDER_CATEGORIES,
  type LensPricing,
} from '@oculo/shared-types';
import { requireAuth } from '../../middlewares/auth-guard.js';
import { requirePermission, requireAnyPermission, assertBranchAccess } from '../../middlewares/rbac-guard.js';
import type { FastifyRequest } from 'fastify';
import { notFound, conflict, badRequest } from '../../lib/http-error.js';
import { generateSku } from './products-import.service.js';
import { CUSTOM_LENS_SKU } from '../../lib/custom-lens.js';


/**
 * Visibilité du catalogue par magasin — présence, pas propriété.
 *
 * Le produit n'appartient à personne : `StockItem` porte déjà `branchId`, donc
 * chaque magasin a ses propres quantités des mêmes références. Donner un
 * propriétaire au produit rendrait incohérents le stock et les lignes de vente
 * des autres magasins (voir `@@unique([productId, branchId])`). On filtre donc
 * ce que le magasin voit, sans jamais toucher aux données.
 *
 * Règle : le magasin voit une référence dès qu'il en a une ligne de stock —
 * créée à l'ajout du produit, à la réception, au transfert ou au premier
 * ajustement. Les catégories fabriquées sur commande (verres) restent visibles
 * partout : elles n'ont pas de stock physique.
 */
function productVisibilityScope(req: FastifyRequest, branchId?: string) {
  if (!branchId) return {};
  assertBranchAccess(req, branchId);
  return {
    OR: [
      { category: { in: MADE_TO_ORDER_CATEGORIES as unknown as ProductCategory[] } },
      { stockItems: { some: { branchId } } },
    ],
  };
}

export async function productsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/', { preHandler: requirePermission('optique.products.view') }, async (req, reply) => {
    const q = req.query as { search?: string; category?: string; page?: string; pageSize?: string; branchId?: string };
    const page = Math.max(1, parseInt(q.page ?? '1', 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(q.pageSize ?? '50', 10)));

    // Visibilité et recherche utilisent toutes deux un OR : les combiner dans un
    // AND explicite, sinon la recherche écraserait le filtre de magasin et
    // ressortirait tout le catalogue de l'enseigne.
    // Fiches désactivées (déjà vendues puis retirées) : masquées du catalogue.
    const where: Record<string, unknown> = { AND: [productVisibilityScope(req, q.branchId), { isActive: true }] };
    if (q.category) where.category = q.category;
    if (q.search) {
      (where.AND as unknown[]).push({
        OR: [
          { name: { contains: q.search, mode: 'insensitive' } },
          { sku: { contains: q.search, mode: 'insensitive' } },
          { brand: { contains: q.search, mode: 'insensitive' } },
        ],
      });
    }

    // `photos` (secondaires) est volontairement exclu : ces data URLs pèsent
    // lourd et ne servent que sur la fiche produit, jamais dans la liste.
    const [items, total] = await Promise.all([
      req.db!.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          tenantId: true,
          sku: true,
          category: true,
          brand: true,
          name: true,
          attributes: true,
          photoUrl: true,
          buyPrice: true,
          sellPrice: true,
          isActive: true,
          trackStock: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      req.db!.product.count({ where }),
    ]);

    return reply.send({ items, total, page, pageSize });
  });

  app.get('/:id', { preHandler: requirePermission('optique.products.view') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const product = await req.db!.product.findFirst({
      where: { id },
      include: { stockItems: { include: { branch: true } } },
    });
    if (!product) throw notFound('Produit introuvable');
    return reply.send({ product });
  });

  app.post('/', { preHandler: requirePermission('optique.products.create') }, async (req, reply) => {
    const input = productCreateSchema.parse(req.body);
    const tenantId = req.auth!.tenantId;
    const provided = input.sku?.trim();

    // Alerte doublon (si une référence est saisie) : unique « à la lettre près ».
    if (provided) {
      const existing = await req.db!.product.findFirst({
        where: { tenantId, sku: { equals: provided, mode: 'insensitive' } },
        select: { name: true, sku: true },
      });
      if (existing) {
        throw conflict(
          `La référence « ${existing.sku} » est déjà enregistrée pour « ${existing.name} ». Chaque référence doit être unique.`,
        );
      }
    }

    // Ligne de stock à 0 pour le SEUL magasin créateur : il voit aussitôt sa
    // nouvelle référence, les autres ne la voient pas tant qu'ils n'en ont ni
    // reçu ni vendu. En posant une ligne dans chaque magasin, la création
    // rendait toute nouvelle référence visible partout.
    const createBranchId = (req.body as { branchId?: string }).branchId;
    if (createBranchId) assertBranchAccess(req, createBranchId);
    const product = await req.db!.$transaction(async (tx) => {
      // Référence auto-générée si non saisie (verres, accessoires…).
      const sku = provided || (await generateSku(tx, input.category));
      const created = await tx.product.create({
        data: {
          tenantId,
          sku,
          category: input.category,
          brand: input.brand,
          name: input.name,
          attributes: input.attributes as object | undefined,
          photoUrl: input.photoUrl || null,
          photos: input.photos as object | undefined,
          buyPrice: input.buyPrice,
          sellPrice: input.sellPrice,
          trackStock: input.trackStock ?? true,
          createdAt: input.createdAt ? new Date(input.createdAt) : undefined,
        },
      });
      // Sans magasin précisé (import, appel hors interface), on retombe sur
      // l'ancien comportement : mieux vaut une référence visible partout qu'une
      // référence orpheline que personne ne retrouve.
      const branches = createBranchId
        ? [{ id: createBranchId }]
        : await tx.branch.findMany({ where: { tenantId, isActive: true }, select: { id: true } });
      if (branches.length > 0) {
        await tx.stockItem.createMany({
          data: branches.map((b) => ({ tenantId, productId: created.id, branchId: b.id, quantity: 0, minAlert: 0 })),
          skipDuplicates: true,
        });
      }
      return created;
    });

    return reply.status(201).send({ product });
  });

  // Verre à la carte (caisse / ventes) : renvoie la fiche unique « Verre sur
  // mesure » (masquée du catalogue) avec la désignation et le prix du barème.
  // Aucune fiche n'est créée par combinaison type + traitements.
  app.post('/lens', { preHandler: requireAnyPermission('optique.sales.create', 'optique.quotes.create') }, async (req, reply) => {
    const { base, treatments } = lensProductSchema.parse(req.body);
    const tenantId = req.auth!.tenantId;
    const tenant = await req.db!.tenant.findUnique({ where: { id: tenantId }, select: { lensPricing: true } });
    const pricing = (tenant?.lensPricing as LensPricing | null) ?? DEFAULT_LENS_PRICING;
    // Le type de base doit exister dans le barème (fixe ou personnalisé).
    if (!lensBaseOptions(pricing).some((o) => o.key === base)) {
      throw badRequest('Type de verre inconnu');
    }
    const price = computeLensPrice(pricing, base, treatments);
    const name = lensLabel(pricing, base, treatments);
    const product = await req.db!.product.upsert({
      where: { tenantId_sku: { tenantId, sku: CUSTOM_LENS_SKU } },
      update: {},
      create: {
        tenantId,
        sku: CUSTOM_LENS_SKU,
        category: ProductCategory.VERRE,
        name: 'Verre sur mesure',
        sellPrice: 0,
        buyPrice: 0,
        isActive: false,
        trackStock: false,
      },
    });
    // La ligne de vente porte la désignation et le prix de cette configuration.
    return reply.send({ product: { ...product, name, sellPrice: price }, label: name, price });
  });

  app.patch('/:id', { preHandler: requirePermission('optique.products.update') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = productUpdateSchema.parse(req.body);
    const sku = input.sku?.trim();

    // Si la référence change, elle doit rester unique (hors ce produit lui-même).
    if (sku) {
      const clash = await req.db!.product.findFirst({
        where: { tenantId: req.auth!.tenantId, id: { not: id }, sku: { equals: sku, mode: 'insensitive' } },
        select: { name: true, sku: true },
      });
      if (clash) {
        throw conflict(
          `La référence « ${clash.sku} » est déjà enregistrée pour « ${clash.name} ». Chaque référence doit être unique.`,
        );
      }
    }

    const result = await req.db!.product.updateMany({
      where: { id },
      data: {
        ...input,
        ...(sku ? { sku } : {}),
        attributes: input.attributes as object | undefined,
        // Chaîne vide = photo retirée par l'utilisateur.
        photoUrl: input.photoUrl === undefined ? undefined : input.photoUrl || null,
        photos: input.photos as object | undefined,
        createdAt: input.createdAt ? new Date(input.createdAt) : undefined,
      },
    });
    if (result.count === 0) throw notFound('Produit introuvable');
    const product = await req.db!.product.findFirst({ where: { id } });
    return reply.send({ product });
  });

  /**
   * Réattribution en masse : déplace tous les produits d'une catégorie vers une
   * autre. Sert notamment à corriger un import où la catégorie n'a pas été
   * détectée (tombée par défaut sur AUTRE) sans repasser produit par produit.
   */
  app.patch('/recategorize', { preHandler: requirePermission('optique.products.update') }, async (req, reply) => {
    const input = productsRecategorizeSchema.parse(req.body);
    const result = await req.db!.product.updateMany({
      where: { category: input.from },
      data: { category: input.to },
    });
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PRODUCTS_RECATEGORIZED',
      entity: 'Product',
      metadata: { from: input.from, to: input.to, count: result.count },
      ...requestMeta(req),
    });
    return reply.send({ count: result.count });
  });

  /**
   * Modification en masse : donne le même nom et/ou le même prix de vente à
   * tous les produits d'une catégorie (ex. toutes les montures « Monture X »
   * à 15 000 F), pour suivre le stock d'un seul coup d'œil.
   */
  app.patch('/bulk-edit', { preHandler: requirePermission('optique.products.update') }, async (req, reply) => {
    const input = productsBulkEditSchema.parse(req.body);
    // Même périmètre que la liste affichée : les produits visibles dans le magasin ouvert.
    const where = { AND: [productVisibilityScope(req, input.branchId), { category: input.category as ProductCategory, sku: { not: CUSTOM_LENS_SKU } }] };
    const data = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.sellPrice !== undefined ? { sellPrice: input.sellPrice } : {}),
    };
    let result: { count: number };
    if (input.name === undefined) {
      result = await req.db!.product.updateMany({ where, data });
    } else {
      // Le catalogue affiche le « modèle » d'une monture avant son nom : sans
      // l'effacer, le nouveau nom resterait invisible sur les cartes.
      const matches = await req.db!.product.findMany({ where, select: { id: true, attributes: true } });
      await req.db!.$transaction(
        async (tx) => {
          for (const p of matches) {
            const attrs = p.attributes && typeof p.attributes === 'object' && !Array.isArray(p.attributes) ? { ...(p.attributes as Record<string, unknown>) } : null;
            const hadModel = attrs !== null && 'model' in attrs;
            if (hadModel) delete attrs.model;
            await tx.product.update({ where: { id: p.id }, data: { ...data, ...(hadModel ? { attributes: attrs as Prisma.InputJsonValue } : {}) } });
          }
        },
        { timeout: 120_000, maxWait: 20_000 },
      );
      result = { count: matches.length };
    }
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PRODUCTS_BULK_EDITED',
      entity: 'Product',
      metadata: { category: input.category, branchId: input.branchId ?? null, name: input.name ?? null, sellPrice: input.sellPrice ?? null, count: result.count },
      ...requestMeta(req),
    });
    return reply.send({ count: result.count });
  });

  /**
   * Regroupe toute une catégorie du magasin en quelques fiches (1 à 5) : nom,
   * prix et quantité donnés pour chacune. Les autres fiches sont vidées dans ce magasin (mouvement
   * d'ajustement tracé), puis supprimées, ou seulement désactivées si elles ont
   * déjà été vendues. Une fiche encore en stock dans un autre magasin y reste.
   */
  app.post('/merge-category', { preHandler: requirePermission('optique.products.update') }, async (req, reply) => {
    const input = productsMergeCategorySchema.parse(req.body);
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;
    const category = input.category as ProductCategory;
    assertBranchAccess(req, input.branchId);
    // Toute la catégorie de l'établissement, pas seulement les fiches visibles
    // dans ce magasin : la caisse et les devis montrent toutes les fiches
    // actives, quel que soit le magasin.
    const where = { category, sku: { not: CUSTOM_LENS_SKU } };

    const summary = await req.db!.$transaction(
      async (tx) => {
        const matches = await tx.product.findMany({
          where,
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            isActive: true,
            stockItems: { select: { id: true, branchId: true, quantity: true, branch: { select: { isActive: true, archivedAt: true } } } },
            _count: { select: { saleItems: true } },
          },
        });
        // Une fiche gardée par ligne demandée : celle qui porte déjà ce nom, sinon une nouvelle.
        const targets: { id: string; item: (typeof input.items)[number] }[] = [];
        let created = 0;
        for (const item of input.items) {
          const wanted = item.name.toLowerCase();
          const found = matches.find((p) => p.name.trim().toLowerCase() === wanted);
          if (found) {
            targets.push({ id: found.id, item });
          } else {
            const sku = await generateSku(tx, category);
            const p = await tx.product.create({
              data: { tenantId, sku, category, name: item.name, buyPrice: 0, sellPrice: item.sellPrice, trackStock: true },
            });
            targets.push({ id: p.id, item });
            created++;
          }
        }
        const keep = new Set(targets.map((t) => t.id));
        const label = input.items.map((i) => i.name).join(' / ');

        let deleted = 0;
        let deactivated = 0;
        let merged = 0;
        for (const p of matches) {
          if (keep.has(p.id)) continue;
          const here = p.stockItems.find((s) => s.branchId === input.branchId);
          if (!p.isActive && !here) continue; // déjà retirée lors d'un regroupement précédent
          merged++;
          if (here && here.quantity !== 0) {
            await tx.stockMovement.create({
              data: { tenantId, stockItemId: here.id, type: 'ADJUSTMENT', quantity: -here.quantity, reason: `Regroupé dans « ${label} »`, createdById: userId },
            });
            await tx.stockItem.update({ where: { id: here.id }, data: { quantity: 0 } });
          }
          // Gardée seulement si un AUTRE magasin encore ouvert en a en stock.
          // Un magasin supprimé (archivé) ne compte plus.
          const elsewhere = p.stockItems.some((s) => s.branchId !== input.branchId && s.quantity > 0 && s.branch.isActive && !s.branch.archivedAt);
          if (elsewhere) {
            if (here) await tx.stockItem.delete({ where: { id: here.id } });
            continue;
          }
          if (p._count.saleItems > 0) {
            // Déjà vendue : la fiche reste pour les anciennes factures, mais sort
            // du magasin (plus de ligne de stock = plus visible ni en caisse).
            await tx.product.update({ where: { id: p.id }, data: { isActive: false } });
            if (here) await tx.stockItem.delete({ where: { id: here.id } });
            deactivated++;
          } else {
            await tx.product.delete({ where: { id: p.id } });
            deleted++;
          }
        }

        for (const t of targets) {
          await tx.product.update({
            where: { id: t.id },
            data: { name: t.item.name, sellPrice: t.item.sellPrice, isActive: true, trackStock: true },
          });
          const row = await tx.stockItem.upsert({
            where: { productId_branchId: { productId: t.id, branchId: input.branchId } },
            create: { tenantId, productId: t.id, branchId: input.branchId, quantity: 0, minAlert: 0 },
            update: {},
          });
          const delta = t.item.quantity - row.quantity;
          if (delta !== 0) {
            await tx.stockMovement.create({
              data: { tenantId, stockItemId: row.id, type: 'ADJUSTMENT', quantity: delta, reason: 'Regroupement de la catégorie', createdById: userId },
            });
            await tx.stockItem.update({ where: { id: row.id }, data: { quantity: t.item.quantity } });
          }
        }
        return { productIds: targets.map((t) => t.id), created, merged, deleted, deactivated };
      },
      { timeout: 180_000, maxWait: 20_000 },
    );

    await recordAudit({
      tenantId,
      userId,
      action: 'PRODUCTS_CATEGORY_MERGED',
      entity: 'Product',
      metadata: { category: input.category, branchId: input.branchId, items: input.items, ...summary },
      ...requestMeta(req),
    });
    return reply.send(summary);
  });

  /**
   * Suppression définitive du produit et de ses lignes de stock (cascade).
   * Un produit déjà vendu ne peut pas disparaître sans détruire les lignes des
   * factures passées : dans ce cas seulement, on le retire du catalogue en le
   * désactivant, et on le signale à l'appelant.
   */
  app.delete('/:id', { preHandler: requirePermission('optique.products.delete') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const product = await req.db!.product.findFirst({ where: { id } });
    if (!product) throw notFound('Produit introuvable');

    const soldLines = await req.db!.saleItem.count({ where: { productId: id } });
    if (soldLines > 0) {
      await req.db!.product.updateMany({ where: { id }, data: { isActive: false } });
      await recordAudit({
        tenantId: req.auth!.tenantId,
        userId: req.auth!.userId,
        action: 'PRODUCT_DEACTIVATED',
        entity: 'Product',
        entityId: id,
        metadata: { name: product.name, soldLines },
        ...requestMeta(req),
      });
      return reply.send({ ok: true, deleted: false, soldLines });
    }

    // Jamais vendu : suppression réelle (les StockItem et leurs mouvements
    // partent en cascade).
    await req.db!.product.deleteMany({ where: { id } });
    await recordAudit({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PRODUCT_DELETED',
      entity: 'Product',
      entityId: id,
      metadata: { name: product.name, sku: product.sku },
      ...requestMeta(req),
    });
    return reply.send({ ok: true, deleted: true });
  });
}
