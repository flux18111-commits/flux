import { randomUUID } from 'node:crypto';
import {
  FIELD_DEFINITION_COLUMNS,
  FIRST_FIELD_ID,
  GEO_IMPORT_ROW_LIMIT,
  MAX_FIELD_ID,
  fieldDefinitionInputSchema,
  fieldUsageKey,
  type FieldDefinitionImportResultDto,
  type FieldUsageInput,
  type GeoImportRowDto,
} from '@flux/shared';
import type { Sheet } from '../geo/spreadsheet';
import {
  auditLabel,
  nextFieldId,
  usageData,
  usagesOf,
  withUsages,
  type Db,
  type DefinitionRow,
} from './field-definition-store';

/**
 * Field definition imports: one row per usage, so a field used in two places has two rows with
 * the same Field ID. A row is matched by Field ID, or without one by name, module and functional
 * area. Imports add usages and change definitions; they never remove or delete anything.
 */

export const FIELD_DEFINITION_IMPORT = {
  what: 'field definitions',
  columns: FIELD_DEFINITION_COLUMNS,
};

interface Values {
  name: string;
  fieldType: string;
  source: string;
  /** Undefined: the file has no such column, so it is left unchanged. */
  sourceReference?: string | null;
  isActive?: boolean;
}

/** The rows of one definition. */
interface Group {
  row: number;
  fieldId?: number;
  match?: DefinitionRow;
  values: Values;
  usages: FieldUsageInput[];
}

export interface FieldDefinitionPlan {
  creates: (Values & { id: string; fieldId: number; usages: FieldUsageInput[] })[];
  updates: {
    id: string;
    data: Partial<Values>;
    /** Usages to add after the existing ones. */
    addUsages: (FieldUsageInput & { position: number })[];
  }[];
  result: FieldDefinitionImportResultDto;
}

const YES = ['yes', 'y', 'true', '1'];
const NO = ['no', 'n', 'false', '0'];
const VALUE_KEYS = ['name', 'fieldType', 'source', 'sourceReference', 'isActive'] as const;

const usageId = (name: string, usage: FieldUsageInput) =>
  `${name.toLowerCase()}|${fieldUsageKey(usage)}`;

