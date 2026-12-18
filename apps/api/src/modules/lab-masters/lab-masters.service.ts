import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  LAB_MASTERS,
  nextLabMasterCode,
  type AuditAction,
  type GeoImportQuery,
  type LabMasterImportResultDto,
  type LabMasterInput,
  type LabMasterItemDto,
  type LabMasterKind,
  type LabMasterListQuery,
  type LabMasterOptionDto,
  type PageQuery,
} from '@flux/shared';
import { AppException } from '../../common/errors/app.exception';
import { Paginated, toSkipTake } from '../../common/pagination/pagination';
import { PrismaService } from '../../database/prisma.service';
import { fieldChanges, recordAudit } from '../audit/audit';
import type { AuthUser } from '../auth/auth.types';
import { readSpreadsheet } from '../geo/spreadsheet';
import { applyLabMasters, importSpec, planLabMasters } from './lab-master-import';
import {
  AUDIT_ENTITY,
  CODE_ORDER,
  auditLabel,
  delegate,
  fieldKeys,
  isInUse,
  isUniqueViolation,
  toItemDto,
  toOptionDto,
  usageInclude,
  type Db,
  type MasterRow,
} from './lab-master-store';

const IMPORT_TRANSACTION = { maxWait: 10_000, timeout: 60_000 };

function fieldError(path: string, message: string): AppException {
  return AppException.conflict(message, { fields: [{ path, message }] });
}

/** What the audit log records: the code, the kind's fields and the status. */
function snapshot(kind: LabMasterKind, row: MasterRow): Record<string, unknown> {
  const out: Record<string, unknown> = { code: row.code, isActive: row.isActive };
  for (const key of fieldKeys(kind)) out[key] = row[key] ?? null;
  return out;
}

/**
 * Units, parameters, test methods and operators (M27): global lab masters managed by the super
 * admin through the owner connection, one record at a time or by spreadsheet import. Every
 * organisation reads the active records for its test parameters. Changes are audited as
 * platform-level entries; deleting is refused while a test parameter uses the record.
 */
