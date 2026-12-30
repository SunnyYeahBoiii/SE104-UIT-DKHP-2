import { Module } from '@nestjs/common'

import { Clock } from '../academics/clock'
import { AuthModule } from '../auth/auth.module'
import { TuitionModule } from '../tuition/tuition.module'
import { AcademicCatalogController } from './catalog.controller'
import { AcademicCatalogService } from './catalog.service'
import { StudentsController } from './students.controller'
import { StudentsService } from './students.service'

/** ADR-0007: students owns student profiles, priority groups and cohorts. */
@Module({
  imports: [AuthModule, TuitionModule],
  controllers: [AcademicCatalogController, StudentsController],
  providers: [AcademicCatalogService, Clock, StudentsService],
})
export class StudentsModule {}
