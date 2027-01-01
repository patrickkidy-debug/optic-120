import {
  SaleType,
  SaleStatus,
  StockMovementType,
  PaymentStatus,
  VAT_RATE,
  MADE_TO_ORDER_CATEGORIES, tenantCurrencyInfo, computeTaxes, vatBaseOf, WARRANTY_PLAN, warrantyPlanRate } from '@oculo/shared-types';
import type { TaxLine, ExtraTax } from '@oculo/shared-types';
import type { SaleCreateInput, SaleUpdateInput, PaymentMethod } from '@oculo/shared-types';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { retryOnDuplicateNumber } from '../../lib/prisma-retry.js';
import { numberSeriesPrefix, nextCounterNumber } from '../../lib/document-number.js';
import { badRequest, notFound, conflict } from '../../lib/http-error.js';
import { settlePayment } from '../payments/payment.service.js';
import { assertWithinLimit } from '../billing/billing.service.js';
import { notifySaleCreated } from '../push/push.service.js';
import {
  createClaimForSale,
  syncClaimForSale,
  cancelClaimForSale,
} from '../management/insurance.service.js';
import { mergeOpticalSettings, addMonths } from '../../lib/optical-settings.js';
import { adjustStockBy, decrementStockIfAvailable } from '../../lib/stock-atomic.js';
import { canUseWarrantyPlan, isWarrantyPlanSku, warrantyPlanProduct } from '../../lib/warranty-plan.js';
import { CUSTOM_LENS_SKU } from '../../lib/custom-lens.js';
import { linkLeadToCustomer } from '../leads/lead-automation.js';

/** Fiches système masquées du catalogue mais vendables en caisse. */
const SYSTEM_SKUS = [CUSTOM_LENS_SKU, WARRANTY_PLAN.lensSku, WARRANTY_PLAN.frameSku];

type Tx = Prisma.TransactionClient;

/**
 * Statut de règlement d'une vente, seule définition du barème.
 *
 * `paid` inclut la prise en charge assurance, déduite de ce que doit le client
 * dès la création. Une vente de 230 000 couverte à 200 000 est donc
 * PARTIALLY_PAID : il reste 30 000 à encaisser. Les trois chemins d'écriture
 * (création, conversion de devis, mise à jour) divergeaient — création et
 * conversion n'émettaient jamais PARTIALLY_PAID et retombaient sur CONFIRMED,
 * qui se lit « confirmée » et non « partiellement réglée ».
 */
export function saleSettlementStatus(paid: number, total: number): SaleStatus {
  if (paid >= total) return SaleStatus.PAID;
  if (paid > 0) return SaleStatus.PARTIALLY_PAID;
  return SaleStatus.CONFIRMED;
}

/**
 * Préfixe par type : chacun le sien, pour que le compteur (qui filtre par
 * `type`) ne puisse jamais retomber sur un numéro déjà pris par un autre
 * type — un retour et une vente partageant "VEN" collisionnaient sinon dès
 * le premier retour de l'année (le compteur de retours repart de 1 alors que
 * "VEN-<année>-000001" existe déjà côté ventes).
 */
function numberPrefix(type: SaleType): string {
  if (type === SaleType.QUOTE) return 'DEV';
  if (type === SaleType.RETURN) return 'AVR';
  return 'VEN';
}

/**
 * Numéro de pièce, alloué par le compteur persistant.
 *
 * Prend volontairement `prisma` et NON le `tx` de la transaction appelante :
 * l'incrément doit survivre à l'annulation de cette transaction. Dans le cas
 * contraire, une création qui échoue annule aussi l'incrément, la tentative
 * suivante réobtient le même numéro, et l'utilisateur reste bloqué
 * indéfiniment — c'est exactement le symptôme signalé.
 *
 * Aucun verrou consultatif ici : `increment` est un UPDATE atomique, Postgres
 * sérialise déjà l'accès à la ligne du compteur.
 */
async function nextNumber(tenantId: string, type: SaleType): Promise<string> {
  const prefix = numberPrefix(type);
  const year = new Date().getFullYear();

  // La lecture d'amorçage porte sur le PRÉFIXE et non sur le type : c'est le
  // numéro qui doit être unique, quel que soit le type porté aujourd'hui par la
  // ligne (un devis converti garde sa place dans la série VEN).
  return nextCounterNumber(prisma, tenantId, prefix, year, async () => {
    const rows = await prisma.sale.findMany({
      where: { tenantId, number: { startsWith: numberSeriesPrefix(prefix, year) } },
      select: { number: true },
    });
    return rows.map((r) => r.number);
  });
}

interface ComputedLine {
  productId: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  name: string;
  category: string;
  // Référence libre saisie à la vente (ex. référence fabricant d'une
  // monture), indépendante du stock — voir SaleItem.reference.
  reference: string | null;
  /** Verre détaillé œil par œil (OD / OG). */
  eye: string | null;
  /** Désignation de la ligne (verre composé en caisse). */
  label?: string | null;
  /** false = article de présentation : aucun mouvement de stock. */
  trackStock: boolean;
}

