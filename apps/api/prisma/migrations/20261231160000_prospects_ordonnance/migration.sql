-- Prospect qui a déjà une ordonnance (et sa photo envoyée depuis le formulaire).
ALTER TABLE "ShopLead" ADD COLUMN IF NOT EXISTS "hasPrescription" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ShopLead" ADD COLUMN IF NOT EXISTS "prescriptionPhoto" TEXT;
