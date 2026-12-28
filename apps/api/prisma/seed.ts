import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  LAB_MASTERS,
  LAB_MASTER_KINDS,
  emailSchema,
  passwordSchema,
  type GeoImportResultDto,
} from '@flux/shared';
import { hashPassword } from '../src/modules/auth/password';
import {
  FIELD_DEFINITION_IMPORT,
  applyFieldDefinitions,
  planFieldDefinitions,
} from '../src/modules/field-definitions/field-definition-import';
import {
  applyCountries,
  applyPorts,
  planCountries,
  planPorts,
} from '../src/modules/geo/geo-import';
import { readSpreadsheet } from '../src/modules/geo/spreadsheet';
import {
  applyLabMasters,
  importSpec,
  planLabMasters,
} from '../src/modules/lab-masters/lab-master-import';
import { delegate } from '../src/modules/lab-masters/lab-master-store';

/**
 * Idempotent seed: running `npm run db:seed` repeatedly is always safe. Master types and their
 * default values are created once by the M21 migration (not here), so values the super admin
 * deletes are never recreated. Countries and ports are loaded from prisma/data only while their
 * tables are empty, so later imports and deactivations by the super admin are never undone.
 */
/** The first platform administrator. Tenants and their admins are created through the API. */
async function seedBootstrapAdmin(prisma: PrismaClient): Promise<void> {
  const { FLUX_ADMIN_EMAIL, FLUX_ADMIN_PASSWORD, FLUX_ADMIN_NAME } = process.env;
  if (!FLUX_ADMIN_EMAIL || !FLUX_ADMIN_PASSWORD) {
    console.log('Bootstrap admin skipped: set FLUX_ADMIN_EMAIL and FLUX_ADMIN_PASSWORD.');
    return;
  }
  const email = emailSchema.parse(FLUX_ADMIN_EMAIL);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    // Never overwrite an existing account's password or flags on re-seed.
    console.log(`Bootstrap admin ${email} already exists; left unchanged.`);
    return;
  }
  const password = passwordSchema.parse(FLUX_ADMIN_PASSWORD);
  await prisma.user.create({
    data: {
      email,
      name: FLUX_ADMIN_NAME?.trim() || 'Platform Administrator',
      passwordHash: await hashPassword(password),
      // Platform operator: belongs to no tenant and creates tenants and their admins.
      isPlatformAdmin: true,
    },
  });
  console.log(`Bootstrap admin ${email} created.`);
}

function report(
  what: string,
  result: Pick<GeoImportResultDto, 'created' | 'errors' | 'rows'> & { currenciesCreated?: number },
): void {
  console.log(
    `${what}: ${result.created} created` +
      (result.currenciesCreated ? ` (with ${result.currenciesCreated} currencies)` : '') +
      (result.errors ? `, ${result.errors} rows skipped` : ''),
  );
  for (const row of result.rows.filter((r) => r.status === 'error').slice(0, 20)) {
    console.log(`  row ${row.row} ${row.label}: ${row.message}`);
  }
}

/**
 * Countries (with their currencies) and ports: ISO 3166 / ISO 4217 and the UN/LOCODE port list,
 * loaded through the same code as Platform → Countries & ports → Import.
 */
async function seedGeo(prisma: PrismaClient): Promise<void> {
  const data = join(__dirname, 'data');
  const options = { maxWait: 10_000, timeout: 300_000 };
  if ((await prisma.country.count()) === 0) {
    const sheet = await readSpreadsheet(await readFile(join(data, 'countries.csv')), 'countries');
    await prisma.$transaction(async (tx) => {
      const plan = await planCountries(tx, sheet);
      await applyCountries(tx, plan);
      report('Countries', plan.result);
    }, options);
  } else {
    console.log('Countries already loaded; left unchanged.');
  }
  if ((await prisma.port.count()) === 0) {
    const sheet = await readSpreadsheet(await readFile(join(data, 'ports.csv')), 'ports');
    await prisma.$transaction(async (tx) => {
      const plan = await planPorts(tx, sheet);
      await applyPorts(tx, plan);
      report('Ports', plan.result);
    }, options);
  } else {
    console.log('Ports already loaded; left unchanged.');
  }
}

/**
 * Units, parameters, test methods and operators (M27): the FLUX Units & Parameters Masters
 * workbook, one CSV per sheet, loaded through the same code as the import, while each is empty.
 */
async function seedLabMasters(prisma: PrismaClient): Promise<void> {
  const data = join(__dirname, 'data', 'lab-masters');
  for (const kind of LAB_MASTER_KINDS) {
    const label = LAB_MASTERS[kind].label;
    if ((await delegate(prisma, kind).count()) > 0) {
      console.log(`${label} already loaded; left unchanged.`);
      continue;
    }
    const sheet = await readSpreadsheet(
      await readFile(join(data, `${kind}.csv`)),
      importSpec(kind),
    );
    await prisma.$transaction(async (tx) => {
      const plan = await planLabMasters(tx, kind, sheet);
      await applyLabMasters(tx, plan);
      report(label, plan.result);
    });
  }
}

/**
 * Field definitions (M28): the FLUX Field Definitions Catalogue, one row per usage, loaded
 * through the same code as the import, while the table is empty.
 */
async function seedFieldDefinitions(prisma: PrismaClient): Promise<void> {
  if ((await prisma.fieldDefinition.count()) > 0) {
    console.log('Field definitions already loaded; left unchanged.');
    return;
  }
  const file = await readFile(join(__dirname, 'data', 'field-definitions.csv'));
  const sheet = await readSpreadsheet(file, FIELD_DEFINITION_IMPORT);
  await prisma.$transaction(
    async (tx) => {
      const plan = await planFieldDefinitions(tx, sheet);
      await applyFieldDefinitions(tx, plan);
      report('Field definitions', plan.result);
    },
    { maxWait: 10_000, timeout: 300_000 },
  );
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedBootstrapAdmin(prisma);
    await seedGeo(prisma);
    await seedLabMasters(prisma);
    await seedFieldDefinitions(prisma);
    console.log('Seed complete.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
