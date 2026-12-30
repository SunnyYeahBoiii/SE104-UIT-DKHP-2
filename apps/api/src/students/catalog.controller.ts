import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common'

import { Roles } from '../auth/auth.guard'
import type { AuthRequest } from '../auth/auth.guard'
import { Role } from '../generated/prisma/enums'
import { AcademicCatalogService } from './catalog.service'
import { cohortInput, priorityGroupInput, priorityRateInput } from './catalog.validation'

@Controller('academic-catalog')
@Roles(Role.ACADEMIC_OFFICE)
export class AcademicCatalogController {
  constructor(private readonly catalog: AcademicCatalogService) {}

  @Get()
  list(@Query('termCode') termCode?: string) {
    return this.catalog.list(termCode)
  }

  @Post('terms/:termCode/priority-groups')
  @HttpCode(201)
  createPriorityGroup(
    @Param('termCode') termCode: string,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    return this.catalog.createPriorityGroup(
      termCode,
      priorityGroupInput(body),
      this.catalog.actor(req),
    )
  }

  @Put('terms/:termCode/priority-groups/lock')
  lockPriorityGroups(@Param('termCode') termCode: string, @Req() req: AuthRequest) {
    return this.catalog.lockPriorityGroups(termCode, this.catalog.actor(req))
  }

  @Patch('terms/:termCode/priority-groups/:id')
  updatePriorityGroup(
    @Param('termCode') termCode: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    return this.catalog.updatePriorityGroup(
      termCode,
      Number(id),
      priorityRateInput(body),
      this.catalog.actor(req),
    )
  }

  @Delete('terms/:termCode/priority-groups/:id')
  @HttpCode(200)
  deletePriorityGroup(
    @Param('termCode') termCode: string,
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    return this.catalog.deletePriorityGroup(termCode, Number(id), this.catalog.actor(req))
  }

  @Post('cohorts')
  @HttpCode(201)
  createCohort(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.catalog.createCohort(cohortInput(body), this.catalog.actor(req))
  }

  @Patch('cohorts/:id')
  updateCohort(@Param('id') id: string, @Body() body: unknown, @Req() req: AuthRequest) {
    return this.catalog.updateCohort(Number(id), cohortInput(body), this.catalog.actor(req))
  }
}
