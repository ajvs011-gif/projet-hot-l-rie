import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UsersService } from './users.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('user:manage')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.users.listUsers(actor);
  }

  @Get('roles')
  @RequirePermissions('user:manage')
  listRoles() {
    return this.users.listRoles();
  }

  @Post()
  @RequirePermissions('user:manage', 'role:manage')
  create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.users.createUser(dto, actor, requestMeta(req));
  }

  @Patch(':id/role')
  @RequirePermissions('user:manage', 'role:manage')
  updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.users.updateRole(id, dto.roleId, actor, requestMeta(req));
  }

  @Patch(':id/deactivate')
  @RequirePermissions('user:manage')
  deactivate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.users.deactivateUser(id, actor, requestMeta(req));
  }
}
