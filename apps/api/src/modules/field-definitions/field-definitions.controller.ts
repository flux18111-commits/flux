import {
  Body,
  Controller,
  Get,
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
  MAX_GEO_IMPORT_BYTES,
  fieldDefinitionInputSchema,
  fieldDefinitionListQuerySchema,
  geoImportQuerySchema,
  updateFieldDefinitionSchema,
  type FieldDefinitionDto,
  type FieldDefinitionFacetsDto,
  type FieldDefinitionImportResultDto,
  type FieldDefinitionInput,
  type FieldDefinitionListQuery,
  type GeoImportQuery,
  type PageQuery,
  type UpdateFieldDefinitionInput,
} from '@flux/shared';
import type { Request } from 'express';
import { AppException } from '../../common/errors/app.exception';
import { readBody } from '../../common/http/read-body';
import { Paginated, pageQuerySchema } from '../../common/pagination/pagination';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, RequirePlatformAdmin } from '../auth/decorators';
import { FieldDefinitionsService } from './field-definitions.service';

/** The central field catalogue (M28), managed by the super admin. There is no delete. */
@Controller('platform/field-definitions')
@RequirePlatformAdmin()
export class FieldDefinitionsController {
  constructor(private readonly definitions: FieldDefinitionsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(pageQuerySchema.extend(fieldDefinitionListQuerySchema.shape)))
    query: PageQuery & FieldDefinitionListQuery,
  ): Promise<Paginated<FieldDefinitionDto>> {
    return this.definitions.list(query);
  }

  /** Modules, functional areas and sources in use. */
  @Get('facets')
  facets(): Promise<FieldDefinitionFacetsDto> {
    return this.definitions.facets();
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(fieldDefinitionInputSchema)) input: FieldDefinitionInput,
    @CurrentUser() actor: AuthUser,
  ): Promise<FieldDefinitionDto> {
    return this.definitions.create(input, actor);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateFieldDefinitionSchema)) input: UpdateFieldDefinitionInput,
    @CurrentUser() actor: AuthUser,
  ): Promise<FieldDefinitionDto> {
    return this.definitions.update(id, input, actor);
  }

  /** The file's bytes as the body; `?dryRun=true` (default) only checks. */
  @Post('import')
  async import(
    @Query(new ZodValidationPipe(geoImportQuerySchema)) query: GeoImportQuery,
    @Req() req: Request,
    @CurrentUser() actor: AuthUser,
  ): Promise<FieldDefinitionImportResultDto> {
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
    return this.definitions.import(file, query, actor);
  }
}
