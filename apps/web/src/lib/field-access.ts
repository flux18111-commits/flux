import {
  customFieldAccessKey,
  fieldAccess,
  registrationFieldAccessKey,
  type FieldAccess,
  type FieldAccessMap,
  type FieldEntity,
} from '@flux/shared';

/** Field access (M26) helpers, usable in server and client components. */
export interface EntityFieldAccess {
  level: (field: string) => FieldAccess;
  /** Shown and changeable. */
  canEdit: (field: string) => boolean;
  /** Shown (editable or view only). */
  canSee: (field: string) => boolean;
  /** Custom fields of the record (`custom.<key>`). */
  custom: { canEdit: (key: string) => boolean; canSee: (key: string) => boolean };
}

export function entityFieldAccess(map: FieldAccessMap, entity: FieldEntity): EntityFieldAccess {
  const level = (field: string) => fieldAccess(map, entity, field);
  return {
    level,
    canEdit: (field) => level(field) === 'edit',
    canSee: (field) => level(field) !== 'hidden',
    custom: {
      canEdit: (key) => level(customFieldAccessKey(key)) === 'edit',
      canSee: (key) => level(customFieldAccessKey(key)) !== 'hidden',
    },
  };
}

/** A service type's registration fields (samples). */
export function registrationFieldAccess(
  map: FieldAccessMap,
  serviceTypeId: string | null | undefined,
) {
  const level = (key: string): FieldAccess =>
    serviceTypeId
      ? fieldAccess(map, 'sample', registrationFieldAccessKey(serviceTypeId, key))
      : 'edit';
  return {
    canEdit: (key: string) => level(key) === 'edit',
    canSee: (key: string) => level(key) !== 'hidden',
  };
}
