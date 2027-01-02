import { z } from 'zod';

/* ============================================================
 * ENUMS — doivent rester synchronisés avec schema.prisma
 * ============================================================ */

export const ProductCategory = {
  MONTURE: 'MONTURE',
  VERRE: 'VERRE',
  LENTILLE: 'LENTILLE',
  ACCESSOIRE: 'ACCESSOIRE',
  /** Sprays, lingettes, solutions pour lentilles... */
  ENTRETIEN: 'ENTRETIEN',
  SERVICE: 'SERVICE',
  /** Divers, hors des familles ci-dessus. */
  AUTRE: 'AUTRE',
} as const;
export type ProductCategory = (typeof ProductCategory)[keyof typeof ProductCategory];

export const StockMovementType = {
  PURCHASE_IN: 'PURCHASE_IN',
  SALE_OUT: 'SALE_OUT',
  ADJUSTMENT: 'ADJUSTMENT',
  RETURN_IN: 'RETURN_IN',
  TRANSFER: 'TRANSFER',
} as const;
export type StockMovementType = (typeof StockMovementType)[keyof typeof StockMovementType];

export const InventoryCountStatus = {
  DRAFT: 'DRAFT',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type InventoryCountStatus = (typeof InventoryCountStatus)[keyof typeof InventoryCountStatus];

export const InventoryAdjustmentReason = {
  PHYSICAL_INVENTORY: 'PHYSICAL_INVENTORY',
  BREAKAGE: 'BREAKAGE',
  LOSS: 'LOSS',
  THEFT: 'THEFT',
  ENTRY_ERROR: 'ENTRY_ERROR',
  GIFT: 'GIFT',
  INVENTORY_ERROR: 'INVENTORY_ERROR',
  OTHER: 'OTHER',
} as const;
export type InventoryAdjustmentReason =
  (typeof InventoryAdjustmentReason)[keyof typeof InventoryAdjustmentReason];

/** Libellés FR affichés dans le sélecteur de motif de régularisation. */
export const INVENTORY_REASON_LABELS: Record<InventoryAdjustmentReason, string> = {
  PHYSICAL_INVENTORY: 'Inventaire physique',
  BREAKAGE: 'Casse',
  LOSS: 'Perte',
  THEFT: 'Vol',
  ENTRY_ERROR: 'Erreur de saisie',
  GIFT: 'Produit offert',
  INVENTORY_ERROR: "Erreur d'inventaire",
  OTHER: 'Autre',
};

export const SaleType = {
  QUOTE: 'QUOTE',
  SALE: 'SALE',
  RETURN: 'RETURN',
} as const;
export type SaleType = (typeof SaleType)[keyof typeof SaleType];

export const SaleStatus = {
  DRAFT: 'DRAFT',
  CONFIRMED: 'CONFIRMED',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  CANCELLED: 'CANCELLED',
} as const;
export type SaleStatus = (typeof SaleStatus)[keyof typeof SaleStatus];

export const PaymentMethod = {
  CASH: 'CASH',
  WAVE: 'WAVE',
  ORANGE_MONEY: 'ORANGE_MONEY',
  MTN_MOMO: 'MTN_MOMO',
  MOOV_MONEY: 'MOOV_MONEY',
  FREE_MONEY: 'FREE_MONEY',
  CARD: 'CARD',
  /** Chèque — principalement utilisé par les assurances (tiers payant). */
  CHEQUE: 'CHEQUE',
  // Marchés lusophones (encaissement manuel au comptoir, comme les autres).
  MPESA: 'MPESA', // Mozambique (Vodacom)
  EMOLA: 'EMOLA', // Mozambique (Movitel)
  MKESH: 'MKESH', // Mozambique (Tmcel)
  MULTICAIXA: 'MULTICAIXA', // Angola (Multicaixa Express)
  UNITEL_MONEY: 'UNITEL_MONEY', // Angola
  VINTI4: 'VINTI4', // Cap-Vert
  AIRTEL_MONEY: 'AIRTEL_MONEY', // Gabon (Airtel)
  // Facturation de l'editeur (console fondateur) : volontairement absents de
  // PAYMENT_METHODS_BY_COUNTRY, la caisse des opticiens ne les propose pas.
  BANK_TRANSFER: 'BANK_TRANSFER',
  OTHER: 'OTHER',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

/** Méthodes Mobile Money qui passent par un provider (CinetPay) plutôt qu'un encaissement manuel. */
export const MOBILE_MONEY_METHODS: PaymentMethod[] = [
  PaymentMethod.WAVE,
  PaymentMethod.ORANGE_MONEY,
  PaymentMethod.MTN_MOMO,
  PaymentMethod.MOOV_MONEY,
  PaymentMethod.FREE_MONEY,
];

/**
 * Moyens d'encaissement proposés en caisse selon le pays de l'établissement.
 * Évite qu'un caissier de Dakar voie « M-Pesa » ou qu'un caissier de Maputo
 * voie « Wave ». Espèces et carte sont proposées partout.
 */
export const PAYMENT_METHODS_BY_COUNTRY: Record<string, PaymentMethod[]> = {
  RW: [PaymentMethod.MTN_MOMO],
  MZ: [PaymentMethod.MPESA, PaymentMethod.EMOLA, PaymentMethod.MKESH],
  AO: [PaymentMethod.MULTICAIXA, PaymentMethod.UNITEL_MONEY],
  CV: [PaymentMethod.VINTI4],
  // Afrique centrale
  GA: [PaymentMethod.AIRTEL_MONEY, PaymentMethod.MOOV_MONEY],
  // Europe : pas de Mobile Money. Espèces, carte et chèque, déjà proposés partout.
  FR: [],
  BE: [],
  CH: [],
  LU: [],
  MC: [],
};

/** Moyens proposés par défaut (Afrique de l'Ouest francophone). */
export const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
  PaymentMethod.WAVE,
  PaymentMethod.ORANGE_MONEY,
  PaymentMethod.MTN_MOMO,
  PaymentMethod.MOOV_MONEY,
  PaymentMethod.FREE_MONEY,
];

/** Liste finale (hors espèces/carte) pour un pays donné. */
export function paymentMethodsForCountry(countryCode?: string | null): PaymentMethod[] {
  if (countryCode && PAYMENT_METHODS_BY_COUNTRY[countryCode]) {
    return PAYMENT_METHODS_BY_COUNTRY[countryCode];
  }
  return DEFAULT_PAYMENT_METHODS;
}

export const PaymentStatus = {
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const TenantStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  TRIAL: 'TRIAL',
} as const;
export type TenantStatus = (typeof TenantStatus)[keyof typeof TenantStatus];

export const CashRegisterStatus = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;
export type CashRegisterStatus = (typeof CashRegisterStatus)[keyof typeof CashRegisterStatus];

/* --- Clinique & gestion (Phase 2) --- */

export const Gender = { MALE: 'MALE', FEMALE: 'FEMALE', OTHER: 'OTHER' } as const;
export type Gender = (typeof Gender)[keyof typeof Gender];

export const Eye = { OD: 'OD', OG: 'OG', OU: 'OU' } as const;
export type Eye = (typeof Eye)[keyof typeof Eye];

export const AppointmentStatus = {
  SCHEDULED: 'SCHEDULED',
  CONFIRMED: 'CONFIRMED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type AppointmentStatus = (typeof AppointmentStatus)[keyof typeof AppointmentStatus];

export const SurgeryStatus = {
  PLANNED: 'PLANNED',
  DONE: 'DONE',
  CANCELLED: 'CANCELLED',
} as const;
export type SurgeryStatus = (typeof SurgeryStatus)[keyof typeof SurgeryStatus];

export const EmployeeStatus = {
  ACTIVE: 'ACTIVE',
  ON_LEAVE: 'ON_LEAVE',
  TERMINATED: 'TERMINATED',
} as const;
export type EmployeeStatus = (typeof EmployeeStatus)[keyof typeof EmployeeStatus];

export const ExpenseCategory = {
  RENT: 'RENT',
  SALARIES: 'SALARIES',
  ELECTRICITY: 'ELECTRICITY',
  WATER: 'WATER',
  INTERNET: 'INTERNET',
  MARKETING: 'MARKETING',
  TRANSPORT: 'TRANSPORT',
  SUPPLIES: 'SUPPLIES',
  MAINTENANCE: 'MAINTENANCE',
  TAXES: 'TAXES',
  OTHER: 'OTHER',
} as const;
export type ExpenseCategory = (typeof ExpenseCategory)[keyof typeof ExpenseCategory];

export const SupplierType = { LOCAL: 'LOCAL', INTERNATIONAL: 'INTERNATIONAL' } as const;
export type SupplierType = (typeof SupplierType)[keyof typeof SupplierType];

export const InsurerType = {
  HEALTH_INSURANCE: 'HEALTH_INSURANCE',
  MUTUAL: 'MUTUAL',
  PRIVATE: 'PRIVATE',
  THIRD_PARTY: 'THIRD_PARTY',
} as const;
export type InsurerType = (typeof InsurerType)[keyof typeof InsurerType];

/* --- Abonnements SaaS --- */

export const SubscriptionStatus = {
  TRIALING: 'TRIALING',
  ACTIVE: 'ACTIVE',
  PAST_DUE: 'PAST_DUE',
  SUSPENDED: 'SUSPENDED',
  CANCELLED: 'CANCELLED',
} as const;
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

export const SubInvoiceStatus = {
  PENDING: 'PENDING',
  /** Un acompte a ete encaisse, le solde reste du. */
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  FAILED: 'FAILED',
  /** Annulee sans suppression : une facture emise garde son historique. */
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
  VOID: 'VOID',
} as const;
export type SubInvoiceStatus = (typeof SubInvoiceStatus)[keyof typeof SubInvoiceStatus];

/** Catalogue des offres — source de vérité pour le seed et l'affichage. Pas d'essai gratuit : toutes les offres sont payantes dès l'inscription. */
export interface PlanDef {
  code: 'STARTER' | 'STANDARD' | 'GROWTH';
  name: string;
  description: string;
  priceMonthly: number;
  /** Conservé pour compat schéma (toujours 0 : plus d'essai). */
  trialDays: number;
  maxUsers: number | null; // null = illimité
  maxBranches: number | null;
  maxPatients: number | null;
  maxSales: number | null;
  features: string[];
  sortOrder: number;
}

/**
 * Offre unique (depuis le 2026-11-27) : 10 000 FCFA/mois, tout inclus,
 * magasins et utilisateurs illimités. Elle remplace Starter, Standard et
 * Growth et garde le code interne STARTER, déjà référencé par l'inscription,
 * les règles de commission partenaires et les sessions d'activation (voir la
 * migration 20261127100000_offre_unique_10000). Les codes STANDARD et GROWTH
 * restent dans le type pour lire l'historique, mais ne sont plus proposés.
 */
export const PLAN_CATALOG: PlanDef[] = [
  {
    code: 'STARTER',
    name: 'OculoSaaS',
    description: 'Toutes les fonctionnalités, magasins et utilisateurs illimités.',
    priceMonthly: 10000,
    trialDays: 0,
    maxUsers: null,
    maxBranches: null,
    maxPatients: null,
    maxSales: null,
    features: [
      'Magasins illimités',
      'Utilisateurs illimités',
      'Caisse, ventes et devis',
      'Stock et inventaire',
      'Clients, patients et ordonnances',
      'Assurances',
      'Commandes de verres et OculoLab',
      'Dépenses, rapports et statistiques',
      'Rôles et permissions',
      'Support WhatsApp',
    ],
    sortOrder: 1,
  },
];

/** Offre présélectionnée par défaut après la création d'un compte. */
export const DEFAULT_PLAN_CODE = 'STARTER';

/**
 * Tarif mensuel par devise. `priceMonthly` d'un PlanDef reste la référence en
 * XOF ; cette table donne le prix affiché et facturé dans les autres devises.
 *
 * ⚠️ Montants INDICATIFS, alignés en ordre de grandeur sur le tarif XOF. Le
 * kwanza et le metical fluctuent : à revoir avant toute campagne commerciale.
 * Une devise absente de cette table retombe sur le tarif XOF.
 */
export const PLAN_PRICES: Record<string, Partial<Record<SupportedCurrency, number>>> = {
  // EUR : conversion EXACTE du tarif XOF (parité fixe 1 € = 655,957 FCFA),
  // l'abonnement étant débité en FCFA. CHF : indicatif, le franc suisse flotte.
  STARTER: { XOF: 10000, XAF: 10000, CVE: 1650, AOA: 16500, MZN: 1050, EUR: 15.24, CHF: 14.3, RWF: 21000 },
  // Anciennes offres (plus proposées) : gardées pour afficher l'historique.
  STANDARD: { XOF: 12000, XAF: 12000, CVE: 2000, AOA: 20000, MZN: 1250, EUR: 18.29, CHF: 17.2, RWF: 25000 },
  GROWTH: { XOF: 30000, XAF: 30000, CVE: 5100, AOA: 50000, MZN: 3100, EUR: 45.73, CHF: 43, RWF: 65000 },
};

/** Parité fixe de l'euro en franc CFA (UEMOA et CEMAC). */
export const XOF_PER_EUR = 655.957;

/** Prix mensuel d'une offre dans la devise de l'établissement. */
export function planPrice(planCode: string, currency: string): number {
  const row = PLAN_PRICES[planCode];
  const fallback = PLAN_CATALOG.find((p) => p.code === planCode)?.priceMonthly ?? 0;
  if (!row) return fallback;
  return row[currency as SupportedCurrency] ?? fallback;
}

/** Cycle de facturation choisi par le client : mensuel, 3 mois ou 6 mois payés en une fois. */
export const BillingCycle = {
  MONTHLY: 'MONTHLY',
  QUARTERLY: 'QUARTERLY',
  SEMIANNUAL: 'SEMIANNUAL',
} as const;
export type BillingCycle = (typeof BillingCycle)[keyof typeof BillingCycle];

/** Nombre de mois couverts par chaque cycle de facturation. */
export const BILLING_CYCLE_MONTHS: Record<BillingCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUAL: 6,
};

/** Remise accordée à chaque cycle de paiement groupé (payé en une seule fois). */
export const BILLING_CYCLE_DISCOUNT: Record<BillingCycle, number> = {
  MONTHLY: 0,
  QUARTERLY: 0.05,
  SEMIANNUAL: 0.1,
};

/** @deprecated utiliser BILLING_CYCLE_DISCOUNT.SEMIANNUAL — conservé pour compatibilité. */
export const SEMIANNUAL_DISCOUNT = BILLING_CYCLE_DISCOUNT.SEMIANNUAL;

/**
 * Montant total facturé pour un cycle donné : mensuel = tarif normal ;
 * 3 ou 6 mois = N × le tarif mensuel, moins la remise du cycle (paiement anticipé).
 */
export function planPriceForCycle(planCode: string, currency: string, cycle: BillingCycle): number {
  const monthly = planPrice(planCode, currency);
  const months = BILLING_CYCLE_MONTHS[cycle];
  const total = monthly * months * (1 - BILLING_CYCLE_DISCOUNT[cycle]);
  // Arrondi à l'unité de la devise : FCFA sans centimes, euro au centime.
  const decimals = CURRENCY_FORMAT[currency as SupportedCurrency]?.decimals ?? 0;
  const factor = 10 ** decimals;
  return Math.round(total * factor) / factor;
}

/* ============================================================
 * RÔLES SYSTÈME (12) — seedés comme templates globaux (tenantId = null)
 * ============================================================ */

export interface SystemRoleDef {
  code: string;
  label: string;
  /** Accès à toutes les succursales du tenant sans restriction UserBranch. */
  allBranches: boolean;
  /** Rôle réservé à l'éditeur de la plateforme (cross-tenant). */
  platform?: boolean;
}

export const SYSTEM_ROLES: SystemRoleDef[] = [
  { code: 'super_admin', label: 'Super administrateur', allBranches: true, platform: true },
  { code: 'admin', label: 'Administrateur', allBranches: true },
  { code: 'gestionnaire', label: 'Gestionnaire', allBranches: true },
  { code: 'opticien', label: 'Opticien', allBranches: false },
  { code: 'ophtalmologue', label: 'Ophtalmologue', allBranches: false },
  { code: 'orthoptiste', label: 'Orthoptiste', allBranches: false },
  { code: 'secretaire', label: 'Secrétaire', allBranches: false },
  { code: 'receptionniste', label: 'Réceptionniste', allBranches: false },
  { code: 'caissier', label: 'Caissier', allBranches: false },
  { code: 'responsable_stocks', label: 'Responsable des stocks', allBranches: true },
  { code: 'comptable', label: 'Comptable', allBranches: true },
  { code: 'commercial', label: 'Commercial', allBranches: false },
];

/* ============================================================
 * CATALOGUE DE PERMISSIONS (module.action)
 * ============================================================ */

export interface PermissionDef {
  module: string;
  action: string;
  label: string;
}

export const PERMISSIONS: PermissionDef[] = [
  { module: 'dashboard', action: 'view', label: 'Voir le tableau de bord' },

  { module: 'optique.products', action: 'view', label: 'Voir les produits' },
  { module: 'optique.products', action: 'create', label: 'Créer des produits' },
  { module: 'optique.products', action: 'update', label: 'Modifier des produits' },
  { module: 'optique.products', action: 'delete', label: 'Supprimer des produits' },

  { module: 'optique.stock', action: 'view', label: 'Voir le stock' },
  { module: 'optique.stock', action: 'adjust', label: 'Ajuster le stock' },
  { module: 'optique.stock', action: 'transfer', label: 'Transférer du stock' },

  { module: 'optique.inventory', action: 'view', label: 'Voir les inventaires' },
  { module: 'optique.inventory', action: 'create', label: 'Créer un inventaire' },
  { module: 'optique.inventory', action: 'count', label: 'Compter les articles' },
  { module: 'optique.inventory', action: 'validate', label: 'Valider un inventaire' },
  { module: 'optique.inventory', action: 'regularize', label: 'Régulariser le stock (inventaire)' },
  { module: 'optique.inventory', action: 'history', label: "Consulter l'historique des inventaires" },

  { module: 'optique.sales', action: 'view', label: 'Voir les ventes' },
  { module: 'optique.sales', action: 'create', label: 'Créer des ventes' },
  { module: 'optique.sales', action: 'update', label: 'Modifier des ventes' },
  { module: 'optique.sales', action: 'cancel', label: 'Annuler des ventes' },
  { module: 'optique.sales', action: 'refund', label: 'Rembourser des ventes' },

  { module: 'optique.quotes', action: 'view', label: 'Voir les devis' },
  { module: 'optique.quotes', action: 'create', label: 'Créer des devis' },
  { module: 'optique.quotes', action: 'convert', label: 'Convertir un devis en vente' },

  { module: 'optique.cashregister', action: 'view', label: 'Voir les caisses' },
  { module: 'optique.cashregister', action: 'open', label: 'Ouvrir une caisse' },
  { module: 'optique.cashregister', action: 'close', label: 'Fermer une caisse' },

  { module: 'optique.customers', action: 'view', label: 'Voir les clients' },
  { module: 'optique.customers', action: 'create', label: 'Créer des clients' },
  { module: 'optique.customers', action: 'update', label: 'Modifier des clients' },

  { module: 'optique.prescriptions', action: 'view', label: 'Voir les ordonnances' },
  { module: 'optique.prescriptions', action: 'create', label: 'Créer des ordonnances' },

  { module: 'rbac.roles', action: 'view', label: 'Voir les rôles' },
  { module: 'rbac.roles', action: 'create', label: 'Créer des rôles' },
  { module: 'rbac.roles', action: 'update', label: 'Modifier des rôles' },
  { module: 'rbac.roles', action: 'delete', label: 'Supprimer des rôles' },

  { module: 'rbac.users', action: 'view', label: 'Voir les utilisateurs' },
  { module: 'rbac.users', action: 'create', label: 'Créer des utilisateurs' },
  { module: 'rbac.users', action: 'update', label: 'Modifier des utilisateurs' },
  { module: 'rbac.users', action: 'deactivate', label: 'Désactiver des utilisateurs' },

  { module: 'settings.branches', action: 'view', label: 'Voir les magasins' },
  { module: 'settings.branches', action: 'create', label: 'Créer des magasins' },
  { module: 'settings.branches', action: 'update', label: 'Modifier des magasins' },

  { module: 'settings.payments', action: 'view', label: 'Voir la configuration des paiements' },
  { module: 'settings.payments', action: 'update', label: 'Modifier la configuration des paiements' },

  { module: 'audit.logs', action: 'view', label: "Voir le journal d'activité" },

  // --- Clinique ---
  { module: 'clinic.patients', action: 'view', label: 'Voir les patients' },
  { module: 'clinic.patients', action: 'create', label: 'Créer des patients' },
  { module: 'clinic.patients', action: 'update', label: 'Modifier des patients' },
  { module: 'clinic.patients', action: 'delete', label: 'Supprimer des patients' },

  { module: 'clinic.consultations', action: 'view', label: 'Voir les consultations' },
  { module: 'clinic.consultations', action: 'create', label: 'Créer des consultations' },

  { module: 'clinic.appointments', action: 'view', label: 'Voir les rendez-vous' },
  { module: 'clinic.appointments', action: 'create', label: 'Créer des rendez-vous' },
  { module: 'clinic.appointments', action: 'update', label: 'Modifier des rendez-vous' },

  { module: 'clinic.surgeries', action: 'view', label: 'Voir les chirurgies' },
  { module: 'clinic.surgeries', action: 'create', label: 'Planifier des chirurgies' },
  { module: 'clinic.surgeries', action: 'update', label: 'Modifier des chirurgies' },

  // --- Gestion ---
  { module: 'hr.employees', action: 'view', label: 'Voir le personnel' },
  { module: 'hr.employees', action: 'create', label: 'Ajouter du personnel' },
  { module: 'hr.employees', action: 'update', label: 'Modifier le personnel' },

  { module: 'finance.expenses', action: 'view', label: 'Voir les dépenses' },
  { module: 'finance.expenses', action: 'create', label: 'Créer des dépenses' },
  { module: 'finance.expenses', action: 'update', label: 'Modifier des dépenses' },
  { module: 'finance.expenses', action: 'delete', label: 'Supprimer des dépenses' },
  { module: 'finance.reports', action: 'view', label: 'Voir les rapports financiers' },

  { module: 'suppliers', action: 'view', label: 'Voir les fournisseurs' },
  { module: 'suppliers', action: 'create', label: 'Créer des fournisseurs' },
  { module: 'suppliers', action: 'update', label: 'Modifier des fournisseurs' },

  // OculoTrack : suivi des commandes et colis fournisseurs.
  { module: 'oculotrack', action: 'view', label: 'Voir le suivi OculoTrack' },
  { module: 'oculotrack', action: 'manage', label: 'Gérer les commandes et colis OculoTrack' },
  { module: 'oculotrack', action: 'portal', label: 'Gérer les accès au portail fournisseur / transporteur' },

  // OculoRX : commande de verres auprès des fournisseurs.
  { module: 'oculorx', action: 'view', label: 'Voir OculoRX (tableau de bord, commandes, catalogues)' },
  { module: 'oculorx', action: 'order', label: 'Passer des commandes de verres OculoRX' },
  { module: 'oculorx', action: 'manage', label: 'Gérer fournisseurs, catalogues et relevés OculoRX' },
  { module: 'oculorx', action: 'margins', label: "Voir les prix d'achat et les marges OculoRX" },

  { module: 'insurance', action: 'view', label: 'Voir les assurances' },
  { module: 'insurance', action: 'create', label: 'Créer des assurances' },
  { module: 'insurance', action: 'update', label: 'Modifier des assurances' },

  // Corrections sensibles rattachées au module Anomalies (aucune permission
  // de domaine dédiée n'existait avant pour ces deux modules).
  { module: 'optique.cashregister', action: 'correct', label: 'Corriger une session de caisse' },
  { module: 'optique.payments', action: 'correct', label: 'Corriger un paiement' },
  { module: 'optique.lensOrders', action: 'correct', label: 'Corriger une commande de verres' },
  { module: 'optique.repairs', action: 'correct', label: 'Corriger une réparation (SAV)' },

  { module: 'anomalies', action: 'view', label: 'Voir les anomalies' },
  { module: 'anomalies', action: 'declare', label: 'Déclarer une anomalie' },
  { module: 'anomalies', action: 'modify', label: 'Modifier une anomalie déclarée' },
  { module: 'anomalies', action: 'approve', label: 'Approuver une correction' },
  { module: 'anomalies', action: 'reject', label: 'Rejeter une correction' },
  { module: 'anomalies', action: 'apply', label: 'Appliquer une correction' },
  { module: 'anomalies', action: 'cancel', label: 'Annuler une anomalie' },
  { module: 'anomalies', action: 'journal', label: "Voir le journal d'activité des anomalies" },

  { module: 'billing', action: 'view', label: "Voir l'abonnement et les factures" },
  { module: 'billing', action: 'manage', label: "Gérer l'abonnement (souscrire/payer)" },
  { module: 'platform', action: 'manage', label: 'Administrer la plateforme SaaS (opérateur)' },
];

/** Clé canonique d'une permission : "module.action". */
export function permKey(p: PermissionDef): string {
  return `${p.module}.${p.action}`;
}

export const ALL_PERMISSION_KEYS: string[] = PERMISSIONS.map(permKey);

/* ============================================================
 * MATRICE PAR DÉFAUT : code rôle -> permissions
 * ============================================================ */

const ALL = ALL_PERMISSION_KEYS;

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ALL,
  admin: ALL,

  gestionnaire: [
    'dashboard.view',
    'oculotrack.view', 'oculotrack.manage', 'oculotrack.portal',
    'oculorx.view', 'oculorx.order', 'oculorx.manage', 'oculorx.margins',
    'optique.products.view', 'optique.products.create', 'optique.products.update',
    'optique.stock.view', 'optique.stock.adjust', 'optique.stock.transfer',
    'optique.inventory.view', 'optique.inventory.create', 'optique.inventory.count', 'optique.inventory.validate', 'optique.inventory.regularize', 'optique.inventory.history',
    'optique.sales.view', 'optique.sales.create', 'optique.sales.update', 'optique.sales.cancel', 'optique.sales.refund',
    'optique.quotes.view', 'optique.quotes.create', 'optique.quotes.convert',
    'optique.cashregister.view', 'optique.cashregister.open', 'optique.cashregister.close',
    'optique.customers.view', 'optique.customers.create', 'optique.customers.update',
    'rbac.users.view',
    'settings.branches.view', 'settings.branches.create', 'settings.branches.update',
    'audit.logs.view',
    'optique.prescriptions.view',
    'clinic.patients.view', 'clinic.appointments.view',
    'hr.employees.view', 'hr.employees.create', 'hr.employees.update',
    'finance.expenses.view', 'finance.expenses.create', 'finance.expenses.update', 'finance.expenses.delete', 'finance.reports.view',
    'suppliers.view', 'suppliers.create', 'suppliers.update',
    'insurance.view', 'insurance.create', 'insurance.update',
    'billing.view',
    'anomalies.view', 'anomalies.declare', 'anomalies.modify', 'anomalies.approve', 'anomalies.reject', 'anomalies.apply', 'anomalies.cancel', 'anomalies.journal',
    'optique.cashregister.correct', 'optique.payments.correct', 'optique.lensOrders.correct', 'optique.repairs.correct',
  ],

  opticien: [
    'dashboard.view',
    'oculotrack.view', 'oculotrack.manage',
    'oculorx.view', 'oculorx.order',
    'optique.products.view',
    'optique.stock.view', 'optique.stock.adjust',
    'optique.inventory.view', 'optique.inventory.create', 'optique.inventory.count', 'optique.inventory.validate', 'optique.inventory.regularize', 'optique.inventory.history',
    'optique.sales.view', 'optique.sales.create', 'optique.sales.update', 'optique.sales.cancel', 'optique.sales.refund',
    'optique.quotes.view', 'optique.quotes.create', 'optique.quotes.convert',
    'optique.cashregister.view', 'optique.cashregister.open', 'optique.cashregister.close',
    'finance.expenses.view', 'finance.expenses.create',
    'optique.customers.view', 'optique.customers.create', 'optique.customers.update',
    'optique.prescriptions.view', 'optique.prescriptions.create',
    'anomalies.view', 'anomalies.declare', 'anomalies.modify', 'anomalies.approve', 'anomalies.reject', 'anomalies.apply', 'anomalies.cancel', 'anomalies.journal',
    'optique.lensOrders.correct', 'optique.repairs.correct',
  ],

  ophtalmologue: [
    'dashboard.view', 'optique.customers.view',
    'optique.prescriptions.view', 'optique.prescriptions.create',
    'clinic.patients.view', 'clinic.patients.create', 'clinic.patients.update',
    'clinic.consultations.view', 'clinic.consultations.create',
    'clinic.appointments.view', 'clinic.appointments.create', 'clinic.appointments.update',
    'clinic.surgeries.view', 'clinic.surgeries.create', 'clinic.surgeries.update',
  ],
  orthoptiste: [
    'dashboard.view', 'optique.customers.view',
    'clinic.patients.view',
    'clinic.consultations.view', 'clinic.consultations.create',
    'clinic.appointments.view',
  ],

  secretaire: [
    'dashboard.view',
    'optique.customers.view', 'optique.customers.create', 'optique.customers.update',
    'optique.prescriptions.view',
    'optique.quotes.view',
    'clinic.patients.view', 'clinic.patients.create', 'clinic.patients.update',
    'clinic.appointments.view', 'clinic.appointments.create', 'clinic.appointments.update',
  ],

  receptionniste: [
    'dashboard.view',
    'optique.customers.view', 'optique.customers.create',
    'optique.sales.view',
    'clinic.patients.view', 'clinic.patients.create',
    'clinic.appointments.view', 'clinic.appointments.create', 'clinic.appointments.update',
  ],

  caissier: [
    'dashboard.view',
    'optique.products.view',
    'optique.inventory.view', 'optique.inventory.count',
    'optique.sales.view', 'optique.sales.create', 'optique.sales.cancel', 'optique.sales.refund',
    'optique.cashregister.view', 'optique.cashregister.open', 'optique.cashregister.close',
    'finance.expenses.view', 'finance.expenses.create',
    'optique.customers.view',
    'anomalies.view', 'anomalies.declare',
  ],

  responsable_stocks: [
    'dashboard.view',
    'oculotrack.view', 'oculotrack.manage',
    'optique.products.view', 'optique.products.create', 'optique.products.update', 'optique.products.delete',
    'optique.stock.view', 'optique.stock.adjust', 'optique.stock.transfer',
    'optique.inventory.view', 'optique.inventory.create', 'optique.inventory.count', 'optique.inventory.validate', 'optique.inventory.regularize', 'optique.inventory.history',
    'suppliers.view', 'suppliers.create', 'suppliers.update',
    'anomalies.view', 'anomalies.declare', 'anomalies.modify', 'anomalies.approve', 'anomalies.reject', 'anomalies.apply', 'anomalies.cancel', 'anomalies.journal',
  ],

  comptable: [
    'dashboard.view',
    'optique.sales.view',
    'optique.inventory.view', 'optique.inventory.history',
    'settings.payments.view',
    'audit.logs.view',
    'finance.expenses.view', 'finance.expenses.create', 'finance.expenses.update', 'finance.expenses.delete', 'finance.reports.view',
    'suppliers.view',
    'insurance.view',
    'anomalies.view', 'anomalies.declare', 'anomalies.approve', 'anomalies.reject', 'anomalies.apply', 'anomalies.journal',
    'optique.payments.correct', 'optique.cashregister.correct',
  ],

  commercial: [
    'dashboard.view',
    'oculotrack.view',
    'optique.products.view',
    'optique.customers.view', 'optique.customers.create', 'optique.customers.update',
    'optique.prescriptions.view', 'optique.prescriptions.create',
    'optique.quotes.view', 'optique.quotes.create',
    'optique.sales.view', 'optique.sales.create', 'optique.sales.cancel', 'optique.sales.refund',
    'suppliers.view',
    'insurance.view',
    'anomalies.view', 'anomalies.declare',
  ],
};

