-- Prospects venus des publicités (formulaire public « test de vue gratuit »).
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "leadFormKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Tenant_leadFormKey_key" ON "Tenant"("leadFormKey");

CREATE TABLE IF NOT EXISTS "ShopLead" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT,
    "phone" TEXT NOT NULL,
    "phoneNormalized" TEXT,
    "area" TEXT,
    "preferredTime" TEXT,
    "message" TEXT,
    "source" TEXT NOT NULL DEFAULT 'AUTRE',
    "campaign" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "lastCallAt" TIMESTAMP(3),
    "nextCallAt" TIMESTAMP(3),
    "appointmentAt" TIMESTAMP(3),
    "notes" TEXT,
    "customerId" TEXT,
    "submissions" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShopLead_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ShopLead_tenantId_phoneNormalized_key" ON "ShopLead"("tenantId", "phoneNormalized");
CREATE INDEX IF NOT EXISTS "ShopLead_tenantId_status_idx" ON "ShopLead"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "ShopLead_tenantId_createdAt_idx" ON "ShopLead"("tenantId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "ShopLead" ADD CONSTRAINT "ShopLead_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Même verrou que les autres tables (API publique de Supabase) : RLS sans règle.
ALTER TABLE "ShopLead" ENABLE ROW LEVEL SECURITY;
