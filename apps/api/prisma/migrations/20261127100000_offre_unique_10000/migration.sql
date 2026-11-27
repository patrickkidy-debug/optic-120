-- Offre unique OculoSaaS : 10 000 FCFA/mois, toutes les fonctionnalités,
-- magasins et utilisateurs illimités. Remplace Starter, Standard et Growth.
--
-- L'offre garde le code interne STARTER (référencé par l'inscription, les
-- règles de commission partenaires et les sessions d'activation) : seuls son
-- nom, son prix, ses limites et sa description changent. Le seed (lancé après
-- les migrations au démarrage) écrit les mêmes valeurs depuis PLAN_CATALOG.

-- 1. L'offre STARTER devient l'offre unique.
UPDATE "SubscriptionPlan"
SET "name" = 'OculoSaaS',
    "description" = 'Toutes les fonctionnalités, magasins et utilisateurs illimités.',
    "priceMonthly" = 10000,
    "maxUsers" = NULL,
    "maxBranches" = NULL,
    "maxPatients" = NULL,
    "maxSales" = NULL,
    "features" = '["Magasins illimités","Utilisateurs illimités","Caisse, ventes et devis","Stock et inventaire","Clients, patients et ordonnances","Assurances","Commandes de verres et OculoLab","Dépenses, rapports et statistiques","Rôles et permissions","Support WhatsApp"]'::jsonb,
    "sortOrder" = 1,
    "isActive" = true,
    "updatedAt" = NOW()
WHERE "code" = 'STARTER';

-- 2. Tous les abonnés passent sur l'offre unique. La période déjà payée est
--    conservée (currentPeriodEnd inchangé) ; le prochain paiement est à 10 000.
--    Les factures déjà émises gardent leur montant.
UPDATE "Subscription"
SET "planId" = (SELECT "id" FROM "SubscriptionPlan" WHERE "code" = 'STARTER'),
    "updatedAt" = NOW()
WHERE "planId" <> (SELECT "id" FROM "SubscriptionPlan" WHERE "code" = 'STARTER')
  AND EXISTS (SELECT 1 FROM "SubscriptionPlan" WHERE "code" = 'STARTER');

-- 3. Les anciennes offres ne sont plus proposées.
UPDATE "SubscriptionPlan"
SET "isActive" = false, "updatedAt" = NOW()
WHERE "code" <> 'STARTER' AND "isActive" = true;

-- 4. Inscriptions guidées en cours : elles visaient une ancienne offre.
UPDATE "ActivationSession"
SET "planCode" = 'STARTER'
WHERE "planCode" IS NOT NULL AND "planCode" <> 'STARTER';

-- 5. Brouillon d'annonce « Janvier 2027 » (jamais publié) : l'offre unique
--    s'applique dès maintenant, le texte ne doit plus parler de janvier.
UPDATE "Announcement"
SET "title" = 'Nouveau : une seule offre à 10 000 FCFA/mois, tout inclus',
    "body" = 'OculoSaaS passe à une offre unique : 10 000 FCFA par mois, à la place des trois offres Starter, Standard et Growth.

Ce qui change pour vous :
• Un seul prix, simple : 10 000 FCFA par mois.
• Toutes les fonctionnalités incluses : caisse et ventes, stock et inventaire, patients et ordonnances, assurances, commandes de verres et OculoLab, dépenses, rapports et statistiques, rôles et permissions.
• Magasins et utilisateurs illimités.
• Plus besoin de choisir ni de changer d''offre pour débloquer une fonction.

La période que vous avez déjà payée reste valable jusqu''à son terme. À votre prochain paiement, vous réglez simplement 10 000 FCFA par mois.

Une question ? Écrivez-nous sur WhatsApp, l''équipe vous répond.',
    "whatsappMessage" = '✨ *OculoSaaS — Une seule offre, tout inclus*

*10 000 FCFA/mois*, toutes les fonctionnalités, magasins et utilisateurs illimités, à la place des offres Starter, Standard et Growth.

✅ Caisse, ventes, stock, patients, ordonnances, assurances
✅ Commandes de verres, OculoLab, dépenses, rapports
✅ Plus besoin de changer d''offre pour débloquer une fonction

Votre période déjà payée reste valable ; le nouveau tarif s''applique à votre prochain paiement.
Une question ? Répondez à ce message.',
    "linkedinPost" = 'OculoSaaS simplifie ses tarifs.

Une seule offre : 10 000 FCFA par mois, toutes les fonctionnalités incluses, magasins et utilisateurs illimités. Les offres Starter, Standard et Growth sont remplacées.

Chaque optique accède à la caisse, aux ventes, au stock, aux patients et ordonnances, aux assurances, aux commandes de verres, à OculoLab, au suivi des dépenses et aux rapports, sans avoir à changer d''offre.

#optique #opticien #SaaS #OculoSaaS',
    "updatedAt" = NOW()
WHERE "title" = 'Janvier 2027 : une seule offre à 10 000 FCFA/mois, tout inclus'
  AND "publishedAt" IS NULL;
