-- M28: Field Definitions, the central field catalogue. Global platform data (no tenant_id),
-- managed by the super admin; the rows are loaded by the seed (prisma/data/field-definitions.csv)
-- or a spreadsheet import, not by this migration.

-- CreateTable
CREATE TABLE "field_definitions" (
    "id" UUID NOT NULL,
    "field_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "field_type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "source_reference" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "field_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_usages" (
    "id" UUID NOT NULL,
    "field_definition_id" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "functional_area" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "field_definitions_field_id_key" ON "field_definitions"("field_id");

-- CreateIndex
CREATE INDEX "field_usages_field_definition_id_idx" ON "field_usages"("field_definition_id");

-- CreateIndex
CREATE INDEX "field_usages_module_functional_area_idx" ON "field_usages"("module", "functional_area");

-- AddForeignKey
ALTER TABLE "field_usages" ADD CONSTRAINT "field_usages_field_definition_id_fkey" FOREIGN KEY ("field_definition_id") REFERENCES "field_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A field is used once per module and functional area, ignoring case.
CREATE UNIQUE INDEX "field_usages_once_key" ON "field_usages"("field_definition_id", lower("module"), lower("functional_area"));

ALTER TABLE "field_definitions" ADD CONSTRAINT "field_definitions_field_id_range" CHECK ("field_id" BETWEEN 10001 AND 999999);

-- Platform data: only the owner connection reads or writes it, so no grant to flux_app.
