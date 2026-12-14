import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ReservationStatus } from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoomDto } from './dto/room.dto';
import { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import { RoomAvailabilityQueryDto } from './dto/availability-query.dto';
import { ListRoomTypesQueryDto } from './dto/list-room-types-query.dto';
import { CreateRoomTypeDto } from './dto/room-type.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { UpdateRoomTypeDto } from './dto/update-room-type.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const RESERVING_STATUSES = [
  ReservationStatus.PENDING,
  ReservationStatus.CONFIRMED,
  ReservationStatus.CHECKED_IN,
];

const roomTypeSelect = {
  id: true,
  branchId: true,
  name: true,
  description: true,
  capacity: true,
  basePrice: true,
  amenities: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { code: true, name: true, currency: true } },
  rooms: { where: { isOutOfService: false }, select: { id: true } },
} satisfies Prisma.RoomTypeSelect;

const roomSelect = {
  id: true,
  branchId: true,
  roomTypeId: true,
  number: true,
  pavilionId: true,
  floor: true,
  housekeepingStatus: true,
  isOutOfService: true,
  createdAt: true,
  updatedAt: true,
  roomType: {
    select: {
      id: true,
      name: true,
      capacity: true,
      basePrice: true,
      isActive: true,
    },
  },
  pavilion: { select: { id: true, code: true, name: true } },
  branch: { select: { id: true, code: true, name: true } },
} satisfies Prisma.RoomSelect;

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async listRoomTypes(query: ListRoomTypesQueryDto, actor: AuthenticatedUser) {
    const branchId = this.resolveBranchId(actor, query.branchId, false);
    const types = await this.prisma.roomType.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      select: roomTypeSelect,
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
    return types.map(({ rooms, ...type }) => ({
      ...type,
      roomCount: rooms.length,
    }));
  }

  async getRoomType(id: number, actor: AuthenticatedUser) {
    const type = await this.prisma.roomType.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: roomTypeSelect,
    });
    if (!type) {
      throw new NotFoundException('Type de chambre introuvable');
    }
    const { rooms, ...summary } = type;
    return { ...summary, roomCount: rooms.length };
  }

  async createRoomType(
    dto: CreateRoomTypeDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(actor, dto.branchId, true);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.findUnique({
          where: { id: branchId },
          select: { id: true, isActive: true },
        });
        if (!branch || !branch.isActive) {
          throw new BadRequestException('Branche introuvable ou inactive');
        }
        const created = await tx.roomType.create({
          data: {
            branchId,
            name: dto.name.trim(),
            description: dto.description,
            capacity: dto.capacity,
            basePrice: new Prisma.Decimal(dto.basePrice),
            amenities: dto.amenities === null ? Prisma.JsonNull : dto.amenities,
            isActive: dto.isActive ?? true,
          },
          select: { id: true },
        });
        await this.writeAudit(
          tx,
          actor.id,
          meta,
          'ROOM_TYPE_CREATED',
          created.id,
          {
            branchId,
            changedFields: Object.keys(dto),
          },
        );
        const type = await tx.roomType.findUniqueOrThrow({
          where: { id: created.id },
          select: roomTypeSelect,
        });
        const { rooms, ...summary } = type;
        return { ...summary, roomCount: rooms.length };
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Ce nom de type existe déjà dans cette branche',
        );
      }
      throw error;
    }
  }

  async updateRoomType(
    id: number,
    dto: UpdateRoomTypeDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.roomType.findFirst({
          where: {
            id,
            ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
          },
          select: { id: true },
        });
        if (!current) {
          throw new NotFoundException('Type de chambre introuvable');
        }
        const type = await tx.roomType.update({
          where: { id },
          data: {
            ...(dto.name != null ? { name: dto.name.trim() } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.capacity != null ? { capacity: dto.capacity } : {}),
            ...(dto.basePrice != null
              ? { basePrice: new Prisma.Decimal(dto.basePrice) }
              : {}),
            ...(dto.amenities !== undefined
              ? {
                  amenities:
                    dto.amenities === null ? Prisma.JsonNull : dto.amenities,
                }
              : {}),
            ...(dto.isActive != null ? { isActive: dto.isActive } : {}),
          },
          select: roomTypeSelect,
        });
        await this.writeAudit(tx, actor.id, meta, 'ROOM_TYPE_UPDATED', id, {
          changedFields: Object.keys(dto),
        });
        const { rooms, ...summary } = type;
        return { ...summary, roomCount: rooms.length };
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Ce nom de type existe déjà dans cette branche',
        );
      }
      throw error;
    }
  }

  listRooms(query: ListRoomsQueryDto, actor: AuthenticatedUser) {
    const branchId = this.resolveBranchId(actor, query.branchId, false);
    return this.prisma.room.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.roomTypeId ? { roomTypeId: query.roomTypeId } : {}),
        ...(query.pavilionId ? { pavilionId: query.pavilionId } : {}),
        ...(query.floor !== undefined ? { floor: query.floor } : {}),
        ...(query.housekeepingStatus
          ? { housekeepingStatus: query.housekeepingStatus }
          : {}),
        ...(query.isOutOfService !== undefined
          ? { isOutOfService: query.isOutOfService }
          : {}),
      },
      select: roomSelect,
      orderBy: [{ branchId: 'asc' }, { pavilionId: 'asc' }, { number: 'asc' }],
    });
  }

  async availability(
    query: RoomAvailabilityQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(actor, query.branchId, true);
    const checkIn = this.parseDate(query.checkInDate);
    const checkOut = this.parseDate(query.checkOutDate);
    const nights = (checkOut.getTime() - checkIn.getTime()) / DAY_MS;
    if (!Number.isInteger(nights) || nights < 1 || nights > 365) {
      throw new BadRequestException(
        'La période doit durer entre 1 et 365 nuits',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findUnique({
        where: { id: branchId },
        select: { id: true, isActive: true },
      });
      if (!branch || !branch.isActive) {
        throw new BadRequestException('Branche introuvable ou inactive');
      }
      const types = await tx.roomType.findMany({
        where: {
          branchId,
          isActive: true,
          ...(query.roomTypeId ? { id: query.roomTypeId } : {}),
        },
        select: { id: true, name: true, capacity: true, basePrice: true },
      });
      const typeIds = types.map((type) => type.id);
      if (typeIds.length === 0) {
        return {
          branchId,
          checkInDate: query.checkInDate,
          checkOutDate: query.checkOutDate,
          availabilityByType: [],
          rooms: [],
        };
      }

      const allRooms = await tx.room.findMany({
        where: {
          branchId,
          roomTypeId: { in: typeIds },
          isOutOfService: false,
        },
        select: roomSelect,
        orderBy: [{ pavilionId: 'asc' }, { floor: 'asc' }, { number: 'asc' }],
      });
      const roomIds = allRooms.map((room) => room.id);
      const typeBookings = await tx.reservationRoom.findMany({
        where: {
          roomTypeId: { in: typeIds },
          checkInDate: { lt: checkOut },
          checkOutDate: { gt: checkIn },
          reservation: {
            is: { branchId, status: { in: RESERVING_STATUSES } },
          },
        },
        select: {
          roomTypeId: true,
          roomId: true,
          checkInDate: true,
          checkOutDate: true,
        },
      });
      const physicalBookings = roomIds.length
        ? await tx.reservationRoom.findMany({
            where: {
              roomId: { in: roomIds },
              checkInDate: { lt: checkOut },
              checkOutDate: { gt: checkIn },
              reservation: {
                is: { branchId, status: { in: RESERVING_STATUSES } },
              },
            },
            select: { roomId: true },
          })
        : [];
      const bookedRoomIds = new Set(
        physicalBookings
          .map((booking) => booking.roomId)
          .filter((roomId): roomId is number => roomId !== null),
      );

      const availabilityByType = types.map((type) => {
        const typeRooms = allRooms.filter(
          (room) => room.roomTypeId === type.id,
        );
        const activeTypeRoomIds = new Set(typeRooms.map((room) => room.id));
        const assignedBusyCount = typeRooms.filter((room) =>
          bookedRoomIds.has(room.id),
        ).length;
        const unassignedBookings = typeBookings.filter(
          (booking) =>
            booking.roomTypeId === type.id &&
            (booking.roomId === null || !activeTypeRoomIds.has(booking.roomId)),
        );
        let peakUnassigned = 0;
        for (
          let day = checkIn.getTime();
          day < checkOut.getTime();
          day += DAY_MS
        ) {
          const dayStart = new Date(day);
          const dayEnd = new Date(day + DAY_MS);
          peakUnassigned = Math.max(
            peakUnassigned,
            unassignedBookings.filter(
              (booking) =>
                booking.checkInDate < dayEnd && booking.checkOutDate > dayStart,
            ).length,
          );
        }
        const branchAvailableCount = Math.max(
          0,
          typeRooms.length - assignedBusyCount - peakUnassigned,
        );
        const candidates = allRooms.filter(
          (room) => room.roomTypeId === type.id && !bookedRoomIds.has(room.id),
        );
        const filteredCandidates = candidates.filter(
          (room) =>
            (query.pavilionId === undefined ||
              room.pavilionId === query.pavilionId) &&
            (query.floor === undefined || room.floor === query.floor),
        );
        const rooms = filteredCandidates.slice(0, branchAvailableCount);
        return {
          roomTypeId: type.id,
          name: type.name,
          capacity: type.capacity,
          basePrice: type.basePrice,
          branchAvailableCount,
          availableCount: rooms.length,
          rooms,
        };
      });

      return {
        branchId,
        checkInDate: query.checkInDate,
        checkOutDate: query.checkOutDate,
        availabilityByType,
        rooms: availabilityByType.flatMap((type) => type.rooms),
      };
    });
  }

  async getRoom(id: number, actor: AuthenticatedUser) {
    const room = await this.prisma.room.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: roomSelect,
    });
    if (!room) {
      throw new NotFoundException('Chambre introuvable');
    }
    return room;
  }

  async createRoom(
    dto: CreateRoomDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(actor, dto.branchId, true);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.findUnique({
          where: { id: branchId },
          select: { id: true, isActive: true },
        });
        if (!branch || !branch.isActive) {
          throw new BadRequestException('Branche introuvable ou inactive');
        }
        await this.validateRoomReferences(
          tx,
          branchId,
          dto.roomTypeId,
          dto.pavilionId,
        );
        const room = await tx.room.create({
          data: {
            branchId,
            number: dto.number.trim(),
            roomTypeId: dto.roomTypeId,
            pavilionId: dto.pavilionId,
            floor: dto.floor ?? 0,
            housekeepingStatus: dto.housekeepingStatus,
            isOutOfService: dto.isOutOfService ?? false,
          },
          select: roomSelect,
        });
        await this.writeAudit(tx, actor.id, meta, 'ROOM_CREATED', room.id, {
          branchId,
          roomTypeId: dto.roomTypeId,
          pavilionId: dto.pavilionId,
        });
        return room;
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Ce numéro existe déjà dans cette branche');
      }
      throw error;
    }
  }

  async updateRoom(
    id: number,
    dto: UpdateRoomDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.room.findFirst({
          where: {
            id,
            ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
          },
          select: {
            id: true,
            branchId: true,
            roomTypeId: true,
            pavilionId: true,
          },
        });
        if (!current) {
          throw new NotFoundException('Chambre introuvable');
        }
        const roomTypeId = dto.roomTypeId ?? current.roomTypeId;
        const pavilionId = dto.pavilionId ?? current.pavilionId;
        await this.validateRoomReferences(
          tx,
          current.branchId,
          roomTypeId,
          pavilionId,
        );
        const room = await tx.room.update({
          where: { id },
          data: {
            ...(dto.number != null ? { number: dto.number.trim() } : {}),
            ...(dto.roomTypeId != null ? { roomTypeId } : {}),
            ...(dto.pavilionId != null ? { pavilionId } : {}),
            ...(dto.floor != null ? { floor: dto.floor } : {}),
            ...(dto.housekeepingStatus != null
              ? { housekeepingStatus: dto.housekeepingStatus }
              : {}),
            ...(dto.isOutOfService != null
              ? { isOutOfService: dto.isOutOfService }
              : {}),
          },
          select: roomSelect,
        });
        await this.writeAudit(tx, actor.id, meta, 'ROOM_UPDATED', id, {
          changedFields: Object.keys(dto),
        });
        return room;
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Ce numéro existe déjà dans cette branche');
      }
      throw error;
    }
  }

  private async validateRoomReferences(
    tx: Prisma.TransactionClient,
    branchId: number,
    roomTypeId: number,
    pavilionId: number,
  ): Promise<void> {
    const [roomType, pavilion] = await Promise.all([
      tx.roomType.findFirst({
        where: { id: roomTypeId, branchId, isActive: true },
        select: { id: true },
      }),
      tx.pavilion.findFirst({
        where: { id: pavilionId, branchId },
        select: { id: true },
      }),
    ]);
    if (!roomType) {
      throw new BadRequestException('Type de chambre introuvable ou inactif');
    }
    if (!pavilion) {
      throw new BadRequestException('Pavillon introuvable dans cette branche');
    }
  }

  private resolveBranchId(
    actor: AuthenticatedUser,
    requestedBranchId: number | undefined,
    required: true,
  ): number;
  private resolveBranchId(
    actor: AuthenticatedUser,
    requestedBranchId: number | undefined,
    required: false,
  ): number | undefined;
  private resolveBranchId(
    actor: AuthenticatedUser,
    requestedBranchId: number | undefined,
    required: boolean,
  ): number | undefined {
    if (actor.branchId !== null) {
      if (requestedBranchId != null && requestedBranchId !== actor.branchId) {
        throw new ForbiddenException('Accès limité à votre branche');
      }
      return actor.branchId;
    }
    if (required && requestedBranchId == null) {
      throw new BadRequestException('branchId est requis pour ce compte');
    }
    return requestedBranchId ?? undefined;
  }

  private parseDate(value: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(
        'Date invalide ; utiliser le format AAAA-MM-JJ',
      );
    }
    return date;
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entityId: number,
    metadata: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: action.startsWith('ROOM_TYPE') ? 'RoomType' : 'Room',
        entityId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