/** Vrai si l'article ne consomme pas de stock (verre sur commande ou article de présentation). */
function skipsStock(category: string, trackStock: boolean | undefined): boolean {
  return trackStock === false || MADE_TO_ORDER_CATEGORIES.includes(category as (typeof MADE_TO_ORDER_CATEGORIES)[number]);
}

/**
 * Crée une vente ou un devis. Les montants sont TOUJOURS recalculés côté
 * serveur (jamais confiance au client). Pour une vente, le stock est décrémenté
 * atomiquement (rejet si insuffisant).
 */
export async function createSale(
  tenantId: string,
  userId: string,
  input: SaleCreateInput,
  /**
   * Identifiant impose par l'appelant : une vente creee hors-ligne arrive avec
   * l'UUID genere sur l'appareil, pour que la vente affichee localement et la
   * vente enregistree soient la meme.
   */
  opts: { id?: string } = {},
) {
  if (input.type === SaleType.SALE) {
    await assertWithinLimit(tenantId, 'sales');
  }
  const created = await retryOnDuplicateNumber(() => prisma.$transaction(async (tx) => {
    const branch = await tx.branch.findFirst({ where: { id: input.branchId, tenantId } });
    if (!branch) throw notFound('Succursale introuvable');
    if (branch.archivedAt) throw badRequest('Ce magasin est archivé : aucune nouvelle vente ne peut y être enregistrée.');

    // Assureur (prise en charge) : doit appartenir à l'établissement.
    if (input.insurerId) {
      const insurer = await tx.insurer.findFirst({ where: { id: input.insurerId, tenantId } });
      if (!insurer) throw badRequest('Assureur invalide');
    }

    // Ordonnance jointe (facultative) : doit appartenir à l'établissement et,
    // si un client est renseigné, être bien celle de ce client.
    if (input.prescriptionId) {
      const rx = await tx.opticalPrescription.findFirst({
        where: { id: input.prescriptionId, tenantId },
        select: { customerId: true },
      });
      if (!rx) throw badRequest('Ordonnance invalide');
      if (input.customerId && rx.customerId !== input.customerId) {
        throw badRequest("L'ordonnance n'appartient pas à ce client");
      }
    }

    const productIds = input.items.map((i) => i.productId);
    // Fiches actives, plus les fiches système masquées (verre sur mesure,
    // suppléments garantie) que la caisse utilise sans les montrer au catalogue.
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, tenantId, OR: [{ isActive: true }, { sku: { in: SYSTEM_SKUS } }] },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    const lines: ComputedLine[] = input.items.map((i) => {
      const p = byId.get(i.productId);
      if (!p) throw badRequest(`Produit introuvable ou inactif : ${i.productId}`);
      // Prix libre autorisé (fixé par le caissier) ; sinon prix catalogue.
      const unitPrice =
        i.unitPrice != null && i.unitPrice >= 0 ? Math.round(i.unitPrice) : Number(p.sellPrice);
      const lineTotal = unitPrice * i.quantity;
      subtotal += lineTotal;
      return {
        productId: i.productId,
        quantity: i.quantity,
        unitPrice,
        lineTotal,
        name: p.name,
        category: p.category,
        reference: i.reference?.trim() || null,
        eye: i.eye ?? null,
        label: i.label?.trim() || null,
        trackStock: p.trackStock,
      };
    });

    // Taux de TVA et devise de l'établissement. Le taux est en % (0 = exonéré),
    // null = défaut 18 %. La devise dépend du pays (FCFA, escudo, kwanza…) :
    // elle doit être figée sur la vente, pas supposée.
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { vatRate: true, currency: true, countryCode: true, whatsappPhone: true, opticalSettings: true },
    });
    // Un taux fourni par la caisse s'applique à cette vente uniquement
    // (exonération ou taux différent), sinon on prend celui de l'établissement.
    const vatPercent = input.vatRate ?? tenant?.vatRate ?? VAT_RATE * 100;
    const vatFraction = vatPercent / 100;

    // Fidélité : les points du client sont convertis en remise. On vérifie le
    // solde réel côté serveur et on plafonne la remise au sous-total.
    const settings = mergeOpticalSettings(tenant?.opticalSettings);
    let pointsUsed = 0;
    let loyaltyDiscount = 0;
    if (input.loyaltyPointsUsed && input.loyaltyPointsUsed > 0) {
      if (!input.customerId) throw badRequest('Un client est requis pour utiliser des points');
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, tenantId },
        select: { loyaltyPoints: true },
      });
      if (!customer) throw badRequest('Client invalide');
      if (input.loyaltyPointsUsed > customer.loyaltyPoints) {
        throw badRequest(`Solde insuffisant : ${customer.loyaltyPoints} point(s) disponible(s)`);
      }
      const maxPoints =
        settings.loyaltyPointValue > 0
          ? Math.floor(subtotal / settings.loyaltyPointValue)
          : 0;
      pointsUsed = Math.min(input.loyaltyPointsUsed, maxPoints);
      loyaltyDiscount = Math.round(pointsUsed * settings.loyaltyPointValue);
    }

    const discount = (input.discountAmount ?? 0) + loyaltyDiscount;

    // Formule de garantie (avant-première) : suppléments verres 1 an (+15 %)
    // et protection monture (+10 %), ajoutés en lignes de facture et calculés
    // sur le montant HT après remise (donc le même % du total TTC).
    let lensWarrantyEndsAt: Date | null = null;
    let frameWarrantyEndsAt: Date | null = null;
    if (input.type === SaleType.SALE && input.warrantyPlan && (await canUseWarrantyPlan(tx, userId))) {
      const plan = input.warrantyPlan;
      const hasLens = lines.some((l) => l.category === 'VERRE');
      const hasFrame = lines.some((l) => l.category === 'MONTURE');
      const base = Math.max(0, subtotal - discount);
      const rates = warrantyPlanRate(plan, hasLens, hasFrame);
      for (const kind of ['lens', 'frame'] as const) {
        if (!rates[kind]) continue;
        const p = await warrantyPlanProduct(tx, tenantId, kind);
        const fee = Math.round(base * rates[kind]);
        lines.push({ productId: p.id, quantity: 1, unitPrice: fee, lineTotal: fee, name: p.name, category: p.category, reference: null, eye: null, trackStock: false });
        subtotal += fee;
      }
      if (hasLens) lensWarrantyEndsAt = addMonths(new Date(), plan.lensMonths);
      if (hasFrame && plan.frame) frameWarrantyEndsAt = addMonths(new Date(), WARRANTY_PLAN.frameMonths);
    }

    const insurance = input.insuranceAmount ?? 0;
    const taxBase = Math.max(0, subtotal - discount);
    // TVA + taxes supplémentaires de l'établissement (ex. CSS 1 % au Gabon),
    // détaillées sur les documents.
    // Verres exonérés de TVA : seule la part taxable des lignes y est soumise.
    const taxes = computeTaxes(taxBase, vatFraction * 100, settings.extraTaxes, vatBaseOf(lines, discount));
    const taxAmount = taxes.total;
    const total = taxBase + taxAmount;
    const isSale = input.type === SaleType.SALE;

    const number = await nextNumber(tenantId, input.type);
    const paidInit = isSale ? Math.min(insurance, total) : 0;
    const status = !isSale ? SaleStatus.DRAFT : saleSettlementStatus(paidInit, total);

    const sale = await tx.sale.create({
      data: {
        ...(opts.id ? { id: opts.id } : {}),
        tenantId,
        branchId: input.branchId,
        customerId: input.customerId ?? null,
        cashierId: userId,
        number,
        type: input.type,
        status,
        subtotal,
        discountAmount: discount,
        taxAmount,
        taxDetails: taxes.lines as unknown as Prisma.InputJsonArray,
        insuranceAmount: insurance,
        insurerId: input.insurerId ?? null,
        prescriptionId: input.prescriptionId ?? null,
        visitReason: input.visitReason || null,
        expectedDeliveryAt: input.expectedDeliveryAt ? new Date(input.expectedDeliveryAt) : null,
        totalAmount: total,
        paidAmount: paidInit,
        currency: tenant ? tenantCurrencyInfo(tenant).currency : 'XOF',
        loyaltyPointsUsed: pointsUsed,
        lensWarrantyEndsAt,
        frameWarrantyEndsAt,
        // Garantie : durée retenue (ou celle par défaut du cabinet) et échéance
        // figée à la vente, pour trancher un litige SAV plus tard.
        ...(isSale
          ? (() => {
              const months = input.warrantyMonths ?? settings.defaultWarrantyMonths;
              return months > 0
                ? { warrantyMonths: months, warrantyEndsAt: addMonths(new Date(), months) }
                : {};
            })()
          : {}),
        items: {
          create: lines.map((l) => ({
            productId: l.productId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            lineTotal: l.lineTotal,
            reference: l.reference,
            eye: l.eye,
            label: l.label ?? null,
          })),
        },
      },
      include: { items: { include: { product: true } }, customer: true },
    });

    // Prise en charge : ouvre le dossier assurance correspondant. La part
    // assurance reste déduite de ce que doit le client (paidInit ci-dessus),
    // mais elle n'est réputée encaissée qu'au remboursement de l'assureur.
    if (isSale && input.insurerId && insurance > 0) {
      await createClaimForSale(tx, {
        tenantId,
        userId,
        saleId: sale.id,
        insurerId: input.insurerId,
        customerId: input.customerId ?? null,
        totalAmount: total,
        insuranceAmount: Math.min(insurance, total),
        at: sale.createdAt,
      });
    }

    if (isSale) {
      for (const line of lines) {
        // Verres (fabriqués sur commande) et articles de présentation : pas de stock.
        if (skipsStock(line.category, line.trackStock)) continue;
        const item = await tx.stockItem.findFirst({
          where: { productId: line.productId, branchId: input.branchId, tenantId },
        });
        if (!item || !(await decrementStockIfAvailable(tx, item.id, line.quantity))) {
          throw badRequest(`Stock insuffisant pour « ${line.name} »`);
        }
        await tx.stockMovement.create({
          data: {
            tenantId,
            stockItemId: item.id,
            type: StockMovementType.SALE_OUT,
            quantity: -line.quantity,
            reason: `Vente ${number}`,
            saleId: sale.id,
            createdById: userId,
          },
        });
      }

      // Fidélité : 1 point gagné par tranche de LOYALTY_POINT_PER dépensés,
      // moins les points dépensés en remise sur cette même vente.
      if (input.customerId) {
        const earned = Math.floor(total / LOYALTY_POINT_PER);
        const net = earned - pointsUsed;
        if (net !== 0) {
          await tx.customer.update({
            where: { id: input.customerId },
            data: { loyaltyPoints: { increment: net } },
          });
        }
      }
    }

    return sale;
  }));
  // Notification sur le téléphone des administrateurs : jamais bloquante,
  // une panne d'envoi ne doit pas faire échouer la vente.
  if (input.type === SaleType.SALE) {
    void notifySaleCreated(tenantId, created.id).catch((err) =>
      logger.warn({ err }, 'Notification de vente non envoyée'),
    );
    // Prospect de la pub avec le même numéro : il devient client.
    if (created.customerId) {
      void linkLeadToCustomer(tenantId, created.customerId, { kind: 'SALE', saleNumber: created.number }).catch((err) =>
        logger.warn({ err }, 'Prospect non relié à la vente'),
      );
    }
  }
  return created;
}

