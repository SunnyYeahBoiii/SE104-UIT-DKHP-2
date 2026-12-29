import { Module } from '@nestjs/common'

import { AcademicsController } from './academics.controller'
import { AcademicsService } from './academics.service'
import { Clock } from './clock'
import { CourseCatalogService } from './course-catalog.service'
import { CurriculumService } from './curriculum.service'

@Module({
  controllers: [AcademicsController],
  providers: [AcademicsService, Clock, CourseCatalogService, CurriculumService],
  exports: [AcademicsService],
})
export class AcademicsModule {}
