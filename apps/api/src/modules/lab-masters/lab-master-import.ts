import {
  GEO_IMPORT_ROW_LIMIT,
  LAB_MASTERS,
  labMasterColumns,
  labMasterInputSchema,
  nextLabMasterCode,
  type GeoImportRowDto,
  type LabMasterImportResultDto,
  type LabMasterKind,
} from '@flux/shared';
import type { Sheet } from '../geo/spreadsheet';
import { delegate, fieldKeys, type Db, type MasterRow } from './lab-master-store';

/**
 * Lab master imports (the "FLUX Units & Parameters Masters" workbook, one sheet per master).
 * Each row is matched with an existing record by its code, or, without a code, by its unique
 * field (a unit's symbol, a parameter's name), and becomes a create, an update, unchanged or an
 * error (skipped). New rows without a code get the next free one (UNT-182, ...). Planning only
 * reads, so a dry run is a plan that is not applied. Imports never delete or deactivate.
 *
 * No Nest dependencies: the seed uses the same code.
 */

export const importSpec = (kind: LabMasterKind) => ({
  what: LAB_MASTERS[kind].label.toLowerCase(),
  columns: labMasterColumns(kind),
});

type Data = Record<string, string | null>;

export interface LabMasterPlan {
  kind: LabMasterKind;
  creates: (Data & { code: string })[];
  updates: { id: string; data: Data }[];
  result: LabMasterImportResultDto;
}

const lower = (v: unknown) => String(v ?? '').toLowerCase();

export async function planLabMasters(
  db: Db,
  kind: LabMasterKind,
  sheet: Sheet,
): Promise<LabMasterPlan> {
  const config = LAB_MASTERS[kind];
  const unique = config.fields.find((f) => f.unique)!;
  const keys = fieldKeys(kind);
  const schema = labMasterInputSchema(kind);

  const existing = await delegate(db, kind).findMany();
  const byCode = new Map(existing.map((r) => [r.code, r]));
  const byUnique = new Map(existing.map((r) => [lower(r[unique.key]), r]));
  const usedCodes = new Set(existing.map((r) => r.code));

  const rows: GeoImportRowDto[] = [];
  const creates: LabMasterPlan['creates'] = [];
  const updates: LabMasterPlan['updates'] = [];
  const seenCodes = new Map<string, number>();
  const seenUnique = new Map<string, number>();
  const touched = new Set<string>();
  let unchanged = 0;

  for (const row of sheet.rows) {
    const title = row.values[config.titleField] || row.values.name;
    const label = [row.values.code, title].filter(Boolean).join(' ');
    const error = (message: string) =>
      rows.push({
        row: row.row,
        label: label || `Row ${row.row}`,
        status: 'error',
        message,
        changes: [],
      });

    // Only the file's columns: a column the file lacks is left unchanged.
    const input: Record<string, string> = {};
    for (const [key, value] of Object.entries(row.values)) input[key] = value.replace(/\s+/g, ' ');
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const column = sheet.columns.has(String(issue.path[0]))
        ? labMasterColumns(kind).find((c) => c.key === issue.path[0])?.label
        : undefined;
      error(column ? `${column}: ${issue.message}` : issue.message);
      continue;
    }
    const value = parsed.data as Record<string, string | null | undefined>;
    const code = value.code ?? undefined;
    const uniqueValue = lower(value[unique.key]);

    if (code) {
      const earlier = seenCodes.get(code);
      if (earlier) {
        error(`${config.codeLabel} ${code} is also on row ${earlier}`);
        continue;
      }
      seenCodes.set(code, row.row);
    }
    const earlierUnique = seenUnique.get(uniqueValue);
    if (earlierUnique) {
      error(`${unique.label} "${String(value[unique.key])}" is also on row ${earlierUnique}`);
      continue;
    }
    seenUnique.set(uniqueValue, row.row);

    const match: MasterRow | undefined = code ? byCode.get(code) : byUnique.get(uniqueValue);
    const sameUnique = byUnique.get(uniqueValue);
    if (sameUnique && sameUnique !== match) {
      error(`${unique.label} "${String(value[unique.key])}" is already ${sameUnique.code}`);
      continue;
    }

    const data: Data = {};
    for (const key of keys) if (value[key] !== undefined) data[key] = value[key];

    if (!match) {
      const newCode = code ?? nextLabMasterCode(config.codePrefix, usedCodes);
      usedCodes.add(newCode);
      creates.push({ ...data, code: newCode });
      rows.push({
        row: row.row,
        label: `${newCode} ${String(value[config.titleField] ?? '')}`.trim(),
        status: 'created',
        message: null,
        changes: [],
      });
      continue;
    }
    touched.add(match.id);
    const changes = Object.keys(data).filter((key) => (match[key] ?? null) !== data[key]);
    if (changes.length === 0) {
      unchanged += 1;
      continue;
    }
    updates.push({ id: match.id, data: Object.fromEntries(changes.map((k) => [k, data[k]!])) });
    rows.push({
      row: row.row,
      label: `${match.code} ${String(match[config.titleField] ?? '')}`.trim(),
      status: 'updated',
      message: null,
      changes,
    });
  }

  const errors = rows.filter((r) => r.status === 'error');
  const shown = [...errors, ...rows.filter((r) => r.status !== 'error')];
  return {
    kind,
    creates,
    updates,
    result: {
      kind,
      dryRun: true,
      sheet: sheet.name,
      totalRows: sheet.rows.length,
      created: creates.length,
      updated: updates.length,
      unchanged,
      errors: errors.length,
      notInFile: existing.filter((r) => r.isActive && !touched.has(r.id)).length,
      rows: shown.slice(0, GEO_IMPORT_ROW_LIMIT),
      rowsTruncated: shown.length > GEO_IMPORT_ROW_LIMIT,
    },
  };
}

export async function applyLabMasters(db: Db, plan: LabMasterPlan): Promise<void> {
  const table = delegate(db, plan.kind);
  if (plan.creates.length > 0) await table.createMany({ data: plan.creates });
  for (const { id, data } of plan.updates) await table.update({ where: { id }, data });
}
