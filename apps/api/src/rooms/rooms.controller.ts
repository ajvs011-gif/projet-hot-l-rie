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
import { CreateRoomDto } from './dto/room.dto';
import { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import { ListRoomTypesQueryDto } from './dto/list-room-types-query.dto';
import { CreateRoomTypeDto } from './dto/room-type.dto';
import { RoomAvailabilityQueryDto } from './dto/availability-query.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { UpdateRoomTypeDto } from './dto/update-room-type.dto';
import { RoomsService } from './rooms.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('rooms')
@ApiBearerAuth()
@Controller()
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}
  @Get('room-types')
  @RequirePermissions('room:read')
  listRoomTypes(
    @Query() query: ListRoomTypesQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rooms.listRoomTypes(query, actor);
  }

  @Get('room-types/:id')
  @RequirePermissions('room:read')
  getRoomType(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rooms.getRoomType(id, actor);
  }

  @Post('room-types')
  @RequirePermissions('room:manage')
  createRoomType(
    @Body() dto: CreateRoomTypeDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.rooms.createRoomType(dto, actor, requestMeta(req));
  }

  @Patch('room-types/:id')
  @RequirePermissions('room:manage')
  updateRoomType(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRoomTypeDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.rooms.updateRoomType(id, dto, actor, requestMeta(req));
  }
  @Get('rooms')
  @RequirePermissions('room:read')
  listRooms(
    @Query() query: ListRoomsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rooms.listRooms(query, actor);
  }
  @Get('rooms/availability')
  @RequirePermissions('room:read')
  availability(
    @Query() query: RoomAvailabilityQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rooms.availability(query, actor);
  }

  @Get('rooms/:id')
  @RequirePermissions('room:read')
  getRoom(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.rooms.getRoom(id, actor);
  }

  @Post('rooms')
  @RequirePermissions('room:manage')
  createRoom(
    @Body() dto: CreateRoomDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.rooms.createRoom(dto, actor, requestMeta(req));
  }

  @Patch('rooms/:id')
  @RequirePermissions('room:manage')
  updateRoom(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRoomDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.rooms.updateRoom(id, dto, actor, requestMeta(req));
  }
}