/** Fidélité : 1 point gagné par tranche de FCFA dépensés (1 point = 25 FCFA de remise). */
export const LOYALTY_POINT_PER = 1000;

/** Vrai si le stock a déjà été décrémenté pour cette vente. */
function hasMovedStock(type: string, status: string): boolean {
  return (
    type === SaleType.SALE &&
    ([SaleStatus.CONFIRMED, SaleStatus.PARTIALLY_PAID, SaleStatus.PAID] as string[]).includes(status)
  );
}

/**
 * Modifie une vente ou un devis existant : articles, remise, prise en charge,
 * assureur, taux de TVA et client. Les montants sont TOUJOURS recalculés côté
 * serveur, le stock est réajusté sur la DIFFÉRENCE entre l'ancien et le nouveau
 * contenu, et les points de fidélité suivent le nouveau total.
 *
 * Refusé si la vente est annulée, si c'est un retour, ou si un retour existe
 * déjà — dans ces cas l'historique doit rester intact.
 */
export async function updateSale(
  tenantId: string,
  saleId: string,
  userId: string,
  input: SaleUpdateInput,
) {
  return retryOnDuplicateNumber(() => prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({ where: { id: saleId, tenantId }, include: { items: true } });
    if (!sale) throw notFound('Vente introuvable');
    if (sale.type === SaleType.RETURN) throw conflict("Un retour ne peut pas être modifié");
    if (sale.status === SaleStatus.CANCELLED) throw conflict('Vente annulée : modification impossible');
    const returned = await tx.sale.count({ where: { tenantId, originalSaleId: sale.id } });
    if (returned > 0) throw conflict('Un retour existe pour cette vente : modification impossible');

    if (input.insurerId) {
      const insurer = await tx.insurer.findFirst({ where: { id: input.insurerId, tenantId } });
      if (!insurer) throw badRequest('Assureur invalide');
    }
    if (input.customerId) {
      const customer = await tx.customer.findFirst({ where: { id: input.customerId, tenantId } });
      if (!customer) throw badRequest('Client invalide');
    }
    if (input.prescriptionId) {
      const targetCustomer = input.customerId === undefined ? sale.customerId : input.customerId;
      const rx = await tx.opticalPrescription.findFirst({
        where: { id: input.prescriptionId, tenantId },
        select: { customerId: true },
      });
      if (!rx) throw badRequest('Ordonnance invalide');
      if (targetCustomer && rx.customerId !== targetCustomer) {
        throw badRequest("L'ordonnance n'appartient pas à ce client");
      }
    }

    // Nouvelles lignes (ou reprise des lignes existantes si non fournies).
    const targetIds = (input.items ?? sale.items).map((i) => i.productId);
    const allIds = [...new Set([...targetIds, ...sale.items.map((i) => i.productId)])];
    const products = await tx.product.findMany({ where: { id: { in: allIds }, tenantId } });
    const byId = new Map(products.map((p) => [p.id, p]));

    const lines: ComputedLine[] = input.items
      ? input.items.map((i) => {
          const p = byId.get(i.productId);
          // Fiches masquées acceptées : système (verre sur mesure, garantie) ou
          // déjà présentes sur la pièce (ancien verre composé désactivé).
          if (!p || (!p.isActive && !isWarrantyPlanSku(p.sku) && !SYSTEM_SKUS.includes(p.sku) && !sale.items.some((x) => x.productId === p.id))) throw badRequest(`Produit introuvable ou inactif : ${i.productId}`);
          const unitPrice =
            i.unitPrice != null && i.unitPrice >= 0 ? Math.round(i.unitPrice) : Number(p.sellPrice);
          return {
            productId: i.productId,
            quantity: i.quantity,
            unitPrice,
            lineTotal: unitPrice * i.quantity,
            name: p.name,
            category: p.category,
            reference: i.reference?.trim() || null,
            eye: i.eye ?? null,
            label: i.label?.trim() || null,
            trackStock: p.trackStock,
          };
        })
      : sale.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
          lineTotal: Number(i.lineTotal),
          name: byId.get(i.productId)?.name ?? '',
          category: byId.get(i.productId)?.category ?? '',
          reference: i.reference,
          eye: i.eye,
          label: i.label,
          trackStock: byId.get(i.productId)?.trackStock ?? true,
        }));

    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const discount = input.discountAmount ?? Number(sale.discountAmount);
    const insurance = input.insuranceAmount ?? Number(sale.insuranceAmount);

    // Taux de TVA : celui fourni, sinon on conserve celui appliqué à l'origine
    // (déduit des montants enregistrés) pour ne pas retaxer une vente exonérée.
    // Taxes figées à l'origine (détail enregistré) : la TVA et les taxes
    // supplémentaires de la pièce sont conservées, pas celles d'aujourd'hui.
    const prevTaxes = (sale.taxDetails as TaxLine[] | null) ?? null;
    const prevVat = prevTaxes?.find((t) => t.code === 'VAT');
    const extraTaxes: ExtraTax[] = (prevTaxes ?? []).filter((t) => t.code === 'EXTRA').map((t) => ({ label: t.label, rate: t.rate }));
    let vatPercent: number;
    if (input.vatRate != null) {
      vatPercent = input.vatRate;
    } else if (prevVat) {
      vatPercent = prevVat.rate;
    } else {
      const prevBase = Math.max(0, Number(sale.subtotal) - Number(sale.discountAmount));
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { vatRate: true } });
      vatPercent =
        prevBase > 0
          ? Math.round((Number(sale.taxAmount) / prevBase) * 10000) / 100
          : (tenant?.vatRate ?? VAT_RATE * 100);
    }
    const taxBase = Math.max(0, subtotal - discount);
    const taxes = computeTaxes(taxBase, vatPercent, extraTaxes, vatBaseOf(lines, discount));
    const taxAmount = taxes.total;
    const total = taxBase + taxAmount;

    // Encaissements réels déjà enregistrés : le nouveau total ne peut pas
    // descendre en dessous (sinon il faut passer par un retour / avoir).
    const isSale = sale.type === SaleType.SALE;
    const payAgg = await tx.payment.aggregate({
      where: { saleId: sale.id, status: PaymentStatus.SUCCESS },
      _sum: { amount: true },
    });
    const paidByPayments = Number(payAgg._sum.amount ?? 0);
    if (paidByPayments > total) {
      throw badRequest(
        `Le nouveau total est inférieur au montant déjà encaissé (${paidByPayments}). Enregistrez un retour à la place.`,
      );
    }
    const newPaid = isSale ? Math.min(total, paidByPayments + Math.min(insurance, total)) : 0;
    const status = !isSale ? SaleStatus.DRAFT : saleSettlementStatus(newPaid, total);

    // Réajustement du stock sur la différence, uniquement si la vente avait
    // déjà bougé le stock (un devis n'en consomme pas).
    if (input.items && hasMovedStock(sale.type, sale.status)) {
      const oldQty = new Map<string, number>();
      sale.items.forEach((i) => oldQty.set(i.productId, (oldQty.get(i.productId) ?? 0) + i.quantity));
      const newQty = new Map<string, number>();
      lines.forEach((l) => newQty.set(l.productId, (newQty.get(l.productId) ?? 0) + l.quantity));

      for (const productId of new Set([...oldQty.keys(), ...newQty.keys()])) {
        const category = byId.get(productId)?.category ?? '';
        // Verres sur commande et articles de présentation : pas de stock à réajuster.
        if (skipsStock(category, byId.get(productId)?.trackStock)) continue;
        const delta = (newQty.get(productId) ?? 0) - (oldQty.get(productId) ?? 0);
        if (delta === 0) continue;

        const item = await tx.stockItem.findFirst({
          where: { productId, branchId: sale.branchId, tenantId },
        });
        const label = byId.get(productId)?.name ?? productId;
        if (!item) {
          if (delta > 0) throw badRequest(`Stock insuffisant pour « ${label} »`);
          continue;
        }
        if (delta > 0) {
          if (!(await decrementStockIfAvailable(tx, item.id, delta))) {
            throw badRequest(`Stock insuffisant pour « ${label} »`);
          }
        } else {
          await adjustStockBy(tx, item.id, -delta);
        }
        await tx.stockMovement.create({
          data: {
            tenantId,
            stockItemId: item.id,
            type: delta > 0 ? StockMovementType.SALE_OUT : StockMovementType.RETURN_IN,
            quantity: -delta,
            reason: `Modification ${sale.number}`,
            saleId: sale.id,
            createdById: userId,
          },
        });
      }
    }

    // Points de fidélité : suivent le nouveau total (et le nouveau client).
    if (isSale) {
      const prevCustomer = sale.customerId;
      const nextCustomer = input.customerId === undefined ? sale.customerId : input.customerId;
      const prevPts = Math.floor(Number(sale.totalAmount) / LOYALTY_POINT_PER);
      const nextPts = Math.floor(total / LOYALTY_POINT_PER);
      if (prevCustomer === nextCustomer) {
        const delta = nextPts - prevPts;
        if (nextCustomer && delta !== 0) {
          await tx.customer.update({
            where: { id: nextCustomer },
            data: { loyaltyPoints: { increment: delta } },
          });
        }
      } else {
        if (prevCustomer && prevPts > 0) {
          await tx.customer.update({
            where: { id: prevCustomer },
            data: { loyaltyPoints: { decrement: prevPts } },
          });
        }
        if (nextCustomer && nextPts > 0) {
          await tx.customer.update({
            where: { id: nextCustomer },
            data: { loyaltyPoints: { increment: nextPts } },
          });
        }
      }
    }

    if (input.items) {
      await tx.saleItem.deleteMany({ where: { saleId: sale.id } });
    }

    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: {
        customerId: input.customerId === undefined ? undefined : input.customerId,
        insurerId: input.insurerId === undefined ? undefined : input.insurerId,
        prescriptionId: input.prescriptionId === undefined ? undefined : input.prescriptionId,
        visitReason: input.visitReason === undefined ? undefined : input.visitReason || null,
        expectedDeliveryAt:
          input.expectedDeliveryAt === undefined ? undefined : input.expectedDeliveryAt ? new Date(input.expectedDeliveryAt) : null,
        subtotal,
        discountAmount: discount,
        taxAmount,
        taxDetails: taxes.lines as unknown as Prisma.InputJsonArray,
        insuranceAmount: insurance,
        totalAmount: total,
        paidAmount: newPaid,
        status,
        ...(input.items
          ? {
              items: {
                create: lines.map((l) => ({
                  productId: l.productId,
                  quantity: l.quantity,
                  unitPrice: l.unitPrice,
                  lineTotal: l.lineTotal,
                  reference: l.reference,
                  eye: l.eye,
                  label: l.label ?? null,
                })),
              },
            }
          : {}),
      },
      include: { items: { include: { product: true } }, customer: true },
    });

    // Le dossier de prise en charge suit la vente, sauf s'il est déjà arbitré
    // ou remboursé — voir syncClaimForSale.
    if (isSale) {
      await syncClaimForSale(tx, {
        tenantId,
        userId,
        saleId: sale.id,
        insurerId: updated.insurerId,
        customerId: updated.customerId,
        totalAmount: total,
        insuranceAmount: Math.min(insurance, total),
        at: updated.createdAt,
      });
    }

    return updated;
  }));
}

