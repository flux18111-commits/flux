'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { FieldAccessMap, FieldEntity } from '@flux/shared';
import {
  entityFieldAccess,
  registrationFieldAccess,
  type EntityFieldAccess,
} from '@/lib/field-access';

/**
 * The signed-in user's field access (M26), from their roles. Forms use it to show fields
 * read-only or not at all; the API enforces the same rules.
 */
const FieldAccessContext = createContext<FieldAccessMap>({});

export function FieldAccessProvider({
  value,
  children,
}: {
  value: FieldAccessMap;
  children: ReactNode;
}) {
  return <FieldAccessContext.Provider value={value}>{children}</FieldAccessContext.Provider>;
}

export function useFieldAccess(entity: FieldEntity): EntityFieldAccess {
  return entityFieldAccess(useContext(FieldAccessContext), entity);
}

export function useRegistrationFieldAccess(serviceTypeId: string | null | undefined) {
  return registrationFieldAccess(useContext(FieldAccessContext), serviceTypeId);
}
