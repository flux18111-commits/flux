import { z } from 'zod';
import type { GeoImportColumn, GeoImportRowDto } from '../geo/geo';

/**
 * Field Definitions (M28): the central field catalogue, a global master managed by the super
 * admin (Masters → Field definitions) and the same for every organisation. A definition says
 * what a field is; its usages say in which module and functional area it appears, so a field
 * reused elsewhere keeps one Field ID.
 *
 * Field access takes the names, IDs and grouping of the fields it enforces from here (see
 * FIELD_ENTITIES). Forms and report templates do not read it, and it holds no
 * required/optional status (that belongs to the form or workflow using the field). Definitions
 * are deactivated, never deleted, so a Field ID is never reused.
 */

export const FIELD_TYPES = [
  'Text',
  'Text Area',
  'Number',
  'Decimal',
  'Percentage',
  'Currency',
  'Date',
  'Time',
  'Date & Time',
  'Boolean',
  'Dropdown',
  'Reference',
  'Email',
  'Phone',
  'URL',
  'Address',
  'File',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** The first Field ID; later ones are generated after the highest in use. */
export const FIRST_FIELD_ID = 10001;
export const MAX_FIELD_ID = 999999;

const text = (max: number) =>
  z.string().trim().min(1, 'Required').max(max, `Use at most ${max} characters`);

const fieldType = z
  .string()
  .trim()
  .transform((v) => FIELD_TYPES.find((t) => t.toLowerCase() === v.toLowerCase()) ?? v)
  .pipe(z.enum(FIELD_TYPES, 'Choose a field type from the list'));

export const fieldUsageSchema = z.object({
  module: text(80),
  functionalArea: text(120),
});
export type FieldUsageInput = z.infer<typeof fieldUsageSchema>;

/** "vessel|vessel details": two usages with the same key are the same usage. */
export function fieldUsageKey(usage: FieldUsageInput): string {
  return `${usage.module}|${usage.functionalArea}`.toLowerCase();
}

const usages = z
  .array(fieldUsageSchema)
  .min(1, 'Add at least one module and functional area')
  .max(50)
  .refine(
    (list) => new Set(list.map(fieldUsageKey)).size === list.length,
    'The same module and functional area is listed twice',
  );

/** Create: the Field ID is generated. */
export const fieldDefinitionInputSchema = z.object({
  name: text(200),
  fieldType,
  source: text(80),
  sourceReference: z
    .string()
    .trim()
    .max(200, 'Use at most 200 characters')
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null)),
  usages,
  isActive: z.boolean().optional(),
});
export type FieldDefinitionInput = z.infer<typeof fieldDefinitionInputSchema>;

/** Update: any subset; `usages` replaces the whole list. */
export const updateFieldDefinitionSchema = fieldDefinitionInputSchema.partial();
export type UpdateFieldDefinitionInput = z.infer<typeof updateFieldDefinitionSchema>;

export const fieldDefinitionListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  module: z.string().trim().max(80).optional(),
});
export type FieldDefinitionListQuery = z.infer<typeof fieldDefinitionListQuerySchema>;

export interface FieldDefinitionDto {
  id: string;
  fieldId: number;
  name: string;
  fieldType: FieldType;
  source: string;
  sourceReference: string | null;
  isActive: boolean;
  /** In the order they were added. */
  usages: FieldUsageInput[];
  createdAt: string;
  updatedAt: string;
}

/** Values already in use, for the list filter and the form's suggestions. */
export interface FieldDefinitionFacetsDto {
  modules: string[];
  functionalAreas: string[];
  sources: string[];
}

const column = (
  key: string,
  label: string,
  required: boolean,
  aliases: readonly string[],
  hint: string,
): GeoImportColumn => ({ key, label, required, aliases, hint });

/** Import columns: the catalogue's 8-column grid. */
export const FIELD_DEFINITION_COLUMNS: readonly GeoImportColumn[] = [
  column('fieldId', 'Field ID', false, ['fieldid', 'id'], 'e.g. 10001; blank for a new field'),
  column('name', 'Field Name', true, ['fieldname', 'name'], 'e.g. Vessel Name'),
  column('module', 'Module', true, ['module'], 'e.g. Vessel'),
  column('functionalArea', 'Functional Area', true, ['functionalarea', 'area'], 'e.g. Contacts'),
  column('fieldType', 'Field Type', true, ['fieldtype', 'type'], 'e.g. Text or Dropdown'),
  column('source', 'Source', true, ['source'], 'e.g. User Input'),
  column('sourceReference', 'Source Reference', false, ['sourcereference'], 'e.g. Country'),
  column('active', 'Active', false, ['active', 'isactive'], 'Yes or No'),
];

export interface FieldDefinitionImportResultDto {
  kind: 'field-definitions';
  /** True: nothing was saved (a check before importing). */
  dryRun: boolean;
  sheet: string | null;
  totalRows: number;
  /** Counts of definitions, except errors, which counts rows. */
  created: number;
  updated: number;
  unchanged: number;
  errors: number;
  /** Active definitions in FLUX the file does not mention (left unchanged). */
  notInFile: number;
  /** Errors first, then new and changed definitions; at most GEO_IMPORT_ROW_LIMIT. */
  rows: GeoImportRowDto[];
  rowsTruncated: boolean;
}
