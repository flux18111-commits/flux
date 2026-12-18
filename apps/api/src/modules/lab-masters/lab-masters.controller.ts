import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ErrorCode,
  LAB_MASTER_KINDS,
  MAX_GEO_IMPORT_BYTES,
  geoImportQuerySchema,
  labMasterInputSchema,
  labMasterListQuerySchema,
  updateLabMasterSchema,
  type GeoImportQuery,
  type LabMasterImportResultDto,
  type LabMasterInput,
  type LabMasterItemDto,
  type LabMasterKind,
  type LabMasterListQuery,
  type LabMasterOptionDto,
  type PageQuery,
} from '@flux/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { readBody } from '../../common/http/read-body';
import { Paginated, pageQuerySchema } from '../../common/pagination/pagination';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, RequirePlatformAdmin } from '../auth/decorators';
import { LabMastersService } from './lab-masters.service';

const kindParam = new ZodValidationPipe(z.enum(LAB_MASTER_KINDS));

/** The body by the kind's own fields (the kind is only known from the path). */
const body = (schema: z.ZodType, value: unknown) =>
  new ZodValidationPipe(schema).transform(value) as LabMasterInput;

/**
 * Units, parameters, test methods, calculation operators and limit operators (M27), managed by
 * the super admin: one record at a time, or imported from a spreadsheet (the bytes as the
 * request body; `?dryRun=true` (default) only checks, `?dryRun=false` saves).
 */
@Controller('platform/lab-masters')
@RequirePlatformAdmin()
export class LabMastersController {
  constructor(private readonly masters: LabMastersService) {}

  /** Parameter categories in use, for the list filter. */
  @Get('parameters/categories')
  categories(): Promise<string[]> {
    return this.masters.parameterCategories();
  }

  @Get(':kind')
  list(
    @Param('kind', kindParam) kind: LabMasterKind,
    @Query(new ZodValidationPipe(pageQuerySchema.extend(labMasterListQuerySchema.shape)))
    query: PageQuery & LabMasterListQuery,
  ): Promise<Paginated<LabMasterItemDto>> {
    return this.masters.list(kind, query);
  }

  @Post(':kind')
  create(
    @Param('kind', kindParam) kind: LabMasterKind,
    @Body() input: unknown,
    @CurrentUser() actor: AuthUser,
  ): Promise<LabMasterItemDto> {
    return this.masters.create(kind, body(labMasterInputSchema(kind), input), actor);
  }

  @Patch(':kind/:id')
  update(
    @Param('kind', kindParam) kind: LabMasterKind,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: unknown,
    @CurrentUser() actor: AuthUser,
  ): Promise<LabMasterItemDto> {
    return this.masters.update(kind, id, body(updateLabMasterSchema(kind), input), actor);
  }

  @Delete(':kind/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('kind', kindParam) kind: LabMasterKind,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<void> {
    await this.masters.remove(kind, id, actor);
  }

  @Post(':kind/import')
  async import(
    @Param('kind', kindParam) kind: LabMasterKind,
    @Query(new ZodValidationPipe(geoImportQuerySchema)) query: GeoImportQuery,
    @Req() req: Request,
    @CurrentUser() actor: AuthUser,
  ): Promise<LabMasterImportResultDto> {
    const file = await readBody(
      req,
      MAX_GEO_IMPORT_BYTES,
      () =>
        new AppException(
          HttpStatus.PAYLOAD_TOO_LARGE,
          ErrorCode.PAYLOAD_TOO_LARGE,
          `Import files can be at most ${MAX_GEO_IMPORT_BYTES / 1024 / 1024} MB`,
        ),
    );
    return this.masters.import(kind, file, query, actor);
  }
}

/**
 * Active units, parameters, methods and operators for every signed-in user: the pickers on a
 * service type's test parameters. Managed under /platform/lab-masters.
 */
@Controller('lab-masters')
export class LabMasterOptionsController {
  constructor(private readonly masters: LabMastersService) {}

  @Get(':kind')
  options(@Param('kind', kindParam) kind: LabMasterKind): Promise<LabMasterOptionDto[]> {
    return this.masters.options(kind);
  }
}
