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
import {
  CancelEventBookingDto,
  CreateEventBookingDto,
  EventAvailabilityQueryDto,
  ListEventBookingsQueryDto,
  ListSpacesQueryDto,
  UpdateEventBookingDto,
} from './dto/event-booking.dto';
import { EventsService } from './events.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('events')
@ApiBearerAuth()
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}
  @Get('spaces')
  @RequirePermissions('event:read')
  listSpaces(
    @Query() query: ListSpacesQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.events.listSpaces(query, actor);
  }
  @Get('availability')
  @RequirePermissions('event:read')
  availability(
    @Query() query: EventAvailabilityQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.events.availability(query, actor);
  }
  @Get('bookings')
  @RequirePermissions('event:read')
  listBookings(
    @Query() query: ListEventBookingsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.events.listBookings(query, actor);
  }

  @Post('bookings')
  @RequirePermissions('event:manage')
  createBooking(
    @Body() dto: CreateEventBookingDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.events.createBooking(dto, actor, requestMeta(req));
  }

  @Get('bookings/:id')
  @RequirePermissions('event:read')
  getBooking(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.events.getBooking(id, actor);
  }

  @Patch('bookings/:id')
  @RequirePermissions('event:manage')
  updateBooking(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEventBookingDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.events.updateBooking(id, dto, actor, requestMeta(req));
  }

  @Post('bookings/:id/confirm')
  @RequirePermissions('event:manage')
  confirmBooking(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.events.confirmBooking(id, actor, requestMeta(req));
  }

  @Post('bookings/:id/cancel')
  @RequirePermissions('event:manage')
  cancelBooking(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelEventBookingDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.events.cancelBooking(id, dto, actor, requestMeta(req));
  }

  @Post('bookings/:id/complete')
  @RequirePermissions('event:manage')
  completeBooking(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.events.completeBooking(id, actor, requestMeta(req));
  }
}