@Injectable()
export class LabMastersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    kind: LabMasterKind,
    query: PageQuery & LabMasterListQuery,
  ): Promise<Paginated<LabMasterItemDto>> {
    const q = query.q?.trim();
    const where = {
      ...(query.status && { isActive: query.status === 'ACTIVE' }),
      ...(kind === 'parameters' && query.category && { category: query.category }),
      ...(q && {
        OR: ['code', ...fieldKeys(kind)].map((key) => ({
          [key]: { contains: q, mode: 'insensitive' },
        })),
      }),
    };
    const table = delegate(this.prisma, kind);
    const [rows, total] = await Promise.all([
      table.findMany({ where, orderBy: CODE_ORDER, ...toSkipTake(query), ...usageInclude(kind) }),
      table.count({ where }),
    ]);
    return new Paginated(
      rows.map((r) => toItemDto(kind, r)),
      total,
      query,
    );
  }

  /** Parameter categories in use, for the list filter. */
  async parameterCategories(): Promise<string[]> {
    const rows = await this.prisma.labParameter.findMany({
      where: { category: { not: null } },
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });
    return rows.map((r) => r.category!);
  }

  /** Active records of a kind, for pickers. */
  async options(kind: LabMasterKind): Promise<LabMasterOptionDto[]> {
    const rows = await delegate(this.prisma, kind).findMany({
      where: { isActive: true },
      orderBy: CODE_ORDER,
    });
    return rows.map((r) => toOptionDto(kind, r));
  }

  async create(
    kind: LabMasterKind,
    input: LabMasterInput,
    actor: AuthUser,
  ): Promise<LabMasterItemDto> {
    const config = LAB_MASTERS[kind];
    try {
      return await this.prisma.$transaction(async (tx) => {
        const table = delegate(tx, kind);
        await this.lock(tx, kind);
        let code = input.code;
        if (!code) {
          const codes = await table.findMany({ select: { code: true } });
          code = nextLabMasterCode(
            config.codePrefix,
            codes.map((c) => c.code),
          );
        } else if (await table.findUnique({ where: { code } })) {
          throw fieldError('code', `${config.codeLabel} ${code} already exists`);
        }
        await this.checkUnique(tx, kind, input, null);
        const data: Record<string, unknown> = { code, isActive: input.isActive ?? true };
        for (const key of fieldKeys(kind)) data[key] = input[key] ?? null;
        const created = await table.create({ data, ...usageInclude(kind) });
        await recordAudit(tx, {
          tenantId: null,
          actor,
          action: 'lab-master.created',
          entity: { type: AUDIT_ENTITY[kind], id: created.id, label: auditLabel(kind, created) },
          changes: fieldChanges(
            null,
            snapshot(kind, created),
            Object.keys(snapshot(kind, created)),
          ),
        });
        return toItemDto(kind, created);
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw AppException.conflict(`This ${config.singular} already exists`);
      throw error;
    }
  }

  async update(
    kind: LabMasterKind,
    id: string,
    input: LabMasterInput,
    actor: AuthUser,
  ): Promise<LabMasterItemDto> {
    const config = LAB_MASTERS[kind];
    try {
      return await this.prisma.$transaction(async (tx) => {
        const table = delegate(tx, kind);
        const before = await table.findUnique({ where: { id } });
        if (!before) throw AppException.notFound(`Lab ${config.singular}`, id);
        if (input.code && input.code !== before.code) {
          if (await table.findUnique({ where: { code: input.code } })) {
            throw fieldError('code', `${config.codeLabel} ${input.code} already exists`);
          }
        }
        await this.checkUnique(tx, kind, input, id);
        const data: Record<string, unknown> = {};
        for (const key of ['code', 'isActive', ...fieldKeys(kind)]) {
          if (input[key] !== undefined) data[key] = input[key];
        }
        const after = await table.update({ where: { id }, data, ...usageInclude(kind) });
        const beforeSnap = snapshot(kind, before);
        const changes = fieldChanges(beforeSnap, snapshot(kind, after), Object.keys(beforeSnap));
        if (Object.keys(changes).length > 0) {
          const action: AuditAction = changes.isActive
            ? after.isActive
              ? 'lab-master.activated'
              : 'lab-master.deactivated'
            : 'lab-master.updated';
          await recordAudit(tx, {
            tenantId: null,
            actor,
            action,
            entity: { type: AUDIT_ENTITY[kind], id, label: auditLabel(kind, after) },
            changes,
          });
        }
        return toItemDto(kind, after);
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw AppException.conflict(`This ${config.singular} already exists`);
      throw error;
    }
  }

  async remove(kind: LabMasterKind, id: string, actor: AuthUser): Promise<void> {
    const config = LAB_MASTERS[kind];
    try {
      await this.prisma.$transaction(async (tx) => {
        const table = delegate(tx, kind);
        const row = await table.findUnique({ where: { id } });
        if (!row) throw AppException.notFound(`Lab ${config.singular}`, id);
        await table.delete({ where: { id } });
        await recordAudit(tx, {
          tenantId: null,
          actor,
          action: 'lab-master.deleted',
          entity: { type: AUDIT_ENTITY[kind], id, label: auditLabel(kind, row) },
          changes: null,
        });
      });
    } catch (error) {
      if (isInUse(error)) {
        throw AppException.conflict(
          `Test parameters use this ${config.singular}. Deactivate it instead.`,
        );
      }
      throw error;
    }
  }

  async import(
    kind: LabMasterKind,
    file: Buffer,
    query: GeoImportQuery,
    actor: AuthUser,
  ): Promise<LabMasterImportResultDto> {
    const sheet = await readSpreadsheet(file, importSpec(kind));
    if (sheet.rows.length === 0) throw AppException.badRequest('The file has no data rows');
    if (query.dryRun) return (await planLabMasters(this.prisma, kind, sheet)).result;

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, kind);
      const plan = await planLabMasters(tx, kind, sheet);
      await applyLabMasters(tx, plan);
      const result = { ...plan.result, dryRun: false };
      if (result.created + result.updated > 0) {
        await recordAudit(tx, {
          tenantId: null,
          actor,
          action: 'lab-master.imported',
          entity: {
            type: 'lab-master-import',
            id: randomUUID(),
            label: `${LAB_MASTERS[kind].label} from ${query.name ?? 'a spreadsheet'}`,
          },
          changes: {
            rows: { from: null, to: result.totalRows },
            created: { from: null, to: result.created },
            updated: { from: null, to: result.updated },
            unchanged: { from: null, to: result.unchanged },
            errors: { from: null, to: result.errors },
          },
        });
      }
      return result;
    }, IMPORT_TRANSACTION);
  }

  /** One writer per master at a time, so two cannot take the same generated code. */
  private async lock(tx: Db, kind: LabMasterKind): Promise<void> {
    const key = `flux:lab-master:${kind}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }

  /** The kind's unique field (a unit's symbol, a parameter's name) is not another record's. */
  private async checkUnique(
    tx: Db,
    kind: LabMasterKind,
    input: LabMasterInput,
    id: string | null,
  ): Promise<void> {
    const unique = LAB_MASTERS[kind].fields.find((f) => f.unique)!;
    const value = input[unique.key];
    if (typeof value !== 'string') return;
    const other = await delegate(tx, kind).findFirst({
      where: {
        [unique.key]: { equals: value, mode: 'insensitive' },
        ...(id && { id: { not: id } }),
      },
    });
    if (other) {
      throw fieldError(unique.key, `${unique.label} "${value}" is already ${other.code}`);
    }
  }
}
