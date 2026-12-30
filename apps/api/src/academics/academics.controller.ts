import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common'

import { Role } from '../generated/prisma/enums'
import { Roles, type AuthRequest } from '../auth/auth.guard'
import { AcademicsService, type Actor } from './academics.service'
import { CourseCatalogService } from './course-catalog.service'
import { CurriculumService } from './curriculum.service'

@Roles(Role.ACADEMIC_OFFICE)
@Controller('academics')
export class AcademicsController {
  constructor(
    private readonly academics: AcademicsService,
    private readonly courseCatalog: CourseCatalogService,
    private readonly curriculum: CurriculumService,
  ) {}

  private actor(req: AuthRequest): Actor {
    const forwarded = req.headers['x-forwarded-for']
    return {
      userId: req.auth!.user.id,
      requestId: req.requestId,
      ip:
        (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
        req.headers['x-real-ip']?.toString() ||
        'unknown',
    }
  }

  private slotId(value: string): number {
    const id = Number(value)
    if (!Number.isInteger(id) || id <= 0)
      throw new HttpException(
        { code: 'INVALID_REQUEST', message: 'Mã khung giờ không hợp lệ.' },
        400,
      )
    return id
  }

  @Get('curricula')
  listCurricula() {
    return this.curriculum.list()
  }

  @Post('curricula')
  createCurriculum(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.curriculum.save(null, body, this.actor(req))
  }

  @Put('curricula/:id')
  updateCurriculum(@Param('id') id: string, @Body() body: unknown, @Req() req: AuthRequest) {
    return this.curriculum.save(Number(id), body, this.actor(req))
  }

  @Delete('curricula/:id')
  deleteCurriculum(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.curriculum.remove(Number(id), this.actor(req))
  }

  @Get('course-catalog')
  listCourses(@Query('termCode') termCode?: string) {
    return this.courseCatalog.list(termCode)
  }

  @Post('terms/:code/courses')
  createCourse(@Param('code') code: string, @Body() body: unknown, @Req() req: AuthRequest) {
    return this.courseCatalog.save(code, null, body, this.actor(req))
  }

  @Put('terms/:code/courses/:id')
  updateCourse(
    @Param('code') code: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    return this.courseCatalog.save(code, Number(id), body, this.actor(req))
  }

  @Put('terms/:code/course-catalog')
  lockCourses(@Param('code') code: string, @Req() req: AuthRequest) {
    return this.courseCatalog.lock(code, this.actor(req))
  }

  @Get('terms')
  list() {
    return this.academics.list()
  }

  @Post('terms/:code/milestones/preview')
  preview(@Param('code') code: string, @Body() body: unknown) {
    return this.academics.previewMilestones(code, body)
  }

  @Patch('terms/:code/milestones')
  updateMilestones(@Param('code') code: string, @Body() body: unknown, @Req() req: AuthRequest) {
    return this.academics.updateMilestones(code, body, this.actor(req))
  }

  @Put('credit-limits')
  updateCreditLimits(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.academics.updateCreditLimits(body, this.actor(req))
  }

  @Post('terms/:code/slots')
  createSlot(@Param('code') code: string, @Body() body: unknown, @Req() req: AuthRequest) {
    return this.academics.createSlot(code, body, this.actor(req))
  }

  @Patch('terms/:code/slots/:slotId')
  updateSlot(
    @Param('code') code: string,
    @Param('slotId') slotId: string,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    return this.academics.updateSlot(code, this.slotId(slotId), body, this.actor(req))
  }

  @Delete('terms/:code/slots/:slotId')
  deleteSlot(
    @Param('code') code: string,
    @Param('slotId') slotId: string,
    @Req() req: AuthRequest,
  ) {
    return this.academics.deleteSlot(code, this.slotId(slotId), this.actor(req))
  }
}
