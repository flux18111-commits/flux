import { Module } from '@nestjs/common';
import { FieldDefinitionsController } from './field-definitions.controller';
import { FieldDefinitionsService } from './field-definitions.service';

/** The central field catalogue (M28). */
@Module({
  controllers: [FieldDefinitionsController],
  providers: [FieldDefinitionsService],
})
export class FieldDefinitionsModule {}
