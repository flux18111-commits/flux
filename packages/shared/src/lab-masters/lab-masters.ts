import { z } from 'zod';
import type { GeoImportColumn, GeoImportRowDto } from '../geo/geo';

/**
 * Lab reference masters (M27): global, platform-wide lists managed by the super admin
 * (Masters → Units & parameters) and the same for every organisation.
 *
 * - Parameters: one record per reportable parameter (PAR-012 pH), reused by every service type.
 * - Units (UNT-061 mg/L) and Test methods (MTH-031 ASTM D5185).
 * - Calculation operators (COP-007 SUM) and Limit operators (LOP-007 BETWEEN): reference lists
 *   for formulas and limits, which are defined separately.
 *
 * A service type's test parameters (its template lines) pick the parameter, method and unit
 * directly; the display name, display group, fraction/condition (Dissolved, Total, ...), order,
 * required flag and limits stay on the line, not in these masters. Being in a master does not
 * make a method/unit combination approved: the lab validates the template before using it.
 *
 * Each record has a code (UNT-061), generated from the kind's prefix when left blank. Records are
 * deactivated rather than deleted once a test parameter uses them.
 */

export const LAB_MASTER_KINDS = [
  'parameters',
  'units',
  'test-methods',
  'calculation-operators',
  'limit-operators',
] as const;
export type LabMasterKind = (typeof LAB_MASTER_KINDS)[number];

/** Kinds a test parameter (template line) refers to. */
export const LINKED_LAB_MASTER_KINDS = ['parameters', 'units', 'test-methods'] as const;

export const CALCULATION_OPERATOR_TYPES = ['Arithmetic', 'Grouping', 'Function'] as const;
export const LIMIT_OPERATOR_TYPES = ['Comparison', 'Range', 'Logical'] as const;

/** A column of a master besides its code. */
export interface LabMasterField extends GeoImportColumn {
  /** Longest value accepted. */
  max: number;
  /** A fixed choice (operator types). */
  options?: readonly string[];
  /** Unique across the master, ignoring case (a unit's symbol, a parameter's name). */
  unique?: boolean;
}

export interface LabMasterConfig {
  kind: LabMasterKind;
  /** "Units" */
  label: string;
  /** "unit" */
  singular: string;
  /** Generated codes: UNT-001, UNT-002, ... */
  codePrefix: string;
  /** The code column's header in the workbook: "Unit ID". */
  codeLabel: string;
  codeAliases: readonly string[];
  fields: readonly LabMasterField[];
  /** The field naming a record in lists and the audit log. */
  titleField: string;
}

const field = (
  key: string,
  label: string,
  opts: Partial<LabMasterField> & { aliases: readonly string[]; hint: string },
): LabMasterField => ({ key, label, required: false, max: 200, ...opts });

