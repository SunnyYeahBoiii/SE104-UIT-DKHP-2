import { Module } from '@nestjs/common'

import { Clock } from '../academics/clock'
import { RegistrationModule } from '../registration/registration.module'
import { ClusterCancellationService } from './cluster-cancellation.service'
import { MonitoringController } from './monitoring.controller'
import { MonitoringService } from './monitoring.service'

@Module({
  imports: [RegistrationModule],
  controllers: [MonitoringController],
  providers: [MonitoringService, ClusterCancellationService, Clock],
})
export class MonitoringModule {}
