import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { AssignHousekeepingTaskDto } from './dto/assign-housekeeping-task.dto';
import { CreateHousekeepingTaskDto } from './dto/create-housekeeping-task.dto';
import { ListHousekeepingTasksQueryDto } from './dto/list-housekeeping-tasks-query.dto';
import { UpdateHousekeepingTaskDto } from './dto/update-housekeeping-task.dto';
import { HousekeepingService } from './housekeeping.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('housekeeping')
@ApiBearerAuth()
@Controller('housekeeping/tasks')
export class HousekeepingController {
  constructor(private readonly housekeeping: HousekeepingService) {}
  @Get()
  @RequirePermissions('housekeeping:read')
  list(
    @Query() query: ListHousekeepingTasksQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.housekeeping.list(query, actor);
  }

  @Get(':id')
  @RequirePermissions('housekeeping:read')
  get(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.housekeeping.get(id, actor);
  }

  @Post()
  @RequirePermissions('housekeeping:manage')
  create(
    @Body() dto: CreateHousekeepingTaskDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.create(dto, actor, requestMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('housekeeping:manage')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateHousekeepingTaskDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.update(id, dto, actor, requestMeta(req));
  }

  @Patch(':id/assign')
  @RequirePermissions('housekeeping:manage')
  assign(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignHousekeepingTaskDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.assign(id, dto, actor, requestMeta(req));
  }

  @Post(':id/start')
  @RequirePermissions('housekeeping:update')
  start(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.start(id, actor, requestMeta(req));
  }

  @Post(':id/complete')
  @RequirePermissions('housekeeping:update')
  complete(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.complete(id, actor, requestMeta(req));
  }

  @Post(':id/cancel')
  @RequirePermissions('housekeeping:manage')
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.housekeeping.cancel(id, actor, requestMeta(req));
  }
}