/* ============================================================
 * CONSTANTES MÉTIER
 * ============================================================ */

export const DEFAULT_CURRENCY = 'XOF';
export const SUPPORTED_CURRENCIES = ['XOF', 'XAF', 'CVE', 'AOA', 'MZN', 'EUR', 'CHF', 'RWF'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

/**
 * Symbole affiché et nombre de décimales par devise. Le franc CFA se note
 * « FCFA » (pas « XOF ») et s'écrit sans centimes ; l'escudo, le kwanza et le
 * metical utilisent bien 2 décimales.
 */
export const CURRENCY_FORMAT: Record<
  SupportedCurrency,
  { symbol: string; decimals: number; label: string }
> = {
  XOF: { symbol: 'FCFA', decimals: 0, label: 'Franc CFA (UEMOA)' },
  XAF: { symbol: 'FCFA', decimals: 0, label: 'Franc CFA (CEMAC)' },
  CVE: { symbol: '$', decimals: 0, label: 'Escudo cap-verdien' },
  AOA: { symbol: 'Kz', decimals: 0, label: 'Kwanza angolais' },
  MZN: { symbol: 'MT', decimals: 0, label: 'Metical mozambicain' },
  RWF: { symbol: 'RWF', decimals: 0, label: 'Franc rwandais' },
  EUR: { symbol: '€', decimals: 2, label: 'Euro' },
  CHF: { symbol: 'CHF', decimals: 2, label: 'Franc suisse' },
};

export const VAT_RATE = 0.18; // TVA 18 % (UEMOA)

/**
 * Taux de TVA par défaut selon le pays. L'établissement peut le modifier dans
 * ses réglages ; ces valeurs ne sont qu'un point de départ à l'inscription.
 */
export const DEFAULT_VAT_BY_COUNTRY: Record<string, number> = {
  CV: 15, // Cap-Vert
  AO: 14, // Angola
  MZ: 16, // Mozambique
  RW: 18, // Rwanda
  GA: 18, // Gabon
  FR: 20, // France
  BE: 21, // Belgique
  CH: 8.1, // Suisse
  LU: 17, // Luxembourg
  MC: 20, // Monaco (TVA française)
};
export const SUPPORTED_LOCALES = ['fr', 'en', 'pt'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

/* ============================================================
 * SCHÉMAS ZOD (DTO partagés front/back)
 * ============================================================ */

const passwordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
  .max(128);

/**
 * Pays desservis, avec indicatif, devise et langue par défaut. Source unique du
 * sélecteur d'indicatif à l'inscription, de la validation du numéro WhatsApp,
 * ET de la devise attribuée à l'établissement (déduite de son indicatif, le
 * formulaire ne demandant pas le pays séparément).
 *
 * Couvre la CEDEAO + Mauritanie, le Gabon (CEMAC), l'Europe francophone, plus les marchés
 * lusophones hors Afrique de l'Ouest (Angola, Mozambique) ouverts en test, et le Rwanda en Afrique de l'Est.
 */
export const SUPPORTED_COUNTRIES = [
  { code: 'BJ', name: 'Bénin', dial: '+229', flag: '🇧🇯', currency: 'XOF', locale: 'fr' },
  { code: 'BF', name: 'Burkina Faso', dial: '+226', flag: '🇧🇫', currency: 'XOF', locale: 'fr' },
  { code: 'CV', name: 'Cap-Vert', dial: '+238', flag: '🇨🇻', currency: 'CVE', locale: 'pt' },
  { code: 'CI', name: "Côte d'Ivoire", dial: '+225', flag: '🇨🇮', currency: 'XOF', locale: 'fr' },
  { code: 'GM', name: 'Gambie', dial: '+220', flag: '🇬🇲', currency: 'XOF', locale: 'en' },
  { code: 'GH', name: 'Ghana', dial: '+233', flag: '🇬🇭', currency: 'XOF', locale: 'en' },
  { code: 'GN', name: 'Guinée', dial: '+224', flag: '🇬🇳', currency: 'XOF', locale: 'fr' },
  { code: 'GW', name: 'Guinée-Bissau', dial: '+245', flag: '🇬🇼', currency: 'XOF', locale: 'pt' },
  { code: 'LR', name: 'Libéria', dial: '+231', flag: '🇱🇷', currency: 'XOF', locale: 'en' },
  { code: 'ML', name: 'Mali', dial: '+223', flag: '🇲🇱', currency: 'XOF', locale: 'fr' },
  { code: 'MR', name: 'Mauritanie', dial: '+222', flag: '🇲🇷', currency: 'XOF', locale: 'fr' },
  { code: 'NE', name: 'Niger', dial: '+227', flag: '🇳🇪', currency: 'XOF', locale: 'fr' },
  { code: 'NG', name: 'Nigéria', dial: '+234', flag: '🇳🇬', currency: 'XOF', locale: 'en' },
  { code: 'SN', name: 'Sénégal', dial: '+221', flag: '🇸🇳', currency: 'XOF', locale: 'fr' },
  { code: 'SL', name: 'Sierra Leone', dial: '+232', flag: '🇸🇱', currency: 'XOF', locale: 'en' },
  { code: 'TG', name: 'Togo', dial: '+228', flag: '🇹🇬', currency: 'XOF', locale: 'fr' },
  // Afrique centrale (CEMAC) : franc CFA d'Afrique centrale, à parité avec le XOF.
  { code: 'GA', name: 'Gabon', dial: '+241', flag: '🇬🇦', currency: 'XAF', locale: 'fr' },
  // Afrique de l'Est / Grands Lacs
  { code: 'RW', name: 'Rwanda', dial: '+250', flag: '🇷🇼', currency: 'RWF', locale: 'fr' },
  // Marchés lusophones ouverts en test (hors CEDEAO).
  { code: 'AO', name: 'Angola', dial: '+244', flag: '🇦🇴', currency: 'AOA', locale: 'pt' },
  { code: 'MZ', name: 'Mozambique', dial: '+258', flag: '🇲🇿', currency: 'MZN', locale: 'pt' },
  // Europe francophone. L'abonnement y est réglé par carte bancaire via
  // Moneroo, débité en francs CFA (Moneroo n'encaisse pas l'euro par carte).
  { code: 'FR', name: 'France', dial: '+33', flag: '🇫🇷', currency: 'EUR', locale: 'fr' },
  { code: 'BE', name: 'Belgique', dial: '+32', flag: '🇧🇪', currency: 'EUR', locale: 'fr' },
  { code: 'CH', name: 'Suisse', dial: '+41', flag: '🇨🇭', currency: 'CHF', locale: 'fr' },
  { code: 'LU', name: 'Luxembourg', dial: '+352', flag: '🇱🇺', currency: 'EUR', locale: 'fr' },
  { code: 'MC', name: 'Monaco', dial: '+377', flag: '🇲🇨', currency: 'EUR', locale: 'fr' },
] as const;

export type SupportedCountry = (typeof SUPPORTED_COUNTRIES)[number];

/** Indicatifs acceptés (dérivés de SUPPORTED_COUNTRIES). */
export const SUPPORTED_DIAL_CODES = SUPPORTED_COUNTRIES.map((c) => c.dial);

/**
 * Retrouve le pays à partir d'un numéro international. Les indicatifs les plus
 * longs sont testés d'abord : sans cela « +22 » masquerait « +225 ».
 */
export function countryFromPhone(phone: string): SupportedCountry | undefined {
  const cleaned = phone.replace(/[\s().-]/g, '');
  return [...SUPPORTED_COUNTRIES]
    .sort((a, b) => b.dial.length - a.dial.length)
    .find((c) => cleaned.startsWith(c.dial));
}

/**
 * Numéro WhatsApp du responsable (obligatoire à l'inscription). Doit porter
 * l'indicatif international d'un pays desservi (voir SUPPORTED_COUNTRIES),
 * suivi de 5 à 12 chiffres. Espaces / tirets / points / parenthèses tolérés.
 */
export const whatsappSchema = z
  .string()
  .trim()
  .min(8, 'Numéro WhatsApp requis')
  .max(24, 'Numéro WhatsApp trop long')
  .refine(
    (v) => {
      const cleaned = v.replace(/[\s().-]/g, '');
      if (!/^\+\d{8,15}$/.test(cleaned)) return false;
      const dial = SUPPORTED_DIAL_CODES.find((d) => cleaned.startsWith(d));
      if (!dial) return false;
      // Rejette les numéros de remplissage : après l'indicatif, un même
      // chiffre répété (+225 0000000, +221 1111111…) n'est pas un vrai numéro.
      const rest = cleaned.slice(dial.length);
      return rest.length >= 5 && !/^(\d)\1+$/.test(rest);
    },
    "Numéro invalide — indicatif d'un pays desservi requis (ex : +221 77 123 45 67)",
  );

export const signupSchema = z.object({
  tenantName: z.string().min(2).max(120),
  branchName: z.string().min(2).max(120).default('Magasin principal'),
  adminFirstName: z.string().min(1).max(80),
  adminLastName: z.string().min(1).max(80),
  adminEmail: z.string().email(),
  // Numéro WhatsApp obligatoire : permet au fondateur de contacter le client.
  whatsapp: whatsappSchema,
  adminUsername: z.string().min(3).max(40).optional(),
  adminPassword: passwordSchema,
  // Offre choisie (présélectionnée à Starter si absente) — aucun essai
  // gratuit : l'accès au dashboard reste bloqué jusqu'au paiement.
  plan: z.enum(['STARTER', 'STANDARD', 'GROWTH']).default(DEFAULT_PLAN_CODE),
  // Code de parrainage OculoPartners (?ref=CODE), transmis par le frontend
  // depuis le cookie/localStorage posé à la visite. Facultatif, jamais
  // affiché : une attribution invalide/expirée est simplement ignorée.
  referralCode: z.string().max(40).optional(),
  // Identifiant anonyme de visiteur (même valeur que celle envoyée à /partners/track
  // au clic) : permet de retrouver l'attribution posée avant l'inscription.
  visitorId: z.string().max(100).optional(),
});
export type SignupInput = z.infer<typeof signupSchema>;

/**
 * Inscription "Découvrir OculoSaaS" : même formulaire que l'inscription
 * classique, mais sans offre à choisir (abonnement démo actif d'office) et
 * sans obligation de nommer l'établissement (repli sur "Optique Vision Plus").
 */
export const signupDemoSchema = signupSchema.omit({ plan: true, tenantName: true }).extend({
  tenantName: z.string().min(2).max(120).optional(),
});
export type SignupDemoInput = z.infer<typeof signupDemoSchema>;

/** Étapes du funnel démo suivies via l'AuditLog (recordAudit), pas de table dédiée. */
export const DEMO_EVENTS = [
  'demo_started',
  'demo_step_completed',
  'demo_abandoned',
  'demo_completed',
  'pricing_viewed',
  'plan_selected',
  'checkout_started',
  'subscription_created',
  'custom_demo_requested',
] as const;
export type DemoEventName = (typeof DEMO_EVENTS)[number];

export const demoEventSchema = z.object({
  event: z.enum(DEMO_EVENTS),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type DemoEventInput = z.infer<typeof demoEventSchema>;

export const demoProgressUpdateSchema = z.object({
  currentStepId: z.string().max(80).nullable().optional(),
  completedAt: z.string().datetime().nullable().optional(),
  skipped: z.boolean().optional(),
});
export type DemoProgressUpdateInput = z.infer<typeof demoProgressUpdateSchema>;

/* ============================================================
 * CONFIGURATION DE LA BOUTIQUE (assistant d'installation)
 * ============================================================ */

/** Ordre fixe des étapes réelles (hors écran de vérification finale). */
export const STORE_SETUP_STEPS = [
  'store_information',
  'team',
  'products',
  'inventory',
  'cash_and_sales',
  'lens_pricing',
  'insurance',
  'customers',
  'documents',
] as const;
export type StoreSetupStepKey = (typeof STORE_SETUP_STEPS)[number];

export const storeSetupStepOverrideSchema = z.object({
  status: z.enum(['completed', 'skipped', 'reset']),
});
export type StoreSetupStepOverrideInput = z.infer<typeof storeSetupStepOverrideSchema>;

/* --- Connexion avec Google --- */

export const googleLoginSchema = z.object({
  idToken: z.string().min(20),
});
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;

export const googleSignupSchema = z.object({
  idToken: z.string().min(20),
  tenantName: z.string().min(2).max(120),
  branchName: z.string().min(2).max(120).default('Magasin principal'),
  // Numéro WhatsApp obligatoire, comme pour l'inscription par mot de passe.
  whatsapp: whatsappSchema,
  plan: z.enum(['STARTER', 'STANDARD', 'GROWTH']).default(DEFAULT_PLAN_CODE),
  // OculoPartners — voir signupSchema.referralCode/visitorId.
  referralCode: z.string().max(40).optional(),
  visitorId: z.string().max(100).optional(),
});
export type GoogleSignupInput = z.infer<typeof googleSignupSchema>;

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email ou nom d'utilisateur requis"),
  password: z.string().min(1, 'Mot de passe requis'),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Un même email peut gérer plusieurs établissements : choix à la connexion. */
export interface EstablishmentChoice {
  tenantId: string;
  tenantName: string;
}

/** 2ᵉ étape de connexion quand l'email correspond à plusieurs établissements. */
export const loginSelectSchema = z.object({
  selectionToken: z.string().min(10),
  tenantId: z.string().min(1),
});
export type LoginSelectInput = z.infer<typeof loginSelectSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Changement de mot de passe par un utilisateur connecté. La session active
 * suffit (pas d'ancien mot de passe demandé) : permet à un utilisateur arrivé
 * avec un mot de passe temporaire de définir directement le sien. Les autres
 * sessions sont révoquées côté serveur après le changement.
 */
export const changePasswordSchema = z.object({
  /** Réauthentification : un jeton d'accès volé ne suffit pas à changer le mot de passe. */
  currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
  newPassword: passwordSchema,
  /** Code 2FA, exigé si la double authentification est active. */
  code: z.string().trim().regex(/^[0-9]{6}$/, 'Code à 6 chiffres').optional().or(z.literal('')),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const verifyPasswordSchema = z.object({
  password: z.string().min(1),
});
export type VerifyPasswordInput = z.infer<typeof verifyPasswordSchema>;

/* --- 2FA (TOTP) --- */
const totpCode = z.string().trim().regex(/^[0-9]{6}$/, 'Code à 6 chiffres');

export const twoFactorEnableSchema = z.object({ code: totpCode, password: z.string().min(1, 'Mot de passe requis') });
export type TwoFactorEnableInput = z.infer<typeof twoFactorEnableSchema>;

export const twoFactorDisableSchema = z.object({
  password: z.string().min(1),
  code: totpCode,
});
export type TwoFactorDisableInput = z.infer<typeof twoFactorDisableSchema>;

export const twoFactorLoginSchema = z.object({
  challenge: z.string().min(10),
  code: totpCode,
});
export type TwoFactorLoginInput = z.infer<typeof twoFactorLoginSchema>;

/* --- Support --- */
export const supportTicketSchema = z.object({
  subject: z.string().trim().min(2).max(160),
  message: z.string().trim().min(5).max(4000),
});
export type SupportTicketInput = z.infer<typeof supportTicketSchema>;

export const productCategoryEnum = z.enum([
  ProductCategory.MONTURE,
  ProductCategory.VERRE,
  ProductCategory.LENTILLE,
  ProductCategory.ACCESSOIRE,
  ProductCategory.ENTRETIEN,
  ProductCategory.SERVICE,
  ProductCategory.AUTRE,
]);

/** Réattribution en masse : déplace tous les produits d'une catégorie vers une
 * autre (ex. corriger un import où la catégorie n'a pas été détectée). */
export const productsRecategorizeSchema = z.object({
  from: productCategoryEnum,
  to: productCategoryEnum,
});
export type ProductsRecategorizeInput = z.infer<typeof productsRecategorizeSchema>;

/** Modification en masse d'une catégorie : même nom et/ou même prix de vente pour tous. */
export const productsBulkEditSchema = z
  .object({
    category: productCategoryEnum,
    /** Magasin affiché : seuls les produits visibles dans ce magasin sont modifiés. */
    branchId: z.string().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    sellPrice: z.number().nonnegative().max(100_000_000).optional(),
  })
  .refine((v) => v.name !== undefined || v.sellPrice !== undefined, { message: 'Indiquez un nom ou un prix.' });
export type ProductsBulkEditInput = z.infer<typeof productsBulkEditSchema>;

/** Regroupe toute une catégorie d'un magasin en quelques fiches (nom, prix, quantité). */
export const productsMergeCategorySchema = z
  .object({
    category: productCategoryEnum,
    branchId: z.string().min(1).max(64),
    items: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          sellPrice: z.number().nonnegative().max(100_000_000),
          quantity: z.number().int().min(0).max(1_000_000),
        }),
      )
      .min(1)
      .max(5),
  })
  .refine((v) => new Set(v.items.map((i) => i.name.toLowerCase())).size === v.items.length, {
    message: 'Deux lignes portent le même nom.',
  });
export type ProductsMergeCategoryInput = z.infer<typeof productsMergeCategorySchema>;

/* ============================================================
 * CATALOGUE OPTIQUE — référentiels montures & verres
 * Ces listes alimentent les formulaires et les filtres du catalogue.
 * Les attributs correspondants vivent dans `Product.attributes` (JSON) :
 * aucune migration n'est nécessaire pour en ajouter un.
 * ============================================================ */

/** Nombre maximum de photos secondaires par produit (poids de la base). */
export const MAX_PRODUCT_PHOTOS = 5;

/** Familles affichées dans le catalogue, dans l'ordre des onglets. */
export const CATALOG_FAMILIES = [
  { key: ProductCategory.MONTURE, label: 'Montures' },
  { key: ProductCategory.VERRE, label: 'Verres' },
  { key: ProductCategory.LENTILLE, label: 'Lentilles' },
  { key: ProductCategory.ACCESSOIRE, label: 'Accessoires' },
  { key: ProductCategory.ENTRETIEN, label: "Produits d'entretien" },
  { key: ProductCategory.AUTRE, label: 'Autres' },
] as const;

/* ------------------------------ MONTURES ------------------------------ */

export const FRAME_GENDERS = ['Homme', 'Femme', 'Mixte', 'Enfant', 'Junior'] as const;

export const FRAME_SHAPES = [
  'Rectangulaire',
  'Carrée',
  'Ronde',
  'Ovale',
  'Papillon',
  'Aviateur',
  'Pantos',
  'Cat-eye',
  'Sans monture',
] as const;

export const FRAME_MATERIALS = [
  'Acétate',
  'Métal',
  'Titane',
  'Acier inoxydable',
  'TR90',
  'Bois',
  'Mixte',
] as const;

/** Couleurs courantes, avec leur rendu pour la pastille du filtre. */
export const FRAME_COLORS = [
  { name: 'Noir', hex: '#111827' },
  { name: 'Écaille', hex: '#8b5e34' },
  { name: 'Marron', hex: '#6b4423' },
  { name: 'Or', hex: '#d4af37' },
  { name: 'Argent', hex: '#c0c5ce' },
  { name: 'Bleu', hex: '#2563eb' },
  { name: 'Rouge', hex: '#dc2626' },
  { name: 'Rose', hex: '#ec4899' },
  { name: 'Vert', hex: '#16a34a' },
  { name: 'Transparent', hex: '#e5e7eb' },
  { name: 'Blanc', hex: '#f8fafc' },
] as const;

export const FRAME_TYPES = ['Cerclée', 'Percée', 'Nylor'] as const;

/** Attributs propres à une monture (stockés dans `attributes`). */
export const frameAttributesSchema = z.object({
  model: z.string().max(80).optional().or(z.literal('')),
  frameType: z.string().max(30).optional().or(z.literal('')),
  gender: z.string().max(20).optional().or(z.literal('')),
  shape: z.string().max(30).optional().or(z.literal('')),
  color: z.string().max(30).optional().or(z.literal('')),
  material: z.string().max(30).optional().or(z.literal('')),
  /** Taille façon optique : 52-18-140 (calibre-pont-branches). */
  size: z.string().max(20).optional().or(z.literal('')),
  ean: z.string().max(40).optional().or(z.literal('')),
  location: z.string().max(60).optional().or(z.literal('')),
  supplier: z.string().max(80).optional().or(z.literal('')),
});
export type FrameAttributes = z.infer<typeof frameAttributesSchema>;

/* ------------------------------- VERRES ------------------------------- */

/**
 * Familles de verres. `visual` pilote l'illustration de la carte : le verre
 * se reconnaît d'un coup d'œil sans lire la fiche.
 */
export const LENS_FAMILIES = [
  { key: 'UNIFOCAL', label: 'Unifocal', visual: 'single' },
  { key: 'PROGRESSIF', label: 'Progressif', visual: 'progressive' },
  { key: 'BIFOCAL', label: 'Bifocal', visual: 'bifocal' },
  { key: 'MI_DISTANCE', label: 'Mi-distance', visual: 'mid' },
  { key: 'PHOTOCHROMIQUE', label: 'Photochromique', visual: 'photochromic' },
  { key: 'SOLAIRE', label: 'Solaire', visual: 'sun' },
  { key: 'ANTI_FATIGUE', label: 'Anti-fatigue', visual: 'single' },
  { key: 'ORDINATEUR', label: 'Ordinateur', visual: 'computer' },
  { key: 'PERSONNALISE', label: 'Personnalisé', visual: 'single' },
] as const;
export type LensFamilyKey = (typeof LENS_FAMILIES)[number]['key'];
export type LensVisual = (typeof LENS_FAMILIES)[number]['visual'];

export const LENS_MATERIALS = [
  'Organique (CR-39)',
  'Polycarbonate',
  'Trivex',
  'Minéral',
  'Haut indice',
] as const;

export const LENS_TINTS = [
  'Incolore',
  'Gris',
  'Brun',
  'Vert',
  'Dégradé gris',
  'Dégradé brun',
  'Polarisé',
  'Miroir',
] as const;

export const LENS_DESIGNS = ['Sphérique', 'Asphérique', 'Bi-asphérique', 'Double face'] as const;

export const LENS_USAGES = [
  'Vision de loin',
  'Vision de près',
  'Vision intermédiaire',
  'Toutes distances',
  'Écrans',
  'Conduite',
  'Sport',
  'Soleil',
] as const;

/** Attributs propres à un verre (stockés dans `attributes`). */
export const lensAttributesSchema = z.object({
  /** Famille : clé de LENS_FAMILIES. */
  family: z.string().max(30).optional().or(z.literal('')),
  range: z.string().max(80).optional().or(z.literal('')),
  index: z.string().max(10).optional().or(z.literal('')),
  material: z.string().max(40).optional().or(z.literal('')),
  treatments: z.array(z.string().max(40)).optional(),
  tint: z.string().max(30).optional().or(z.literal('')),
  design: z.string().max(30).optional().or(z.literal('')),
  usage: z.string().max(40).optional().or(z.literal('')),
  /** Verre haut de gamme : mis en avant dans le catalogue. */
  premium: z.boolean().optional(),
});
export type LensAttributes = z.infer<typeof lensAttributesSchema>;

/** Illustration à utiliser pour un verre, d'après sa famille. */
export function lensVisualFor(family: string | null | undefined): LensVisual {
  return LENS_FAMILIES.find((f) => f.key === family)?.visual ?? 'single';
}

/**
 * Étiquettes d'un verre pour la carte et la comparaison : famille, indice,
 * traitements, teinte, gamme premium. Libellés courts, prêts à afficher.
 */
export function lensTags(attrs: LensAttributes | null | undefined): string[] {
  if (!attrs) return [];
  const family = LENS_FAMILIES.find((f) => f.key === attrs.family)?.label;
  return [
    family,
    attrs.index ? `Indice ${attrs.index}` : null,
    ...(attrs.treatments ?? []),
    attrs.tint && attrs.tint !== 'Incolore' ? attrs.tint : null,
    attrs.premium ? 'Premium' : null,
  ].filter((t): t is string => Boolean(t));
}

/* --------------------- PRODUITS GÉNÉRIQUES (5 familles) --------------------- */

/**
 * Attributs communs aux familles sans formulaire dédié : LENTILLE, ACCESSOIRE,
 * ENTRETIEN, SERVICE, AUTRE. Même logique que FrameAttributes/LensAttributes :
 * stockés dans `Product.attributes`, aucune migration nécessaire.
 */
export const genericProductAttributesSchema = z.object({
  ean: z.string().max(40).optional().or(z.literal('')),
  location: z.string().max(60).optional().or(z.literal('')),
  supplier: z.string().max(80).optional().or(z.literal('')),
});
export type GenericProductAttributes = z.infer<typeof genericProductAttributesSchema>;

export const productCreateSchema = z.object({
  // Référence facultative : générée côté serveur si absente (verres, accessoires…).
  sku: z.string().max(60).optional(),
  category: productCategoryEnum,
  brand: z.string().max(80).optional(),
  name: z.string().min(1).max(160),
  attributes: z.record(z.any()).optional(),
  /** Photo principale (data URL) : donnee centrale du catalogue visuel. */
  photoUrl: z.string().optional().or(z.literal('')),
  /** Photos secondaires (data URLs), plafonnees pour preserver la base. */
  photos: z.array(z.string()).max(MAX_PRODUCT_PHOTOS).optional(),
  buyPrice: z.number().nonnegative(),
  sellPrice: z.number().nonnegative(),
  /** false = monture de présentation : vendue sans contrôle ni sortie de stock. */
  trackStock: z.boolean().optional(),
  createdAt: z.string().optional(),
});
export type ProductCreateInput = z.infer<typeof productCreateSchema>;

export const productUpdateSchema = productCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

export const stockAdjustSchema = z.object({
  delta: z.number().int(),
  reason: z.string().max(200).optional(),
  type: z
    .enum([
      StockMovementType.PURCHASE_IN,
      StockMovementType.ADJUSTMENT,
      StockMovementType.RETURN_IN,
      StockMovementType.TRANSFER,
    ])
    .default(StockMovementType.ADJUSTMENT),
  minAlert: z.number().int().nonnegative().optional(),
});
export type StockAdjustInput = z.infer<typeof stockAdjustSchema>;

export const customerCreateSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  // Fiche complète : sert aux relances et aux conseils liés à l'âge.
  dateOfBirth: z.string().optional().or(z.literal('')),
  gender: z.enum([Gender.MALE, Gender.FEMALE, Gender.OTHER]).optional().or(z.literal('')),
  address: z.string().max(200).optional().or(z.literal('')),
  profession: z.string().max(120).optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
  // Fiche enrichie (bêta)
  civility: z.enum(['M', 'MME', 'MLLE', 'ENFANT']).optional().or(z.literal('')),
  mobilePhone: z.string().max(40).optional().or(z.literal('')),
  familyNumber: z.string().max(40).optional().or(z.literal('')),
  messagingOptOut: z.boolean().optional(),
  deceased: z.boolean().optional(),
});
export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;

/** Âge en années à partir d'une date de naissance (null si absente/invalide). */
export function ageFromBirthDate(dob: string | Date | null | undefined): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

/** Ordonnance optique (prescription de verres : sphère/cylindre/axe/addition). */
const opt = z.string().max(20).optional().or(z.literal(''));
export const prescriptionCreateSchema = z.object({
  date: z.string().optional().or(z.literal('')),
  prescriberName: z.string().max(120).optional().or(z.literal('')),
  odSphere: opt,
  odCylinder: opt,
  odAxis: opt,
  odAddition: opt,
  ogSphere: opt,
  ogCylinder: opt,
  ogAxis: opt,
  ogAddition: opt,
  pupillaryDistance: z.string().max(40).optional().or(z.literal('')),
  lensType: z.string().max(60).optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
  // Mesures avancées de montage
  odHeight: opt,
  ogHeight: opt,
  odNearPd: opt,
  ogNearPd: opt,
  vertex: opt,
  pantoTilt: opt,
  // Ordonnance détaillée : type de vision, prismes, écarts de loin, acuité.
  visionType: opt,
  odPrism1: opt,
  odPrism1Base: opt,
  odPrism2: opt,
  odPrism2Base: opt,
  ogPrism1: opt,
  ogPrism1Base: opt,
  ogPrism2: opt,
  ogPrism2Base: opt,
  odFarPd: opt,
  ogFarPd: opt,
  odAcuity: opt,
  ogAcuity: opt,
  /** ORDONNANCE (ophtalmologiste) ou BILAN (test de vue fait par l'opticien). */
  kind: z.enum(['ORDONNANCE', 'BILAN']).optional(),
  /** Acuité sans correction (bilan de vue). */
  odAcuitySc: opt,
  ogAcuitySc: opt,
  /** Fin de validité ; vide = calculée depuis les réglages de l'établissement. */
  expiresAt: z.string().optional().or(z.literal('')),
  /** Photo / scan d'ordonnance papier (data URL). */
  photoUrl: z.string().optional().or(z.literal('')),
});
export type PrescriptionCreateInput = z.infer<typeof prescriptionCreateSchema>;

/* ------------------------ Réglages métier optique ------------------------ */

/**
 * Paramètres du cabinet : durée de validité d'une ordonnance, seuils de
 * relance, garantie accordée par défaut et valeur d'un point de fidélité.
 * Remplacent les valeurs codées en dur.
 */
export const opticalSettingsSchema = z.object({
  /** Validité d'une ordonnance, en mois. */
  prescriptionValidityMonths: z.number().int().min(1).max(120).default(18),
  /** Relance « nouvelle ordonnance » passé ce délai, en mois. */
  prescriptionReminderMonths: z.number().int().min(1).max(120).default(18),
  /** Relance « pas d'achat depuis », en mois. */
  purchaseReminderMonths: z.number().int().min(1).max(120).default(12),
  /** Garantie proposée par défaut sur une vente, en mois (0 = aucune). */
  defaultWarrantyMonths: z.number().int().min(0).max(120).default(12),
  /** Valeur d'un point de fidélité, en unité monétaire. */
  loyaltyPointValue: z.number().min(0).max(10000).default(25),
  /** Objectif de chiffre d'affaires mensuel affiché sur le tableau de bord (0 = masqué). */
  monthlyRevenueTarget: z.number().min(0).max(10_000_000_000).default(0),
  /**
   * Objectifs de chiffre d'affaires mois par mois (clé « AAAA-MM »). Prioritaires
   * sur monthlyRevenueTarget, qui reste l'objectif par défaut des autres mois.
   */
  monthlyTargets: z
    .record(z.string().regex(/^\d{4}-\d{2}$/), z.number().min(0).max(10_000_000_000))
    .default({}),
  /**
   * Convention de cylindre des ordonnances : telles que saisies, ou transposées
   * automatiquement en cylindre positif / négatif (enregistrement et documents).
   */
  cylinderConvention: z.enum(['AS_ENTERED', 'PLUS', 'MINUS']).default('AS_ENTERED'),
  /** Verres : une ligne OD et une ligne OG sur devis et factures au lieu d'une quantité 2. */
  splitLensEyes: z.boolean().default(false),
  /**
   * Taxes ajoutées à la TVA, détaillées sur les devis et factures
   * (ex. CSS 1 % au Gabon). Calculées sur la même base hors taxe que la TVA.
   */
  extraTaxes: z.array(z.object({ label: z.string().trim().min(1).max(24), rate: z.number().min(0).max(50) })).max(3).default([]),
});
export type OpticalSettings = z.infer<typeof opticalSettingsSchema>;
export type ExtraTax = OpticalSettings['extraTaxes'][number];

export const DEFAULT_OPTICAL_SETTINGS: OpticalSettings = {
  prescriptionValidityMonths: 18,
  prescriptionReminderMonths: 18,
  purchaseReminderMonths: 12,
  defaultWarrantyMonths: 12,
  loyaltyPointValue: 25,
  monthlyRevenueTarget: 0,
  monthlyTargets: {},
  cylinderConvention: 'AS_ENTERED',
  splitLensEyes: false,
  extraTaxes: [],
};

/** Taxes ajoutées à la TVA par défaut selon le pays (modifiables dans les réglages). */
export const DEFAULT_EXTRA_TAXES_BY_COUNTRY: Record<string, ExtraTax[]> = {
  GA: [{ label: 'CSS', rate: 1 }], // Gabon : Contribution Spéciale de Solidarité
};

/** Détail d'une taxe appliquée à une vente (figé sur la vente). */
export interface TaxLine {
  code: 'VAT' | 'EXTRA';
  label: string;
  rate: number;
  amount: number;
}

/**
 * Taxes d'une vente : TVA puis taxes supplémentaires, toutes calculées sur la
 * même base hors taxe (après remise), arrondies à l'unité.
 */
/**
 * Familles exonérées de TVA : les verres correcteurs, exonérés dans de
 * nombreux pays. Montures, lentilles, accessoires et services restent taxés.
 */
export const VAT_EXEMPT_CATEGORIES: readonly string[] = ['VERRE'];

/**
 * Base de la TVA : montant des lignes taxables, après leur part de la remise
 * (répartie au prorata). Une ligne sans famille connue est taxée.
 */
export function vatBaseOf(lines: readonly { category?: string | null; lineTotal: number }[], discount: number): number {
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  if (subtotal <= 0) return 0;
  const taxable = lines.reduce((s, l) => s + (VAT_EXEMPT_CATEGORIES.includes(l.category ?? '') ? 0 : l.lineTotal), 0);
  return Math.round((Math.max(0, subtotal - discount) * taxable) / subtotal);
}

export function computeTaxes(
  base: number,
  vatPercent: number,
  extraTaxes: readonly ExtraTax[] = [],
  /** Base de la TVA seule (articles exonérés retirés) ; défaut : `base`. */
  vatBase: number = base,
): { lines: TaxLine[]; total: number } {
  const b = Math.max(0, base);
  const vb = Math.max(0, Math.min(b, vatBase));
  const lines: TaxLine[] = [{ code: 'VAT', label: 'TVA', rate: vatPercent, amount: Math.round((vb * vatPercent) / 100) }];
  for (const t of extraTaxes) {
    if (t.rate > 0) lines.push({ code: 'EXTRA', label: t.label, rate: t.rate, amount: Math.round((b * t.rate) / 100) });
  }
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
}

/* ------------------------- Transposition d'ordonnance ------------------------- */

const rxNum = (v: string | number | null | undefined): number | null => {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.').replace(/^plan$/i, '0');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const fmtDpt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '').replace('−', '-') + Math.abs(n).toFixed(2);

/**
 * Transpose une correction (sphère / cylindre / axe) vers la convention
 * demandée : sphère + cylindre, cylindre de signe opposé, axe ± 90°.
 * Ne touche à rien si le cylindre est nul, absent ou déjà dans la bonne
 * convention, ou si une valeur n'est pas numérique.
 */
export function transposeRx(
  sph: string | null | undefined,
  cyl: string | null | undefined,
  axis: string | null | undefined,
  to: 'PLUS' | 'MINUS',
): { sphere: string | null | undefined; cylinder: string | null | undefined; axis: string | null | undefined; changed: boolean } {
  const c = rxNum(cyl);
  const s = rxNum(sph) ?? (sph == null || String(sph).trim() === '' ? 0 : null);
  const a = rxNum(axis);
  if (c == null || c === 0 || s == null || (to === 'PLUS' ? c > 0 : c < 0)) return { sphere: sph, cylinder: cyl, axis, changed: false };
  const na = a == null ? null : a <= 90 ? a + 90 : a - 90;
  return {
    sphere: fmtDpt(s + c),
    cylinder: fmtDpt(-c),
    axis: na == null ? axis : String(Math.round(na)),
    changed: true,
  };
}

/** Applique la convention de l'établissement aux deux yeux d'une ordonnance. */
export function applyCylinderConvention<
  T extends { odSphere?: string | null; odCylinder?: string | null; odAxis?: string | null; ogSphere?: string | null; ogCylinder?: string | null; ogAxis?: string | null },
>(rx: T, convention: OpticalSettings['cylinderConvention'] | undefined): T {
  if (!convention || convention === 'AS_ENTERED') return rx;
  const od = transposeRx(rx.odSphere, rx.odCylinder, rx.odAxis, convention);
  const og = transposeRx(rx.ogSphere, rx.ogCylinder, rx.ogAxis, convention);
  return {
    ...rx,
    odSphere: od.sphere, odCylinder: od.cylinder, odAxis: od.axis,
    ogSphere: og.sphere, ogCylinder: og.cylinder, ogAxis: og.axis,
  };
}

/** Garanties proposées en caisse (en mois). */
export const WARRANTY_PRESETS = [0, 3, 6, 12, 24] as const;

/* --------------------------- Opérations de stock --------------------------- */

const stockLineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
});

/** Réception d'une commande fournisseur : entrée de stock tracée + coût. */
export const stockReceiveSchema = z.object({
  branchId: z.string().uuid(),
  supplierId: z.string().uuid().optional(),
  reference: z.string().max(80).optional().or(z.literal('')),
  items: z
    .array(stockLineSchema.extend({ unitCost: z.number().nonnegative().optional() }))
    .min(1, 'Au moins un article'),
});
export type StockReceiveInput = z.infer<typeof stockReceiveSchema>;

/** Transfert de stock entre deux magasins. */
export const stockTransferSchema = z
  .object({
    fromBranchId: z.string().uuid(),
    toBranchId: z.string().uuid(),
    reason: z.string().max(200).optional().or(z.literal('')),
    items: z.array(stockLineSchema).min(1, 'Au moins un article'),
  })
  .refine((v) => v.fromBranchId !== v.toBranchId, {
    message: 'Les magasins source et destination doivent être différents',
    path: ['toBranchId'],
  });
export type StockTransferInput = z.infer<typeof stockTransferSchema>;

/** Inventaire physique : quantités comptées, régularisées en une fois. */
export const stockCountSchema = z.object({
  branchId: z.string().uuid(),
  note: z.string().max(200).optional().or(z.literal('')),
  items: z
    .array(z.object({ productId: z.string().uuid(), countedQuantity: z.number().int().min(0) }))
    .min(1, 'Au moins un article'),
});
export type StockCountInput = z.infer<typeof stockCountSchema>;

/* --- Inventaire physique (sessions) --- */

export const createInventoryCountSchema = z.object({
  branchId: z.string().uuid(),
  scopeCategory: z.nativeEnum(ProductCategory).optional(),
  scopeBrand: z.string().optional(),
  scopeLocation: z.string().optional(),
  note: z.string().max(200).optional().or(z.literal('')),
});
export type CreateInventoryCountInput = z.infer<typeof createInventoryCountSchema>;

export const updateInventoryCountLineSchema = z.object({
  countedQty: z.number().int().min(0),
});
export type UpdateInventoryCountLineInput = z.infer<typeof updateInventoryCountLineSchema>;

export const scanInventoryCountSchema = z.object({
  code: z.string().min(1).max(80),
});
export type ScanInventoryCountInput = z.infer<typeof scanInventoryCountSchema>;

export const regularizeInventoryCountSchema = z.object({
  // Vide = "terminer sans rien régulariser" (l'utilisateur peut délibérément
  // laisser des écarts constatés sans ajuster le stock).
  lines: z.array(
    z.object({
      lineId: z.string().uuid(),
      reason: z.enum([
        'PHYSICAL_INVENTORY',
        'BREAKAGE',
        'LOSS',
        'THEFT',
        'ENTRY_ERROR',
        'GIFT',
        'INVENTORY_ERROR',
        'OTHER',
      ]),
      note: z.string().max(200).optional().or(z.literal('')),
    }),
  ),
});
export type RegularizeInventoryCountInput = z.infer<typeof regularizeInventoryCountSchema>;

/* --- Prise de mesures (centrage) --- */

/** Carte bancaire / d'identité (format ID-1, norme ISO/IEC 7810) : référence de calibrage. */
export const ID1_CARD_WIDTH_MM = 85.6;
export const MEASUREMENT_METHODS = ['PHOTO_AUTO', 'PHOTO_CARD', 'PHOTO_FRAME', 'PHOTO_REFERENCE', 'MANUAL'] as const;
export type MeasurementMethod = (typeof MEASUREMENT_METHODS)[number];
/** Référence de taille d'une mesure par photo. */
/** AUTO : échelle déduite du diamètre de l'iris (sans accessoire), ±2 mm environ sur l'EP. */
export const MEASUREMENT_CALIBRATIONS = ['AUTO', 'CARD', 'FRAME', 'REFERENCE'] as const;
export type MeasurementCalibration = (typeof MEASUREMENT_CALIBRATIONS)[number];

const mmValue = (max: number) => z.number().min(0).max(max).nullable().optional();

/** Mesures de centrage (mm, degrés). Toutes facultatives : on enregistre ce qui a été mesuré. */
export const measurementCreateSchema = z.object({
  customerId: z.string().uuid().optional().or(z.literal('')),
  method: z.enum(MEASUREMENT_METHODS).default('MANUAL'),
  pdTotal: mmValue(90),
  odMonoPd: mmValue(45),
  ogMonoPd: mmValue(45),
  odHeight: mmValue(50),
  ogHeight: mmValue(50),
  nearPd: mmValue(90),
  lensWidth: mmValue(80),
  lensHeight: mmValue(70),
  bridge: mmValue(40),
  vertex: mmValue(30),
  pantoTilt: z.number().min(-10).max(30).nullable().optional(),
  wrapAngle: z.number().min(0).max(40).nullable().optional(),
  frameLabel: z.string().max(160).optional().or(z.literal('')),
  frameProductId: z.string().uuid().optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
  frameWidth: mmValue(200),
  ed: mmValue(100),
  confidence: z.number().int().min(0).max(100).nullable().optional(),
  calibration: z.enum(MEASUREMENT_CALIBRATIONS).nullable().optional(),
  /** Photo d'analyse en data URL JPEG (réduite côté client, ~1280 px). */
  photoUrl: z
    .string()
    .max(4_000_000)
    .refine((v) => v.startsWith('data:image/'), 'Photo invalide')
    .nullable()
    .optional(),
  /** Repères et contexte de la mesure (structure libre, versionnée côté client). */
  markers: z.record(z.unknown()).nullable().optional(),
  autoValues: z.record(z.number().nullable()).nullable().optional(),
});
export type MeasurementCreateInput = z.infer<typeof measurementCreateSchema>;
export const measurementUpdateSchema = measurementCreateSchema.partial().omit({ customerId: true });
export type MeasurementUpdateInput = z.infer<typeof measurementUpdateSchema>;

/* --- Commandes de verres (laboratoire) & SAV / réparations --- */

/**
 * Colonnes du Kanban des commandes de verres, dans l'ordre d'affichage.
 * CANCELLED existe côté données (une commande annulée doit rester traçable)
 * mais n'est volontairement PAS une colonne du tableau : elle se déclenche
 * depuis une carte et les commandes annulées sont retirées du plateau.
 */
export const LENS_ORDER_BOARD_STATUSES = [
  'TO_ORDER',
  'ORDERED',
  'LAB_CONFIRMED',
  'IN_PRODUCTION',
  'SHIPPED',
  'RECEIVED',
  'CONTROL',
  'MOUNTING',
  'READY',
  'DELIVERED',
] as const;
/** Toutes les valeurs possibles en base, colonnes du plateau + annulée. */
export const LENS_ORDER_STATUSES = [...LENS_ORDER_BOARD_STATUSES, 'CANCELLED'] as const;
export type LensOrderStatus = (typeof LENS_ORDER_STATUSES)[number];

export const LENS_ORDER_STATUS_LABELS: Record<LensOrderStatus, string> = {
  TO_ORDER: 'À commander',
  ORDERED: 'Commandé',
  LAB_CONFIRMED: 'Confirmé laboratoire',
  IN_PRODUCTION: 'En fabrication',
  SHIPPED: 'Expédié',
  RECEIVED: 'Reçu',
  CONTROL: 'Contrôle',
  MOUNTING: 'Montage',
  READY: 'Prêt',
  DELIVERED: 'Livré',
  CANCELLED: 'Annulé',
};

export const REPAIR_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED'] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export const LENS_ORDER_CATEGORIES = ['VERRES', 'LENTILLES', 'ACCESSOIRE', 'MONTURE', 'AUTRE'] as const;
export type LensOrderCategory = (typeof LENS_ORDER_CATEGORIES)[number];
export const REPAIR_CATEGORIES = ['MONTURE', 'VERRE', 'VIS', 'PLAQUETTES', 'NETTOYAGE', 'AUTRE'] as const;
export type RepairCategory = (typeof REPAIR_CATEGORIES)[number];

/** Sphère/cylindre/axe/addition/prisme d'un œil, pour la config structurée d'une commande de verres. */
const lensOrderEyeRxSchema = z.object({
  sphere: z.number().optional(),
  cylinder: z.number().optional(),
  axis: z.number().min(0).max(180).optional(),
  addition: z.number().optional(),
  prism: z.number().optional(),
  prismBase: z.string().max(10).optional(),
});

/**
 * Configuration structurée d'une commande de verres (catégorie VERRES) :
 * type, matériau, indice, traitements, prescription OD/OG, détail du prix.
 * Stockée telle quelle dans `LensOrder.lensConfig` (Json?) — les valeurs de
 * traitement/indice sont dupliquées en dur (comme `lensProductSchema`
 * ci-dessus) plutôt que référencées depuis LENS_TREATMENTS/LENS_INDICES,
 * définies plus bas dans ce fichier.
 */
export const lensOrderConfigSchema = z.object({
  lensType: z.string().min(1).max(40),
  material: z.string().max(60).optional(),
  index: z.enum(['1.5', '1.53', '1.59', '1.6', '1.67', '1.74']).optional(),
  treatments: z.array(z.enum(['ar', 'blue', 'photo', 'hard'])).default([]),
  prescription: z
    .object({
      sameForBoth: z.boolean().default(false),
      od: lensOrderEyeRxSchema,
      og: lensOrderEyeRxSchema,
    })
    .optional(),
  priceBreakdown: z.object({ base: z.number(), treatments: z.number(), total: z.number() }).optional(),
});
export type LensOrderConfig = z.infer<typeof lensOrderConfigSchema>;
export type LensOrderEyeRx = z.infer<typeof lensOrderEyeRxSchema>;

export const lensOrderCreateSchema = z.object({
  customerId: z.string().uuid().optional().or(z.literal('')),
  category: z.enum(LENS_ORDER_CATEGORIES).optional(),
  supplierName: z.string().max(120).optional().or(z.literal('')),
  description: z.string().trim().min(2).max(400),
  /** Détail par œil (catégorie VERRES) : affiché tel quel sur la carte Kanban. */
  odLens: z.string().max(200).optional().or(z.literal('')),
  ogLens: z.string().max(200).optional().or(z.literal('')),
  /** Monture associée (facultative) : sert de vignette Kanban. */
  frameProductId: z.string().uuid().optional().or(z.literal('')),
  expectedAt: z.string().optional().or(z.literal('')),
  cost: z.coerce.number().min(0).optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
  /** Configuration structurée verres (catégorie VERRES) — voir lensOrderConfigSchema. */
  lensConfig: lensOrderConfigSchema.optional(),
  /** Ordonnance du dossier client liée à la commande. */
  prescriptionId: z.string().uuid().optional().or(z.literal('')),
});
export type LensOrderCreateInput = z.infer<typeof lensOrderCreateSchema>;
export const lensOrderStatusSchema = z.object({ status: z.enum(LENS_ORDER_STATUSES) });

export const repairCreateSchema = z.object({
  customerId: z.string().uuid().optional().or(z.literal('')),
  category: z.enum(REPAIR_CATEGORIES).optional(),
  description: z.string().trim().min(2).max(400),
  cost: z.coerce.number().min(0).optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type RepairCreateInput = z.infer<typeof repairCreateSchema>;
export const repairStatusSchema = z.object({ status: z.enum(REPAIR_STATUSES) });

/* ---------------------------- Magasins & succursales ---------------------------- */

export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (HH:MM)');
/** Horaires d'ouverture : un créneau par jour, ou null (fermé). */
export const openingHoursSchema = z
  .record(z.enum(WEEK_DAYS), z.object({ open: hhmm, close: hhmm }).nullable())
  .refine((h) => Object.values(h).every((d) => !d || d.open < d.close), "L'heure de fermeture doit suivre l'ouverture");
export type OpeningHours = z.infer<typeof openingHoursSchema>;

const optText = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));
/**
 * Création d'un magasin : seul le nom est obligatoire, le reste se complète
 * ensuite depuis la fiche (coordonnées, responsable, horaires…).
 */
export const branchCreateSchema = z.object({
  name: z.string().trim().min(2, 'Nom trop court').max(120),
  /** Code interne unique (ex. MAG-002) ; généré par le serveur si absent. */
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,19}$/, 'Code : 2 à 20 caractères (lettres, chiffres, - ou _)').optional().or(z.literal('')),
  city: optText(80),
  countryCode: z.string().trim().length(2).toUpperCase().optional().or(z.literal('')),
  address: optText(200),
  phone: optText(40),
  whatsapp: optText(40),
  email: z.string().trim().email('Adresse e-mail invalide').max(160).optional().or(z.literal('')),
  /** Logo (data URL image, 400 Ko max) ; chaîne vide = retiré. */
  logoUrl: z.string().max(560_000, 'Logo trop lourd (400 Ko max)').refine((v) => v === '' || v.startsWith('data:image/'), 'Image invalide').optional(),
  managerId: z.string().uuid().nullable().optional(),
  openingHours: openingHoursSchema.nullable().optional(),
  isActive: z.boolean().optional(),
});
export type BranchCreateInput = z.infer<typeof branchCreateSchema>;
export const branchUpdateSchema = branchCreateSchema.partial();
export type BranchUpdateInput = z.infer<typeof branchUpdateSchema>;

