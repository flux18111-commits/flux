import { HttpStatus } from '@nestjs/common';
import {
  ErrorCode,
  FIELD_ACCESS_KEYS,
  FIELD_ENTITIES,
  customFieldAccessKey,
  registrationFieldAccessKey,
  type FieldAccess,
  type FieldAccessCatalogueDto,
  type FieldAccessGroupDto,
  type FieldDefinition,
  type FieldIssue,
  type ModuleKey,
  type RoleFieldAccessEntry,
  type SetRoleFieldAccessRequest,
} from '@flux/shared';
import { AppException } from '../../common/errors/app.exception';
import type { PrismaService } from '../../database/prisma.service';
import type { TenantTx } from '../../database/tenant-db.service';

/** What the role editor takes from a Field Definition. */
export interface CatalogueField {
  name: string;
  isActive: boolean;
  usages: { module: string; functionalArea: string }[];
}

/**
 * The definitions of the fields the app enforces, by Field ID. Field Definitions are platform
 * data, so `db` must be the owner connection, not a tenant transaction.
 */
export async function loadCatalogueFields(
  db: Pick<PrismaService, 'fieldDefinition'>,
): Promise<Map<number, CatalogueField>> {
  const ids = FIELD_ENTITIES.flatMap((e) =>
    e.fields.flatMap((f: FieldDefinition) => (f.fieldId ? [f.fieldId] : [])),
  );
  const rows = await db.fieldDefinition.findMany({
    where: { fieldId: { in: ids } },
    include: { usages: { orderBy: { position: 'asc' } } },
  });
  return new Map(rows.map((r) => [r.fieldId, r]));
}

const inactive = (active: boolean) => (active ? '' : ' (inactive)');

/**
 * An entity's fixed fields. Those in the Field Definitions catalogue take its name and are
 * grouped by module and functional area, in Field ID order; the rest follow in one group.
 * Without the catalogue (not loaded yet) they are all one group.
 */
function fixedGroups(
  entity: (typeof FIELD_ENTITIES)[number],
  catalogue: ReadonlyMap<number, CatalogueField>,
): FieldAccessGroupDto[] {
  const groups = new Map<string, FieldAccessGroupDto['fields']>();
  const others: FieldAccessGroupDto['fields'] = [];
  for (const f of entity.fields as readonly FieldDefinition[]) {
    const field = {
      key: f.key,
      label: f.label,
      levels: [...(f.levels ?? FIELD_ACCESS_KEYS)],
      hint: f.hint ?? null,
      fieldId: null,
    };
    const found = f.fieldId ? catalogue.get(f.fieldId) : undefined;
    const usage =
      found?.usages.find((u) => u.module === entity.catalogueModule) ?? found?.usages[0];
    if (!found || !usage) {
      others.push(field);
      continue;
    }
    const group = `${usage.module} › ${usage.functionalArea}`;
    const renamed = found.name.toLowerCase() !== f.label.toLowerCase();
    groups.set(group, [
      ...(groups.get(group) ?? []),
      {
        ...field,
        fieldId: f.fieldId!,
        label: `${found.name}${inactive(found.isActive)}`,
        hint: f.hint ?? (renamed ? `Shown as “${f.label}” on screens` : null),
      },
    ]);
  }
  const listed = [...groups].map(([label, fields]) => ({
    label,
    fields: fields.sort((a, b) => a.fieldId! - b.fieldId!),
  }));
  if (others.length > 0) {
    listed.push({ label: listed.length > 0 ? 'Not in the catalogue' : 'Fields', fields: others });
  }
  return listed;
}

/**
 * The fields this tenant's roles can restrict: each record type's fixed fields, plus its custom
 * fields (clients, vessels) or each service type's registration fields (samples). Only record
 * types of licensed modules are listed.
 */
