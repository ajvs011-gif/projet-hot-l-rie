import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { PermissionsGuard } from './auth/guards/permissions.guard';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { GuestsModule } from './guests/guests.module';
import { ReservationsModule } from './reservations/reservations.module';
import { RoomsModule } from './rooms/rooms.module';
import { BillingModule } from './billing/billing.module';
import { UsersModule } from './users/users.module';
import { HousekeepingModule } from './housekeeping/housekeeping.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { EventsModule } from './events/events.module';
import { PosModule } from './pos/pos.module';
import { StockModule } from './stock/stock.module';
import { BoutiqueModule } from './boutique/boutique.module';
import { AttendanceModule } from './attendance/attendance.module';
import { PurchasingModule } from './purchasing/purchasing.module';
import { DocumentsModule } from './documents/documents.module';
import { PublicBookingModule } from './public-booking/public-booking.module';
import { CommercialModule } from './commercial/commercial.module';
import { AdminModule } from './admin/admin.module';
import { DepartmentsModule } from './departments/departments.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Limite générale : 100 requêtes par minute et par adresse IP
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    AuthModule,
    HealthModule,
    UsersModule,
    GuestsModule,
    ReservationsModule,
    RoomsModule,
    BillingModule,
    HousekeepingModule,
    MaintenanceModule,
    EventsModule,
    PosModule,
    StockModule,
    BoutiqueModule,
    AttendanceModule,
    PurchasingModule,
    DocumentsModule,
    PublicBookingModule,
    CommercialModule,
    AdminModule,
    DepartmentsModule,
  ],
  providers: [
    // L'ORDRE COMPTE : 1) limitation de débit, 2) identification, 3) permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
