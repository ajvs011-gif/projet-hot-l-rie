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
  CreateRoleDto,
  ListAuditLogsQueryDto,
  UpdateBranchSettingsDto,
  UpdateRoleDto,
} from './dto/admin.dto';
import { AdminService } from './admin.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('roles')
  @RequirePermissions('role:manage')
  listRoles() {
    return this.admin.listRoles();
  }

  @Get('permissions')
  @RequirePermissions('role:manage')
  listPermissions() {
    return this.admin.listPermissions();
  }

  @Post('roles')
  @RequirePermissions('role:manage')
  createRole(
    @Body() dto: CreateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.admin.createRole(dto, actor, requestMeta(req));
  }

  @Patch('roles/:id')
  @RequirePermissions('role:manage')
  updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.admin.updateRole(id, dto, actor, requestMeta(req));
  }

  @Delete('roles/:id')
  @RequirePermissions('role:manage')
  deleteRole(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.admin.deleteRole(id, actor, requestMeta(req));
  }

  @Get('audit-logs')
  @RequirePermissions('role:manage')
  listAuditLogs(
    @Query() query: ListAuditLogsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.admin.listAuditLogs(query, actor);
  }

  @Get('branches/:branchId/settings')
  @RequirePermissions('settings:manage')
  getBranchSettings(
    @Param('branchId', ParseIntPipe) branchId: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.admin.getBranchSettings(branchId, actor);
  }

  @Patch('branches/:branchId/settings')
  @RequirePermissions('settings:manage')
  updateBranchSettings(
    @Param('branchId', ParseIntPipe) branchId: number,
    @Body() dto: UpdateBranchSettingsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.admin.updateBranchSettings(
      branchId,
      dto,
      actor,
      requestMeta(req),
    );
  }
}
