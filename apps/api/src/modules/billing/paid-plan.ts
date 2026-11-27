import type { Prisma } from '@prisma/client';

/**
 * Offre à donner à l'abonnement quand une facture est réglée.
 *
 * Une facture émise avant l'offre unique peut viser une offre retirée
 * (Standard, Growth…). La régler ne doit pas remettre l'abonnement sur cette
 * ancienne offre et ses limites (5 magasins, 70 utilisateurs…) : on garde
 * l'offre de la facture seulement si elle est encore proposée, sinon l'offre
 * actuelle de l'abonnement si elle l'est, sinon l'offre active.
 */
export async function planIdForPaidInvoice(
  tx: Prisma.TransactionClient,
  invoicePlanId: string,
  currentPlanId: string,
): Promise<string> {
  const invoicePlan = await tx.subscriptionPlan.findUnique({ where: { id: invoicePlanId }, select: { isActive: true } });
  if (invoicePlan?.isActive) return invoicePlanId;
  const current = await tx.subscriptionPlan.findUnique({ where: { id: currentPlanId }, select: { isActive: true } });
  if (current?.isActive) return currentPlanId;
  const active = await tx.subscriptionPlan.findFirst({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, select: { id: true } });
  return active?.id ?? invoicePlanId;
}
