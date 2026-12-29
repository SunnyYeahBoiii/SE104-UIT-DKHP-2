import { Module } from '@nestjs/common'

import { TuitionExtensionsService } from './tuition-extensions.service'
import { AcademicsController } from './academics.controller'
import { AcademicsService } from './academics.service'
import { Clock } from './clock'

@Module({
  controllers: [AcademicsController],
  providers: [AcademicsService, Clock, TuitionExtensionsService],
  exports: [AcademicsService],
})
export class AcademicsModule {}
