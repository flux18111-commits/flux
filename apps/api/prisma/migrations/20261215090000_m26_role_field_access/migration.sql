-- M26: Field access per role. A row restricts one field of one record type for a role to
-- "view" (read-only) or "hidden"; fields without a row are editable, so existing roles keep
-- full access.

-- CreateTable
CREATE TABLE "role_field_access" (
    "tenant_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "access" TEXT NOT NULL,

    CONSTRAINT "role_field_access_pkey" PRIMARY KEY ("role_id","entity","field")
);

-- CreateIndex
CREATE INDEX "role_field_access_tenant_id_idx" ON "role_field_access"("tenant_id");

-- AddForeignKey
ALTER TABLE "role_field_access" ADD CONSTRAINT "role_field_access_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_field_access" ADD CONSTRAINT "role_field_access_role_id_tenant_id_fkey" FOREIGN KEY ("role_id", "tenant_id") REFERENCES "roles"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the two restrictions are stored; "edit" is the absence of a row.
ALTER TABLE "role_field_access" ADD CONSTRAINT "role_field_access_access_check"
    CHECK ("access" IN ('view', 'hidden'));
ALTER TABLE "role_field_access" ADD CONSTRAINT "role_field_access_entity_check"
    CHECK ("entity" IN ('client', 'vessel', 'sample', 'lab-report'));

GRANT SELECT, INSERT, DELETE ON "role_field_access" TO flux_app;
ALTER TABLE "role_field_access" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "role_field_access"
    USING ("tenant_id" = app_current_tenant()) WITH CHECK ("tenant_id" = app_current_tenant());