export const LAB_MASTERS: Record<LabMasterKind, LabMasterConfig> = {
  parameters: {
    kind: 'parameters',
    label: 'Parameters',
    singular: 'parameter',
    codePrefix: 'PAR',
    codeLabel: 'Parameter ID',
    codeAliases: ['parameterid', 'parametercode', 'id', 'code'],
    titleField: 'name',
    fields: [
      field('name', 'Parameter Name', {
        required: true,
        unique: true,
        aliases: ['parametername', 'name', 'parameter'],
        hint: 'e.g. Total acid number (TAN)',
      }),
      field('category', 'Parameter Category', {
        max: 120,
        aliases: ['parametercategory', 'category'],
        hint: 'e.g. Element / Metal',
      }),
      field('shortForm', 'Symbol / Short Form', {
        max: 60,
        aliases: ['symbolshortform', 'shortform', 'symbol', 'abbreviation'],
        hint: 'e.g. TAN',
      }),
    ],
  },
  units: {
    kind: 'units',
    label: 'Units',
    singular: 'unit',
    codePrefix: 'UNT',
    codeLabel: 'Unit ID',
    codeAliases: ['unitid', 'unitcode', 'id', 'code'],
    titleField: 'symbol',
    fields: [
      field('name', 'Unit Name', {
        required: true,
        max: 120,
        aliases: ['unitname', 'name', 'unit'],
        hint: 'e.g. Milligram per litre',
      }),
      field('symbol', 'Unit Symbol', {
        required: true,
        unique: true,
        max: 40,
        aliases: ['unitsymbol', 'symbol'],
        hint: 'e.g. mg/L',
      }),
      field('dimension', 'Physical Dimension', {
        max: 80,
        aliases: ['physicaldimension', 'dimension', 'quantity'],
        hint: 'e.g. Concentration',
      }),
    ],
  },
  'test-methods': {
    kind: 'test-methods',
    label: 'Test methods',
    singular: 'test method',
    codePrefix: 'MTH',
    codeLabel: 'Method ID',
    codeAliases: ['methodid', 'methodcode', 'id', 'code'],
    titleField: 'name',
    fields: [
      field('name', 'Method Name', {
        required: true,
        unique: true,
        aliases: ['methodname', 'name', 'method', 'testmethod'],
        hint: 'e.g. ASTM D5185',
      }),
    ],
  },
  'calculation-operators': {
    kind: 'calculation-operators',
    label: 'Calculation operators',
    singular: 'calculation operator',
    codePrefix: 'COP',
    codeLabel: 'Operator ID',
    codeAliases: ['operatorid', 'id', 'code'],
    titleField: 'symbol',
    fields: [
      field('symbol', 'Operator Symbol / Name', {
        required: true,
        unique: true,
        max: 40,
        aliases: ['operatorsymbolname', 'symbolname', 'symbol', 'operator'],
        hint: 'e.g. + or SUM',
      }),
      field('type', 'Operator Type', {
        required: true,
        max: 20,
        options: CALCULATION_OPERATOR_TYPES,
        aliases: ['operatortype', 'type'],
        hint: CALCULATION_OPERATOR_TYPES.join(', '),
      }),
      field('operandRequirement', 'Operand Requirement', {
        aliases: ['operandrequirement', 'operands'],
        hint: 'e.g. 2 operands',
      }),
    ],
  },
  'limit-operators': {
    kind: 'limit-operators',
    label: 'Limit operators',
    singular: 'limit operator',
    codePrefix: 'LOP',
    codeLabel: 'Operator ID',
    codeAliases: ['operatorid', 'id', 'code'],
    titleField: 'symbol',
    fields: [
      field('symbol', 'Operator Symbol', {
        required: true,
        unique: true,
        max: 40,
        aliases: ['operatorsymbol', 'symbol', 'operator'],
        hint: 'e.g. >= or BETWEEN',
      }),
      field('name', 'Operator Name', {
        required: true,
        max: 120,
        aliases: ['operatorname', 'name'],
        hint: 'e.g. Within range',
      }),
      field('type', 'Operator Type', {
        required: true,
        max: 20,
        options: LIMIT_OPERATOR_TYPES,
        aliases: ['operatortype', 'type'],
        hint: LIMIT_OPERATOR_TYPES.join(', '),
      }),
      field('requiredValues', 'Required Value(s)', {
        aliases: ['requiredvalues', 'requiredvalue', 'values'],
        hint: 'e.g. 2 (minimum and maximum)',
      }),
    ],
  },
};

/** Import columns of a master: the code first (optional: blank codes are generated). */
export function labMasterColumns(kind: LabMasterKind): GeoImportColumn[] {
  const config = LAB_MASTERS[kind];
  return [
    {
      key: 'code',
      label: config.codeLabel,
      required: false,
      aliases: config.codeAliases,
      hint: `e.g. ${config.codePrefix}-001; blank for the next free code`,
    },
    ...config.fields.map(({ key, label, required, aliases, hint }) => ({
      key,
      label,
      required,
      aliases,
      hint,
    })),
  ];
}

