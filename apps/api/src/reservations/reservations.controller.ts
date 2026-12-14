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
import { CancelReservationDto } from './dto/cancel-reservation.dto';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ListReservationsQueryDto } from './dto/list-reservations-query.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { ReservationsService } from './reservations.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('reservations')
@ApiBearerAuth()
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}
  @Get()
  @RequirePermissions('reservation:read')
  list(
    @Query() query: ListReservationsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reservations.list(query, actor);
  }

  @Get('room-types')
  @RequirePermissions('room:read')
  listRoomTypes(@CurrentUser() actor: AuthenticatedUser) {
    return this.reservations.listRoomTypes(actor);
  }
  @Get('availability')
  @RequirePermissions('room:read')
  availability(
    @Query() query: AvailabilityQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reservations.availability(query, actor);
  }

  @Get(':id')
  @RequirePermissions('reservation:read')
  get(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reservations.get(id, actor);
  }

  @Post()
  @RequirePermissions('reservation:create')
  create(
    @Body() dto: CreateReservationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.create(dto, actor, requestMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('reservation:update')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateReservationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.update(id, dto, actor, requestMeta(req));
  }

  @Post(':id/confirm')
  @RequirePermissions('reservation:update')
  confirm(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.confirm(id, actor, requestMeta(req));
  }

  @Post(':id/no-show')
  @RequirePermissions('reservation:update')
  noShow(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.noShow(id, actor, requestMeta(req));
  }

  @Post(':id/check-in')
  @RequirePermissions('stay:checkin')
  checkIn(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.checkIn(id, actor, requestMeta(req));
  }

  @Post(':id/check-out')
  @RequirePermissions('stay:checkout')
  checkOut(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.checkOut(id, actor, requestMeta(req));
  }

  @Post(':id/cancel')
  @RequirePermissions('reservation:cancel')
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelReservationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.reservations.cancel(id, dto, actor, requestMeta(req));
  }
}
