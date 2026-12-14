import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { Public } from '../auth/decorators/public.decorator';
import { AvailabilityQueryDto } from '../reservations/dto/availability-query.dto';
import { PublicCreateBookingDto } from '../reservations/dto/public-booking.dto';
import { ReservationsService } from '../reservations/reservations.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

const publicActor: AuthenticatedUser = {
  id: 0,
  email: '',
  firstName: '',
  lastName: '',
  branchId: null,
  role: 'PUBLIC',
  permissions: [],
};

@ApiTags('online-booking')
@Controller('public/booking')
export class PublicBookingController {
  constructor(private readonly reservations: ReservationsService) {}
  @Get('availability')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  availability(@Query() query: AvailabilityQueryDto) {
    return this.reservations.availability(query, publicActor);
  }

  @Post('reservations')
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  createReservation(@Body() dto: PublicCreateBookingDto, @Req() req: Request) {
    return this.reservations.createPublic(dto, requestMeta(req));
  }
}
