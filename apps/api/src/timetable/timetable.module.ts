import { Module } from '@nestjs/common'

import { RegistrationModule } from '../registration/registration.module'
import { SectionsController } from './sections.controller'
import { SectionsService } from './sections.service'
import { TimetableController } from './timetable.controller'
import { TimetableService } from './timetable.service'

@Module({
  imports: [RegistrationModule],
  controllers: [TimetableController, SectionsController],
  providers: [TimetableService, SectionsService],
})
export class TimetableModule {}
