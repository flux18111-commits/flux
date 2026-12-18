import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  createVesselSchema,
  updateVesselSchema,
  vesselListFilterSchema,
  type PageQuery,
  type UpdateVesselRequest,
  type VesselDto,
  type VesselListFilter,
  type VesselSummaryDto,
} from '@flux/shared';
import type { z } from 'zod';
import { Paginated, pageQuerySchema } from '../../common/pagination/pagination';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import type { AuthUser, TenantContext } from '../auth/auth.types';
import { CurrentTenant, CurrentUser, RequireModule, RequirePermission } from '../auth/decorators';
import { redactVessel, redactVesselSummary } from './vessel-field-access';
import { VesselsService } from './vessels.service';

const listQuerySchema = pageQuerySchema.extend(vesselListFilterSchema.shape);

/** Vessels & Fleets module: reads need vessel.view, changes need vessel.manage. */
@Controller('vessels')
@RequireModule('vessels')
@RequirePermission('vessels.view')
export class VesselsController {
  constructor(private readonly vessels: VesselsService) {}

  @Get()
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(listQuerySchema)) query: PageQuery & VesselListFilter,
    @CurrentUser() user: AuthUser,
  ): Promise<Paginated<VesselSummaryDto>> {
    return (await this.vessels.list(tenant, query)).map((v) => redactVesselSummary(user, v));
  }

  @Post()
  @RequirePermission('vessels.create')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(createVesselSchema)) input: z.output<typeof createVesselSchema>,
    @CurrentUser() actor: AuthUser,
  ): Promise<VesselDto> {
    return redactVessel(actor, await this.vessels.create(tenant, input, actor));
  }

  @Get(':id')
  async get(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<VesselDto> {
    return redactVessel(user, await this.vessels.get(tenant, id));
  }

  @Patch(':id')
  @RequirePermission('vessels.edit')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateVesselSchema)) input: UpdateVesselRequest,
    @CurrentUser() actor: AuthUser,
  ): Promise<VesselDto> {
    return redactVessel(actor, await this.vessels.update(tenant, id, input, actor));
  }
}
