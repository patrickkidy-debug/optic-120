-- Ordonnance ophtalmo ou bilan de test de vue fait en magasin.
ALTER TABLE "OpticalPrescription" ADD COLUMN IF NOT EXISTS "kind" TEXT DEFAULT 'ORDONNANCE';
ALTER TABLE "OpticalPrescription" ADD COLUMN IF NOT EXISTS "odAcuitySc" TEXT;
ALTER TABLE "OpticalPrescription" ADD COLUMN IF NOT EXISTS "ogAcuitySc" TEXT;
