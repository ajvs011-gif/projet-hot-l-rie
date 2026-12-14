import { Module } from '@nestjs/common';
import { ReservationsModule } from '../reservations/reservations.module';
import { PublicBookingController } from './public-booking.controller';

@Module({
  imports: [ReservationsModule],
  controllers: [PublicBookingController],
})
export class PublicBookingModule {}
