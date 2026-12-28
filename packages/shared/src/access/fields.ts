import { z } from 'zod';
import type { ModuleKey } from '../tenancy/modules';
import { computeAccess, type PermissionKey, type RoleAccessInput } from './catalogue';

/**
 * Field access (M26): per role, what users may do with each field of a record. Everything not
 * listed in a role is **Edit**, so roles without a mapping keep full access.
 * - `edit`: shown and changeable.
 * - `view`: shown read-only; the API refuses changes.
 * - `hidden`: not shown; the API leaves it out of responses and refuses changes.
 */
export const FIELD_ACCESS_LEVELS = [
  { key: 'edit', name: 'Edit' },
  { key: 'view', name: 'View only' },
  { key: 'hidden', name: 'Hidden' },
] as const;
export type FieldAccess = (typeof FIELD_ACCESS_LEVELS)[number]['key'];
export const FIELD_ACCESS_KEYS = FIELD_ACCESS_LEVELS.map((l) => l.key) as [
  FieldAccess,
  ...FieldAccess[],
];
/** A restriction stored in a role (Edit is the default and is not stored). */
export type FieldRestriction = Exclude<FieldAccess, 'edit'>;

/** Most permissive first. */
const RANK: Record<FieldAccess, number> = { edit: 0, view: 1, hidden: 2 };

export interface FieldDefinition {
  key: string;
  label: string;
  /** Levels this field supports (default: all three). */
  levels?: readonly FieldAccess[];
  hint?: string;
  /**
   * The field's Field ID in the Field Definitions catalogue (M28), if it is there. The role
   * editor takes its name, module and functional area from the catalogue.
   */
  fieldId?: number;
}

/**
 * Records whose fields roles can restrict. Field keys are stable (stored in the database):
 * - fixed fields: the keys below;
 * - custom fields: `custom.<key>` (clients and vessels);
 * - sample registration fields: `<serviceTypeId>.<key>` (batch and sample fields of that type).
 *
 * `fieldId` links a fixed field to the catalogue; only fields the app enforces are listed here,
 * so the catalogue never offers a restriction that would have no effect.
 */
export const FIELD_ENTITIES = [
  {
    key: 'client',
    name: 'Clients',
    module: 'clients',
    /** Users see the mapping only for roles that can open this menu. */
    viewPermission: 'clients.view',
    customFieldEntity: 'client',
    catalogueModule: 'Client',
    fields: [
      { key: 'name', label: 'Client name', fieldId: 10001, levels: ['edit', 'view'] },
      { key: 'tradingName', label: 'Trading name' },
      { key: 'email', label: 'Email', fieldId: 10013 },
      { key: 'phone', label: 'Phone', fieldId: 10014 },
      { key: 'website', label: 'Website', fieldId: 10012 },
      { key: 'taxNumber', label: 'Tax number', fieldId: 10005 },
      { key: 'notes', label: 'Notes' },
      { key: 'addresses', label: 'Addresses', hint: 'The Addresses section' },
      { key: 'contacts', label: 'Contacts', hint: 'The Contacts section' },
      { key: 'billingParties', label: 'Billing parties', hint: 'The Billing section' },
    ],
  },
  {
    key: 'vessel',
    name: 'Vessels',
    module: 'vessels',
    viewPermission: 'vessels.view',
    customFieldEntity: 'vessel',
    catalogueModule: 'Vessel',
    fields: [
      { key: 'name', label: 'Vessel name', fieldId: 10036, levels: ['edit', 'view'] },
      { key: 'imoNumber', label: 'IMO number', fieldId: 10038 },
      { key: 'previousName', label: 'Previous name' },
      { key: 'callSign', label: 'Call sign', fieldId: 10040 },
      { key: 'vesselType', label: 'Vessel type', fieldId: 10042 },
      { key: 'classificationSociety', label: 'Classification society', fieldId: 10044 },
      { key: 'yearBuilt', label: 'Year built', fieldId: 10045 },
      { key: 'grossTonnage', label: 'Gross tonnage', fieldId: 10046 },
      { key: 'deadweight', label: 'Deadweight', fieldId: 10047 },
      { key: 'flag', label: 'Flag', fieldId: 10041 },
      { key: 'registryPort', label: 'Port of registry', fieldId: 10390 },
    ],
  },
  {
    key: 'sample',
    name: 'Samples',
    module: 'samples',
    viewPermission: 'samples.view',
    customFieldEntity: null,
    catalogueModule: null,
    /** Plus each service type's batch and sample fields (`<serviceTypeId>.<key>`). */
    fields: [],
  },
  {
    key: 'lab-report',
    name: 'Lab reports',
    module: 'reports',
    viewPermission: 'lab-reports.view',
    customFieldEntity: null,
    catalogueModule: null,
    fields: [
      {
        key: 'publishNote',
        label: 'Publish note',
        hint: 'Edit: can write it when publishing',
      },
      {
        key: 'reviewComments',
        label: 'Review comments',
        levels: ['edit', 'hidden'],
        hint: 'Hidden: review decisions are shown without their comments',
      },
    ],
  },
] as const satisfies readonly {
  key: string;
  name: string;
  module: ModuleKey;
  viewPermission: PermissionKey;
  customFieldEntity: string | null;
  catalogueModule: string | null;
  fields: readonly FieldDefinition[];
}[];

