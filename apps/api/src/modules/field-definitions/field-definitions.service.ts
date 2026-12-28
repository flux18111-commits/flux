import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  AuditAction,
  FieldDefinitionDto,
  FieldDefinitionFacetsDto,
  FieldDefinitionImportResultDto,
  FieldDefinitionInput,
  FieldDefinitionListQuery,
  FieldUsageInput,
  GeoImportQuery,
  PageQuery,
  UpdateFieldDefinitionInput,
} from '@flux/shared';
import { AppException } from '../../common/errors/app.exception';
import { Paginated, toSkipTake } from '../../common/pagination/pagination';
import { PrismaService } from '../../database/prisma.service';
import { fieldChanges, recordAudit } from '../audit/audit';
import type { AuthUser } from '../auth/auth.types';
import { readSpreadsheet } from '../geo/spreadsheet';
import {
  FIELD_DEFINITION_IMPORT,
  applyFieldDefinitions,
  planFieldDefinitions,
} from './field-definition-import';
import {
  auditLabel,
  lockFieldDefinitions,
  nextFieldId,
  snapshot,
  toDto,
  usageData,
  usagesOf,
  withUsages,
  type Db,
} from './field-definition-store';

const IMPORT_TRANSACTION = { maxWait: 10_000, timeout: 60_000 };

/**
 * The central field catalogue (M28): global, managed by the super admin through the owner
 * connection. Definitions are deactivated, never deleted. Changes are audited as platform-level
 * entries.
 */
@Injectable()
export class FieldDefinitionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PageQuery & FieldDefinitionListQuery): Promise<Paginated<FieldDefinitionDto>> {
    const q = query.q?.trim();
    const contains = { contains: q, mode: 'insensitive' as const };
    const where: Prisma.FieldDefinitionWhereInput = {
      ...(query.status && { isActive: query.status === 'ACTIVE' }),
      ...(query.module && { usages: { some: { module: query.module } } }),
      ...(q && {
        OR: [
          { name: contains },
          { fieldType: contains },
          { source: contains },
          { sourceReference: contains },
          { usages: { some: { functionalArea: contains } } },
          ...(/^\d{1,6}$/.test(q) ? [{ fieldId: Number(q) }] : []),
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.fieldDefinition.findMany({
        where,
        include: withUsages,
        orderBy: { fieldId: 'asc' },
        ...toSkipTake(query),
      }),
      this.prisma.fieldDefinition.count({ where }),
    ]);
    return new Paginated(rows.map(toDto), total, query);
  }

  async facets(): Promise<FieldDefinitionFacetsDto> {
    const [modules, areas, sources] = await Promise.all([
      this.prisma.fieldUsage.findMany({
        distinct: ['module'],
        select: { module: true },
        orderBy: { module: 'asc' },
      }),
      this.prisma.fieldUsage.findMany({
        distinct: ['functionalArea'],
        select: { functionalArea: true },
        orderBy: { functionalArea: 'asc' },
      }),
      this.prisma.fieldDefinition.findMany({
        distinct: ['source'],
        select: { source: true },
        orderBy: { source: 'asc' },
      }),
    ]);
    return {
      modules: modules.map((m) => m.module),
      functionalAreas: areas.map((a) => a.functionalArea),
      sources: sources.map((s) => s.source),
    };
  }

  async create(input: FieldDefinitionInput, actor: AuthUser): Promise<FieldDefinitionDto> {
    return this.prisma.$transaction(async (tx) => {
      await lockFieldDefinitions(tx);
      const { _max } = await tx.fieldDefinition.aggregate({ _max: { fieldId: true } });
      const { usages, ...values } = input;
      await this.checkDuplicate(tx, values.name, usages, null);
      const created = await tx.fieldDefinition.create({
        data: {
          ...values,
          fieldId: nextFieldId(_max.fieldId),
          usages: { create: usageData(usages) },
        },
        include: withUsages,
      });
      const after = snapshot(created);
      await recordAudit(tx, {
        tenantId: null,
        actor,
        action: 'field-definition.created',
        entity: { type: 'field-definition', id: created.id, label: auditLabel(created) },
        changes: fieldChanges(null, after, Object.keys(after) as (keyof typeof after)[]),
      });
      return toDto(created);
    });
  }

  async update(
    id: string,
    input: UpdateFieldDefinitionInput,
    actor: AuthUser,
  ): Promise<FieldDefinitionDto> {
    return this.prisma.$transaction(async (tx) => {
      await lockFieldDefinitions(tx);
      const before = await tx.fieldDefinition.findUnique({ where: { id }, include: withUsages });
      if (!before) throw AppException.notFound('Field definition', id);
      const { usages, ...values } = input;
      if (values.name !== undefined || usages) {
        await this.checkDuplicate(tx, values.name ?? before.name, usages ?? usagesOf(before), id);
      }
      const after = await tx.fieldDefinition.update({
        where: { id },
        data: {
          ...values,
          ...(usages && {
            updatedAt: new Date(),
            usages: { deleteMany: {}, create: usageData(usages) },
          }),
        },
        include: withUsages,
      });
      const previous = snapshot(before);
      const changes = fieldChanges(
        previous,
        snapshot(after),
        Object.keys(previous) as (keyof typeof previous)[],
      );
      if (Object.keys(changes).length > 0) {
        const action: AuditAction = changes.isActive
          ? after.isActive
            ? 'field-definition.activated'
            : 'field-definition.deactivated'
          : 'field-definition.updated';
        await recordAudit(tx, {
          tenantId: null,
          actor,
          action,
          entity: { type: 'field-definition', id, label: auditLabel(after) },
          changes,
        });
      }
      return toDto(after);
    });
  }

  /** A second definition of the same name in the same place is a duplicate. */
  private async checkDuplicate(
    tx: Db,
    name: string,
    usages: readonly FieldUsageInput[],
    id: string | null,
  ): Promise<void> {
    const other = await tx.fieldDefinition.findFirst({
      where: {
        ...(id && { id: { not: id } }),
        name: { equals: name, mode: 'insensitive' },
        usages: {
          some: {
            OR: usages.map((u) => ({
              module: { equals: u.module, mode: 'insensitive' as const },
              functionalArea: { equals: u.functionalArea, mode: 'insensitive' as const },
            })),
          },
        },
      },
    });
    if (other) {
      const message = `${auditLabel(other)} is already in that module and functional area`;
      throw AppException.conflict(message, { fields: [{ path: 'name', message }] });
    }
  }

  async import(
    file: Buffer,
    query: GeoImportQuery,
    actor: AuthUser,
  ): Promise<FieldDefinitionImportResultDto> {
    const sheet = await readSpreadsheet(file, FIELD_DEFINITION_IMPORT);
    if (sheet.rows.length === 0) throw AppException.badRequest('The file has no data rows');
    if (query.dryRun) return (await planFieldDefinitions(this.prisma, sheet)).result;

    return this.prisma.$transaction(async (tx) => {
      await lockFieldDefinitions(tx);
      const plan = await planFieldDefinitions(tx, sheet);
      await applyFieldDefinitions(tx, plan);
      const result = { ...plan.result, dryRun: false };
      if (result.created + result.updated > 0) {
        await recordAudit(tx, {
          tenantId: null,
          actor,
          action: 'field-definition.imported',
          entity: {
            type: 'field-definition-import',
            id: randomUUID(),
            label: `Field definitions from ${query.name ?? 'a spreadsheet'}`,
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
}