/**
 * Crée un retour / avoir pour une vente : réapprovisionne le stock, enregistre
 * une vente de type RETURN liée à l'originale et annule les points de fidélité
 * correspondants. Retour total (toute la vente) pour rester simple et fiable.
 */
export async function createReturn(tenantId: string, saleId: string, userId: string) {
  return retryOnDuplicateNumber(() => prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, tenantId, type: SaleType.SALE },
      include: { items: { include: { product: { select: { category: true, trackStock: true } } } } },
    });
    if (!sale) throw notFound('Vente introuvable');
    if (sale.status === SaleStatus.CANCELLED) throw conflict('Vente annulée');
    const already = await tx.sale.count({ where: { tenantId, originalSaleId: sale.id } });
    if (already > 0) throw conflict('Un retour existe déjà pour cette vente');

    const number = await nextNumber(tenantId, SaleType.RETURN);
    const ret = await tx.sale.create({
      data: {
        tenantId,
        branchId: sale.branchId,
        customerId: sale.customerId,
        cashierId: userId,
        number,
        type: SaleType.RETURN,
        status: SaleStatus.PAID,
        originalSaleId: sale.id,
        subtotal: sale.subtotal,
        discountAmount: sale.discountAmount,
        taxAmount: sale.taxAmount,
        taxDetails: (sale.taxDetails ?? undefined) as Prisma.InputJsonValue | undefined,
        insuranceAmount: sale.insuranceAmount,
        totalAmount: sale.totalAmount,
        paidAmount: sale.totalAmount,
        items: {
          create: sale.items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            lineTotal: i.lineTotal,
            eye: i.eye,
            reference: i.reference,
            label: i.label,
          })),
        },
      },
      include: { items: { include: { product: true } }, customer: true },
    });

    // Réapprovisionne le stock des articles retournés (hors articles sans stock).
    for (const i of sale.items) {
      if (skipsStock(i.product.category, i.product.trackStock)) continue;
      const item = await tx.stockItem.findFirst({
        where: { productId: i.productId, branchId: sale.branchId, tenantId },
      });
      if (item) {
        await adjustStockBy(tx, item.id, i.quantity);
        await tx.stockMovement.create({
          data: {
            tenantId,
            stockItemId: item.id,
            type: StockMovementType.RETURN_IN,
            quantity: i.quantity,
            reason: `Retour ${number}`,
            saleId: ret.id,
            createdById: userId,
          },
        });
      }
    }

    // Annule les points de fidélité gagnés sur la vente d'origine.
    if (sale.customerId) {
      const pts = Math.floor(Number(sale.totalAmount) / LOYALTY_POINT_PER);
      if (pts > 0) {
        await tx.customer.update({
          where: { id: sale.customerId },
          data: { loyaltyPoints: { decrement: pts } },
        });
      }
    }

    return ret;
  }));
}