export async function fieldAccessCatalogue(
  tx: TenantTx,
  licensed: readonly ModuleKey[],
  definitions: ReadonlyMap<number, CatalogueField>,
): Promise<FieldAccessCatalogueDto> {
  const [customFields, serviceTypes] = await Promise.all([
    tx.customFieldDefinition.findMany({
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      select: { entity: true, key: true, label: true, isActive: true },
    }),
    tx.serviceType.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        isActive: true,
        fields: {
          orderBy: [{ scope: 'asc' }, { sortOrder: 'asc' }, { label: 'asc' }],
          select: { key: true, label: true, scope: true, isActive: true },
        },
      },
    }),
  ]);
  const all = [...FIELD_ACCESS_KEYS];

  return {
    entities: FIELD_ENTITIES.filter((e) => licensed.includes(e.module)).map((entity) => {
      const groups = fixedGroups(entity, definitions);
      if (entity.customFieldEntity) {
        const own = customFields.filter((c) => c.entity === entity.customFieldEntity);
        if (own.length > 0) {
          groups.push({
            label: 'Custom fields',
            fields: own.map((c) => ({
              key: customFieldAccessKey(c.key),
              label: `${c.label}${inactive(c.isActive)}`,
              levels: all,
              hint: null,
              fieldId: null,
            })),
          });
        }
      }
      if (entity.key === 'sample') {
        for (const type of serviceTypes) {
          if (type.fields.length === 0) continue;
          groups.push({
            label: `${type.name}${inactive(type.isActive)}`,
            fields: type.fields.map((f) => ({
              key: registrationFieldAccessKey(type.id, f.key),
              label: `${f.label}${inactive(f.isActive)}`,
              levels: all,
              hint: f.scope === 'BATCH' ? 'Batch field' : 'Sample field',
              fieldId: null,
            })),
          });
        }
      }
      return { key: entity.key, name: entity.name, module: entity.module, groups };
    }),
  };
}

/**
 * Checks a role's new field access against the tenant's catalogue: every field must exist
 * (fixed, custom or registration field) and allow the chosen level. Returns the entries in
 * catalogue order with labels for the audit trail.
 */
export async function validateFieldAccess(
  tx: TenantTx,
  licensed: readonly ModuleKey[],
  input: SetRoleFieldAccessRequest,
  definitions: ReadonlyMap<number, CatalogueField>,
): Promise<{
  entries: (RoleFieldAccessEntry & { label: string })[];
  /** Label of any field, by "entity|field" (falls back to the key). */
  labelOf: (entity: string, field: string) => string;
}> {
  const catalogue = await fieldAccessCatalogue(tx, licensed, definitions);
  const known = new Map<string, { label: string; levels: FieldAccess[] }>();
  for (const entity of catalogue.entities) {
    for (const group of entity.groups) {
      for (const field of group.fields) {
        // Custom and registration field keys have a dot; their group tells them apart.
        const prefix = field.key.includes('.') ? `${group.label} › ` : '';
        known.set(`${entity.key}|${field.key}`, {
          label: `${entity.name} › ${prefix}${field.label}`,
          levels: field.levels,
        });
      }
    }
  }
  const issues: FieldIssue[] = [];
  const seen = new Set<string>();
  const entries: (RoleFieldAccessEntry & { label: string })[] = [];
  input.entries.forEach((entry, i) => {
    const id = `${entry.entity}|${entry.field}`;
    const def = known.get(id);
    if (!def) {
      issues.push({ path: `entries.${i}.field`, message: 'Unknown field' });
    } else if (!def.levels.includes(entry.access)) {
      issues.push({
        path: `entries.${i}.access`,
        message: `${def.label} cannot be ${entry.access === 'hidden' ? 'hidden' : 'view only'}`,
      });
    } else if (!seen.has(id)) {
      seen.add(id);
      entries.push({ ...entry, label: def.label });
    }
  });
  if (issues.length > 0) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      ErrorCode.VALIDATION_ERROR,
      'Request validation failed',
      issues,
    );
  }
  return {
    entries,
    labelOf: (entity, field) => known.get(`${entity}|${field}`)?.label ?? `${entity} › ${field}`,
  };
}

/** Audit text of one restriction, e.g. "Clients › Email: View only". */
export function describeFieldAccess(label: string, access: string): string {
  return `${label}: ${access === 'hidden' ? 'Hidden' : 'View only'}`;
}
