import { Prisma } from '@prisma/client';
import {
  LAB_MASTERS,
  LINKED_LAB_MASTER_KINDS,
  type AuditEntityType,
  type LabMasterItemDto,
  type LabMasterKind,
  type LabMasterOptionDto,
} from '@flux/shared';

/**
 * The five lab master tables share one shape (id, code, the kind's fields, is_active,
 * timestamps), so the service and the import work on any of them through this adapter.
 *
 * No Nest dependencies: the seed uses the same code.
 */

export type Db = Prisma.TransactionClient;

/** A row of any lab master table: the kind's fields are its other columns. */
export interface MasterRow {
  id: string;
  code: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count?: { testParameters: number };
  [field: string]: unknown;
}

/** The Prisma delegate calls used, typed loosely: the shapes differ per table. */
interface Delegate {
  findMany(args?: object): Promise<MasterRow[]>;
  findUnique(args: object): Promise<MasterRow | null>;
  findFirst(args: object): Promise<MasterRow | null>;
  count(args?: object): Promise<number>;
  create(args: object): Promise<MasterRow>;
  createMany(args: object): Promise<{ count: number }>;
  update(args: object): Promise<MasterRow>;
  delete(args: object): Promise<MasterRow>;
}

const MODELS = {
  parameters: 'labParameter',
  units: 'labUnit',
  'test-methods': 'labTestMethod',
  'calculation-operators': 'labCalculationOperator',
  'limit-operators': 'labLimitOperator',
} as const satisfies Record<LabMasterKind, keyof Db>;

export const AUDIT_ENTITY: Record<LabMasterKind, AuditEntityType> = {
  parameters: 'lab-parameter',
  units: 'lab-unit',
  'test-methods': 'lab-test-method',
  'calculation-operators': 'lab-calculation-operator',
  'limit-operators': 'lab-limit-operator',
};

export function delegate(db: Db, kind: LabMasterKind): Delegate {
  return db[MODELS[kind]] as unknown as Delegate;
}

/** Test parameters link to parameters, units and methods (and count as their usage). */
export const isLinked = (kind: LabMasterKind) =>
  (LINKED_LAB_MASTER_KINDS as readonly string[]).includes(kind);

/** The `include` that adds the usage count, for linked kinds. */
export const usageInclude = (kind: LabMasterKind) =>
  isLinked(kind) ? { include: { _count: { select: { testParameters: true } } } } : {};

export const fieldKeys = (kind: LabMasterKind) => LAB_MASTERS[kind].fields.map((f) => f.key);

export function values(kind: LabMasterKind, row: MasterRow): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const key of fieldKeys(kind)) out[key] = (row[key] as string | null) ?? null;
  return out;
}

export function toItemDto(kind: LabMasterKind, row: MasterRow): LabMasterItemDto {
  return {
    id: row.id,
    code: row.code,
    values: values(kind, row),
    isActive: row.isActive,
    usage: row._count?.testParameters ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toOptionDto(kind: LabMasterKind, row: MasterRow): LabMasterOptionDto {
  return { id: row.id, code: row.code, values: values(kind, row) };
}

/** "UNT-061 mg/L" for the audit log. */
export function auditLabel(kind: LabMasterKind, row: MasterRow): string {
  return `${row.code} ${String(row[LAB_MASTERS[kind].titleField] ?? '')}`.trim();
}

/** Codes sort as text; generated codes are zero-padded (UNT-009 before UNT-010). */
export const CODE_ORDER = { code: 'asc' } as const;

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function isInUse(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}
