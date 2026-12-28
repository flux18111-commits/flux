import type { Prisma } from '@prisma/client';
import {
  FIRST_FIELD_ID,
  type FieldDefinitionDto,
  type FieldType,
  type FieldUsageInput,
} from '@flux/shared';

/** Shared by the service, the import and the seed (no Nest dependencies). */

export type Db = Prisma.TransactionClient;

export const withUsages = {
  usages: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} satisfies Prisma.FieldDefinitionInclude;

export type DefinitionRow = Prisma.FieldDefinitionGetPayload<{ include: typeof withUsages }>;

export const usagesOf = (row: DefinitionRow): FieldUsageInput[] =>
  row.usages.map((u) => ({ module: u.module, functionalArea: u.functionalArea }));

export const usageData = (usages: readonly FieldUsageInput[]) =>
  usages.map((u, position) => ({ ...u, position }));

export function toDto(row: DefinitionRow): FieldDefinitionDto {
  return {
    id: row.id,
    fieldId: row.fieldId,
    name: row.name,
    fieldType: row.fieldType as FieldType,
    source: row.source,
    sourceReference: row.sourceReference,
    isActive: row.isActive,
    usages: usagesOf(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What the audit log records. */
export function snapshot(row: DefinitionRow) {
  return {
    name: row.name,
    fieldType: row.fieldType,
    source: row.source,
    sourceReference: row.sourceReference,
    isActive: row.isActive,
    usages: usagesOf(row)
      .map((u) => `${u.module} › ${u.functionalArea}`)
      .join('; '),
  };
}

/** "10001 Company Name" for the audit log. */
export const auditLabel = (row: { fieldId: number; name: string }) => `${row.fieldId} ${row.name}`;

export const nextFieldId = (highest: number | null | undefined) =>
  Math.max(FIRST_FIELD_ID - 1, highest ?? 0) + 1;

/** One writer at a time, so two cannot take the same generated Field ID. */
export async function lockFieldDefinitions(tx: Db): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('flux:field-definitions'))`;
}