/** Équipe d'un magasin : collaborateurs affectés (remplace la liste). */
export const branchTeamSchema = z.object({ userIds: z.array(z.string().uuid()).max(500) });

/** Période des indicateurs de la page Magasins. */
export const BRANCH_PERIODS = ['today', 'month', '30d'] as const;
export type BranchPeriod = (typeof BRANCH_PERIODS)[number];

export const saleItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
  // Prix unitaire personnalisé (optionnel) : si absent, le serveur applique le
  // prix catalogue du produit. Permet de fixer un prix libre à la caisse.
  unitPrice: z.number().nonnegative().optional(),
  // Référence libre de l'article vendu (ex. référence fabricant d'une
  // monture), indépendante du stock : plusieurs ventes peuvent partager la
  // même fiche produit/prix tout en distinguant l'article réellement remis.
  reference: z.string().max(80).optional().or(z.literal('')),
  /** Verre : œil concerné (une ligne OD et une ligne OG au lieu d'une quantité 2). */
  eye: z.enum(['OD', 'OG']).nullable().optional(),
  /** Désignation de la ligne (verre composé en caisse : type + traitements). */
  label: z.string().trim().max(200).optional().or(z.literal('')),
});

/**
 * Formule de garantie (avant-première) :
 * - verres : 6 mois offerts ; 1 an contre +15 % sur la facture. Casse ou
 *   perte pendant la garantie : le client paie 30 % du prix des verres ;
 * - monture : protection 6 mois contre +10 % sur la facture. Dommage pendant
 *   la protection : le client paie 50 % du prix de la nouvelle monture.
 */