/** "unt-61" → "UNT-61"; letters, digits and dashes. */
export const LAB_MASTER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

/** The next generated code after the highest PREFIX-number in use: UNT-181 → UNT-182. */
export function nextLabMasterCode(prefix: string, codes: Iterable<string>): string {
  let max = 0;
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  for (const code of codes) {
    const match = pattern.exec(code);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

const codeField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(LAB_MASTER_CODE_PATTERN, 'Use letters, digits and dashes, e.g. UNT-001')
  .nullish()
  .transform((v) => v || undefined);

/** Values of a field by the field's rules (blank → null for optional fields). */
function fieldSchema(f: LabMasterField) {
  const text = z.string().trim().max(f.max, `Use at most ${f.max} characters`);
  if (f.options) {
    const choice = z
      .string()
      .trim()
      .transform((v) => f.options!.find((o) => o.toLowerCase() === v.toLowerCase()) ?? v)
      .pipe(z.enum(f.options as [string, ...string[]], `Choose ${f.options.join(', ')}`));
    return f.required ? choice : choice.nullish();
  }
  if (f.required) return text.min(1, 'Required');
  return text.nullish().transform((v) => (v === undefined ? undefined : v || null));
}

/** Create: code (optional), every field, isActive. */
export function labMasterInputSchema(kind: LabMasterKind) {
  const shape: Record<string, z.ZodType> = { code: codeField, isActive: z.boolean().optional() };
  for (const f of LAB_MASTERS[kind].fields) shape[f.key] = fieldSchema(f);
  return z.object(shape);
}

/** Update: any subset; `{ isActive }` alone activates or deactivates. */
export function updateLabMasterSchema(kind: LabMasterKind) {
  return labMasterInputSchema(kind).partial();
}

/** Body of a create or update after validation: code, isActive and the kind's fields. */
export type LabMasterInput = {
  code?: string;
  isActive?: boolean;
} & Record<string, string | boolean | null | undefined>;

export const labMasterListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  /** Parameters only: exact category. */
  category: z.string().trim().max(120).optional(),
});
export type LabMasterListQuery = z.infer<typeof labMasterListQuerySchema>;

export interface LabMasterItemDto {
  id: string;
  code: string;
  /** The kind's fields by key (LAB_MASTERS[kind].fields); null when blank. */
  values: Record<string, string | null>;
  isActive: boolean;
  /** Test parameters (all organisations) using it; 0 for operators. */
  usage: number;
  createdAt: string;
  updatedAt: string;
}

/** For pickers on test parameters (GET /lab-masters/:kind): active records only. */
export interface LabMasterOptionDto {
  id: string;
  code: string;
  values: Record<string, string | null>;
}

/** "PAR-012 pH", "UNT-061 mg/L (Milligram per litre)". */
export function labMasterLabel(
  kind: LabMasterKind,
  item: Pick<LabMasterOptionDto, 'code' | 'values'>,
): string {
  const v = item.values;
  switch (kind) {
    case 'units':
      return `${v.symbol ?? ''} (${v.name ?? ''})`;
    case 'limit-operators':
      return `${v.symbol ?? ''} ${v.name ?? ''}`;
    default:
      return v[LAB_MASTERS[kind].titleField] ?? item.code;
  }
}

export interface LabMasterImportResultDto {
  kind: LabMasterKind;
  /** True: nothing was saved (a check before importing). */
  dryRun: boolean;
  sheet: string | null;
  totalRows: number;
  created: number;
  updated: number;
  unchanged: number;
  errors: number;
  /** Active records in FLUX the file does not mention (left unchanged). */
  notInFile: number;
  /** Errors first, then new and changed rows; at most GEO_IMPORT_ROW_LIMIT. */
  rows: GeoImportRowDto[];
  rowsTruncated: boolean;
}
