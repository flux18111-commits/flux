import { HttpStatus } from '@nestjs/common';
import {
  ErrorCode,
  FIELD_ENTITIES,
  canSeeField,
  customFieldAccessKey,
  fieldAccess,
  type CustomFieldValues,
  type FieldAccess,
  type FieldEntity,
  type FieldIssue,
} from '@flux/shared';
import { AppException } from '../../common/errors/app.exception';
import type { AuthUser } from './auth.types';

/**
 * Field access (M26) in services. The user's roles restrict fields to View only or Hidden
 * (`user.access.fields`); everything else is editable. Services call `assertCanEdit` before
 * saving and the redact helpers before returning records.
 */
export function fieldLevel(user: AuthUser, entity: FieldEntity, field: string): FieldAccess {
  return fieldAccess(user.access.fields, entity, field);
}

/** A field the user tried to change, and the path the form shows the error on. */
export interface FieldChangeAttempt {
  field: string;
  path?: string;
  label?: string;
}

function labelOf(entity: FieldEntity, field: string): string {
  const def = FIELD_ENTITIES.find((e) => e.key === entity)?.fields.find(
    (f: { key: string }) => f.key === field,
  ) as { label: string } | undefined;
  return def?.label ?? field;
}

/** Refuses (403) changes to fields the user's roles make View only or Hidden. */
export function assertCanEdit(
  user: AuthUser,
  entity: FieldEntity,
  attempts: readonly FieldChangeAttempt[],
): void {
  const issues: FieldIssue[] = attempts
    .filter((a) => fieldLevel(user, entity, a.field) !== 'edit')
    .map((a) => ({
      path: a.path ?? a.field,
      message: `Your role cannot change ${a.label ?? labelOf(entity, a.field)}`,
    }));
  if (issues.length > 0) {
    throw new AppException(
      HttpStatus.FORBIDDEN,
      ErrorCode.FORBIDDEN,
      issues.length === 1 ? issues[0]!.message : 'Your role cannot change some of these fields',
      { fields: issues },
    );
  }
}

/** Refuses (403) a whole section, e.g. a client's addresses. */
export function assertCanEditSection(user: AuthUser, entity: FieldEntity, field: string): void {
  if (fieldLevel(user, entity, field) !== 'edit') {
    throw AppException.forbidden(`Your role cannot change ${labelOf(entity, field)}`);
  }
}

/** Refuses (403) reading a hidden section. */
export function assertCanSeeSection(user: AuthUser, entity: FieldEntity, field: string): void {
  if (!canSeeField(user.access.fields, entity, field)) {
    throw AppException.forbidden(`Your role cannot see ${labelOf(entity, field)}`);
  }
}

/**
 * Keys whose value differs between `before` and `input` (input keys that are undefined are not
 * being changed). Values are compared as JSON, so dates and numbers compare by value.
 */
export function changedKeys<K extends string>(
  before: object | null,
  input: object,
  keys: readonly K[],
): K[] {
  return keys.filter((key) => {
    const next = (input as Record<string, unknown>)[key];
    if (next === undefined) return false;
    const prev = before ? (before as Record<string, unknown>)[key] : null;
    // On create, an empty value is "not filled in".
    if (!before && (next === null || next === '')) return false;
    return JSON.stringify(prev ?? null) !== JSON.stringify(next ?? null);
  });
}

/** Custom field keys whose value the input changes. */
export function changedCustomFields(
  before: CustomFieldValues | null,
  input: Record<string, unknown> | undefined,
): string[] {
  if (!input) return [];
  return Object.keys(input).filter((key) => {
    const next = input[key];
    if (next === undefined) return false;
    if (!before && (next === null || next === '')) return false;
    return JSON.stringify(before?.[key] ?? null) !== JSON.stringify(next ?? null);
  });
}

/** Refuses changes to restricted custom fields (`custom.<key>`). */
export function assertCanEditCustomFields(
  user: AuthUser,
  entity: FieldEntity,
  keys: readonly string[],
): void {
  assertCanEdit(
    user,
    entity,
    keys.map((key) => ({
      field: customFieldAccessKey(key),
      path: `customFields.${key}`,
      label: key,
    })),
  );
}

/** Sets hidden fields of a record to null (the record keeps its shape). */
export function redactFields<T extends object>(
  user: AuthUser,
  entity: FieldEntity,
  record: T,
  fields: readonly { field: string; key: keyof T; empty?: unknown }[],
): T {
  const restricted = user.access.fields[entity];
  if (!restricted) return record;
  const copy = { ...record } as Record<string, unknown>;
  for (const { field, key, empty = null } of fields) {
    if (restricted[field] === 'hidden') copy[key as string] = empty;
  }
  return copy as T;
}

/** Leaves hidden custom fields out of `values`. */
export function redactCustomFields(
  user: AuthUser,
  entity: FieldEntity,
  values: CustomFieldValues,
): CustomFieldValues {
  const restricted = user.access.fields[entity];
  if (!restricted) return values;
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => restricted[customFieldAccessKey(key)] !== 'hidden'),
  );
}