/** Annule une vente et réapprovisionne le stock le cas échéant. */
export async function cancelSale(tenantId: string, saleId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, tenantId },
      include: { items: { include: { product: { select: { category: true, trackStock: true } } } } },
    });
    if (!sale) throw notFound('Vente introuvable');
    if (sale.status === SaleStatus.CANCELLED) throw conflict('Vente déjà annulée');

    const wasStockMoved =
      sale.type === SaleType.SALE &&
      ([SaleStatus.CONFIRMED, SaleStatus.PARTIALLY_PAID, SaleStatus.PAID] as SaleStatus[]).includes(
        sale.status as SaleStatus,
      );

    if (wasStockMoved) {
      for (const line of sale.items) {
        if (skipsStock(line.product.category, line.product.trackStock)) continue;
        const item = await tx.stockItem.findFirst({
          where: { productId: line.productId, branchId: sale.branchId, tenantId },
        });
        if (item) {
          await adjustStockBy(tx, item.id, line.quantity);
          await tx.stockMovement.create({
            data: {
              tenantId,
              stockItemId: item.id,
              type: StockMovementType.RETURN_IN,
              quantity: line.quantity,
              reason: `Annulation ${sale.number}`,
              saleId: sale.id,
              createdById: userId,
            },
          });
        }
      }
    }

    // La prise en charge d'une vente annulée n'a plus lieu d'être : on ferme
    // le dossier, sauf s'il a déjà reçu un versement (à régulariser à la main).
    await cancelClaimForSale(tx, tenantId, sale.id);

    return tx.sale.update({ where: { id: sale.id }, data: { status: SaleStatus.CANCELLED } });
  });
}

