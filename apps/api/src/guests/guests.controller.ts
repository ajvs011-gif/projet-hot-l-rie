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
import { CreateGuestDto } from './dto/create-guest.dto';
import { ListGuestsQueryDto } from './dto/list-guests-query.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { GuestsService } from './guests.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('guests')
@ApiBearerAuth()
@Controller('guests')
export class GuestsController {
  constructor(private readonly guests: GuestsService) {}
  @Get()
  @RequirePermissions('guest:read')
  list(@Query() query: ListGuestsQueryDto) {
    return this.guests.list(query);
  }

  @Get(':id')
  @RequirePermissions('guest:read')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.guests.get(id);
  }

  @Post()
  @RequirePermissions('guest:write')
  create(
    @Body() dto: CreateGuestDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.guests.create(dto, actor, requestMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('guest:write')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGuestDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.guests.update(id, dto, actor, requestMeta(req));
  }
}
