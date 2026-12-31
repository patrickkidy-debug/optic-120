import { prisma } from './prisma.js';

/**
 * Modèles portant une colonne `tenantId` et donc soumis à l'isolation automatique.
 * Les modèles "enfants" (SaleItem, Transaction, RolePermission, UserBranch,
 * RefreshToken) sont isolés transitivement via leur parent et ne figurent pas ici.
 * `Tenant` et `Permission` sont volontairement globaux.
 */
export const TENANT_MODELS = new Set<string>([
  'Branch',
  'User',
  'Role',
  'Product',
  'StockItem',
  'StockMovement',
  'StockTransfer',
  'InventoryCount',
  'InventoryCountLine',
  'Customer',
  'ShopLead',
  'BankAccount',
  'CustomerComment',
  'CustomerDocument',
  'OpticalPrescription',
  'OpticalMeasurement',
  'FrameTrace',
  'TrackPackage',
  'TrackPackageItem',
  'TrackEvent',
  'TrackAttachment',
  'TrackAnomaly',
  'RxLens',
  'RxOrder',
  'RxStatement',
  'RxSettings',
  'TenantNotification',
  'PortalAccess',
  'Sale',
  'Payment',
  'CashRegister',
  'AuditLog',
  'Patient',
  'Consultation',
  'Appointment',
  'Surgery',
  'Employee',
  'Expense',
  'CashTransfer',
  'Supplier',
  'Insurer',
  'InsuranceContract',
  'InsuranceGuarantee',
  'InsuranceBeneficiary',
  'InsuranceClaim',
  'InsuranceRefund',
  'Anomaly',
  'AnomalyCorrectionEntry',
  'LensOrder',
  'Repair',
  'Subscription',
  'SubscriptionInvoice',
  'SubscriptionPayment',
  'SupportTicket',
  'DemoProgress',
  'DemoRequest',
  'PlatformNotification',
]);

/**
 * Construit un client Prisma étendu qui force `tenantId` sur chaque requête
 * visant un modèle tenant-scopé. C'est la barrière d'isolation : tout code
 * métier reçoit ce client (via request.db) et ne peut pas, par construction,
 * lire ou écrire les données d'un autre tenant.
 *
 * Convention côté appelant : sur les modèles scopés, utiliser `findFirst`,
 * `updateMany` et `deleteMany` (jamais `findUnique`/`update`/`delete` par id
 * seul), afin que le filtre `tenantId` injecté reste compatible avec les
 * contraintes de Prisma.
 */
export function forTenant(tenantId: string) {
  return prisma.$extends({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_MODELS.has(model)) {
            return query(args);
          }
          const a = (args ?? {}) as Record<string, unknown>;

          switch (operation) {
            case 'findFirst':
            case 'findFirstOrThrow':
            case 'findMany':
            case 'findUnique':
            case 'findUniqueOrThrow':
            case 'count':
            case 'aggregate':
            case 'groupBy':
            case 'updateMany':
            case 'deleteMany':
            case 'update':
            case 'delete': {
              a.where = { ...((a.where as object) ?? {}), tenantId };
              return query(a);
            }
            case 'create': {
              a.data = { ...((a.data as object) ?? {}), tenantId };
              return query(a);
            }
            case 'createMany': {
              const data = a.data;
              a.data = Array.isArray(data)
                ? data.map((d) => ({ ...(d as object), tenantId }))
                : { ...((data as object) ?? {}), tenantId };
              return query(a);
            }
            case 'upsert': {
              a.where = { ...((a.where as object) ?? {}), tenantId };
              a.create = { ...((a.create as object) ?? {}), tenantId };
              return query(a);
            }
            default:
              return query(a);
          }
        },
      },
    },
  });
}

export type TenantPrisma = ReturnType<typeof forTenant>;

/**
 * Modèles portant un tenantId VOLONTAIREMENT hors du filtrage automatique
 * (lus via le client global avec un tenantId explicite, ou de niveau
 * plateforme). Tout nouveau modèle à tenantId doit figurer dans l'une des deux
 * listes : le test prisma-tenant.test.ts échoue sinon.
 */
export const TENANT_MODELS_EXCLUDED = new Set<string>([
  'StoreSetupProgress',
  'DocumentCounter',
  'SubscriptionRefund',
  'ActivationSession',
  'DemoVideoProgress',
  'PartnerAttribution',
  'PartnerLead',
  'PartnerCommission',
  'SyncOperation',
  // Notifications : lues uniquement par push.service, toujours avec un userId
  // ou un tenantId explicite (client global).
  'PushSubscription',
]);