/** Convertit un devis en vente : re-vérifie et décrémente le stock. */
export async function convertQuote(tenantId: string, saleId: string, userId: string) {
  return retryOnDuplicateNumber(() => prisma.$transaction(async (tx) => {
    const quote = await tx.sale.findFirst({
      where: { id: saleId, tenantId },
      include: { items: { include: { product: true } } },
    });
    if (!quote) throw notFound('Devis introuvable');
    if (quote.type !== SaleType.QUOTE) throw conflict("Cette vente n'est pas un devis");

    for (const line of quote.items) {
      // Verres sur commande et articles de présentation : pas de décrément de stock.
      if (skipsStock(line.product.category, line.product.trackStock)) continue;
      const item = await tx.stockItem.findFirst({
        where: { productId: line.productId, branchId: quote.branchId, tenantId },
      });
      if (!item || !(await decrementStockIfAvailable(tx, item.id, line.quantity))) {
        throw badRequest('Stock insuffisant pour convertir ce devis');
      }
      await tx.stockMovement.create({
        data: {
          tenantId,
          stockItemId: item.id,
          type: StockMovementType.SALE_OUT,
          quantity: -line.quantity,
          reason: `Conversion devis ${quote.number}`,
          saleId: quote.id,
          createdById: userId,
        },
      });
    }

    const number = await nextNumber(tenantId, SaleType.SALE);
    const paidInit = Math.min(Number(quote.insuranceAmount), Number(quote.totalAmount));
    const status = saleSettlementStatus(paidInit, Number(quote.totalAmount));

    const sale = await tx.sale.update({
      where: { id: quote.id },
      data: { type: SaleType.SALE, number, status, paidAmount: paidInit },
    });

    // Un devis ne crée pas de dossier ; la conversion en vente, si.
    if (sale.insurerId && Number(sale.insuranceAmount) > 0) {
      await syncClaimForSale(tx, {
        tenantId,
        userId,
        saleId: sale.id,
        insurerId: sale.insurerId,
        customerId: sale.customerId,
        totalAmount: Number(sale.totalAmount),
        insuranceAmount: Math.min(Number(sale.insuranceAmount), Number(sale.totalAmount)),
        at: new Date(),
      });
    }

    return sale;
  }));
}