export const WARRANTY_PLAN = {
  lensFreeMonths: 6,
  lensExtendedMonths: 12,
  lensExtendedRate: 0.15,
  lensClaimRate: 0.3,
  frameMonths: 6,
  frameRate: 0.1,
  frameClaimRate: 0.5,
  /** Lignes de facture ajoutées pour les suppléments (produits SERVICE masqués). */
  lensSku: 'GAR-VERRES-12M',
  frameSku: 'GAR-MONTURE-6M',
} as const;

export const warrantyPlanSchema = z.object({
  lensMonths: z.union([z.literal(6), z.literal(12)]),
  frame: z.boolean(),
});
export type WarrantyPlan = z.infer<typeof warrantyPlanSchema>;

/** Supplément d'une formule, calculé sur le montant HT après remise. */
export function warrantyPlanRate(plan: WarrantyPlan | undefined | null, hasLens: boolean, hasFrame: boolean): { lens: number; frame: number } {
  return {
    lens: plan && hasLens && plan.lensMonths === WARRANTY_PLAN.lensExtendedMonths ? WARRANTY_PLAN.lensExtendedRate : 0,
    frame: plan && hasFrame && plan.frame ? WARRANTY_PLAN.frameRate : 0,
  };
}

export const saleCreateSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid().optional(),
  type: z.enum([SaleType.SALE, SaleType.QUOTE]).default(SaleType.SALE),
  items: z.array(saleItemSchema).min(1, 'Au moins un article requis'),
  discountAmount: z.number().nonnegative().default(0),
  insuranceAmount: z.number().nonnegative().default(0),
  /** Assureur prenant en charge insuranceAmount (suivi des paiements trimestriels). */
  insurerId: z.string().uuid().optional(),
  /**
   * Taux de TVA de CETTE vente en % (0 = exonéré). Omis → taux de
   * l'établissement. Permet de vendre hors taxe ou à un taux différent
   * ponctuellement, sans modifier les réglages.
   */
  vatRate: z.number().min(0).max(100).optional(),
  /** Garantie accordée, en mois (0 ou omis = aucune). */
  warrantyMonths: z.number().int().min(0).max(120).optional(),
  /** Formule de garantie verres/monture (avant-première, voir WARRANTY_PLAN). */
  warrantyPlan: warrantyPlanSchema.optional(),
  /** Points de fidélité du client convertis en remise sur cette vente. */
  loyaltyPointsUsed: z.number().int().min(0).optional(),
  /** Ordonnance à joindre au document (facultatif). */
  prescriptionId: z.string().uuid().optional(),
  /** Motif de la visite (contrôle, renouvellement, casse…). */
  visitReason: z.string().max(120).optional(),
  /** Date de livraison prévue de l'équipement (AAAA-MM-JJ). */
  expectedDeliveryAt: z.string().optional(),
});
export type SaleCreateInput = z.infer<typeof saleCreateSchema>;

/** Taux de TVA proposés en caisse (en %). 0 = vente exonérée. */
export const VAT_RATE_PRESETS = [0, 5, 10, 18, 20] as const;

/**
 * Modification d'une vente ou d'un devis existant (permission
 * `optique.sales.update`). Les montants sont recalculés côté serveur et le
 * stock est réajusté sur la différence entre l'ancien et le nouveau contenu.
 * Seuls les champs fournis sont modifiés.
 */
export const saleUpdateSchema = z.object({
  customerId: z.string().uuid().nullable().optional(),
  items: z.array(saleItemSchema).min(1, 'Au moins un article requis').optional(),
  discountAmount: z.number().nonnegative().optional(),
  insuranceAmount: z.number().nonnegative().optional(),
  insurerId: z.string().uuid().nullable().optional(),
  vatRate: z.number().min(0).max(100).optional(),
  /** Ordonnance jointe au document (null = détacher). */
  prescriptionId: z.string().uuid().nullable().optional(),
  visitReason: z.string().max(120).nullable().optional(),
  /** Date de livraison prévue (AAAA-MM-JJ, null = aucune). */
  expectedDeliveryAt: z.string().nullable().optional(),
});
export type SaleUpdateInput = z.infer<typeof saleUpdateSchema>;

export const paymentMethodEnum = z.enum([
  PaymentMethod.CASH,
  PaymentMethod.WAVE,
  PaymentMethod.ORANGE_MONEY,
  PaymentMethod.MTN_MOMO,
  PaymentMethod.MOOV_MONEY,
  PaymentMethod.FREE_MONEY,
  PaymentMethod.AIRTEL_MONEY,
  PaymentMethod.CARD,
  PaymentMethod.CHEQUE,
]);

export const paymentCreateSchema = z.object({
  method: paymentMethodEnum,
  // 0 accepté : un encaissement à 0 FCFA reste un encaissement voulu par le
  // caissier (ex. solde déjà couvert par un autre moyen) — le rejeter forçait
  // par le passé un contournement à 1 FCFA côté client.
  amount: z.number().nonnegative(),
  customerPhone: z.string().max(40).optional(),
});
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export const roleCreateSchema = z.object({
  name: z.string().min(2).max(60),
  permissions: z.array(z.string()).default([]),
});
export type RoleCreateInput = z.infer<typeof roleCreateSchema>;

export const roleUpdateSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  permissions: z.array(z.string()).optional(),
});
export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;

export const userCreateSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  email: z.string().email(),
  // Vrai numéro exigé (comme à l'inscription) : joignable par l'établissement
  // et par le support.
  phone: whatsappSchema,
  username: z.string().min(3).max(40).optional(),
  password: passwordSchema,
  roleId: z.string().uuid(),
  branchIds: z.array(z.string().uuid()).default([]),
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const cashOpenSchema = z.object({
  branchId: z.string().uuid(),
  openingAmount: z.number().nonnegative(),
});
export type CashOpenInput = z.infer<typeof cashOpenSchema>;

export const cashCloseSchema = z.object({
  closingAmount: z.number().nonnegative(),
});
export type CashCloseInput = z.infer<typeof cashCloseSchema>;

/**
 * Validation d'une image reçue en data URL base64 (redimensionnée côté client)
 * ou d'une URL https, ou d'une chaîne vide (pour retirer). Formats matriciels
 * uniquement — le SVG est refusé (risque XSS s'il était rendu en ligne).
 * ~3 Mo de chaîne ≈ image ~2 Mo après encodage base64.
 */
const IMAGE_DATA_URL_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
export const imageDataString = z
  .string()
  .max(3_000_000, 'Image trop volumineuse (max ~2 Mo)')
  .refine(
    (v) => v === '' || IMAGE_DATA_URL_RE.test(v) || /^https:\/\/\S+$/i.test(v),
    'Image invalide (formats acceptés : PNG, JPEG, WebP, GIF)',
  );

/** Coordonnées d'encaissement manuel de la boutique (QR + numéro Mobile Money). */
export const collectInfoSchema = z.object({
  network: z.string().max(40).optional().default(''),
  number: z.string().max(40).optional().default(''),
  name: z.string().max(120).optional().default(''),
  qr: imageDataString.optional().default(''),
});
export type CollectInfoInput = z.infer<typeof collectInfoSchema>;

export const paymentConfigSchema = z.object({
  provider: z.enum(['paytech', 'moneroo']).default('paytech'),
  apiKey: z.string().optional().default(''),
  apiSecret: z.string().optional().default(''),
  siteId: z.string().optional().default(''),
  environment: z.enum(['sandbox', 'production']).default('sandbox'),
  webhookUrl: z.string().optional().default(''),
  simulationMode: z.boolean().default(true),
});
export type PaymentConfigInput = z.infer<typeof paymentConfigSchema>;

/* --- Clinique --- */

export const patientCreateSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  gender: z.enum([Gender.MALE, Gender.FEMALE, Gender.OTHER]).optional(),
  dateOfBirth: z.string().optional().or(z.literal('')),
  phone: z.string().max(40).optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(200).optional().or(z.literal('')),
  bloodGroup: z.string().max(8).optional().or(z.literal('')),
  allergies: z.string().max(500).optional().or(z.literal('')),
  medicalHistory: z.string().max(2000).optional().or(z.literal('')),
});
export type PatientCreateInput = z.infer<typeof patientCreateSchema>;

export const consultationCreateSchema = z.object({
  patientId: z.string().uuid(),
  /** Opticien optométriste ayant réalisé l'examen (affiché sur l'ordonnance). */
  practitionerName: z.string().max(120).optional().or(z.literal('')),
  date: z.string().optional().or(z.literal('')),
  visualAcuityRight: z.string().max(40).optional().or(z.literal('')),
  visualAcuityLeft: z.string().max(40).optional().or(z.literal('')),
  refractionRight: z.string().max(80).optional().or(z.literal('')),
  refractionLeft: z.string().max(80).optional().or(z.literal('')),
  tonometryRight: z.string().max(40).optional().or(z.literal('')),
  tonometryLeft: z.string().max(40).optional().or(z.literal('')),
  biomicroscopy: z.string().max(1000).optional().or(z.literal('')),
  fundus: z.string().max(1000).optional().or(z.literal('')),
  oct: z.string().max(1000).optional().or(z.literal('')),
  visualField: z.string().max(1000).optional().or(z.literal('')),
  diagnosis: z.string().max(1000).optional().or(z.literal('')),
  prescription: z.string().max(1000).optional().or(z.literal('')),
  lensType: z.string().max(60).optional().or(z.literal('')),
  notes: z.string().max(2000).optional().or(z.literal('')),
});
export type ConsultationCreateInput = z.infer<typeof consultationCreateSchema>;

