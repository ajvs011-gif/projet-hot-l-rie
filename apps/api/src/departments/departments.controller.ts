import {
  Body,
  Controller,
  Delete,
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
import {
  CreateDepartmentDto,
  ListDepartmentsQueryDto,
  UpdateDepartmentDto,
} from './dto/departments.dto';
import { DepartmentsService } from './departments.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('departments')
@ApiBearerAuth()
@Controller('departments')
@RequirePermissions('department:manage')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  list(
    @Query() query: ListDepartmentsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.list(query, actor);
  }

  @Get(':id')
  get(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.departments.get(id, actor);
  }

  @Post()
  create(
    @Body() dto: CreateDepartmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.departments.create(dto, actor, requestMeta(req));
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.departments.update(id, dto, actor, requestMeta(req));
  }

  @Delete(':id')
  deactivate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.departments.deactivate(id, actor, requestMeta(req));
  }
}