/**
 * Ajoute un paiement à une vente : crée le Payment, lance le fournisseur
 * (simulation ou CinetPay), et règle immédiatement si encaissement direct.
 */
export async function addPayment(
  tenantId: string,
  userId: string,
  saleId: string,
  data: { method: PaymentMethod; amount: number; customerPhone?: string },
) {
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, tenantId },
    include: { customer: true },
  });
  if (!sale) throw notFound('Vente introuvable');
  if (sale.status === SaleStatus.CANCELLED) throw conflict('Vente annulée');

  // Encaissement MANUEL constaté au comptoir (espèces, carte, Mobile Money via
  // le QR / numéro de la boutique). Aucune passerelle n'intervient : c'est le
  // caissier qui confirme la réception. Chaque boutique encaisse sur SON compte.
  //
  // Le Payment est créé en PENDING puis réglé via settlePayment : c'est ce
  // dernier (seul créditeur de sale.paidAmount, idempotent via `!wasSuccess`)
  // qui met la vente à jour. Le créer directement en SUCCESS ferait échouer ce
  // crédit (la garde d'idempotence verrait un paiement déjà « réussi »).
  const payment = await prisma.payment.create({
    data: {
      tenantId,
      saleId,
      method: data.method,
      amount: data.amount,
      currency: sale.currency,
      status: PaymentStatus.PENDING,
      provider: 'manual',
    },
  });
  await prisma.payment.update({ where: { id: payment.id }, data: { providerRef: payment.id } });
  await settlePayment(payment.id, PaymentStatus.SUCCESS, { manual: true, method: data.method });
  return { paymentId: payment.id, status: PaymentStatus.SUCCESS, providerRef: payment.id };
}