/** Réservation de démonstration gratuite depuis le tableau de bord. */
export const demoRequestCreateSchema = z.object({
  contactName: z.string().min(2, 'Nom requis').max(120),
  contactEmail: z.string().email('Email invalide'),
  contactPhone: z.string().max(40).optional().or(z.literal('')),
  preferredAt: z.string().min(1, 'Date souhaitée requise'),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type DemoRequestCreateInput = z.infer<typeof demoRequestCreateSchema>;

export const appointmentCreateSchema = z.object({
  patientId: z.string().uuid(),
  scheduledAt: z.string().min(1, 'Date requise'),
  reason: z.string().max(200).optional().or(z.literal('')),
  practitionerName: z.string().max(120).optional().or(z.literal('')),
  status: z
    .enum([
      AppointmentStatus.SCHEDULED,
      AppointmentStatus.CONFIRMED,
      AppointmentStatus.COMPLETED,
      AppointmentStatus.CANCELLED,
      AppointmentStatus.NO_SHOW,
    ])
    .default(AppointmentStatus.SCHEDULED),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type AppointmentCreateInput = z.infer<typeof appointmentCreateSchema>;

export const appointmentUpdateSchema = appointmentCreateSchema.partial().omit({ patientId: true });
export type AppointmentUpdateInput = z.infer<typeof appointmentUpdateSchema>;

export const surgeryCreateSchema = z.object({
  patientId: z.string().uuid(),
  type: z.string().min(1).max(160),
  eye: z.enum([Eye.OD, Eye.OG, Eye.OU]).default(Eye.OU),
  scheduledAt: z.string().optional().or(z.literal('')),
  surgeonName: z.string().max(120).optional().or(z.literal('')),
  status: z
    .enum([SurgeryStatus.PLANNED, SurgeryStatus.DONE, SurgeryStatus.CANCELLED])
    .default(SurgeryStatus.PLANNED),
  outcome: z.string().max(1000).optional().or(z.literal('')),
  followUpNotes: z.string().max(1000).optional().or(z.literal('')),
});
export type SurgeryCreateInput = z.infer<typeof surgeryCreateSchema>;
export const surgeryUpdateSchema = surgeryCreateSchema.partial().omit({ patientId: true });
export type SurgeryUpdateInput = z.infer<typeof surgeryUpdateSchema>;

/* --- Gestion --- */

export const employeeCreateSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  phone: z.string().max(40).optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  position: z.string().min(1).max(120),
  salary: z.number().nonnegative().optional(),
  hireDate: z.string().optional().or(z.literal('')),
  status: z
    .enum([EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE, EmployeeStatus.TERMINATED])
    .default(EmployeeStatus.ACTIVE),
  branchId: z.string().uuid().optional(),
});
export type EmployeeCreateInput = z.infer<typeof employeeCreateSchema>;
export const employeeUpdateSchema = employeeCreateSchema.partial();
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;

export const expenseCategoryEnum = z.enum([
  ExpenseCategory.RENT,
  ExpenseCategory.SALARIES,
  ExpenseCategory.ELECTRICITY,
  ExpenseCategory.WATER,
  ExpenseCategory.INTERNET,
  ExpenseCategory.MARKETING,
  ExpenseCategory.TRANSPORT,
  ExpenseCategory.SUPPLIES,
  ExpenseCategory.MAINTENANCE,
  ExpenseCategory.TAXES,
  ExpenseCategory.OTHER,
]);

/** Lien vers un justificatif hébergé ailleurs (Google Drive, Dropbox, WhatsApp…). */
export const financeLinkSchema = z.object({
  label: z.string().max(80).optional().or(z.literal('')),
  url: z.string().trim().url('Lien invalide').max(1000),
});
export type FinanceLink = z.infer<typeof financeLinkSchema>;

export const expenseCreateSchema = z.object({
  category: expenseCategoryEnum,
  label: z.string().min(1).max(160),
  amount: z.number().positive(),
  date: z.string().optional().or(z.literal('')),
  branchId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
  /** Moyen de paiement : seule une dépense en espèces sort de la caisse. */
  paymentSource: z.enum(['CASH', 'BANK', 'MOBILE_MONEY', 'CHEQUE', 'CARD']).optional(),
  bankAccountId: z.string().uuid().optional().or(z.literal('')),
  payee: z.string().max(120).optional().or(z.literal('')),
  reference: z.string().max(80).optional().or(z.literal('')),
  attachmentUrl: z.string().max(3_000_000).optional().or(z.literal('')),
  /** Justificatifs en liens (Drive, Dropbox…) : rien n'est stocké chez OculoSaaS. */
  links: z.array(financeLinkSchema).max(10).optional(),
});
export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>;
export const expenseUpdateSchema = expenseCreateSchema.partial();
export type ExpenseUpdateInput = z.infer<typeof expenseUpdateSchema>;

/* --- Versements de caisse (apports / retraits, hors ventes et charges) --- */

export const TRANSFER_DIRECTIONS = ['IN', 'OUT'] as const;
export type TransferDirection = (typeof TRANSFER_DIRECTIONS)[number];

export const TRANSFER_DIRECTION_LABELS: Record<TransferDirection, string> = {
  IN: 'Apport (entrée)',
  OUT: 'Retrait (sortie)',
};

/**
 * Types de versement. Les deux premiers et les deux « ⇄ » touchent la caisse ;
 * les virements reçus / émis ne concernent que le compte bancaire.
 */
export const TRANSFER_KINDS = ['CASH_IN', 'CASH_OUT', 'CASH_TO_BANK', 'BANK_TO_CASH', 'BANK_IN', 'BANK_OUT', 'ACCOUNT_TRANSFER'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];
/** Effet d'un type de versement : sens pour la caisse, impact caisse et banque. */
export const TRANSFER_KIND_EFFECT: Record<TransferKind, { direction: TransferDirection; affectsCash: boolean; bank: -1 | 0 | 1 }> = {
  CASH_IN: { direction: 'IN', affectsCash: true, bank: 0 },
  CASH_OUT: { direction: 'OUT', affectsCash: true, bank: 0 },
  CASH_TO_BANK: { direction: 'OUT', affectsCash: true, bank: 1 },
  BANK_TO_CASH: { direction: 'IN', affectsCash: true, bank: -1 },
  BANK_IN: { direction: 'IN', affectsCash: false, bank: 1 },
  BANK_OUT: { direction: 'OUT', affectsCash: false, bank: -1 },
  // Compte → compte : débite le compte source, crédite le compte destinataire.
  ACCOUNT_TRANSFER: { direction: 'OUT', affectsCash: false, bank: -1 },
};
export const TRANSFER_METHODS = ['ESPECES', 'VIREMENT', 'CHEQUE', 'MOBILE_MONEY', 'DEPOT', 'CARTE'] as const;
/** Types de comptes et opérateurs proposés. */
export const PAYMENT_ACCOUNT_TYPES = ['BANK', 'MOBILE_MONEY', 'SAFE', 'OTHER'] as const;
export const MOBILE_MONEY_PROVIDERS = ['ORANGE_MONEY', 'WAVE', 'MTN_MOMO', 'MOOV_MONEY', 'AIRTEL_MONEY', 'FREE_MONEY', 'T_MONEY', 'OTHER'] as const;

export const cashTransferCreateSchema = z.object({
  /** Ancien champ (apport / retrait) : déduit du type quand celui-ci est fourni. */
  direction: z.enum(TRANSFER_DIRECTIONS).optional(),
  kind: z.enum(TRANSFER_KINDS).optional(),
  bankAccountId: z.string().uuid().optional().or(z.literal('')),
  /** Compte crédité d'un virement de compte à compte. */
  toAccountId: z.string().uuid().optional().or(z.literal('')),
  /** Justificatifs en liens (Drive, Dropbox…) : rien n'est stocké chez OculoSaaS. */
  links: z.array(financeLinkSchema).max(10).optional(),
  method: z.enum(TRANSFER_METHODS).optional().or(z.literal('')),
  reference: z.string().max(80).optional().or(z.literal('')),
  counterparty: z.string().max(120).optional().or(z.literal('')),
  handledBy: z.string().max(120).optional().or(z.literal('')),
  attachmentUrl: z.string().max(3_000_000).optional().or(z.literal('')),
  label: z.string().min(1).max(160),
  amount: z.number().positive(),
  date: z.string().optional().or(z.literal('')),
  branchId: z.string().uuid().optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type CashTransferCreateInput = z.infer<typeof cashTransferCreateSchema>;

/** Annulation tracée d'une dépense ou d'un versement (jamais de suppression). */
export const financeCancelSchema = z.object({ reason: z.string().trim().min(3, 'Motif requis').max(300) });

export const bankAccountCreateSchema = z.object({
  type: z.enum(PAYMENT_ACCOUNT_TYPES).optional(),
  provider: z.enum(MOBILE_MONEY_PROVIDERS).optional().or(z.literal('')),
  phoneNumber: z.string().max(40).optional().or(z.literal('')),
  bankName: z.string().trim().min(2).max(120),
  accountName: z.string().trim().min(2).max(120),
  accountNumber: z.string().max(60).optional().or(z.literal('')),
  iban: z.string().max(60).optional().or(z.literal('')),
  swift: z.string().max(20).optional().or(z.literal('')),
  openingBalance: z.number().optional(),
  branchId: z.string().uuid().optional().or(z.literal('')),
  notes: z.string().max(500).optional().or(z.literal('')),
  active: z.boolean().optional(),
});
export type BankAccountCreateInput = z.infer<typeof bankAccountCreateSchema>;

/** Familles de produits qu'un fournisseur peut livrer (étiquettes de la fiche). */
export const SUPPLIER_CATEGORIES = [
  { key: 'MONTURE', label: 'Montures' },
  { key: 'VERRE', label: 'Verres' },
  { key: 'LENTILLE', label: 'Lentilles' },
  { key: 'SOLAIRE', label: 'Solaires' },
  { key: 'ACCESSOIRE', label: 'Accessoires' },
  { key: 'ENTRETIEN', label: 'Produits d’entretien' },
  { key: 'MATERIEL', label: 'Matériel / équipement' },
] as const;

export const supplierCreateSchema = z.object({
  name: z.string().min(1).max(160),
  type: z.enum([SupplierType.LOCAL, SupplierType.INTERNATIONAL]).default(SupplierType.LOCAL),
  contactName: z.string().max(120).optional().or(z.literal('')),
  phone: z.string().max(40).optional().or(z.literal('')),
  /** Numéro WhatsApp, s'il diffère du téléphone. */
  whatsapp: z.string().max(40).optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(200).optional().or(z.literal('')),
  city: z.string().max(80).optional().or(z.literal('')),
  country: z.string().max(80).optional().or(z.literal('')),
  website: z.string().max(200).optional().or(z.literal('')),
  paymentTerms: z.string().max(120).optional().or(z.literal('')),
  deliveryDays: z.number().int().min(0).max(365).nullable().optional(),
  categories: z.array(z.string().max(30)).max(10).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type SupplierCreateInput = z.infer<typeof supplierCreateSchema>;
export const supplierUpdateSchema = supplierCreateSchema.partial();
export type SupplierUpdateInput = z.infer<typeof supplierUpdateSchema>;

export const insurerCreateSchema = z.object({
  name: z.string().min(1).max(160),
  type: z
    .enum([
      InsurerType.HEALTH_INSURANCE,
      InsurerType.MUTUAL,
      InsurerType.PRIVATE,
      InsurerType.THIRD_PARTY,
    ])
    .default(InsurerType.HEALTH_INSURANCE),
  coveragePercent: z.number().int().min(0).max(100).default(0),
  phone: z.string().max(40).optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type InsurerCreateInput = z.infer<typeof insurerCreateSchema>;
export const insurerUpdateSchema = insurerCreateSchema.partial();
export type InsurerUpdateInput = z.infer<typeof insurerUpdateSchema>;

/* --- Prises en charge assurance : contrats, garanties, dossiers --- */

export const InsuranceContractStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  EXPIRED: 'EXPIRED',
} as const;
export type InsuranceContractStatus =
  (typeof InsuranceContractStatus)[keyof typeof InsuranceContractStatus];

/**
 * Cycle de vie d'un dossier. Une demande ACCEPTÉE n'est pas un encaissement :
 * seul un remboursement enregistré fait avancer vers PARTIALLY_PAID / PAID.
 */
export const InsuranceClaimStatus = {
  DRAFT: 'DRAFT',
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  PARTIALLY_ACCEPTED: 'PARTIALLY_ACCEPTED',
  REJECTED: 'REJECTED',
  INVOICED: 'INVOICED',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
} as const;
export type InsuranceClaimStatus =
  (typeof InsuranceClaimStatus)[keyof typeof InsuranceClaimStatus];

export const INSURANCE_CLAIM_STATUSES = Object.values(InsuranceClaimStatus) as [
  InsuranceClaimStatus,
  ...InsuranceClaimStatus[],
];

/** Catégorie fourre-tout d'une garantie : s'applique à tout le panier. */
export const GUARANTEE_ALL_CATEGORIES = 'ALL';

/** Catégories couvrables par une garantie (familles produit + « toutes »). */
export const GUARANTEE_CATEGORIES = [
  GUARANTEE_ALL_CATEGORIES,
  ...Object.values(ProductCategory),
] as [string, ...string[]];

export const insuranceContractCreateSchema = z.object({
  insurerId: z.string().uuid(),
  name: z.string().min(1).max(160),
  reference: z.string().max(80).optional().or(z.literal('')),
  startsAt: z.string().optional().or(z.literal('')),
  endsAt: z.string().optional().or(z.literal('')),
  status: z
    .enum([
      InsuranceContractStatus.ACTIVE,
      InsuranceContractStatus.SUSPENDED,
      InsuranceContractStatus.EXPIRED,
    ])
    .default(InsuranceContractStatus.ACTIVE),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type InsuranceContractCreateInput = z.infer<typeof insuranceContractCreateSchema>;
export const insuranceContractUpdateSchema = insuranceContractCreateSchema.partial().omit({
  insurerId: true,
});
export type InsuranceContractUpdateInput = z.infer<typeof insuranceContractUpdateSchema>;

export const insuranceGuaranteeCreateSchema = z.object({
  category: z.enum(GUARANTEE_CATEGORIES),
  coveragePercent: z.number().int().min(0).max(100),
  ceilingAmount: z.number().min(0).optional().nullable(),
  maxAmount: z.number().min(0).optional().nullable(),
  deductibleAmount: z.number().min(0).optional().nullable(),
  conditions: z.string().max(1000).optional().or(z.literal('')),
});
export type InsuranceGuaranteeCreateInput = z.infer<typeof insuranceGuaranteeCreateSchema>;
export const insuranceGuaranteeUpdateSchema = insuranceGuaranteeCreateSchema.partial();
export type InsuranceGuaranteeUpdateInput = z.infer<typeof insuranceGuaranteeUpdateSchema>;

export const insuranceBeneficiaryCreateSchema = z.object({
  customerId: z.string().uuid(),
  membershipNumber: z.string().max(80).optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type InsuranceBeneficiaryCreateInput = z.infer<typeof insuranceBeneficiaryCreateSchema>;

export const insuranceClaimCreateSchema = z.object({
  insurerId: z.string().uuid(),
  saleId: z.string().uuid().optional().or(z.literal('')),
  customerId: z.string().uuid().optional().or(z.literal('')),
  contractId: z.string().uuid().optional().or(z.literal('')),
  beneficiaryId: z.string().uuid().optional().or(z.literal('')),
  totalAmount: z.number().min(0).default(0),
  requestedAmount: z.number().min(0),
  acceptedAmount: z.number().min(0).default(0),
  status: z.enum(INSURANCE_CLAIM_STATUSES).default(InsuranceClaimStatus.PENDING),
  requestedAt: z.string().optional().or(z.literal('')),
  dueAt: z.string().optional().or(z.literal('')),
  notes: z.string().max(2000).optional().or(z.literal('')),
});
export type InsuranceClaimCreateInput = z.infer<typeof insuranceClaimCreateSchema>;

/** `paidAmount` est volontairement absent : il ne vient que des remboursements. */
export const insuranceClaimUpdateSchema = insuranceClaimCreateSchema
  .partial()
  .omit({ insurerId: true, saleId: true });
export type InsuranceClaimUpdateInput = z.infer<typeof insuranceClaimUpdateSchema>;

export const insuranceRefundCreateSchema = z.object({
  receivedAmount: z.number().positive(),
  receivedAt: z.string().optional().or(z.literal('')),
  reference: z.string().max(120).optional().or(z.literal('')),
  method: paymentMethodEnum.optional(),
  notes: z.string().max(1000).optional().or(z.literal('')),
});
export type InsuranceRefundCreateInput = z.infer<typeof insuranceRefundCreateSchema>;

/* --- Calculs de prise en charge (partagés caisse ↔ serveur) --- */

/** Montant d'un dossier tel qu'il compte dans les créances. */
export interface ClaimAmounts {
  status: InsuranceClaimStatus;
  requestedAmount: number;
  acceptedAmount: number;
  paidAmount: number;
}

/**
 * Montant que l'assureur doit réellement. Tant que la demande n'est pas
 * arbitrée, c'est le montant demandé ; une fois arbitrée, c'est le montant
 * accepté ; un refus ne doit rien.
 */
export function claimExpectedAmount(claim: ClaimAmounts): number {
  if (claim.status === InsuranceClaimStatus.REJECTED) return 0;
  const arbitrated: InsuranceClaimStatus[] = [
    InsuranceClaimStatus.ACCEPTED,
    InsuranceClaimStatus.PARTIALLY_ACCEPTED,
    InsuranceClaimStatus.INVOICED,
    InsuranceClaimStatus.PARTIALLY_PAID,
    InsuranceClaimStatus.PAID,
  ];
  return arbitrated.includes(claim.status) ? claim.acceptedAmount : claim.requestedAmount;
}

/** Reste dû par l'assureur : jamais stocké, toujours recalculé. */
export function claimRemainingAmount(claim: ClaimAmounts): number {
  return Math.max(0, claimExpectedAmount(claim) - claim.paidAmount);
}

export interface CoverageCartLine {
  category: string;
  lineTotal: number;
}

export interface CoverageGuarantee {
  category: string;
  coveragePercent: number;
  ceilingAmount?: number | null;
  deductibleAmount?: number | null;
}

export interface CoverageBreakdownLine {
  category: string;
  base: number;
  covered: number;
  coveragePercent: number;
  /** Vrai si le plafond de la garantie a rogné le montant couvert. */
  capped: boolean;
}

export interface CoverageResult {
  amount: number;
  lines: CoverageBreakdownLine[];
  /** Faux si aucune garantie ne couvre le panier : replier sur le taux assureur. */
  matched: boolean;
}

/**
 * Applique les garanties d'un contrat à un panier : pour chaque catégorie, la
 * garantie de cette catégorie sinon celle « toutes catégories ». La franchise
 * est retirée avant le pourcentage, le plafond s'applique après.
 *
 * Fonction pure : la caisse l'utilise pour proposer un montant, le serveur la
 * rejoue pour créer le dossier.
 */
export function computeGuaranteeCoverage(
  lines: CoverageCartLine[],
  guarantees: CoverageGuarantee[],
): CoverageResult {
  const byCategory = new Map<string, number>();
  for (const line of lines) {
    byCategory.set(line.category, (byCategory.get(line.category) ?? 0) + line.lineTotal);
  }
  const fallback = guarantees.find((g) => g.category === GUARANTEE_ALL_CATEGORIES);
  const out: CoverageBreakdownLine[] = [];
  let amount = 0;
  let matched = false;

  for (const [category, base] of byCategory) {
    const rule = guarantees.find((g) => g.category === category) ?? fallback;
    if (!rule) continue;
    matched = true;
    const afterDeductible = Math.max(0, base - (rule.deductibleAmount ?? 0));
    const raw = Math.round((afterDeductible * rule.coveragePercent) / 100);
    const ceiling = rule.ceilingAmount ?? null;
    const covered = ceiling != null ? Math.min(raw, ceiling) : raw;
    amount += covered;
    out.push({
      category,
      base,
      covered,
      coveragePercent: rule.coveragePercent,
      capped: ceiling != null && raw > ceiling,
    });
  }

  return { amount, lines: out, matched };
}

/* --- Anomalies & corrections --- */

export const AnomalyCategory = {
  VENTE: 'VENTE',
  DEVIS: 'DEVIS',
  PRODUIT: 'PRODUIT',
  STOCK: 'STOCK',
  CAISSE: 'CAISSE',
  PAIEMENT: 'PAIEMENT',
  COMMANDE_VERRES: 'COMMANDE_VERRES',
  CLIENT: 'CLIENT',
  SAV: 'SAV',
  ASSURANCE: 'ASSURANCE',
} as const;
export type AnomalyCategory = (typeof AnomalyCategory)[keyof typeof AnomalyCategory];
export const ANOMALY_CATEGORIES = Object.values(AnomalyCategory) as [AnomalyCategory, ...AnomalyCategory[]];

export const ANOMALY_CATEGORY_LABELS: Record<AnomalyCategory, string> = {
  VENTE: 'Vente',
  DEVIS: 'Devis',
  PRODUIT: 'Produit',
  STOCK: 'Stock',
  CAISSE: 'Caisse',
  PAIEMENT: 'Paiement',
  COMMANDE_VERRES: 'Commande de verres',
  CLIENT: 'Client',
  SAV: 'SAV',
  ASSURANCE: 'Assurance',
};

/**
 * Cycle de vie d'une anomalie. DECLARED est un brouillon éditable (métadonnées
 * seulement) tant que le déclarant ne l'a pas soumis. Une anomalie rejetée ne
 * touche jamais la donnée d'origine : aucun appel de correction n'est fait
 * avant APPROVED.
 */
export const AnomalyStatus = {
  DECLARED: 'DECLARED',
  PENDING_VALIDATION: 'PENDING_VALIDATION',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CORRECTED: 'CORRECTED',
  CANCELLED: 'CANCELLED',
} as const;
export type AnomalyStatus = (typeof AnomalyStatus)[keyof typeof AnomalyStatus];
export const ANOMALY_STATUSES = Object.values(AnomalyStatus) as [AnomalyStatus, ...AnomalyStatus[]];

export const ANOMALY_STATUS_LABELS: Record<AnomalyStatus, string> = {
  DECLARED: 'Déclarée',
  PENDING_VALIDATION: 'En attente de validation',
  APPROVED: 'Approuvée',
  REJECTED: 'Rejetée',
  CORRECTED: 'Corrigée',
  CANCELLED: 'Annulée',
};

/** Statuts pour lesquels l'anomalie est encore "ouverte" (non terminale). */
export const ANOMALY_OPEN_STATUSES: AnomalyStatus[] = [
  AnomalyStatus.DECLARED,
  AnomalyStatus.PENDING_VALIDATION,
  AnomalyStatus.APPROVED,
];

/** Nature technique de la correction : détermine la fonction appelée à l'application. */
export const AnomalyCorrectionType = {
  FIELD_CORRECTION: 'FIELD_CORRECTION',
  STOCK_ADJUSTMENT: 'STOCK_ADJUSTMENT',
  SALE_CANCELLATION: 'SALE_CANCELLATION',
  PRODUCT_RETURN: 'PRODUCT_RETURN',
  PAYMENT_REVERSAL: 'PAYMENT_REVERSAL',
  REFUND_CORRECTION: 'REFUND_CORRECTION',
} as const;
export type AnomalyCorrectionType = (typeof AnomalyCorrectionType)[keyof typeof AnomalyCorrectionType];

/** Motif codifié (filtrable), complété par reasonNote en texte libre. */
export const AnomalyReasonCode = {
  DATA_ENTRY_ERROR: 'DATA_ENTRY_ERROR',
  PRICE_ERROR: 'PRICE_ERROR',
  QUANTITY_ERROR: 'QUANTITY_ERROR',
  WRONG_PRODUCT: 'WRONG_PRODUCT',
  WRONG_CUSTOMER: 'WRONG_CUSTOMER',
  PAYMENT_ERROR: 'PAYMENT_ERROR',
  DUPLICATE: 'DUPLICATE',
  OMISSION: 'OMISSION',
  SUSPECTED_FRAUD: 'SUSPECTED_FRAUD',
  SYSTEM_ERROR: 'SYSTEM_ERROR',
  OTHER: 'OTHER',
} as const;
export type AnomalyReasonCode = (typeof AnomalyReasonCode)[keyof typeof AnomalyReasonCode];
export const ANOMALY_REASON_CODES = Object.values(AnomalyReasonCode) as [AnomalyReasonCode, ...AnomalyReasonCode[]];

export const ANOMALY_REASON_LABELS: Record<AnomalyReasonCode, string> = {
  DATA_ENTRY_ERROR: 'Erreur de saisie',
  PRICE_ERROR: 'Erreur de prix',
  QUANTITY_ERROR: 'Erreur de quantité',
  WRONG_PRODUCT: 'Mauvais produit',
  WRONG_CUSTOMER: 'Mauvais client',
  PAYMENT_ERROR: 'Erreur de paiement',
  DUPLICATE: 'Doublon',
  OMISSION: 'Omission',
  SUSPECTED_FRAUD: 'Fraude suspectée',
  SYSTEM_ERROR: 'Erreur système',
  OTHER: 'Autre',
};

/** Modèle réellement touché par la correction — résolu côté serveur. */
export const AnomalyTargetEntity = {
  SALE: 'SALE',
  PRODUCT: 'PRODUCT',
  STOCK_ITEM: 'STOCK_ITEM',
  CASH_REGISTER: 'CASH_REGISTER',
  PAYMENT: 'PAYMENT',
  LENS_ORDER: 'LENS_ORDER',
  CUSTOMER: 'CUSTOMER',
  REPAIR: 'REPAIR',
  INSURANCE_CLAIM: 'INSURANCE_CLAIM',
  INSURANCE_REFUND: 'INSURANCE_REFUND',
} as const;
export type AnomalyTargetEntity = (typeof AnomalyTargetEntity)[keyof typeof AnomalyTargetEntity];

/**
 * Permission de domaine requise pour APPLIQUER une correction, en plus de
 * `anomalies.apply`. Table unique, importée identique par le frontend et le
 * backend : jamais deux listes qui divergent. Réutilise les permissions
 * existantes quand une fonction de service existante est réutilisée.
 */
export const ANOMALY_APPLY_PERMISSION_BY_CATEGORY: Record<AnomalyCategory, string> = {
  VENTE: 'optique.sales.update',
  DEVIS: 'optique.sales.update',
  STOCK: 'optique.stock.adjust',
  PRODUIT: 'optique.products.update',
  CAISSE: 'optique.cashregister.correct',
  PAIEMENT: 'optique.payments.correct',
  COMMANDE_VERRES: 'optique.lensOrders.correct',
  CLIENT: 'optique.customers.update',
  SAV: 'optique.repairs.correct',
  ASSURANCE: 'insurance.update',
};

/** Résout la permission de domaine réelle selon le type de correction. */
export function anomalyApplyPermission(
  category: AnomalyCategory,
  correctionType: AnomalyCorrectionType,
): string {
  if (correctionType === AnomalyCorrectionType.SALE_CANCELLATION) return 'optique.sales.cancel';
  if (correctionType === AnomalyCorrectionType.PRODUCT_RETURN) return 'optique.sales.refund';
  return ANOMALY_APPLY_PERMISSION_BY_CATEGORY[category];
}

/**
 * Registre des champs corrigeables par catégorie : pilote le formulaire de
 * déclaration (quels champs proposer) et le helper générique de correction
 * directe côté serveur (quels champs sont autorisés). `kind` indique le type
 * de saisie ; `money`/`int` alimentent le calcul d'impact.
 */
export interface AnomalyFieldDef {
  name: string;
  label: string;
  kind: 'money' | 'int' | 'text' | 'select' | 'date';
}
export const ANOMALY_FIELDS_BY_CATEGORY: Record<AnomalyCategory, AnomalyFieldDef[]> = {
  VENTE: [
    // Valeur JSON (tableau {productId,quantity,unitPrice,reference?}) : une
    // correction de produit/quantité/prix remplace la liste des articles,
    // recalculée entièrement côté serveur (voir sales.service.updateSale).
    { name: 'items', label: 'Articles (produit, quantité, prix)', kind: 'text' },
    { name: 'discountAmount', label: 'Remise', kind: 'money' },
    // Répartition client / assureur. Une erreur ici ne change pas le total de
    // la vente mais déplace la créance : une part encaissée à tort auprès du
    // client est une part jamais réclamée à l'assureur (et inversement).
    { name: 'insuranceAmount', label: 'Prise en charge assurance', kind: 'money' },
    { name: 'insurerId', label: 'Assureur', kind: 'select' },
    { name: 'customerId', label: 'Client', kind: 'select' },
    { name: 'vatRate', label: 'Taux de TVA', kind: 'int' },
    { name: 'createdAt', label: 'Date de la vente', kind: 'date' },
    { name: 'cashierId', label: 'Vendeur', kind: 'select' },
  ],
  DEVIS: [
    { name: 'items', label: 'Articles (produit, quantité, prix)', kind: 'text' },
    { name: 'discountAmount', label: 'Remise', kind: 'money' },
    { name: 'insuranceAmount', label: 'Prise en charge assurance', kind: 'money' },
    { name: 'insurerId', label: 'Assureur', kind: 'select' },
    { name: 'customerId', label: 'Client', kind: 'select' },
    { name: 'vatRate', label: 'Taux de TVA', kind: 'int' },
  ],
  PRODUIT: [
    { name: 'sku', label: 'Référence', kind: 'text' },
    { name: 'category', label: 'Catégorie', kind: 'select' },
    { name: 'brand', label: 'Marque', kind: 'text' },
    { name: 'name', label: 'Nom / modèle', kind: 'text' },
    { name: 'buyPrice', label: "Prix d'achat", kind: 'money' },
    { name: 'sellPrice', label: 'Prix de vente', kind: 'money' },
  ],
  STOCK: [{ name: 'quantity', label: 'Quantité réelle constatée', kind: 'int' }],
  CAISSE: [
    { name: 'openingAmount', label: 'Fond de caisse', kind: 'money' },
    { name: 'closingAmount', label: 'Montant de clôture', kind: 'money' },
  ],
  PAIEMENT: [
    { name: 'method', label: 'Moyen de paiement', kind: 'select' },
    { name: 'amount', label: 'Montant', kind: 'money' },
  ],
  COMMANDE_VERRES: [
    { name: 'supplierName', label: 'Fournisseur', kind: 'text' },
    { name: 'description', label: 'Description', kind: 'text' },
    { name: 'cost', label: 'Coût', kind: 'money' },
    { name: 'notes', label: 'Notes', kind: 'text' },
  ],
  CLIENT: [
    { name: 'firstName', label: 'Prénom', kind: 'text' },
    { name: 'lastName', label: 'Nom', kind: 'text' },
    { name: 'phone', label: 'Téléphone', kind: 'text' },
    { name: 'email', label: 'Email', kind: 'text' },
    { name: 'loyaltyPoints', label: 'Points de fidélité', kind: 'int' },
  ],
  SAV: [
    { name: 'description', label: 'Description', kind: 'text' },
    { name: 'cost', label: 'Coût', kind: 'money' },
    { name: 'notes', label: 'Notes', kind: 'text' },
  ],
  ASSURANCE: [
    { name: 'requestedAmount', label: 'Montant demandé', kind: 'money' },
    { name: 'acceptedAmount', label: 'Montant accepté', kind: 'money' },
    { name: 'receivedAmount', label: 'Montant reçu (remboursement)', kind: 'money' },
  ],
};

export const anomalyChangeSchema = z.object({
  fieldName: z.string().min(1).max(80),
  oldValue: z.string().max(500).optional().or(z.literal('')),
  newValue: z.string().max(500).optional().or(z.literal('')),
});
export type AnomalyChangeInput = z.infer<typeof anomalyChangeSchema>;

/**
 * Types de correction proposables par catégorie. VENTE peut viser une simple
 * correction de champ, une annulation complète ou un retour produit ; les
 * autres catégories n'ont qu'une seule option (résolue par défaut si omise).
 */
export const ANOMALY_CORRECTION_TYPES_BY_CATEGORY: Record<AnomalyCategory, AnomalyCorrectionType[]> = {
  VENTE: [AnomalyCorrectionType.FIELD_CORRECTION, AnomalyCorrectionType.SALE_CANCELLATION, AnomalyCorrectionType.PRODUCT_RETURN],
  DEVIS: [AnomalyCorrectionType.FIELD_CORRECTION],
  PRODUIT: [AnomalyCorrectionType.FIELD_CORRECTION],
  STOCK: [AnomalyCorrectionType.STOCK_ADJUSTMENT],
  CAISSE: [AnomalyCorrectionType.FIELD_CORRECTION],
  PAIEMENT: [AnomalyCorrectionType.PAYMENT_REVERSAL],
  COMMANDE_VERRES: [AnomalyCorrectionType.FIELD_CORRECTION],
  CLIENT: [AnomalyCorrectionType.FIELD_CORRECTION],
  SAV: [AnomalyCorrectionType.FIELD_CORRECTION],
  ASSURANCE: [AnomalyCorrectionType.FIELD_CORRECTION, AnomalyCorrectionType.REFUND_CORRECTION],
};

export const anomalyDeclareSchema = z.object({
  category: z.enum(ANOMALY_CATEGORIES),
  // Résolu côté serveur au premier type autorisé pour la catégorie si omis.
  correctionType: z
    .enum([
      AnomalyCorrectionType.FIELD_CORRECTION,
      AnomalyCorrectionType.STOCK_ADJUSTMENT,
      AnomalyCorrectionType.SALE_CANCELLATION,
      AnomalyCorrectionType.PRODUCT_RETURN,
      AnomalyCorrectionType.PAYMENT_REVERSAL,
      AnomalyCorrectionType.REFUND_CORRECTION,
    ])
    .optional(),
  targetId: z.string().uuid(),
  targetReference: z.string().min(1).max(160),
  branchId: z.string().uuid().optional().or(z.literal('')),
  description: z.string().min(1).max(500),
  reasonCode: z.enum(ANOMALY_REASON_CODES),
  reasonNote: z.string().max(1000).optional().or(z.literal('')),
  comment: z.string().max(1000).optional().or(z.literal('')),
  // Vide pour une annulation de vente ou un retour produit (l'action porte
  // sur la vente entière, pas sur des champs) ; au moins une ligne sinon.
  changes: z.array(anomalyChangeSchema).default([]),
});
export type AnomalyDeclareInput = z.infer<typeof anomalyDeclareSchema>;

export const anomalyModifySchema = z.object({
  description: z.string().min(1).max(500).optional(),
  reasonCode: z.enum(ANOMALY_REASON_CODES).optional(),
  reasonNote: z.string().max(1000).optional().or(z.literal('')),
  comment: z.string().max(1000).optional().or(z.literal('')),
});
export type AnomalyModifyInput = z.infer<typeof anomalyModifySchema>;

export const anomalyApproveSchema = z.object({
  approvalNote: z.string().max(1000).optional().or(z.literal('')),
});
export type AnomalyApproveInput = z.infer<typeof anomalyApproveSchema>;

export const anomalyRejectSchema = z.object({
  rejectionReason: z.string().min(1).max(1000),
});
export type AnomalyRejectInput = z.infer<typeof anomalyRejectSchema>;

export const anomalyCancelSchema = z.object({
  cancellationReason: z.string().min(1).max(1000),
});
export type AnomalyCancelInput = z.infer<typeof anomalyCancelSchema>;

export interface AnomalyListFilter {
  category?: AnomalyCategory;
  status?: AnomalyStatus;
  declaredById?: string;
  from?: string;
  to?: string;
  hasFinancialImpact?: boolean;
  hasStockImpact?: boolean;
  page?: number;
}

/* --- Abonnements --- */

export const subscribeSchema = z.object({
  planId: z.string().uuid(),
  method: paymentMethodEnum,
  customerPhone: z.string().max(40).optional(),
  cycle: z.enum(['MONTHLY', 'QUARTERLY', 'SEMIANNUAL']).optional().default('MONTHLY'),
});
export type SubscribeInput = z.infer<typeof subscribeSchema>;

export const subscriptionPaySchema = z.object({
  method: paymentMethodEnum,
  customerPhone: z.string().max(40).optional(),
});
export type SubscriptionPayInput = z.infer<typeof subscriptionPaySchema>;

export const planUpsertSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional().or(z.literal('')),
  priceMonthly: z.number().nonnegative(),
  trialDays: z.number().int().min(0).default(0),
  maxUsers: z.number().int().positive().nullable().optional(),
  maxBranches: z.number().int().positive().nullable().optional(),
  maxPatients: z.number().int().positive().nullable().optional(),
  maxSales: z.number().int().positive().nullable().optional(),
  features: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});
export type PlanUpsertInput = z.infer<typeof planUpsertSchema>;

/* --- Console plateforme (fondateur) --- */

export const operatorCreateSchema = z.object({
  email: z.string().email(),
  name: z.string().max(120).optional(),
});
export type OperatorCreateInput = z.infer<typeof operatorCreateSchema>;

export const userActiveSchema = z.object({
  isActive: z.boolean(),
});
export type UserActiveInput = z.infer<typeof userActiveSchema>;

/** Changement d'email d'un utilisateur depuis la console fondateur. */
export const userEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email invalide').max(200),
});
export type UserEmailInput = z.infer<typeof userEmailSchema>;

/* --- Profil & image de marque --- */

// Image en data URL (base64) redimensionnée côté client, ou chaîne vide pour retirer.
const imageData = imageDataString.optional();

export const profileUpdateSchema = z.object({
  firstName: z.string().min(1).max(80).optional(),
  lastName: z.string().min(1).max(80).optional(),
  photoUrl: imageData,
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

/**
 * Personnalisation des documents commerciaux (factures & devis).
 * Tous les champs sont facultatifs : absents = valeurs par défaut du modèle.
 */
export const invoiceSettingsSchema = z
  .object({
    /** Couleur d'accent (en-têtes, tableau) au format #RRGGBB. */
    accentColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide (format #RRGGBB)')
      .optional(),
    /** Mentions légales sous l'en-tête (RCCM, NINEA/IFU, régime TVA…). */
    legalInfo: z.string().max(300).optional(),
    /** Message libre en bas de document (remerciement, conditions…). */
    footerNote: z.string().max(300).optional(),
    /** Durée de validité d'un devis, en jours. */
    quoteValidityDays: z.number().int().min(1).max(365).optional(),
    /** Format de papier des factures, devis et reçus (A4 par défaut). */
    paperSize: z.enum(['A4', 'A5']).optional(),
  })
  .strict();
export type InvoiceSettings = z.infer<typeof invoiceSettingsSchema>;

/**
 * Tarifs verres/traitements propres à l'établissement (configurateur de
 * commandes de verres). Prix par verre, en devise de l'établissement. Les
 * indices d'amincissement restent des multiplicateurs physiques, non modifiés.
 */
/** Type de verre personnalisé ajouté par l'établissement (nom + prix libres). */
export const lensCustomTypeSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  price: z.number().nonnegative(),
});
export type LensCustomType = z.infer<typeof lensCustomTypeSchema>;

export const lensPricingSchema = z
  .object({
    unifocal: z.number().nonnegative(),
    progressif: z.number().nonnegative(),
    degressif: z.number().nonnegative(),
    ar: z.number().nonnegative(),
    blue: z.number().nonnegative(),
    photo: z.number().nonnegative(),
    hard: z.number().nonnegative(),
    // Types de verres ajoutés manuellement par l'établissement (Réglages).
    customTypes: z.array(lensCustomTypeSchema).max(50).optional(),
  })
  .strict();
export type LensPricing = z.infer<typeof lensPricingSchema>;

/** Types de verres proposés dans le catalogue produits (catégorie VERRE). */
export const LENS_PRODUCT_TYPES = [
  'Unifocal',
  'Progressif',
  'Dégressif (bureau)',
  'Bifocal',
  'Mi-distance',
  'Solaire correcteur',
  'Autre',
] as const;
export type LensProductType = (typeof LENS_PRODUCT_TYPES)[number];

/* ---------------- Verres à la carte (type de base + traitements) ---------------- */

/**
 * Verres priçables : type de base (une clé de lensPricing) et traitements
 * (options additionnées). Sert au configurateur produit ET à la caisse/ventes,
 * pour que le prix affiché vienne toujours des Réglages de l'établissement.
 */
export const LENS_BASES = [
  { key: 'unifocal', label: 'Unifocal' },
  { key: 'progressif', label: 'Progressif' },
  { key: 'degressif', label: 'Dégressif (bureau)' },
] as const;
export type LensBaseKey = (typeof LENS_BASES)[number]['key'];

export const LENS_TREATMENTS = [
  { key: 'ar', label: 'Anti-reflet' },
  { key: 'blue', label: 'Anti-lumière bleue' },
  { key: 'photo', label: 'Photochromique' },
  { key: 'hard', label: 'Durci (anti-rayures)' },
] as const;
export type LensTreatmentKey = (typeof LENS_TREATMENTS)[number]['key'];

/** Indices d'amincissement (multiplicateur physique appliqué au prix du verre). */
export const LENS_INDICES = [
  { id: '1.5', label: '1.5 (standard)', mult: 1 },
  { id: '1.53', label: '1.53 (Trivex)', mult: 1.15 },
  { id: '1.59', label: '1.59 (Polycarbonate)', mult: 1.2 },
  { id: '1.6', label: '1.6 (aminci)', mult: 1.3 },
  { id: '1.67', label: '1.67 (extra-aminci)', mult: 1.7 },
  { id: '1.74', label: '1.74 (ultra-aminci)', mult: 2.2 },
] as const;
export type LensIndexId = (typeof LENS_INDICES)[number]['id'];

/**
 * Indices réellement disponibles pour chaque matériau (optique physique — un
 * verre Polycarbonate n'existe qu'en 1.59, un Trivex qu'en 1.53 ; seuls le
 * Minéral et le Haut indice se déclinent sur plusieurs indices). Sert à
 * filtrer le sélecteur d'indice une fois le matériau choisi.
 */
export const LENS_MATERIAL_INDICES: Record<(typeof LENS_MATERIALS)[number], LensIndexId[]> = {
  'Organique (CR-39)': ['1.5'],
  Polycarbonate: ['1.59'],
  Trivex: ['1.53'],
  Minéral: ['1.5', '1.6', '1.67', '1.74'],
  'Haut indice': ['1.6', '1.67', '1.74'],
};

/** Indices compatibles avec un matériau donné (tous, si matériau absent/inconnu). */
export function lensIndicesForMaterial(material?: string): (typeof LENS_INDICES)[number][] {
  const allowed = material ? LENS_MATERIAL_INDICES[material as keyof typeof LENS_MATERIAL_INDICES] : undefined;
  if (!allowed) return [...LENS_INDICES];
  return LENS_INDICES.filter((i) => (allowed as readonly string[]).includes(i.id));
}

/**
 * Tous les types de verres disponibles = 3 types fixes + types personnalisés
 * de l'établissement (Réglages). Sert à peupler les listes déroulantes partout.
 */
export function lensBaseOptions(pricing: LensPricing): { key: string; label: string; price: number }[] {
  const fixed = LENS_BASES.map((b) => ({ key: b.key, label: b.label, price: pricing[b.key] ?? 0 }));
  const custom = (pricing.customTypes ?? []).map((c) => ({ key: c.id, label: c.name, price: c.price }));
  return [...fixed, ...custom];
}

/** Prix d'un type de base (fixe ou personnalisé). */
export function lensBasePrice(pricing: LensPricing, base: string): number {
  if (LENS_BASES.some((b) => b.key === base)) return pricing[base as LensBaseKey] ?? 0;
  return (pricing.customTypes ?? []).find((c) => c.id === base)?.price ?? 0;
}

/** Libellé d'un type de base (fixe ou personnalisé). */
export function lensBaseLabel(pricing: LensPricing, base: string): string {
  const fixed = LENS_BASES.find((b) => b.key === base);
  if (fixed) return fixed.label;
  return (pricing.customTypes ?? []).find((c) => c.id === base)?.name ?? base;
}

/** Prix d'un verre = prix du type de base + somme des traitements choisis. */
export function computeLensPrice(
  pricing: LensPricing,
  base: string,
  treatments: LensTreatmentKey[],
): number {
  return Math.round(treatments.reduce((sum, t) => sum + (pricing[t] ?? 0), lensBasePrice(pricing, base)));
}

/** Libellé lisible d'un verre configuré, ex. « Verre progressif · anti-reflet + photochromique ». */
export function lensLabel(pricing: LensPricing, base: string, treatments: LensTreatmentKey[]): string {
  const baseLabel = lensBaseLabel(pricing, base);
  const treats = treatments
    .map((t) => LENS_TREATMENTS.find((x) => x.key === t)?.label ?? t)
    .join(' + ');
  return treats ? `Verre ${baseLabel.toLowerCase()} · ${treats}` : `Verre ${baseLabel.toLowerCase()}`;
}

export interface LensOrderPriceBreakdown {
  /** Prix des verres (type × indice), pour la paire. */
  base: number;
  /** Prix des traitements choisis, pour la paire. */
  treatments: number;
  total: number;
}

/**
 * Prix d'une commande de verres (paire) : type de base × multiplicateur
 * d'indice + somme des traitements, doublé pour la paire. Formalise le calcul
 * déjà utilisé par le configurateur de commande (même résultat numérique).
 */
export function computeLensOrderPrice(
  pricing: LensPricing,
  input: { lensType: string; index?: LensIndexId; treatments: LensTreatmentKey[] },
): LensOrderPriceBreakdown {
  const indexMult = input.index ? (LENS_INDICES.find((i) => i.id === input.index)?.mult ?? 1) : 1;
  const baseRaw = lensBasePrice(pricing, input.lensType) * indexMult;
  const treatmentsRaw = input.treatments.reduce((sum, t) => sum + (pricing[t] ?? 0), 0);
  return {
    base: Math.round(baseRaw * 2),
    treatments: Math.round(treatmentsRaw * 2),
    // Même expression que l'ancien calcul en ligne : un seul arrondi final,
    // pour un total garanti identique à ce qui était déjà facturé.
    total: Math.round((baseRaw + treatmentsRaw) * 2),
  };
}

/** Référence déterministe d'un verre configuré (upsert idempotent côté serveur). */
export function lensSku(base: string, treatments: LensTreatmentKey[]): string {
  const clean = base.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const suffix = [...treatments].sort().join('-');
  return suffix ? `VERRE-${clean}-${suffix.toUpperCase()}` : `VERRE-${clean}`;
}

/** Requête de configuration d'un verre (caisse/ventes). Base = type fixe ou personnalisé. */
export const lensProductSchema = z.object({
  base: z.string().min(1).max(40),
  treatments: z.array(z.enum(['ar', 'blue', 'photo', 'hard'])).default([]),
});
export type LensProductInput = z.infer<typeof lensProductSchema>;

/**
 * Catégories sans gestion de stock : verres (commandés au labo à chaque vente)
 * et services (consultations, prestations). La caisse ne bloque pas sur le stock.
 */
export const MADE_TO_ORDER_CATEGORIES = ['VERRE', 'SERVICE'] as const;

/** Vrai pour les catégories fabriquées sur commande (stock illimité, non bloquant). */
export function isMadeToOrderCategory(category: string): boolean {
  return (MADE_TO_ORDER_CATEGORIES as readonly string[]).includes(category);
}

/* ---------------- Modèles de messages WhatsApp (par étape de vente) ---------------- */

/** Étapes du parcours de vente pour lesquelles un message peut être envoyé. */
export const SALE_WA_STAGES = [
  { key: 'welcome', label: 'Bienvenue (nouveau client)' },
  { key: 'quote', label: 'Devis créé' },
  { key: 'sale_paid', label: 'Vente encaissée' },
  { key: 'lens_ordered', label: 'Verres commandés' },
  { key: 'lens_ready', label: 'Verres prêts' },
  { key: 'pickup_reminder', label: 'Relance récupération' },
  { key: 'lens_delivered', label: 'Verres livrés / retirés' },
  { key: 'payment_reminder', label: 'Relance paiement' },
  { key: 'followup', label: 'Suivi client' },
  { key: 'renewal', label: 'Renouvellement' },
  { key: 'birthday', label: 'Anniversaire' },
] as const;
export type SaleWaStage = (typeof SALE_WA_STAGES)[number]['key'];

/**
 * Modèles par défaut, un jeu FIGÉ par langue : la langue d'un message dépend
 * de l'établissement (et du choix FR/EN au Rwanda), jamais de la langue de
 * l'interface de l'employé — sinon un même client recevait un jour du
 * français, le lendemain de l'anglais.
 *
 * Variables : {client} {etablissement} {numero} {montant} {paye} {reste}.
 * Une variable notée {nom?} est facultative : si elle est vide, toute sa
 * ligne disparaît (ex. « Reste à payer » quand la vente est soldée).
 */
export const DEFAULT_WA_TEMPLATES_FR: Record<SaleWaStage, string> = {
  welcome: "Bonjour {client},\n\nBienvenue chez *{etablissement}* ! Merci de nous confier votre vue. 👓\n\nEnregistrez ce numéro : nous l’utiliserons pour vous informer de votre dossier et de votre commande.\n\nÀ très bientôt,\nL’équipe {etablissement}",
  pickup_reminder: "Bonjour {client},\n\nPetit rappel : vos lunettes vous attendent chez *{etablissement}*.\nCommande : {numero?}\n\nPassez les récupérer dès que possible. Répondez à ce message si vous avez besoin d’un autre moment.\n\nL’équipe {etablissement}",
  payment_reminder: "Bonjour {client},\n\nPetit rappel de *{etablissement}* concernant votre achat.\nVente : {numero?}\nMontant total : {montant?}\nDéjà réglé : {paye?}\nReste à payer : *{reste?}*\n\nRépondez à ce message pour toute question.\n\nMerci,\nL’équipe {etablissement}",
  quote: "Bonjour {client},\n\nVoici votre devis *{numero}* chez *{etablissement}*.\nMontant : *{montant}*\n\nCe devis reste valable quelques jours. Répondez simplement à ce message pour toute question.\n\nÀ bientôt,\nL’équipe {etablissement}",
  sale_paid: "Bonjour {client},\n\nMerci pour votre achat chez *{etablissement}* !\nVente : {numero?}\nMontant total : *{montant}*\nDéjà réglé : {paye?}\nReste à payer : *{reste?}*\n\nMerci de votre confiance.\nL’équipe {etablissement}",
  lens_ordered: "Bonjour {client},\n\nVos verres sont commandés auprès de notre laboratoire.\nCommande : {numero?}\n\nNous vous prévenons dès qu’ils sont prêts.\nL’équipe {etablissement}",
  lens_ready: "Bonjour {client},\n\nBonne nouvelle : vos lunettes sont prêtes ! 👓\nVous pouvez passer les récupérer chez *{etablissement}*.\nCommande : {numero?}\n\nÀ très bientôt,\nL’équipe {etablissement}",
  lens_delivered: "Bonjour {client},\n\nMerci d’avoir récupéré vos lunettes chez *{etablissement}*.\nSi le confort visuel n’est pas parfait dans les prochains jours, répondez simplement à ce message : nous ferons les ajustements nécessaires.\n\nPrenez soin de votre vue !\nL’équipe {etablissement}",
  renewal: "Bonjour {client},\n\nVotre dernier contrôle de la vue chez *{etablissement}* date déjà de quelque temps. Nous vous conseillons un nouveau bilan visuel pour vérifier que votre correction est toujours adaptée.\n\nRépondez à ce message pour fixer un rendez-vous.\nL’équipe {etablissement}",
  followup: "Bonjour {client},\n\nIci l’équipe de *{etablissement}*. Nous prenons de vos nouvelles : tout se passe bien avec vos lunettes ?\n\nRépondez simplement à ce message pour toute question.\nL’équipe {etablissement}",
  birthday: "Joyeux anniversaire {client} ! 🎉\n\nToute l’équipe de *{etablissement}* vous souhaite une excellente journée.\n\nAu plaisir de vous revoir bientôt !",
};

export const DEFAULT_WA_TEMPLATES_EN: Record<SaleWaStage, string> = {
  welcome: "Hello {client},\n\nWelcome to *{etablissement}*! Thank you for trusting us with your eyesight. 👓\n\nSave this number: we will use it to keep you informed about your file and your order.\n\nSee you soon,\nThe {etablissement} team",
  pickup_reminder: "Hello {client},\n\nA quick reminder: your glasses are waiting for you at *{etablissement}*.\nOrder: {numero?}\n\nPlease come and collect them as soon as possible. Reply to this message if you need another time.\n\nThe {etablissement} team",
  payment_reminder: "Hello {client},\n\nA quick reminder from *{etablissement}* about your purchase.\nSale: {numero?}\nTotal amount: {montant?}\nAlready paid: {paye?}\nBalance due: *{reste?}*\n\nReply to this message if you have any questions.\n\nThank you,\nThe {etablissement} team",
  quote: "Hello {client},\n\nHere is your quote *{numero}* from *{etablissement}*.\nAmount: *{montant}*\n\nThis quote is valid for a few days. Simply reply to this message if you have any questions.\n\nSee you soon,\nThe {etablissement} team",
  sale_paid: "Hello {client},\n\nThank you for your purchase at *{etablissement}*!\nSale: {numero?}\nTotal amount: *{montant}*\nAlready paid: {paye?}\nBalance due: *{reste?}*\n\nThank you for your trust.\nThe {etablissement} team",
  lens_ordered: "Hello {client},\n\nYour lenses have been ordered from our laboratory.\nOrder: {numero?}\n\nWe will let you know as soon as they are ready.\nThe {etablissement} team",
  lens_ready: "Hello {client},\n\nGood news: your glasses are ready! 👓\nYou can collect them at *{etablissement}*.\nOrder: {numero?}\n\nSee you very soon,\nThe {etablissement} team",
  lens_delivered: "Hello {client},\n\nThank you for collecting your glasses at *{etablissement}*.\nIf your vision does not feel perfectly comfortable over the next few days, simply reply to this message and we will make the necessary adjustments.\n\nTake care of your eyesight!\nThe {etablissement} team",
  renewal: "Hello {client},\n\nIt has been a while since your last eye test at *{etablissement}*. We recommend a new eye examination to make sure your correction is still right for you.\n\nReply to this message to book an appointment.\nThe {etablissement} team",
  followup: "Hello {client},\n\nThis is the *{etablissement}* team. We are checking in: is everything going well with your glasses?\n\nSimply reply to this message if you have any questions.\nThe {etablissement} team",
  birthday: "Happy birthday {client}! 🎉\n\nThe whole *{etablissement}* team wishes you a wonderful day.\n\nWe look forward to seeing you soon!",
};

export const DEFAULT_WA_TEMPLATES_PT: Record<SaleWaStage, string> = {
  welcome: "Olá {client},\n\nBem-vindo(a) à *{etablissement}*! Obrigado por nos confiar a sua visão. 👓\n\nGuarde este número: vamos usá-lo para o informar sobre o seu processo e a sua encomenda.\n\nAté breve,\nA equipa {etablissement}",
  pickup_reminder: "Olá {client},\n\nUm pequeno lembrete: os seus óculos estão à sua espera na *{etablissement}*.\nEncomenda: {numero?}\n\nVenha levantá-los assim que possível. Responda a esta mensagem se precisar de outro momento.\n\nA equipa {etablissement}",
  payment_reminder: "Olá {client},\n\nUm pequeno lembrete da *{etablissement}* sobre a sua compra.\nVenda: {numero?}\nValor total: {montant?}\nJá pago: {paye?}\nEm falta: *{reste?}*\n\nResponda a esta mensagem se tiver alguma dúvida.\n\nObrigado,\nA equipa {etablissement}",
  quote: "Olá {client},\n\nAqui está o seu orçamento *{numero}* da *{etablissement}*.\nValor: *{montant}*\n\nEste orçamento é válido durante alguns dias. Responda a esta mensagem se tiver alguma dúvida.\n\nAté breve,\nA equipa {etablissement}",
  sale_paid: "Olá {client},\n\nObrigado pela sua compra na *{etablissement}*!\nVenda: {numero?}\nValor total: *{montant}*\nJá pago: {paye?}\nEm falta: *{reste?}*\n\nObrigado pela sua confiança.\nA equipa {etablissement}",
  lens_ordered: "Olá {client},\n\nAs suas lentes foram encomendadas ao nosso laboratório.\nEncomenda: {numero?}\n\nAvisamos assim que estiverem prontas.\nA equipa {etablissement}",
  lens_ready: "Olá {client},\n\nBoas notícias: os seus óculos estão prontos! 👓\nPode levantá-los na *{etablissement}*.\nEncomenda: {numero?}\n\nAté muito breve,\nA equipa {etablissement}",
  lens_delivered: "Olá {client},\n\nObrigado por levantar os seus óculos na *{etablissement}*.\nSe a visão não estiver perfeitamente confortável nos próximos dias, responda a esta mensagem e faremos os ajustes necessários.\n\nCuide da sua visão!\nA equipa {etablissement}",
  renewal: "Olá {client},\n\nJá passou algum tempo desde o seu último exame visual na *{etablissement}*. Recomendamos um novo exame para confirmar que a sua correção continua adequada.\n\nResponda a esta mensagem para marcar uma consulta.\nA equipa {etablissement}",
  followup: "Olá {client},\n\nFala a equipa da *{etablissement}*. Queremos saber notícias: está tudo bem com os seus óculos?\n\nResponda a esta mensagem se tiver alguma dúvida.\nA equipa {etablissement}",
  birthday: "Feliz aniversário {client}! 🎉\n\nToda a equipa da *{etablissement}* deseja-lhe um excelente dia.\n\nAté breve!",
};

/** Ancien nom, conservé : modèles français. */
export const DEFAULT_WA_TEMPLATES: Record<SaleWaStage, string> = { ...DEFAULT_WA_TEMPLATES_FR };

export type WaMessageLang = 'fr' | 'en' | 'pt';

export const DEFAULT_WA_TEMPLATES_BY_LANG: Record<WaMessageLang, Record<SaleWaStage, string>> = {
  fr: DEFAULT_WA_TEMPLATES_FR,
  en: DEFAULT_WA_TEMPLATES_EN,
  pt: DEFAULT_WA_TEMPLATES_PT,
};

/**
 * Anciens textes par défaut (toutes langues). Beaucoup d'établissements les ont
 * « enregistrés » sans les modifier, parfois dans la langue de l'employé du
 * moment : un modèle enregistré identique à l'un d'eux n'est pas une
 * personnalisation, le nouveau texte par défaut de la bonne langue le remplace.
 */
export const LEGACY_WA_TEMPLATES: readonly string[] = [
  "Bonjour {client}, voici votre devis {numero} chez {etablissement} : {montant}. Il reste valable quelques jours. Cordialement.",
  "Bonjour {client}, nous confirmons votre règlement de {montant} chez {etablissement}. Merci de votre confiance !",
  "Bonjour {client}, vos verres ont bien été commandés chez {etablissement}. Nous vous préviendrons dès leur arrivée.",
  "Bonjour {client}, bonne nouvelle : vos verres sont prêts ! Vous pouvez passer les retirer chez {etablissement}.",
  "Bonjour {client}, merci d’avoir retiré vos verres chez {etablissement}. Prenez soin de votre vue !",
  "Bonjour {client}, votre ordonnance chez {etablissement} arrive à échéance. Pensez à refaire votre bilan visuel : nous serons ravis de vous accueillir.",
  "Bonjour {client}, nous vous contactons concernant votre suivi chez {etablissement}.",
  "Joyeux anniversaire {client} ! 🎉 Toute l’équipe de {etablissement} vous souhaite une excellente journée. Au plaisir de vous revoir bientôt.",
  "Hello {client}, here is your quote {numero} from {etablissement}: {montant}. It remains valid for a few days. Kind regards.",
  "Hello {client}, we confirm your payment of {montant} at {etablissement}. Thank you for your trust!",
  "Hello {client}, your lenses have been ordered at {etablissement}. We'll let you know as soon as they arrive.",
  "Hello {client}, good news: your glasses are ready! You can pick them up at {etablissement}.",
  "Hello {client}, thank you for picking up your glasses at {etablissement}. Take care of your eyesight!",
  "Hello {client}, your prescription from {etablissement} is due for renewal. Remember to book a new eye test: we will be happy to see you.",
  "Hello {client}, we are contacting you about your follow-up at {etablissement}.",
  "Happy birthday {client}! 🎉 The whole team at {etablissement} wishes you a wonderful day. We look forward to seeing you soon.",
  "Olá {client}, aqui está o seu orçamento {numero} na {etablissement}: {montant}. É válido durante alguns dias. Com os melhores cumprimentos.",
  "Olá {client}, confirmamos o seu pagamento de {montant} na {etablissement}. Obrigado pela confiança!",
  "Olá {client}, as suas lentes foram encomendadas na {etablissement}. Avisamos assim que chegarem.",
  "Olá {client}, boas notícias: os seus óculos estão prontos! Pode levantá-los na {etablissement}.",
  "Olá {client}, obrigado por levantar os seus óculos na {etablissement}. Cuide da sua visão!",
  "Olá {client}, a sua receita na {etablissement} está a chegar ao fim da validade. Marque um novo exame visual: teremos todo o gosto em recebê-lo.",
  "Olá {client}, contactamo-lo a propósito do seu acompanhamento na {etablissement}.",
  "Feliz aniversário {client}! 🎉 Toda a equipa da {etablissement} deseja-lhe um excelente dia. Até breve!",
];

/** Langues des messages clients bilingues, par pays (première = par défaut). */
export const WA_MESSAGE_LANGS_BY_COUNTRY: Partial<Record<string, readonly WaMessageLang[]>> = {
  RW: ['en', 'fr'],
};

/**
 * Langues dans lesquelles l'établissement écrit à ses clients : deux au
 * Rwanda, sinon la langue du pays (français par défaut).
 */
export function waLangsForCountry(countryCode?: string | null): readonly WaMessageLang[] {
  const bilingual = countryCode ? WA_MESSAGE_LANGS_BY_COUNTRY[countryCode] : undefined;
  if (bilingual) return bilingual;
  const c = SUPPORTED_COUNTRIES.find((x) => x.code === countryCode);
  return [(c?.locale as WaMessageLang | undefined) ?? 'fr'];
}

/**
 * Langue des modèles enregistrés à la racine de `whatsappTemplates` ; la
 * version anglaise d'un établissement bilingue est rangée sous `en`.
 */
export function waRootLang(countryCode?: string | null): WaMessageLang {
  const langs = waLangsForCountry(countryCode);
  return langs.length > 1 ? (langs.find((l) => l !== 'en') ?? langs[0]!) : langs[0]!;
}

/** Modèle à utiliser pour une étape et une langue : personnalisé s'il existe, sinon le défaut. */
export function resolveWaTemplate(
  templates: WhatsappTemplates | null | undefined,
  stage: SaleWaStage,
  lang: WaMessageLang,
  countryCode?: string | null,
): string {
  const root = waRootLang(countryCode);
  const custom = lang === root ? templates?.[stage] : lang === 'en' ? templates?.en?.[stage] : undefined;
  const usable = custom && custom.trim() && !LEGACY_WA_TEMPLATES.includes(custom.trim()) ? custom : null;
  return usable ?? DEFAULT_WA_TEMPLATES_BY_LANG[lang][stage];
}

export const whatsappTemplatesSchema = z
  .object({
    welcome: z.string().max(1000),
    pickup_reminder: z.string().max(1000),
    payment_reminder: z.string().max(1000),
    quote: z.string().max(1000),
    sale_paid: z.string().max(1000),
    lens_ordered: z.string().max(1000),
    lens_ready: z.string().max(1000),
    lens_delivered: z.string().max(1000),
    renewal: z.string().max(1000),
    followup: z.string().max(1000),
    birthday: z.string().max(1000),
    /** Version anglaise des modèles (établissements bilingues, ex. Rwanda). */
    en: z
      .object({
        welcome: z.string().max(1000),
        pickup_reminder: z.string().max(1000),
        payment_reminder: z.string().max(1000),
        quote: z.string().max(1000),
        sale_paid: z.string().max(1000),
        lens_ordered: z.string().max(1000),
        lens_ready: z.string().max(1000),
        lens_delivered: z.string().max(1000),
        renewal: z.string().max(1000),
        followup: z.string().max(1000),
        birthday: z.string().max(1000),
      })
      .partial(),
  })
  .partial();
export type WhatsappTemplates = z.infer<typeof whatsappTemplatesSchema>;

/** Remplace les variables {xxx} d'un modèle par leurs valeurs (vides si absentes). */
/* ---------------- Relances de renouvellement (console fondateur) ---------------- */

/**
 * Variables disponibles dans le message de relance. Même syntaxe `{variable}`
 * que les modèles WhatsApp de vente, remplies par `fillWaTemplate`.
 */
export const RENEWAL_TEMPLATE_VARIABLES = [
  { key: 'etablissement', label: "Nom de l'établissement" },
  { key: 'offre', label: "Nom de l'offre" },
  { key: 'echeance', label: "Date d'échéance" },
  { key: 'delai', label: 'Délai (« dans 3 jours », « dépassée depuis 2 jours »)' },
  { key: 'montant', label: "Prix de l'offre" },
  { key: 'lien', label: 'Lien de renouvellement' },
] as const;

export const DEFAULT_RENEWAL_TEMPLATE = [
  'Bonjour, ici l’équipe OculoSaaS 👋',
  '',
  // « échéance {delai} » se lit juste dans les deux sens : « échéance dans
  // 3 jours » comme « échéance dépassée depuis 2 jours ». « Arrive à échéance
  // {delai} » aurait donné « arrive à échéance il y a 2 jours ».
  'Abonnement *{offre}* de *{etablissement}* : échéance {delai} ({echeance}).',
  '',
  'Pour continuer à utiliser OculoSaaS sans interruption, vous pouvez le renouveler ici : {lien}',
  '',
  'Montant : {montant}. Une question ? Répondez simplement à ce message.',
].join('\n');

/** Plafond du message : au-delà, le lien wa.me devient trop long pour certains navigateurs. */
export const RENEWAL_TEMPLATE_MAX = 1000;

export const renewalTemplateSchema = z.object({
  template: z.string().trim().min(1, 'Le message ne peut pas être vide').max(RENEWAL_TEMPLATE_MAX),
});

/* ---------------- Annonces produit (nouveautés) ---------------- */

export const AnnouncementKind = {
  FEATURE: 'FEATURE',
  IMPROVEMENT: 'IMPROVEMENT',
  FIX: 'FIX',
} as const;
export type AnnouncementKind = (typeof AnnouncementKind)[keyof typeof AnnouncementKind];

export const ANNOUNCEMENT_KINDS = Object.values(AnnouncementKind) as [
  AnnouncementKind,
  ...AnnouncementKind[],
];

export const ANNOUNCEMENT_KIND_LABELS: Record<AnnouncementKind, string> = {
  FEATURE: 'Nouveauté',
  IMPROVEMENT: 'Amélioration',
  FIX: 'Correctif',
};

/** Au plus 6 visuels : au-delà, personne ne les regarde et la fiche devient lourde. */
export const ANNOUNCEMENT_MAX_IMAGES = 6;

export const announcementUpsertSchema = z.object({
  kind: z.enum(ANNOUNCEMENT_KINDS).default('FEATURE'),
  title: z.string().trim().min(3, 'Titre trop court').max(160),
  body: z.string().trim().min(10, 'Décrivez la nouveauté en quelques lignes').max(4000),
  images: z.array(z.string().max(2_000_000)).max(ANNOUNCEMENT_MAX_IMAGES).default([]),
  whatsappMessage: z.string().max(1500).optional().or(z.literal('')),
  linkedinPost: z.string().max(3000).optional().or(z.literal('')),
});
export type AnnouncementUpsertInput = z.infer<typeof announcementUpsertSchema>;

/**
 * Texte WhatsApp par défaut d'une annonce.
 *
 * Un lien wa.me ne transporte que du texte : l'image ne peut pas être jointe,
 * elle est donc donnée en lien, que WhatsApp transforme en aperçu.
 */
/**
 * Vrai si le visuel est une adresse publique, donc partageable hors de
 * l'application. Faux pour une image encodée dans l'annonce elle-même.
 */
export function isShareableImageUrl(url?: string | null): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

export function defaultAnnouncementWhatsapp(
  kind: AnnouncementKind,
  title: string,
  body: string,
  imageUrl?: string | null,
): string {
  const badge = kind === 'FIX' ? '🛠️' : kind === 'IMPROVEMENT' ? '✨' : '🚀';
  return [
    `${badge} *${ANNOUNCEMENT_KIND_LABELS[kind]} OculoSaaS — ${title}*`,
    '',
    body.trim(),
    // Seule une adresse http(s) est partageable. Un visuel encodé dans
    // l'annonce — une data URL, produite quand le stockage d'images n'est pas
    // disponible — donnerait un « lien » de plusieurs centaines de milliers de
    // caractères : illisible dans WhatsApp, et bien au-delà de ce qu'un lien
    // wa.me peut transporter.
    ...(isShareableImageUrl(imageUrl) ? ['', `Aperçu : ${imageUrl}`] : []),
  ].join('\n');
}

/** Texte LinkedIn par défaut. Pas de gras : LinkedIn n'interprète aucun balisage. */
export function defaultAnnouncementLinkedin(
  kind: AnnouncementKind,
  title: string,
  body: string,
): string {
  return [
    `${ANNOUNCEMENT_KIND_LABELS[kind]} OculoSaaS : ${title}`,
    '',
    body.trim(),
    '',
    '#optique #opticien #SaaS #OculoSaaS',
  ].join('\n');
}

export function fillWaTemplate(tpl: string, vars: Record<string, string | number>): string {
  const val = (k: string) => (vars[k] != null ? String(vars[k]).trim() : '');
  return tpl
    .split('\n')
    // {nom?} vide : la ligne entière n'a plus de sens, on la retire.
    .filter((line) => ![...line.matchAll(/\{(\w+)\?\}/g)].some((m) => !val(m[1]!)))
    .join('\n')
    // Variable vide : on retire aussi l'espace qui la précède (« Bonjour {client}, » → « Bonjour, »).
    .replace(/ ?\{(\w+)\??\}/g, (all, k: string) => {
      const v = val(k);
      return v ? all.replace(/\{.*\}/, () => v) : '';
    });
}

/** Barème par défaut (repli quand l'établissement n'a rien configuré). */
export const DEFAULT_LENS_PRICING: LensPricing = {
  unifocal: 15000,
  progressif: 45000,
  degressif: 30000,
  ar: 5000,
  blue: 8000,
  photo: 15000,
  hard: 3000,
};

export const brandingUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  logoUrl: imageData,
  /** Situation géographique (adresse ou lien de carte). */
  location: z.string().max(200).optional(),
  /** Contact de l'entreprise (affichable sur les documents). */
  contactPhone: z.string().max(40).optional(),
  contactEmail: z.string().max(120).optional(),
  /** Taux de TVA de l'établissement, en pourcentage (0 = exonéré). */
  vatRate: z.number().min(0).max(100).optional(),
  invoiceSettings: invoiceSettingsSchema.optional(),
  /** Tarifs verres/traitements de l'établissement. */
  lensPricing: lensPricingSchema.optional(),
  /** Investissement initial (projection d'amortissement, page Finance). */
  initialInvestment: z.number().nonnegative().optional(),
  /** Modèles de messages WhatsApp par étape de vente. */
  whatsappTemplates: whatsappTemplatesSchema.optional(),
  /** Réglages métier optique (validité ordonnance, relances, garantie, fidélité). */
  opticalSettings: opticalSettingsSchema.partial().optional(),
});
export type BrandingUpdateInput = z.infer<typeof brandingUpdateSchema>;

/* ============================================================
 * TYPES DE RÉPONSE PARTAGÉS
 * ============================================================ */

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  username: string | null;
  firstName: string;
  lastName: string;
  photoUrl: string | null;
  roleId: string;
  /** Identifiant stable du rôle (ex: "admin", "opticien") — sûr à comparer. */
  roleCode: string;
  /** Libellé affiché : personnalisable par l'établissement, ne pas comparer. */
  roleName: string;
  permissions: string[];
  branchIds: string[];
  allBranches: boolean;
  tenantName: string;
  tenantLogoUrl: string | null;
  /** Devise de l'établissement (XOF, CVE, AOA, MZN…) — pilote tout l'affichage monétaire. */
  tenantCurrency: string;
  /** Pays ISO-2 : sert à proposer les bons moyens d'encaissement en caisse. */
  tenantCountryCode: string | null;
  /** Situation géographique + contact de l'établissement (documents). */
  tenantLocation: string | null;
  tenantContactPhone: string | null;
  tenantContactEmail: string | null;
  /** Taux de TVA de l'établissement en pourcentage (null = défaut 18 %). */
  tenantVatRate: number | null;
  /** Personnalisation des factures/devis (couleur, mentions légales…). */
  tenantInvoiceSettings: InvoiceSettings | null;
  /** Tarifs verres/traitements de l'établissement (null = barème par défaut). */
  tenantLensPricing: LensPricing | null;
  /** Modèles de messages WhatsApp par étape (null = modèles par défaut). */
  tenantWhatsappTemplates: WhatsappTemplates | null;
  /** Réglages métier optique (validité ordonnance, garantie, fidélité). */
  tenantOpticalSettings: OpticalSettings;
  /** Vrai uniquement pour l'éditeur du SaaS (console plateforme, MRR…). */
  isPlatformOperator: boolean;
  /** Vrai une fois l'adresse email confirmée. */
  emailVerified: boolean;
  /** Établissement démo (visite guidée "Découvrir OculoSaaS") : données factices. */
  tenantIsDemo: boolean;
}

export const verifyEmailSchema = z.object({ token: z.string().min(10) });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

/* ============================================================
 * OCULO PARTNERS — programme d'affiliation (Phase 1)
 * ============================================================ */

export const PartnerStatus = {
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  REJECTED: 'REJECTED',
} as const;
export type PartnerStatus = (typeof PartnerStatus)[keyof typeof PartnerStatus];

export const PartnerTierCode = {
  AMBASSADOR: 'AMBASSADOR',
  PARTNER_PRO: 'PARTNER_PRO',
  PARTNER_EXPERT: 'PARTNER_EXPERT',
} as const;
export type PartnerTierCode = (typeof PartnerTierCode)[keyof typeof PartnerTierCode];

export const PartnerLeadStatus = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  DEMO: 'DEMO',
  TRIAL: 'TRIAL',
  SUBSCRIBED: 'SUBSCRIBED',
  LOST: 'LOST',
} as const;
export type PartnerLeadStatus = (typeof PartnerLeadStatus)[keyof typeof PartnerLeadStatus];

export const PartnerCommissionStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  PAYABLE: 'PAYABLE',
  PAID: 'PAID',
  CANCELLED: 'CANCELLED',
  REVERSED: 'REVERSED',
} as const;
export type PartnerCommissionStatus =
  (typeof PartnerCommissionStatus)[keyof typeof PartnerCommissionStatus];

/** Durée par défaut d'une attribution (clic → inscription), en jours. */
export const DEFAULT_ATTRIBUTION_DAYS = 90;

/** Nom du cookie / clé localStorage posés à la visite d'un lien de parrainage. */
export const PARTNER_REF_STORAGE_KEY = 'oculo-partner-ref';
/** Identifiant anonyme de visiteur, généré côté client et envoyé au clic. */
export const PARTNER_VISITOR_STORAGE_KEY = 'oculo-partner-visitor';

export const partnerSignupSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  email: z.string().email(),
  whatsapp: whatsappSchema,
  countryCode: z.string().length(2).optional(),
  city: z.string().max(80).optional(),
  password: passwordSchema,
  payoutMethod: z.string().max(40).optional(),
  payoutDetails: z.record(z.string(), z.string().max(200)).optional(),
  acceptedTerms: z.literal(true, {
    errorMap: () => ({ message: 'Les conditions du programme doivent être acceptées' }),
  }),
});
export type PartnerSignupInput = z.infer<typeof partnerSignupSchema>;

export const partnerLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type PartnerLoginInput = z.infer<typeof partnerLoginSchema>;

/** Mise à jour du profil par le partenaire lui-même — jamais le statut, le
 * niveau ou le code de parrainage (réservés à l'opérateur, voir platform.routes). */
export const partnerProfileUpdateSchema = z.object({
  firstName: z.string().min(1).max(80).optional(),
  lastName: z.string().min(1).max(80).optional(),
  email: z.string().email().optional(),
  whatsapp: whatsappSchema.optional(),
  countryCode: z.string().length(2).optional().or(z.literal('')),
  city: z.string().max(80).optional().or(z.literal('')),
  payoutMethod: z.string().max(40).optional().or(z.literal('')),
  payoutDetails: z.record(z.string(), z.string().max(200)).optional(),
});
export type PartnerProfileUpdateInput = z.infer<typeof partnerProfileUpdateSchema>;

export const partnerChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type PartnerChangePasswordInput = z.infer<typeof partnerChangePasswordSchema>;

/** Enregistrement d'un clic sur un lien de parrainage (`/?ref=CODE`), avant inscription. */
export const partnerTrackSchema = z.object({
  referralCode: z.string().min(1).max(40),
  visitorId: z.string().min(1).max(100),
});
export type PartnerTrackInput = z.infer<typeof partnerTrackSchema>;

export const partnerLeadCreateSchema = z.object({
  establishmentName: z.string().min(1).max(160),
  contactName: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().email().optional().or(z.literal('')),
  countryCode: z.string().length(2).optional(),
  city: z.string().max(80).optional(),
});
export type PartnerLeadCreateInput = z.infer<typeof partnerLeadCreateSchema>;

export const partnerLeadUpdateSchema = z.object({
  status: z.enum(['NEW', 'CONTACTED', 'DEMO', 'TRIAL', 'SUBSCRIBED', 'LOST']).optional(),
  contactName: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().email().optional().or(z.literal('')),
});
export type PartnerLeadUpdateInput = z.infer<typeof partnerLeadUpdateSchema>;

/** Règle de commission (admin) : montant fixe par offre + niveau partenaire. */
export const partnerCommissionRuleUpsertSchema = z.object({
  planCode: z.enum(['STARTER', 'STANDARD', 'GROWTH']),
  tier: z.enum(['AMBASSADOR', 'PARTNER_PRO', 'PARTNER_EXPERT']),
  amount: z.number().nonnegative(),
  currency: z.string().length(3).default('XOF'),
  isActive: z.boolean().default(true),
});
export type PartnerCommissionRuleUpsertInput = z.infer<typeof partnerCommissionRuleUpsertSchema>;

export const partnerUpdateStatusSchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED']),
});
export const partnerUpdateTierSchema = z.object({
  tier: z.enum(['AMBASSADOR', 'PARTNER_PRO', 'PARTNER_EXPERT']),
});

