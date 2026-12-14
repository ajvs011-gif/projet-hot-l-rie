import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttendanceClockDto,
  ListAttendanceQueryDto,
} from './dto/attendance.dto';

const attendanceSelect = {
  id: true,
  userId: true,
  branchId: true,
  clockIn: true,
  clockOut: true,
  clockInLat: true,
  clockInLng: true,
  clockOutLat: true,
  clockOutLng: true,
  clockInInZone: true,
  createdAt: true,
  user: { select: { id: true, firstName: true, lastName: true, email: true } },
  branch: { select: { id: true, code: true, name: true } },
} satisfies Prisma.AttendanceSelect;

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  async clockIn(
    dto: AttendanceClockDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    this.validateCoordinates(dto);
    const branchId = this.resolveBranchId(dto.branchId, actor);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    return this.withSerializableRetry(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: branchId, isActive: true },
        select: {
          id: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
        },
      });
      if (!branch)
        throw new NotFoundException('Branche introuvable ou inactive');
      const open = await tx.attendance.findFirst({
        where: { userId: actor.id, clockOut: null },
        select: { id: true },
      });
      if (open)
        throw new ConflictException('Vous avez déjà un pointage ouvert');

      const geofence = this.checkGeofence(branch, dto.latitude, dto.longitude);
      const attendance = await tx.attendance.create({
        data: {
          userId: actor.id,
          branchId,
          clockIn: new Date(),
          clockInLat:
            dto.latitude === undefined
              ? null
              : new Prisma.Decimal(dto.latitude),
          clockInLng:
            dto.longitude === undefined
              ? null
              : new Prisma.Decimal(dto.longitude),
          clockInInZone: geofence.inZone,
        },
        select: attendanceSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'ATTENDANCE_CLOCKED_IN',
        attendance.id,
        {
          branchId,
          inZone: geofence.inZone,
          distanceMeters: geofence.distanceMeters,
        },
      );
      return { ...attendance, distanceMeters: geofence.distanceMeters };
    });
  }

  async clockOut(
    dto: AttendanceClockDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    this.validateCoordinates(dto);
    return this.withSerializableRetry(async (tx) => {
      const attendance = await tx.attendance.findFirst({
        where: {
          userId: actor.id,
          clockOut: null,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        orderBy: { clockIn: 'desc' },
        select: { id: true, branchId: true },
      });
      if (!attendance)
        throw new NotFoundException('Aucun pointage ouvert à clôturer');
      if (dto.branchId !== undefined && dto.branchId !== attendance.branchId) {
        throw new BadRequestException(
          'Le pointage ouvert appartient à une autre branche',
        );
      }
      const branch = await tx.branch.findUnique({
        where: { id: attendance.branchId },
        select: { latitude: true, longitude: true, geofenceRadiusM: true },
      });
      if (!branch)
        throw new NotFoundException('Branche du pointage introuvable');
      const geofence = this.checkGeofence(branch, dto.latitude, dto.longitude);
      const updated = await tx.attendance.update({
        where: { id: attendance.id },
        data: {
          clockOut: new Date(),
          clockOutLat:
            dto.latitude === undefined
              ? null
              : new Prisma.Decimal(dto.latitude),
          clockOutLng:
            dto.longitude === undefined
              ? null
              : new Prisma.Decimal(dto.longitude),
        },
        select: attendanceSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'ATTENDANCE_CLOCKED_OUT',
        attendance.id,
        {
          branchId: attendance.branchId,
          inZone: geofence.inZone,
          distanceMeters: geofence.distanceMeters,
        },
      );
      return {
        ...updated,
        clockOutInZone: geofence.inZone,
        distanceMeters: geofence.distanceMeters,
      };
    });
  }

  async getOpenAttendance(actor: AuthenticatedUser) {
    return this.prisma.attendance.findFirst({
      where: { userId: actor.id, clockOut: null },
      select: attendanceSelect,
      orderBy: { clockIn: 'desc' },
    });
  }

  async listMine(query: ListAttendanceQueryDto, actor: AuthenticatedUser) {
    this.assertDateRange(query.from, query.to);
    return this.list({
      ...query,
      userId: actor.id,
      branchId: actor.branchId ?? undefined,
    });
  }

  async listForManagers(
    query: ListAttendanceQueryDto,
    actor: AuthenticatedUser,
  ) {
    this.assertDateRange(query.from, query.to);
    if (
      actor.branchId !== null &&
      query.branchId !== undefined &&
      query.branchId !== actor.branchId
    ) {
      throw new ForbiddenException('Accès limité à votre branche');
    }
    return this.list({
      ...query,
      branchId: actor.branchId ?? query.branchId,
    });
  }

  private async list(query: ListAttendanceQueryDto) {
    const where: Prisma.AttendanceWhereInput = {
      ...(query.branchId === undefined ? {} : { branchId: query.branchId }),
      ...(query.userId === undefined ? {} : { userId: query.userId }),
      ...(query.from || query.to
        ? {
            clockIn: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.attendance.findMany({
        where,
        select: attendanceSelect,
        orderBy: [{ clockIn: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.attendance.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  private validateCoordinates(dto: AttendanceClockDto) {
    if ((dto.latitude === undefined) !== (dto.longitude === undefined)) {
      throw new BadRequestException(
        'latitude et longitude doivent être fournies ensemble',
      );
    }
  }

  private checkGeofence(
    branch: {
      latitude: Prisma.Decimal | null;
      longitude: Prisma.Decimal | null;
      geofenceRadiusM: number;
    },
    latitude?: number,
    longitude?: number,
  ) {
    if (
      branch.latitude === null ||
      branch.longitude === null ||
      latitude === undefined ||
      longitude === undefined
    ) {
      return { inZone: null, distanceMeters: null };
    }
    const distanceMeters = this.distanceInMeters(
      latitude,
      longitude,
      Number(branch.latitude),
      Number(branch.longitude),
    );
    return {
      inZone: distanceMeters <= branch.geofenceRadiusM,
      distanceMeters: Math.round(distanceMeters),
    };
  }

  private distanceInMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ) {
    const radians = (degrees: number) => (degrees * Math.PI) / 180;
    const earthRadius = 6_371_000;
    const deltaLat = radians(lat2 - lat1);
    const deltaLon = radians(lon2 - lon1);
    const haversine =
      Math.sin(deltaLat / 2) ** 2 +
      Math.cos(radians(lat1)) *
        Math.cos(radians(lat2)) *
        Math.sin(deltaLon / 2) ** 2;
    return (
      earthRadius *
      2 *
      Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
    );
  }

  private resolveBranchId(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId) {
        throw new ForbiddenException('Accès limité à votre branche');
      }
      return actor.branchId;
    }
    return requested;
  }

  private assertDateRange(from?: string, to?: string) {
    if (from && to && new Date(from) > new Date(to)) {
      throw new BadRequestException(
        'La date de début doit précéder la date de fin',
      );
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    attendanceId: number,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'Attendance',
        entityId: attendanceId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }

  private async withSerializableRetry<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2034' ||
          attempt >= 2
        ) {
          throw error;
        }
      }
    }
  }
}