export async function planFieldDefinitions(db: Db, sheet: Sheet): Promise<FieldDefinitionPlan> {
  const existing = await db.fieldDefinition.findMany({ include: withUsages });
  const byFieldId = new Map(existing.map((d) => [d.fieldId, d]));
  const byUsage = new Map<string, DefinitionRow>();
  for (const d of existing) for (const u of usagesOf(d)) byUsage.set(usageId(d.name, u), d);

  const errors: GeoImportRowDto[] = [];
  const groups = new Map<string, Group>();

  for (const row of sheet.rows) {
    const cell = (key: string) => row.values[key]?.replace(/\s+/g, ' ').trim();
    const label = [cell('fieldId'), cell('name')].filter(Boolean).join(' ') || `Row ${row.row}`;
    const error = (message: string) =>
      errors.push({ row: row.row, label, status: 'error', message, changes: [] });

    const rawId = cell('fieldId');
    const fieldId = rawId ? Number(rawId) : undefined;
    if (
      fieldId !== undefined &&
      !(Number.isInteger(fieldId) && fieldId >= FIRST_FIELD_ID && fieldId <= MAX_FIELD_ID)
    ) {
      error(`Field ID must be a number from ${FIRST_FIELD_ID} to ${MAX_FIELD_ID}, or blank`);
      continue;
    }
    const active = cell('active')?.toLowerCase();
    if (active && !YES.includes(active) && !NO.includes(active)) {
      error('Active must be Yes or No');
      continue;
    }
    const reference = cell('sourceReference');
    const parsed = fieldDefinitionInputSchema.safeParse({
      name: cell('name'),
      fieldType: cell('fieldType'),
      source: cell('source'),
      // The catalogue writes "—" for "no reference".
      sourceReference: reference === '—' ? '' : reference,
      usages: [{ module: cell('module'), functionalArea: cell('functionalArea') }],
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const key = String(issue.path.at(-1));
      const column = FIELD_DEFINITION_COLUMNS.find((c) => c.key === key)?.label;
      error(column ? `${column}: ${issue.message}` : issue.message);
      continue;
    }
    const { usages, ...rest } = parsed.data;
    const usage = usages[0]!;
    const values: Values = { ...rest, ...(active && { isActive: YES.includes(active) }) };

    const match = fieldId ? byFieldId.get(fieldId) : byUsage.get(usageId(values.name, usage));
    const key = fieldId
      ? `id:${fieldId}`
      : match
        ? `id:${match.fieldId}`
        : `new:${usageId(values.name, usage)}`;
    const namesake = byUsage.get(usageId(values.name, usage));
    if (namesake && !match) {
      error(`${auditLabel(namesake)} is already in this module and functional area`);
      continue;
    }
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        row: row.row,
        fieldId: fieldId ?? match?.fieldId,
        match,
        values,
        usages: [usage],
      });
      continue;
    }
    if (VALUE_KEYS.some((k) => group.values[k] !== values[k])) {
      error(`Differs from row ${group.row}, which has the same field, in more than its usage`);
    } else if (group.usages.some((u) => fieldUsageKey(u) === fieldUsageKey(usage))) {
      error('This module and functional area is repeated for the same field');
    } else {
      group.usages.push(usage);
    }
  }

  const creates: FieldDefinitionPlan['creates'] = [];
  const updates: FieldDefinitionPlan['updates'] = [];
  const changed: GeoImportRowDto[] = [];
  const touched = new Set<string>();
  let unchanged = 0;
  // New fields without an ID are numbered after every ID in use or given in the file.
  let highest = Math.max(
    0,
    ...byFieldId.keys(),
    ...[...groups.values()].map((g) => g.fieldId ?? 0),
  );

  for (const group of groups.values()) {
    const { match, values } = group;
    if (!match) {
      let fieldId = group.fieldId;
      if (!fieldId) highest = fieldId = nextFieldId(highest);
      creates.push({ ...values, id: randomUUID(), fieldId, usages: group.usages });
      changed.push({
        row: group.row,
        label: auditLabel({ fieldId, name: values.name }),
        status: 'created',
        message: null,
        changes: [],
      });
      continue;
    }
    touched.add(match.id);
    const keys = VALUE_KEYS.filter((k) => values[k] !== undefined && values[k] !== match[k]);
    const have = new Set(usagesOf(match).map(fieldUsageKey));
    const next = Math.max(-1, ...match.usages.map((u) => u.position)) + 1;
    const addUsages = group.usages
      .filter((u) => !have.has(fieldUsageKey(u)))
      .map((u, i) => ({ ...u, position: next + i }));
    if (keys.length === 0 && addUsages.length === 0) {
      unchanged += 1;
      continue;
    }
    updates.push({
      id: match.id,
      data: Object.fromEntries(keys.map((k) => [k, values[k]])),
      addUsages,
    });
    changed.push({
      row: group.row,
      label: auditLabel(match),
      status: 'updated',
      message: null,
      changes: [...keys, ...(addUsages.length > 0 ? ['usages'] : [])],
    });
  }

  const shown = [...errors, ...changed];
  return {
    creates,
    updates,
    result: {
      kind: 'field-definitions',
      dryRun: true,
      sheet: sheet.name,
      totalRows: sheet.rows.length,
      created: creates.length,
      updated: updates.length,
      unchanged,
      errors: errors.length,
      notInFile: existing.filter((d) => d.isActive && !touched.has(d.id)).length,
      rows: shown.slice(0, GEO_IMPORT_ROW_LIMIT),
      rowsTruncated: shown.length > GEO_IMPORT_ROW_LIMIT,
    },
  };
}

export async function applyFieldDefinitions(db: Db, plan: FieldDefinitionPlan): Promise<void> {
  if (plan.creates.length > 0) {
    await db.fieldDefinition.createMany({
      data: plan.creates.map(({ usages: _usages, ...definition }) => definition),
    });
    await db.fieldUsage.createMany({
      data: plan.creates.flatMap((c) =>
        usageData(c.usages).map((u) => ({ ...u, fieldDefinitionId: c.id })),
      ),
    });
  }
  for (const { id, data, addUsages } of plan.updates) {
    await db.fieldDefinition.update({
      where: { id },
      // Touches updated_at even when only usages are added.
      data: { ...data, updatedAt: new Date(), usages: { create: addUsages } },
    });
  }
}