export const partnerCommissionActionSchema = z.object({
  action: z.enum(['APPROVE', 'CANCEL', 'REVERSE', 'MARK_PAID']),
  note: z.string().max(300).optional(),
});
export type PartnerCommissionActionInput = z.infer<typeof partnerCommissionActionSchema>;

/** Session partenaire authentifiée (renvoyée au frontend OculoPartners). */
export interface PartnerAuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  whatsapp: string;
  countryCode: string | null;
  city: string | null;
  payoutMethod: string | null;
  status: PartnerStatus;
  tier: PartnerTierCode;
  referralCode: string;
  referralLink: string;
}

export interface PartnerAuthResponse {
  accessToken: string;
  partner: PartnerAuthUser;
}

/** Tableau de bord partenaire : chiffres agrégés sur la période choisie. */
export interface PartnerDashboardStats {
  leadsTotal: number;
  customersTotal: number;
  customersActive: number;
  conversionRatePct: number;
  commissionPending: number;
  commissionApproved: number;
  commissionPaid: number;
  commissionTotal: number;
  currency: string;
}

/* ============================================================
 * TUNNEL D'ACTIVATION — qualification, offre, paiement, onboarding
 * ============================================================ */

/**
 * Parcours commercial obligatoire : plus aucune création de compte libre.
 *
 * L'établissement est créé à l'étape « informations », mais SANS période
 * d'accès : le garde d'abonnement refuse déjà tout accès dès que
 * `currentPeriodEnd` est dépassé (voir auth-guard). Seule la confirmation du
 * paiement ouvre l'espace. Le tunnel ne crée donc jamais d'accès gratuit, même
 * transitoire.
 */

