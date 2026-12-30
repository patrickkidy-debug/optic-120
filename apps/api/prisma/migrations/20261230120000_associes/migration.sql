-- Associés et leur part du résultat net mensuel (page Finance).
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "partners" JSONB;
