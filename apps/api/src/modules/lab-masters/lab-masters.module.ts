import { Module } from '@nestjs/common';
import { LabMasterOptionsController, LabMastersController } from './lab-masters.controller';
import { LabMastersService } from './lab-masters.service';

/** Units, parameters, test methods and operators: global lab masters (M27). */
@Module({
  controllers: [LabMastersController, LabMasterOptionsController],
  providers: [LabMastersService],
})
export class LabMastersModule {}