export type FieldEntity = (typeof FIELD_ENTITIES)[number]['key'];
export const FIELD_ENTITY_KEYS = FIELD_ENTITIES.map((e) => e.key) as [
  FieldEntity,
  ...FieldEntity[],
];

export const customFieldAccessKey = (key: string) => `custom.${key}`;
export const registrationFieldAccessKey = (serviceTypeId: string, key: string) =>
  `${serviceTypeId}.${key}`;

/** A user's restricted fields: entity → field → view | hidden. Unlisted fields are Edit. */
export type FieldAccessMap = Partial<Record<FieldEntity, Record<string, FieldRestriction>>>;

/** The level of one field for a user. */
export function fieldAccess(
  map: FieldAccessMap | undefined,
  entity: FieldEntity,
  field: string,
): FieldAccess {
  return map?.[entity]?.[field] ?? 'edit';
}

export const canEditField = (map: FieldAccessMap | undefined, entity: FieldEntity, field: string) =>
  fieldAccess(map, entity, field) === 'edit';
export const canSeeField = (map: FieldAccessMap | undefined, entity: FieldEntity, field: string) =>
  fieldAccess(map, entity, field) !== 'hidden';

export interface RoleFieldAccessEntry {
  entity: FieldEntity;
  field: string;
  access: FieldRestriction;
}

export interface RoleFieldInput extends RoleAccessInput {
  fieldAccess: readonly { entity: string; field: string; access: string }[];
}

/**
 * Combines the field access of a user's roles. For each record type only the active roles that
 * can open its menu count, and the most permissive of them wins: a field is restricted only if
 * every such role restricts it (a role that does not list a field allows editing it). The
 * built-in Administrator role allows everything.
 */
export function mergeFieldAccess(
  tenantModules: readonly string[],
  roles: readonly RoleFieldInput[],
): FieldAccessMap {
  const result: FieldAccessMap = {};
  const active = roles.filter((r) => r.isActive);
  for (const entity of FIELD_ENTITIES) {
    const relevant = active.filter((role) =>
      computeAccess(tenantModules, [role]).permissions.includes(entity.viewPermission),
    );
    if (relevant.length === 0 || relevant.some((r) => r.isSystem)) continue;
    // Start from the first role's restrictions; each further role can only loosen them.
    const [first, ...rest] = relevant.map((role) => {
      const own = new Map<string, FieldRestriction>();
      for (const e of role.fieldAccess) {
        if (e.entity === entity.key && (e.access === 'view' || e.access === 'hidden')) {
          own.set(e.field, e.access);
        }
      }
      return own;
    });
    const merged = new Map(first);
    for (const own of rest) {
      for (const [field, level] of merged) {
        const other = own.get(field);
        if (!other) merged.delete(field);
        else if (RANK[other] < RANK[level]) merged.set(field, other);
      }
    }
    if (merged.size > 0) result[entity.key] = Object.fromEntries(merged);
  }
  return result;
}

// ─── Role editor ────────────────────────────────────────────────────────────

/** Well-formed field keys: fixed, `custom.<key>` or `<uuid>.<key>`. */
const fieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.-]+$/, 'Invalid field key');

export const setRoleFieldAccessSchema = z.object({
  /** Every restriction of the role (replaces the stored ones); omitted fields are Edit. */
  entries: z
    .array(
      z.object({
        entity: z.enum(FIELD_ENTITY_KEYS),
        field: fieldKeySchema,
        access: z.enum(['view', 'hidden']),
      }),
    )
    .max(2000),
});
export type SetRoleFieldAccessRequest = z.infer<typeof setRoleFieldAccessSchema>;

/** One group of fields in the role editor (e.g. "Custom fields", or a service type). */
export interface FieldAccessGroupDto {
  label: string;
  fields: {
    key: string;
    label: string;
    levels: FieldAccess[];
    hint: string | null;
    /** Field ID in the Field Definitions catalogue; null when the field is not in it. */
    fieldId: number | null;
  }[];
}

/** The fields a tenant's roles can restrict, per record type. */
export interface FieldAccessCatalogueDto {
  entities: {
    key: FieldEntity;
    name: string;
    module: ModuleKey;
    groups: FieldAccessGroupDto[];
  }[];
}
