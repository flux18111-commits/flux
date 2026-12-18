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
  type FieldIssue,
  type ModuleKey,
  type RoleFieldAccessEntry,
  type SetRoleFieldAccessRequest,
} from '@flux/shared';
import { AppException } from '../../common/errors/app.exception';
import type { TenantTx } from '../../database/tenant-db.service';

/**
 * The fields this tenant's roles can restrict: each record type's fixed fields, plus its custom
 * fields (clients, vessels) or each service type's registration fields (samples). Only record
 * types of licensed modules are listed.
 */
export async function fieldAccessCatalogue(
  tx: TenantTx,
  licensed: readonly ModuleKey[],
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
  const inactive = (active: boolean) => (active ? '' : ' (inactive)');

  return {
    entities: FIELD_ENTITIES.filter((e) => licensed.includes(e.module)).map((entity) => {
      const groups: FieldAccessGroupDto[] = [];
      if (entity.fields.length > 0) {
        groups.push({
          label: 'Fields',
          fields: entity.fields.map((f) => ({
            key: f.key,
            label: f.label,
            levels: [...((f as { levels?: readonly FieldAccess[] }).levels ?? all)],
            hint: (f as { hint?: string }).hint ?? null,
          })),
        });
      }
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
): Promise<{
  entries: (RoleFieldAccessEntry & { label: string })[];
  /** Label of any field, by "entity|field" (falls back to the key). */
  labelOf: (entity: string, field: string) => string;
}> {
  const catalogue = await fieldAccessCatalogue(tx, licensed);
  const known = new Map<string, { label: string; levels: FieldAccess[] }>();
  for (const entity of catalogue.entities) {
    for (const group of entity.groups) {
      for (const field of group.fields) {
        const prefix = group.label === 'Fields' ? '' : `${group.label} › `;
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