/**
 * Annule un encaissement saisi à tort et recrédite la vente d'autant.
 *
 * Contrepartie directe de `addPayment` : un montant encaissé par erreur au
 * comptoir ne pouvait jusqu'ici être retiré que par une correction d'anomalie,
 * alors que l'erreur se constate depuis l'historique de la vente. La ligne de
 * paiement n'est jamais supprimée — elle passe en CANCELLED et le motif est
 * consigné dans `Transaction` — pour que la trace de l'erreur survive à la
 * correction.
 *
 * La part assurance n'est pas un Payment : elle reste donc acquise à la vente,
 * qui retombe en PARTIALLY_PAID et non en CONFIRMED.
 */
export async function cancelPayment(
  tenantId: string,
  userId: string,
  saleId: string,
  paymentId: string,
  reason: string,
) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, saleId, tenantId },
      include: { sale: true },
    });
    if (!payment) throw notFound('Encaissement introuvable pour cette vente');
    if (payment.status !== PaymentStatus.SUCCESS) {
      throw conflict('Seul un encaissement réussi peut être annulé');
    }
    const sale = payment.sale;
    if (sale.status === SaleStatus.CANCELLED) throw conflict('Vente annulée');

    const amount = Number(payment.amount);
    const total = Number(sale.totalAmount);
    // Plancher à 0 : un paidAmount négatif n'a aucun sens comptable et
    // masquerait une incohérence antérieure au lieu de la laisser visible.
    const newPaid = Math.max(0, Number(sale.paidAmount) - amount);

    await tx.payment.update({ where: { id: paymentId }, data: { status: PaymentStatus.CANCELLED } });
    await tx.transaction.create({
      data: {
        paymentId,
        event: 'payment_cancelled',
        status: PaymentStatus.CANCELLED,
        payload: { reason, cancelledBy: userId, amount },
      },
    });
    await tx.sale.update({
      where: { id: sale.id },
      data: { paidAmount: newPaid, status: saleSettlementStatus(newPaid, total) },
    });

    return tx.sale.findFirst({
      where: { id: sale.id },
      include: { items: { include: { product: true } }, customer: true, payments: true },
    });
  });
}