export const ActivationStep = {
  ACTIVITY: 'ACTIVITY',
  NEEDS: 'NEEDS',
  PLAN: 'PLAN',
  INFORMATION: 'INFORMATION',
  PAYMENT: 'PAYMENT',
  DONE: 'DONE',
} as const;
export type ActivationStep = (typeof ActivationStep)[keyof typeof ActivationStep];

export const ACTIVATION_STEP_ORDER: ActivationStep[] = [
  ActivationStep.ACTIVITY,
  ActivationStep.NEEDS,
  ActivationStep.PLAN,
  ActivationStep.INFORMATION,
  ActivationStep.PAYMENT,
];

export const ACTIVATION_STEP_LABELS: Record<ActivationStep, string> = {
  ACTIVITY: 'Votre activité',
  NEEDS: 'Vos besoins',
  PLAN: 'Votre formule',
  INFORMATION: 'Vos informations',
  PAYMENT: 'Paiement',
  DONE: 'Terminé',
};

export const ACTIVATION_STEP_COUNT = ACTIVATION_STEP_ORDER.length;

/** Numéro d'étape affiché (« Étape 2 sur 5 »). 0 quand le tunnel est terminé. */
export function activationStepNumber(step: ActivationStep): number {
  return ACTIVATION_STEP_ORDER.indexOf(step) + 1;
}

