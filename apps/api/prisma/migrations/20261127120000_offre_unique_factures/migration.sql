-- Offre unique : un client ne doit plus pouvoir régler un ancien tarif.
--
-- Les factures créées automatiquement quand un client a cliqué « Payer »
-- (toutes sauf celles « créées manuellement » depuis la console) et jamais
-- réglées gardaient
-- l'ancien montant (7 500, 12 000, 30 000…) et restaient payables depuis la
-- page Abonnement. Elles sont annulées : le client paie désormais 10 000 FCFA
-- par mois depuis cette page. Rien n'est supprimé (historique conservé).
--
-- Ne sont PAS touchées :
--  - les factures émises à la main depuis la console fondateur ;
--  - celles qui ont déjà reçu un acompte ;
--  - celles dont le client a déclaré un paiement direct (Mobile Money ou
--    virement) encore à confirmer : il a déjà payé, le fondateur confirme.
WITH stale AS (
  SELECT i."id"
  FROM "SubscriptionInvoice" i
  WHERE i."status" IN ('PENDING', 'FAILED')
    AND i."kind" = 'INVOICE'
    AND i."amountPaid" = 0
    AND NOT EXISTS (
      SELECT 1 FROM "InvoiceEvent" e
      WHERE e."invoiceId" = i."id"
        AND e."type" = 'CREATED'
        AND e."message" LIKE 'Facture créée manuellement%'
    )
    AND NOT EXISTS (
      SELECT 1 FROM "SubscriptionPayment" p
      WHERE p."invoiceId" = i."id"
        AND p."provider" = 'manual'
        AND p."status" = 'PENDING'
    )
),
cancelled AS (
  UPDATE "SubscriptionInvoice" i
  SET "status" = 'CANCELLED',
      "cancelledAt" = NOW(),
      "cancelReason" = 'Remplacée par l''offre unique à 10 000 FCFA/mois'
  FROM stale
  WHERE i."id" = stale."id"
  RETURNING i."id"
)
INSERT INTO "InvoiceEvent" ("id", "invoiceId", "type", "message", "createdAt")
SELECT gen_random_uuid()::text, "id", 'CANCELLED',
       'Facture annulée — remplacée par l''offre unique à 10 000 FCFA/mois', NOW()
FROM cancelled;
