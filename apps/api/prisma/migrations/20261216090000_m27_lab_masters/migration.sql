-- M27: Units, Parameter, Test Method, Calculation Operator and Limit Operator masters. Global
-- lab reference data (no tenant_id), managed by the super admin; the rows are loaded by the seed
-- (prisma/data/lab-masters) or a spreadsheet import, not by this migration. Test parameters
-- (service type template lines) may now point at a parameter, method and unit.

-- AlterTable
ALTER TABLE "test_parameters" ADD COLUMN     "display_group" TEXT,
ADD COLUMN     "fraction" TEXT,
ADD COLUMN     "lab_method_id" UUID,
ADD COLUMN     "lab_parameter_id" UUID,
ADD COLUMN     "lab_unit_id" UUID;

-- CreateTable
CREATE TABLE "lab_units" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "dimension" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_parameters" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "short_form" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_parameters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_test_methods" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_test_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_calculation_operators" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "operand_requirement" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_calculation_operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_limit_operators" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "required_values" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_limit_operators_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lab_units_code_key" ON "lab_units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "lab_parameters_code_key" ON "lab_parameters"("code");

-- CreateIndex
CREATE INDEX "lab_parameters_category_idx" ON "lab_parameters"("category");

-- CreateIndex
CREATE UNIQUE INDEX "lab_test_methods_code_key" ON "lab_test_methods"("code");

-- CreateIndex
CREATE UNIQUE INDEX "lab_calculation_operators_code_key" ON "lab_calculation_operators"("code");

-- CreateIndex
CREATE UNIQUE INDEX "lab_limit_operators_code_key" ON "lab_limit_operators"("code");

-- CreateIndex
CREATE INDEX "test_parameters_lab_parameter_id_idx" ON "test_parameters"("lab_parameter_id");

-- CreateIndex
CREATE INDEX "test_parameters_lab_method_id_idx" ON "test_parameters"("lab_method_id");

-- CreateIndex
CREATE INDEX "test_parameters_lab_unit_id_idx" ON "test_parameters"("lab_unit_id");

-- AddForeignKey
ALTER TABLE "test_parameters" ADD CONSTRAINT "test_parameters_lab_parameter_id_fkey" FOREIGN KEY ("lab_parameter_id") REFERENCES "lab_parameters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_parameters" ADD CONSTRAINT "test_parameters_lab_method_id_fkey" FOREIGN KEY ("lab_method_id") REFERENCES "lab_test_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_parameters" ADD CONSTRAINT "test_parameters_lab_unit_id_fkey" FOREIGN KEY ("lab_unit_id") REFERENCES "lab_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One record per unit symbol, parameter, method and operator: duplicates differ only by case.
CREATE UNIQUE INDEX "lab_units_symbol_lower_key" ON "lab_units"(lower("symbol"));
CREATE UNIQUE INDEX "lab_parameters_name_lower_key" ON "lab_parameters"(lower("name"));
CREATE UNIQUE INDEX "lab_test_methods_name_lower_key" ON "lab_test_methods"(lower("name"));
CREATE UNIQUE INDEX "lab_calculation_operators_symbol_lower_key" ON "lab_calculation_operators"(lower("symbol"));
CREATE UNIQUE INDEX "lab_limit_operators_symbol_lower_key" ON "lab_limit_operators"(lower("symbol"));

-- Codes are stored upper-case: letters, digits and dashes ("UNT-061", "MET-059").
ALTER TABLE "lab_units" ADD CONSTRAINT "lab_units_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "lab_parameters" ADD CONSTRAINT "lab_parameters_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "lab_test_methods" ADD CONSTRAINT "lab_test_methods_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "lab_calculation_operators" ADD CONSTRAINT "lab_calculation_operators_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "lab_limit_operators" ADD CONSTRAINT "lab_limit_operators_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "lab_calculation_operators" ADD CONSTRAINT "lab_calculation_operators_type_check" CHECK ("type" IN ('Arithmetic', 'Grouping', 'Function'));
ALTER TABLE "lab_limit_operators" ADD CONSTRAINT "lab_limit_operators_type_check" CHECK ("type" IN ('Comparison', 'Range', 'Logical'));

-- Every organisation reads these (pickers on test parameters); only the owner connection writes.
GRANT SELECT ON "lab_units", "lab_parameters", "lab_test_methods", "lab_calculation_operators", "lab_limit_operators" TO flux_app;