/* ------------------------------ Étape 1 ------------------------------ */

export const STRUCTURE_TYPES = [
  { value: 'INDEPENDENT', label: 'Opticien indépendant' },
  { value: 'SHOP', label: "Boutique d'optique" },
  { value: 'MULTI_SHOP', label: 'Plusieurs boutiques' },
  { value: 'CENTER', label: 'Centre / structure spécialisée' },
  { value: 'OTHER', label: 'Autre' },
] as const;
export type StructureType = (typeof STRUCTURE_TYPES)[number]['value'];

/** Tranches de taille. `minBranches` sert au calcul de l'offre recommandée. */
export const BRANCH_COUNTS = [
  { value: 'ONE', label: '1', minBranches: 1 },
  { value: 'TWO', label: '2', minBranches: 2 },
  { value: 'THREE_FIVE', label: '3-5', minBranches: 3 },
  { value: 'SIX_TEN', label: '6-10', minBranches: 6 },
  { value: 'TEN_PLUS', label: '+10', minBranches: 11 },
] as const;
export type BranchCount = (typeof BRANCH_COUNTS)[number]['value'];

/* ------------------------------ Étape 2 ------------------------------ */

export const ACTIVATION_NEEDS = [
  { value: 'STOCK', label: 'Gestion du stock' },
  { value: 'SALES', label: 'Gestion des ventes' },
  { value: 'CUSTOMERS', label: 'Gestion des clients' },
  { value: 'LENS_ORDERS', label: 'Commandes de verres' },
  { value: 'PAYMENTS', label: 'Encaissements' },
  { value: 'REPORTS', label: 'Rapports & analyses' },
  { value: 'EMPLOYEES', label: 'Gestion des employés' },
  { value: 'MULTI_SHOP', label: 'Gestion multi-boutiques' },
  { value: 'MONITORING', label: "Suivi de l'activité" },
] as const;
export type ActivationNeed = (typeof ACTIVATION_NEEDS)[number]['value'];

/* --------------------------- Offre recommandée --------------------------- */

export interface PlanRecommendation {
  planCode: PlanDef['code'];
  /** Phrase expliquant le choix : une recommandation muette n'inspire rien. */
  reason: string;
}

/**
 * Offre conseillée d'après les réponses.
 *
 * Le nombre de magasins tranche en premier : c'est la seule limite DURE du
 * catalogue (2 pour Starter, 5 pour Standard). Recommander une offre qu'un
 * magasin dépasserait dès le premier jour serait une promesse intenable. Les
 * besoins ne peuvent ensuite que monter d'un cran, jamais redescendre.
 */
export function recommendPlan(
  _branches: BranchCount | null,
  _needs: ActivationNeed[],
  _structure?: StructureType | null,
): PlanRecommendation {
  // Une seule offre, tout inclus : elle convient à toutes les organisations.
  return {
    planCode: 'STARTER',
    reason: 'Une seule offre, tout inclus : magasins et utilisateurs illimités.',
  };
}

/* ------------------------------ Schémas ------------------------------ */

export const activationActivitySchema = z.object({
  structureType: z.enum(['INDEPENDENT', 'SHOP', 'MULTI_SHOP', 'CENTER', 'OTHER']),
  branchCount: z.enum(['ONE', 'TWO', 'THREE_FIVE', 'SIX_TEN', 'TEN_PLUS']),
  country: z.string().min(2).max(2),
});
export type ActivationActivityInput = z.infer<typeof activationActivitySchema>;

export const activationNeedsSchema = z.object({
  needs: z
    .array(
      z.enum([
        'STOCK',
        'SALES',
        'CUSTOMERS',
        'LENS_ORDERS',
        'PAYMENTS',
        'REPORTS',
        'EMPLOYEES',
        'MULTI_SHOP',
        'MONITORING',
      ]),
    )
    .min(1, 'Choisissez au moins un besoin'),
});
export type ActivationNeedsInput = z.infer<typeof activationNeedsSchema>;

export const activationPlanSchema = z.object({
  planCode: z.enum(['STARTER', 'STANDARD', 'GROWTH']),
  // Aligne sur BillingCycle : pas de cycle annuel dans le catalogue.
  billingCycle: z.enum(['MONTHLY', 'QUARTERLY', 'SEMIANNUAL']).default('MONTHLY'),
});
export type ActivationPlanInput = z.infer<typeof activationPlanSchema>;

export const activationInformationSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  establishmentName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(6).max(30),
  // Indicatif international OBLIGATOIRE : c'est par ce numero que l'equipe
  // rappelle le client pour configurer son espace, et un numero sans indicatif
  // est injoignable depuis un autre pays — donc inutilisable. Meme regle qu'a
  // l'inscription classique, une seule definition pour les deux parcours.
  whatsapp: whatsappSchema,
  email: z.string().email(),
  country: z.string().min(2).max(2),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  password: passwordSchema,
  wantsStockImport: z.boolean().default(false),
  hasExistingData: z.boolean().default(false),
});
export type ActivationInformationInput = z.infer<typeof activationInformationSchema>;

/* ------------------------------ Rappel ------------------------------ */

/** Demande de rappel : volontairement minimale, pour ne pas décourager. */
export const CALLBACK_MOMENTS = [
  { value: 'MORNING', label: 'Matin' },
  { value: 'AFTERNOON', label: 'Après-midi' },
  { value: 'EVENING', label: 'Soir' },
] as const;
export type CallbackMoment = (typeof CALLBACK_MOMENTS)[number]['value'];

export const callbackRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  moment: z.enum(['MORNING', 'AFTERNOON', 'EVENING']),
});
export type CallbackRequestInput = z.infer<typeof callbackRequestSchema>;

/* ---------------------------- Suivi marketing ---------------------------- */

/** Événements du tunnel, nommés comme attendu par les outils publicitaires. */
export const ACTIVATION_EVENTS = [
  'activation_started',
  'activity_completed',
  'needs_completed',
  'plan_selected',
  'information_completed',
  'payment_started',
  'payment_success',
  'payment_failed',
  'trial_started',
  'bank_transfer_requested',
  'booking_started',
  'booking_completed',
  'whatsapp_clicked',
  'callback_requested',
  'activation_completed',
] as const;
export type ActivationEventName = (typeof ACTIVATION_EVENTS)[number];

/* ==========================================================================
 * FACTURATION DE L'ÉDITEUR (console fondateur)
 *
 * Vocabulaire tenu dans tout le module, parce que trois montants différents se
 * ressemblent et qu'un seul mot pour les trois rend les écrans faux :
 *   - total      : ce que le client doit  (subtotal - discount + tax)
 *   - amountPaid : ce qui a été encaissé
 *   - balance    : total - amountPaid, TOUJOURS dérivé, jamais stocké
 * ========================================================================== */

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Espèces',
  WAVE: 'Wave',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN Mobile Money',
  MOOV_MONEY: 'Moov Money',
  FREE_MONEY: 'Free Money',
  CARD: 'Carte bancaire',
  CHEQUE: 'Chèque',
  MPESA: 'M-Pesa',
  EMOLA: 'e-Mola',
  MKESH: 'mKesh',
  MULTICAIXA: 'Multicaixa Express',
  UNITEL_MONEY: 'Unitel Money',
  VINTI4: 'Vinti4',
  AIRTEL_MONEY: 'Airtel Money',
  BANK_TRANSFER: 'Virement bancaire',
  OTHER: 'Autre',
};

/** Moyens de règlement proposés pour une facture d'abonnement (§6). */
export const PLATFORM_PAYMENT_METHODS: PaymentMethod[] = [
  PaymentMethod.WAVE,
  PaymentMethod.ORANGE_MONEY,
  PaymentMethod.MTN_MOMO,
  PaymentMethod.MOOV_MONEY,
  PaymentMethod.CARD,
  PaymentMethod.BANK_TRANSFER,
  PaymentMethod.CASH,
  PaymentMethod.OTHER,
];

export const SubInvoiceKind = {
  INVOICE: 'INVOICE',
  CREDIT_NOTE: 'CREDIT_NOTE',
} as const;
export type SubInvoiceKind = (typeof SubInvoiceKind)[keyof typeof SubInvoiceKind];

export type InvoiceTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const SUB_INVOICE_STATUS_META: Record<
  SubInvoiceStatus,
  { label: string; tone: InvoiceTone }
> = {
  PENDING: { label: 'En attente', tone: 'warning' },
  PARTIALLY_PAID: { label: 'Partiellement payée', tone: 'info' },
  PAID: { label: 'Payée', tone: 'success' },
  FAILED: { label: 'Échouée', tone: 'danger' },
  CANCELLED: { label: 'Annulée', tone: 'neutral' },
  REFUNDED: { label: 'Remboursée', tone: 'neutral' },
  PARTIALLY_REFUNDED: { label: 'Partiellement remboursée', tone: 'info' },
  VOID: { label: 'Annulée', tone: 'neutral' },
};

/**
 * « En retard » n'est PAS un statut stocké : c'est une facture encore due dont
 * l'échéance est passée. Le déduire évite une tâche de fond qui ferait vieillir
 * les lignes en base, et garantit que l'affichage ne peut pas être périmé.
 */
export const INVOICE_FILTERS = [
  'all',
  'PENDING',
  'PARTIALLY_PAID',
  'PAID',
  'overdue',
  'CANCELLED',
  'REFUNDED',
] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export const INVOICE_FILTER_LABELS: Record<InvoiceFilter, string> = {
  all: 'Toutes',
  PENDING: 'En attente',
  PARTIALLY_PAID: 'Partielles',
  PAID: 'Payées',
  overdue: 'En retard',
  CANCELLED: 'Annulées',
  REFUNDED: 'Remboursées',
};

/** Périodes du tableau de bord facturation (§4). */
export const BILLING_PERIODS = ['7d', '30d', '3m', '6m', '12m', 'custom'] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export const BILLING_PERIOD_LABELS: Record<BillingPeriod, string> = {
  '7d': '7 jours',
  '30d': '30 jours',
  '3m': '3 mois',
  '6m': '6 mois',
  '12m': '12 mois',
  custom: 'Personnalisée',
};

export const BILLING_PERIOD_DAYS: Record<Exclude<BillingPeriod, 'custom'>, number> = {
  '7d': 7,
  '30d': 30,
  '3m': 90,
  '6m': 182,
  '12m': 365,
};

/* ------------------------------ Paramètres ------------------------------ */

export const billingSettingsSchema = z.object({
  legalName: z.string().trim().max(160).optional().nullable(),
  tradeName: z.string().trim().max(160).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  country: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(160).optional().nullable(),
  website: z.string().trim().max(200).optional().nullable(),
  taxId: z.string().trim().max(80).optional().nullable(),
  registrationNumber: z.string().trim().max(80).optional().nullable(),
  defaultCurrency: z.string().trim().min(3).max(3).optional(),
  paymentTerms: z.string().trim().max(500).optional().nullable(),
  paymentDetails: z.string().trim().max(1000).optional().nullable(),
  logoUrl: z.string().trim().max(2000).optional().nullable(),
  footerNote: z.string().trim().max(500).optional().nullable(),
  whatsappNumber: z.string().trim().max(30).optional().nullable(),
  autoSendOnPayment: z.boolean().optional(),
  remindBeforeDue: z.boolean().optional(),
  remindAfterDue: z.boolean().optional(),
  sendPaymentConfirmation: z.boolean().optional(),
  remindBeforeDays: z.coerce.number().int().min(1).max(30).optional(),
  invoiceWhatsappTemplate: z.string().trim().max(1500).optional().nullable(),
  reminderBeforeTemplate: z.string().trim().max(1500).optional().nullable(),
  reminderDueTemplate: z.string().trim().max(1500).optional().nullable(),
  reminderAfterTemplate: z.string().trim().max(1500).optional().nullable(),
});
export type BillingSettingsInput = z.infer<typeof billingSettingsSchema>;

/* ------------------------- Gabarits WhatsApp (§16-18) ------------------------- */

export const INVOICE_TEMPLATE_VARS = [
  'nom',
  'etablissement',
  'facture',
  'montant',
  'devise',
  'statut',
  'debut',
  'fin',
  'echeance',
  'solde',
] as const;

export const DEFAULT_INVOICE_WA_TEMPLATE = [
  'Bonjour {nom},',
  '',
  'Merci pour votre paiement et votre confiance envers OculoSaaS.',
  '',
  'Voici votre facture *{facture}* concernant votre abonnement OculoSaaS.',
  '',
  'Montant : *{montant}*',
  'Statut : *{statut}*',
  'Période : *{debut} – {fin}*',
  '',
  'Merci d’utiliser OculoSaaS, votre logiciel de gestion pour opticiens.',
  'https://oculosaas.com',
].join('\n');

export const DEFAULT_REMINDER_BEFORE_TEMPLATE = [
  'Bonjour {nom},',
  '',
  'Votre abonnement OculoSaaS arrive à échéance le {echeance}.',
  '',
  'Montant à régler : *{montant}* (facture {facture}).',
  '',
  'Pour éviter toute interruption, vous pouvez le renouveler dès maintenant.',
].join('\n');

export const DEFAULT_REMINDER_DUE_TEMPLATE = [
  'Bonjour {nom},',
  '',
  'Votre abonnement OculoSaaS arrive à échéance aujourd’hui.',
  '',
  'Montant à régler : *{montant}* (facture {facture}).',
].join('\n');

export const DEFAULT_REMINDER_AFTER_TEMPLATE = [
  'Bonjour {nom},',
  '',
  'Votre abonnement OculoSaaS est actuellement en attente de renouvellement.',
  '',
  'Solde restant : *{solde}* (facture {facture}, échéance {echeance}).',
  '',
  'Répondez à ce message si vous souhaitez notre aide pour le régler.',
].join('\n');

export type InvoiceMessageKind = 'invoice' | 'before' | 'due' | 'after';

export const DEFAULT_INVOICE_TEMPLATES: Record<InvoiceMessageKind, string> = {
  invoice: DEFAULT_INVOICE_WA_TEMPLATE,
  before: DEFAULT_REMINDER_BEFORE_TEMPLATE,
  due: DEFAULT_REMINDER_DUE_TEMPLATE,
  after: DEFAULT_REMINDER_AFTER_TEMPLATE,
};

/* ------------------------- Création manuelle (§6) ------------------------- */

const invoiceMoneySchema = z.coerce
  .number()
  .min(0, 'Montant négatif impossible')
  .max(1_000_000_000);

export const invoiceItemInputSchema = z.object({
  description: z.string().trim().min(2, 'Désignation requise').max(300),
  periodLabel: z.string().trim().max(120).optional().nullable(),
  quantity: z.coerce.number().min(0.01, 'Quantité invalide').max(100_000).default(1),
  unitPrice: invoiceMoneySchema,
});
export type InvoiceItemInput = z.infer<typeof invoiceItemInputSchema>;

export const manualInvoiceSchema = z
  .object({
    tenantId: z.string().min(1, 'Établissement requis'),
    // Coordonnées : préremplies depuis l'établissement, modifiables, puis
    // FIGÉES sur la facture émise.
    billingName: z.string().trim().max(160).optional().nullable(),
    billingContact: z.string().trim().max(160).optional().nullable(),
    billingWhatsapp: z.string().trim().max(30).optional().nullable(),
    billingEmail: z.string().trim().max(160).optional().nullable(),
    billingAddress: z.string().trim().max(300).optional().nullable(),
    billingCity: z.string().trim().max(120).optional().nullable(),
    billingCountry: z.string().trim().max(120).optional().nullable(),

    items: z.array(invoiceItemInputSchema).min(1, 'Au moins une ligne'),
    discount: invoiceMoneySchema.default(0),
    tax: invoiceMoneySchema.default(0),
    currency: z.string().trim().min(3).max(3).default('XOF'),

    // Abonnement rattaché (optionnel) : si un nombre de mois est indiqué, le
    // règlement de la facture prolonge l'abonnement d'autant.
    planId: z.string().optional().nullable(),
    periodStart: z.string().optional().nullable(),
    periodEnd: z.string().optional().nullable(),
    periodMonths: z.coerce.number().int().min(0).max(60).default(0),

    issueDate: z.string().optional().nullable(),
    dueDate: z.string().optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),

    // Règlement éventuel enregistré dans le même geste (§21).
    payment: z
      .object({
        amount: invoiceMoneySchema,
        method: z.nativeEnum(PaymentMethod),
        reference: z.string().trim().max(120).optional().nullable(),
        paidAt: z.string().optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
      })
      .optional()
      .nullable(),
  })
  .refine(
    (v) => {
      const subtotal = v.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
      return v.discount <= subtotal;
    },
    { message: 'La remise dépasse le sous-total', path: ['discount'] },
  )
  .refine((v) => !v.payment || v.payment.amount > 0, {
    message: 'Le montant du règlement doit être supérieur à zéro',
    path: ['payment', 'amount'],
  });
export type ManualInvoiceInput = z.infer<typeof manualInvoiceSchema>;

/** Calcul du total, partagé par le formulaire et le serveur (§10). */
export function invoiceTotals(input: {
  items: { quantity: number; unitPrice: number }[];
  discount?: number;
  tax?: number;
}): { subtotal: number; discount: number; tax: number; total: number } {
  const subtotal = input.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
  const discount = input.discount ?? 0;
  const tax = input.tax ?? 0;
  return { subtotal, discount, tax, total: Math.max(0, subtotal - discount + tax) };
}

/* -------------------- Encaissement, remboursement, avoir -------------------- */

export const recordPaymentSchema = z.object({
  amount: invoiceMoneySchema.refine((v) => v > 0, 'Montant requis'),
  method: z.nativeEnum(PaymentMethod),
  reference: z.string().trim().max(120).optional().nullable(),
  paidAt: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const refundSchema = z.object({
  amount: invoiceMoneySchema.refine((v) => v > 0, 'Montant requis'),
  reason: z.string().trim().min(3, 'Motif requis').max(500),
  method: z.nativeEnum(PaymentMethod).optional().nullable(),
  reference: z.string().trim().max(120).optional().nullable(),
  refundedAt: z.string().optional().nullable(),
});
export type RefundInput = z.infer<typeof refundSchema>;

export const cancelInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Motif requis').max(500),
});
export type CancelInvoiceInput = z.infer<typeof cancelInvoiceSchema>;

/* ------------------------------ Journal (§19) ------------------------------ */

export const INVOICE_EVENT_LABELS: Record<string, string> = {
  CREATED: 'Facture créée',
  PAYMENT_RECORDED: 'Paiement enregistré',
  PAID: 'Paiement confirmé',
  WHATSAPP_PREPARED: 'Message WhatsApp préparé',
  WHATSAPP_SENT: 'Facture envoyée sur WhatsApp',
  EMAIL_SENT: 'Facture envoyée par e-mail',
  REMINDER_SENT: 'Relance envoyée',
  CANCELLED: 'Facture annulée',
  REFUNDED: 'Remboursement enregistré',
  CREDIT_NOTE_ISSUED: 'Avoir émis',
  UPDATED: 'Facture modifiée',
};

/* ==========================================================================
 * SYNCHRONISATION HORS-LIGNE — protocole appareil <-> serveur
 *
 * Chaque operation porte un identifiant cree sur l'appareil (`opId`). Le
 * serveur le garde : une operation renvoyee recoit le resultat deja obtenu,
 * sans etre rejouee. C'est l'idempotence qui empeche les doublons.
 * ========================================================================== */

export const SYNC_OP_KINDS = ['SALE_CREATE', 'STOCK_ADJUST'] as const;
export type SyncOpKind = (typeof SYNC_OP_KINDS)[number];

/** Nombre maximal d'operations par envoi : borne la taille d'une requete. */
export const SYNC_PUSH_MAX = 50;

export const syncOperationSchema = z.object({
  opId: z.string().uuid(),
  kind: z.enum(SYNC_OP_KINDS),
  entityId: z.string().uuid().optional(),
  payload: z.record(z.unknown()),
  /** Instant ou l'utilisateur a agi, sur l'appareil (ISO 8601). */
  createdAt: z.string().datetime(),
});
export type SyncOperationInput = z.infer<typeof syncOperationSchema>;

export const syncPushSchema = z.object({
  deviceId: z.string().min(8).max(64),
  operations: z.array(syncOperationSchema).min(1).max(SYNC_PUSH_MAX),
});
export type SyncPushInput = z.infer<typeof syncPushSchema>;

/**
 * Issue d'une operation cote serveur.
 * - APPLIED  : appliquee (ou deja appliquee lors d'un envoi precedent).
 * - REJECTED : refusee pour une raison metier ou de droits. DEFINITIF : la
 *              renvoyer donnerait le meme refus. A montrer au gerant.
 * - RETRY    : non traitee (operation concurrente en cours, panne
 *              transitoire). L'appareil la renverra plus tard.
 */
export type SyncOpOutcome = 'APPLIED' | 'REJECTED' | 'RETRY';

export interface SyncOpResult {
  opId: string;
  outcome: SyncOpOutcome;
  /** Donnees utiles a l'appareil (ex. numero definitif de la vente). */
  result?: Record<string, unknown>;
  error?: string;
}

/**
 * Devise et pays effectifs d'un établissement. Le pays est fixé à l'inscription
 * d'après l'indicatif WhatsApp ; un établissement créé quand son pays n'était pas
 * encore desservi (France, Rwanda…) est resté sans pays, donc en FCFA par défaut.
 * On le déduit alors du numéro, comme le fait l'inscription aujourd'hui.
 */
export function tenantCurrencyInfo(tenant: {
  countryCode?: string | null;
  currency?: string | null;
  whatsappPhone?: string | null;
}): { countryCode: string | null; currency: string } {
  if (tenant.countryCode) return { countryCode: tenant.countryCode, currency: tenant.currency || 'XOF' };
  const c = tenant.whatsappPhone ? countryFromPhone(tenant.whatsappPhone) : undefined;
  if (c) return { countryCode: c.code, currency: c.currency };
  return { countryCode: null, currency: tenant.currency || 'XOF' };
}

export * from './oculotrack.js';
export * from './oculorx.js';
export * from './oculolab.js';
