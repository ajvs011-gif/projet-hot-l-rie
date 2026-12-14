import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import {
  AttendanceClockDto,
  ListAttendanceQueryDto,
} from './dto/attendance.dto';
import { AttendanceService } from './attendance.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post('clock-in')
  @RequirePermissions('attendance:clock')
  clockIn(
    @Body() dto: AttendanceClockDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.attendance.clockIn(dto, actor, requestMeta(req));
  }

  @Post('clock-out')
  @RequirePermissions('attendance:clock')
  clockOut(
    @Body() dto: AttendanceClockDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.attendance.clockOut(dto, actor, requestMeta(req));
  }

  @Get('open')
  @RequirePermissions('attendance:clock')
  getOpen(@CurrentUser() actor: AuthenticatedUser) {
    return this.attendance.getOpenAttendance(actor);
  }
  @Get('me')
  @RequirePermissions('attendance:clock')
  listMine(
    @Query() query: ListAttendanceQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.attendance.listMine(query, actor);
  }
  @Get()
  @RequirePermissions('attendance:manage')
  listForManagers(
    @Query() query: ListAttendanceQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.attendance.listForManagers(query, actor);
  }
}
