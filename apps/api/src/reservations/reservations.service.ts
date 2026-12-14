import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HousekeepingStatus,
  Priority,
  Prisma,
  ReservationSource,
  ReservationStatus,
  TaskStatus,
  TaskType,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CancelReservationDto } from './dto/cancel-reservation.dto';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ListReservationsQueryDto } from './dto/list-reservations-query.dto';
import { ReservationRoomDto } from './dto/reservation-room.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { PublicCreateBookingDto } from './dto/public-booking.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const BLOCKING_STATUSES = [
  ReservationStatus.PENDING,
  ReservationStatus.CONFIRMED,
  ReservationStatus.CHECKED_IN,
];

const reservationSelect = {
  id: true,
  code: true,
  branchId: true,
  status: true,
  source: true,
  checkInDate: true,
  checkOutDate: true,
  adults: true,
  children: true,
  totalAmount: true,
  commercialPartnerId: true,
  commercialPartner: { select: { id: true, name: true, type: true } },
  commercialCommission: {
    select: { id: true, rate: true, amount: true, status: true },
  },
  notes: true,
  cancelledAt: true,
  cancellationReason: true,
  createdAt: true,
  guest: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  },
  rooms: {
    select: {
      id: true,
      roomTypeId: true,
      roomId: true,
      checkInDate: true,
      checkOutDate: true,
      nightlyRate: true,
      roomType: { select: { id: true, name: true } },
      room: { select: { id: true, number: true } },
    },
  },
} satisfies Prisma.ReservationSelect;

type ReservationSummary = Prisma.ReservationGetPayload<{
  select: typeof reservationSelect;
}>;

interface DateRange {
  checkIn: Date;
  checkOut: Date;
  nights: number;
}

interface RequestedRoom {
  roomTypeId: number;
  roomId?: number;
}

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  list(query: ListReservationsQueryDto, actor: AuthenticatedUser) {
    const from = query.from ? this.parseDate(query.from) : undefined;
    const to = query.to ? this.parseDate(query.to) : undefined;
    if (from && to && from > to) {
      throw new BadRequestException(
        'La date de début doit précéder la date de fin',
      );
    }

    return this.prisma.reservation.findMany({
      where: {
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        ...(query.status ? { status: query.status } : {}),
        ...(query.guestId ? { guestId: query.guestId } : {}),
        ...(from || to
          ? {
              ...(from ? { checkOutDate: { gt: from } } : {}),
              ...(to
                ? { checkInDate: { lt: new Date(to.getTime() + DAY_MS) } }
                : {}),
            }
          : {}),
      },
      select: reservationSelect,
      orderBy: [{ checkInDate: 'asc' }, { createdAt: 'desc' }],
      take: query.limit,
      skip: query.offset,
    });
  }

  async get(id: number, actor: AuthenticatedUser): Promise<ReservationSummary> {
    const reservation = await this.prisma.reservation.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: reservationSelect,
    });
    if (!reservation) {
      throw new NotFoundException('Réservation introuvable');
    }
    return reservation;
  }

  listRoomTypes(actor: AuthenticatedUser) {
    return this.prisma.roomType.findMany({
      where: {
        isActive: true,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        id: true,
        branchId: true,
        name: true,
        capacity: true,
        basePrice: true,
        branch: { select: { code: true, name: true, currency: true } },
        rooms: {
          where: { isOutOfService: false },
          select: { id: true, number: true },
          orderBy: { number: 'asc' },
        },
      },
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
  }

  async availability(query: AvailabilityQueryDto, actor: AuthenticatedUser) {
    const branchId = actor.branchId ?? query.branchId;
    if (!branchId) {
      throw new BadRequestException(
        'branchId est requis pour un compte multi-branches',
      );
    }
    if (
      actor.branchId !== null &&
      query.branchId !== undefined &&
      query.branchId !== actor.branchId
    ) {
      throw new BadRequestException(
        'La recherche doit rester dans votre branche',
      );
    }
    const period = this.makePeriod(query.checkInDate, query.checkOutDate);

    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findUnique({
        where: { id: branchId },
        select: { id: true, isActive: true },
      });
      if (!branch || !branch.isActive) {
        throw new BadRequestException('Branche introuvable ou inactive');
      }
      const types = await tx.roomType.findMany({
        where: { branchId, isActive: true },
        select: {
          id: true,
          name: true,
          capacity: true,
          basePrice: true,
          rooms: {
            where: { isOutOfService: false },
            select: { id: true, number: true },
            orderBy: { number: 'asc' },
          },
        },
        orderBy: { name: 'asc' },
      });
      const typeIds = types.map((type) => type.id);
      const bookings = typeIds.length
        ? await tx.reservationRoom.findMany({
            where: {
              roomTypeId: { in: typeIds },
              checkInDate: { lt: period.checkOut },
              checkOutDate: { gt: period.checkIn },
              reservation: {
                is: {
                  branchId,
                  status: { in: BLOCKING_STATUSES },
                },
              },
            },
            select: {
              roomTypeId: true,
              roomId: true,
              checkInDate: true,
              checkOutDate: true,
            },
          })
        : [];

      return types.map((type) => {
        const typeBookings = bookings.filter(
          (booking) => booking.roomTypeId === type.id,
        );
        let peakOccupancy = 0;
        for (
          let day = period.checkIn.getTime();
          day < period.checkOut.getTime();
          day += DAY_MS
        ) {
          const dayStart = new Date(day);
          const dayEnd = new Date(day + DAY_MS);
          peakOccupancy = Math.max(
            peakOccupancy,
            typeBookings.filter(
              (booking) =>
                booking.checkInDate < dayEnd && booking.checkOutDate > dayStart,
            ).length,
          );
        }
        const availableCount = Math.max(0, type.rooms.length - peakOccupancy);
        const occupiedRoomIds = new Set(
          typeBookings
            .map((booking) => booking.roomId)
            .filter((roomId): roomId is number => roomId !== null),
        );
        const availableRooms = type.rooms
          .filter((room) => !occupiedRoomIds.has(room.id))
          .slice(0, availableCount);

        return {
          id: type.id,
          branchId,
          name: type.name,
          capacity: type.capacity,
          basePrice: type.basePrice,
          availableCount,
          availableRooms,
        };
      });
    });
  }

  create(
    dto: CreateReservationDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<ReservationSummary> {
    const branchId = actor.branchId ?? dto.branchId;
    if (!branchId) {
      throw new BadRequestException(
        'branchId est requis pour un compte multi-branches',
      );
    }
    if (
      actor.branchId !== null &&
      dto.branchId !== undefined &&
      dto.branchId !== actor.branchId
    ) {
      throw new BadRequestException(
        'La réservation doit rester dans votre branche',
      );
    }

    const period = this.makePeriod(dto.checkInDate, dto.checkOutDate);
    const requestedRooms = this.normalizeRooms(dto.rooms);
    const guestCount = (dto.adults ?? 1) + (dto.children ?? 0);
    this.validateGuestCount(dto.adults ?? 1, dto.children ?? 0);

    return this.withSerializableRetry(async (tx) => {
      const [branch, guest] = await Promise.all([
        tx.branch.findUnique({
          where: { id: branchId },
          select: { id: true, isActive: true, currency: true },
        }),
        tx.guest.findUnique({
          where: { id: dto.guestId },
          select: { id: true },
        }),
      ]);
      if (!branch || !branch.isActive) {
        throw new BadRequestException('Branche introuvable ou inactive');
      }
      if (!guest) {
        throw new BadRequestException('Client introuvable');
      }

      const commercialPartner = dto.commercialPartnerId
        ? await tx.commercialPartner.findFirst({
            where: { id: dto.commercialPartnerId, branchId, isActive: true },
            select: { id: true, type: true, commissionRate: true },
          })
        : null;
      if (dto.commercialPartnerId && !commercialPartner) {
        throw new BadRequestException(
          'Partenaire commercial introuvable ou inactif pour cette branche',
        );
      }

      const types = await this.validateAvailability(
        tx,
        branchId,
        period,
        requestedRooms,
        guestCount,
      );
      const totalAmount = this.calculateTotal(
        types,
        requestedRooms,
        period.nights,
      );
      const reservation = await tx.reservation.create({
        data: {
          code: this.generateCode(),
          branchId,
          guestId: guest.id,
          commercialPartnerId: commercialPartner?.id,
          createdById: actor.id,
          status: ReservationStatus.PENDING,
          source:
            dto.source ??
            (commercialPartner?.type === 'AGENCY'
              ? ReservationSource.AGENCY
              : ReservationSource.WALK_IN),
          checkInDate: period.checkIn,
          checkOutDate: period.checkOut,
          adults: dto.adults ?? 1,
          children: dto.children ?? 0,
          totalAmount,
          notes: dto.notes,
        },
        select: { id: true },
      });
      if (commercialPartner && commercialPartner.commissionRate.gt(0)) {
        await tx.commercialCommission.create({
          data: {
            branchId,
            partnerId: commercialPartner.id,
            reservationId: reservation.id,
            rate: commercialPartner.commissionRate,
            amount: totalAmount
              .mul(commercialPartner.commissionRate)
              .div(100)
              .toDecimalPlaces(2),
            currency: branch.currency,
          },
        });
      }
      await this.createReservationRooms(
        tx,
        reservation.id,
        period,
        requestedRooms,
        types,
      );
      await this.writeAudit(
        tx,
        actor.id,
        meta,
        'RESERVATION_CREATED',
        reservation.id,
        {
          branchId,
          guestId: guest.id,
          roomCount: requestedRooms.length,
        },
      );
      await this.notifications.queueReservationEvent(
        tx,
        reservation.id,
        'RESERVATION_RECEIVED',
      );
      return tx.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
        select: reservationSelect,
      });
    });
  }

  createPublic(dto: PublicCreateBookingDto, meta: RequestMeta) {
    if (!dto.guest.email && !dto.guest.phone) {
      throw new BadRequestException(
        'Un e-mail ou un numéro de téléphone est obligatoire',
      );
    }
    const period = this.makePeriod(dto.checkInDate, dto.checkOutDate);
    const requestedRooms = this.normalizeRooms(dto.rooms);
    this.validateGuestCount(dto.adults, dto.children);

    return this.withSerializableRetry(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: dto.branchId, isActive: true },
        select: { id: true, currency: true },
      });
      if (!branch)
        throw new BadRequestException('Branche introuvable ou inactive');
      const guest = await tx.guest.create({
        data: {
          firstName: dto.guest.firstName,
          lastName: dto.guest.lastName,
          email: dto.guest.email ?? null,
          phone: dto.guest.phone?.trim() || null,
        },
        select: { id: true },
      });
      const types = await this.validateAvailability(
        tx,
        branch.id,
        period,
        requestedRooms,
        dto.adults + dto.children,
      );
      const totalAmount = this.calculateTotal(
        types,
        requestedRooms,
        period.nights,
      );
      const reservation = await tx.reservation.create({
        data: {
          code: this.generateCode(),
          branchId: branch.id,
          guestId: guest.id,
          status: ReservationStatus.PENDING,
          source: ReservationSource.ONLINE,
          checkInDate: period.checkIn,
          checkOutDate: period.checkOut,
          adults: dto.adults,
          children: dto.children,
          totalAmount,
          notes: dto.notes?.trim() || null,
        },
        select: { id: true, code: true },
      });
      await this.createReservationRooms(
        tx,
        reservation.id,
        period,
        requestedRooms,
        types,
      );
      await tx.auditLog.create({
        data: {
          action: 'PUBLIC_RESERVATION_CREATED',
          entity: 'Reservation',
          entityId: reservation.id,
          ipAddress: meta.ipAddress,
          metadata: {
            branchId: branch.id,
            source: ReservationSource.ONLINE,
            roomCount: requestedRooms.length,
          },
        },
      });
      await this.notifications.queueReservationEvent(
        tx,
        reservation.id,
        'RESERVATION_RECEIVED',
      );
      return tx.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
        select: {
          id: true,
          code: true,
          status: true,
          source: true,
          checkInDate: true,
          checkOutDate: true,
          adults: true,
          children: true,
          totalAmount: true,
          branch: { select: { id: true, name: true, currency: true } },
          rooms: {
            select: {
              roomTypeId: true,
              roomId: true,
              nightlyRate: true,
              roomType: { select: { name: true } },
            },
          },
        },
      });
    });
  }

  update(
    id: number,
    dto: UpdateReservationDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<ReservationSummary> {
    return this.withSerializableRetry(async (tx) => {
      const current = await tx.reservation.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        include: {
          rooms: {
            select: { roomTypeId: true, roomId: true, nightlyRate: true },
          },
        },
      });
      if (!current) {
        throw new NotFoundException('Réservation introuvable');
      }
      if (
        current.status !== ReservationStatus.PENDING &&
        current.status !== ReservationStatus.CONFIRMED
      ) {
        throw new ConflictException(
          'Seules les réservations en attente ou confirmées peuvent être modifiées',
        );
      }

      const checkInDate =
        dto.checkInDate ?? this.formatDate(current.checkInDate);
      const checkOutDate =
        dto.checkOutDate ?? this.formatDate(current.checkOutDate);
      const period = this.makePeriod(checkInDate, checkOutDate);
      const requestedRooms = dto.rooms
        ? this.normalizeRooms(dto.rooms)
        : current.rooms.map(({ roomTypeId, roomId }) => ({
            roomTypeId,
            roomId: roomId ?? undefined,
          }));
      const adults = dto.adults ?? current.adults;
      const children = dto.children ?? current.children;
      const guestCount = adults + children;
      this.validateGuestCount(adults, children);

      if (dto.guestId !== undefined) {
        const guest = await tx.guest.findUnique({
          where: { id: dto.guestId },
          select: { id: true },
        });
        if (!guest) {
          throw new BadRequestException('Client introuvable');
        }
      }

      const types = await this.validateAvailability(
        tx,
        current.branchId,
        period,
        requestedRooms,
        guestCount,
        current.id,
      );
      const totalAmount = dto.rooms
        ? this.calculateTotal(types, requestedRooms, period.nights)
        : current.rooms
            .reduce(
              (total, room) => total.add(room.nightlyRate),
              new Prisma.Decimal(0),
            )
            .mul(period.nights);

      if (dto.rooms) {
        await tx.reservationRoom.deleteMany({ where: { reservationId: id } });
        await this.createReservationRooms(
          tx,
          id,
          period,
          requestedRooms,
          types,
        );
      } else if (
        dto.checkInDate !== undefined ||
        dto.checkOutDate !== undefined
      ) {
        await tx.reservationRoom.updateMany({
          where: { reservationId: id },
          data: { checkInDate: period.checkIn, checkOutDate: period.checkOut },
        });
      }

      await tx.reservation.update({
        where: { id },
        data: {
          ...(dto.guestId !== undefined ? { guestId: dto.guestId } : {}),
          ...(dto.checkInDate !== undefined || dto.checkOutDate !== undefined
            ? { checkInDate: period.checkIn, checkOutDate: period.checkOut }
            : {}),
          ...(dto.adults !== undefined ? { adults } : {}),
          ...(dto.children !== undefined ? { children } : {}),
          ...(dto.source !== undefined ? { source: dto.source } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          totalAmount,
        },
      });
      if (current.commercialPartnerId !== null) {
        const commission = await tx.commercialCommission.findUnique({
          where: { reservationId: id },
          select: { id: true, rate: true, status: true },
        });
        if (commission?.status === 'PENDING') {
          await tx.commercialCommission.update({
            where: { id: commission.id },
            data: {
              amount: totalAmount
                .mul(commission.rate)
                .div(100)
                .toDecimalPlaces(2),
            },
          });
        }
      }
      await this.writeAudit(tx, actor.id, meta, 'RESERVATION_UPDATED', id, {
        roomCount: requestedRooms.length,
      });
      return tx.reservation.findUniqueOrThrow({
        where: { id },
        select: reservationSelect,
      });
    });
  }

  confirm(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.transition(
      id,
      [ReservationStatus.PENDING],
      ReservationStatus.CONFIRMED,
      'RESERVATION_CONFIRMED',
      actor,
      meta,
    );
  }

  checkIn(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.transition(
      id,
      [ReservationStatus.CONFIRMED],
      ReservationStatus.CHECKED_IN,
      'RESERVATION_CHECKED_IN',
      actor,
      meta,
    );
  }

  checkOut(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.transition(
      id,
      [ReservationStatus.CHECKED_IN],
      ReservationStatus.CHECKED_OUT,
      'RESERVATION_CHECKED_OUT',
      actor,
      meta,
    );
  }

  noShow(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.transition(
      id,
      [ReservationStatus.CONFIRMED],
      ReservationStatus.NO_SHOW,
      'RESERVATION_NO_SHOW',
      actor,
      meta,
    );
  }

  cancel(
    id: number,
    dto: CancelReservationDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.transition(
      id,
      [ReservationStatus.PENDING, ReservationStatus.CONFIRMED],
      ReservationStatus.CANCELLED,
      'RESERVATION_CANCELLED',
      actor,
      meta,
      dto.reason?.trim() || undefined,
    );
  }

  private async transition(
    id: number,
    allowed: ReservationStatus[],
    status: ReservationStatus,
    action: string,
    actor: AuthenticatedUser,
    meta: RequestMeta,
    cancellationReason?: string,
  ): Promise<ReservationSummary> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.reservation.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          status: true,
          checkInDate: true,
          branchId: true,
          rooms: { select: { roomId: true } },
        },
      });
      if (!current) {
        throw new NotFoundException('Réservation introuvable');
      }
      if (!allowed.includes(current.status)) {
        throw new ConflictException(
          `Transition impossible depuis le statut ${current.status}`,
        );
      }
      if (
        status === ReservationStatus.NO_SHOW &&
        current.checkInDate >
          this.parseDate(new Date().toISOString().slice(0, 10))
      ) {
        throw new ConflictException(
          'Une réservation ne peut être déclarée non présentée avant la date d’arrivée',
        );
      }

      const assignedRoomIds = [
        ...new Set(
          current.rooms
            .map((reservationRoom) => reservationRoom.roomId)
            .filter((roomId): roomId is number => roomId !== null),
        ),
      ];
      if (status === ReservationStatus.CHECKED_IN && assignedRoomIds.length) {
        const rooms = await tx.room.findMany({
          where: { id: { in: assignedRoomIds }, branchId: current.branchId },
          select: {
            number: true,
            housekeepingStatus: true,
            isOutOfService: true,
          },
        });
        const notReady = rooms.filter(
          (room) =>
            room.isOutOfService ||
            (room.housekeepingStatus !== HousekeepingStatus.CLEAN &&
              room.housekeepingStatus !== HousekeepingStatus.INSPECTED),
        );
        if (notReady.length) {
          throw new ConflictException(
            `Check-in impossible : chambres non prêtes (${notReady.map((room) => room.number).join(', ')})`,
          );
        }
      }

      await tx.reservation.update({
        where: { id },
        data: {
          status,
          ...(status === ReservationStatus.CANCELLED
            ? {
                cancelledAt: new Date(),
                cancellationReason: cancellationReason ?? null,
              }
            : {}),
        },
      });
      if (status === ReservationStatus.CANCELLED) {
        await tx.commercialCommission.updateMany({
          where: { reservationId: id, status: { in: ['PENDING', 'APPROVED'] } },
          data: { status: 'CANCELLED' },
        });
      }
      if (status === ReservationStatus.CONFIRMED) {
        await this.notifications.queueReservationEvent(
          tx,
          current.id,
          'RESERVATION_CONFIRMED',
        );
      } else if (status === ReservationStatus.CANCELLED) {
        await this.notifications.queueReservationEvent(
          tx,
          current.id,
          'RESERVATION_CANCELLED',
        );
      }
      if (status === ReservationStatus.CHECKED_OUT && assignedRoomIds.length) {
        await tx.room.updateMany({
          where: { id: { in: assignedRoomIds } },
          data: { housekeepingStatus: HousekeepingStatus.DIRTY },
        });
        await tx.housekeepingTask.createMany({
          data: assignedRoomIds.map((roomId) => ({
            roomId,
            type: TaskType.CHECKOUT_CLEAN,
            status: TaskStatus.PENDING,
            priority: Priority.HIGH,
            scheduledFor: new Date(),
          })),
        });
      }
      await this.writeAudit(tx, actor.id, meta, action, id);
      return tx.reservation.findUniqueOrThrow({
        where: { id },
        select: reservationSelect,
      });
    });
  }

  private async validateAvailability(
    tx: Prisma.TransactionClient,
    branchId: number,
    period: DateRange,
    requestedRooms: RequestedRoom[],
    guestCount: number,
    excludeReservationId?: number,
  ) {
    const typeIds = [...new Set(requestedRooms.map((room) => room.roomTypeId))];
    const types = await tx.roomType.findMany({
      where: { id: { in: typeIds }, branchId, isActive: true },
      select: { id: true, capacity: true, basePrice: true },
    });
    if (types.length !== typeIds.length) {
      throw new BadRequestException(
        'Un type de chambre est invalide ou inactif pour cette branche',
      );
    }
    const typesById = new Map(types.map((type) => [type.id, type]));
    const totalCapacity = requestedRooms.reduce(
      (capacity, room) =>
        capacity + (typesById.get(room.roomTypeId)?.capacity ?? 0),
      0,
    );
    if (totalCapacity < guestCount) {
      throw new BadRequestException(
        'La capacité des chambres choisies est insuffisante',
      );
    }

    const assignedRoomIds = requestedRooms
      .map((room) => room.roomId)
      .filter((roomId): roomId is number => roomId !== undefined);
    if (new Set(assignedRoomIds).size !== assignedRoomIds.length) {
      throw new BadRequestException(
        'Une même chambre ne peut pas être ajoutée plusieurs fois',
      );
    }
    if (assignedRoomIds.length) {
      const assignedRooms = await tx.room.findMany({
        where: { id: { in: assignedRoomIds }, branchId },
        select: { id: true, roomTypeId: true, isOutOfService: true },
      });
      if (assignedRooms.length !== assignedRoomIds.length) {
        throw new BadRequestException(
          'Une chambre est introuvable dans cette branche',
        );
      }
      for (const requested of requestedRooms) {
        if (requested.roomId === undefined) continue;
        const room = assignedRooms.find((item) => item.id === requested.roomId);
        if (!room || room.roomTypeId !== requested.roomTypeId) {
          throw new BadRequestException(
            'Le type ne correspond pas à la chambre choisie',
          );
        }
        if (room.isOutOfService) {
          throw new ConflictException('Une chambre choisie est hors service');
        }
      }

      const occupiedPhysicalRoom = await tx.reservationRoom.findFirst({
        where: {
          roomId: { in: assignedRoomIds },
          checkInDate: { lt: period.checkOut },
          checkOutDate: { gt: period.checkIn },
          reservation: {
            is: {
              branchId,
              status: { in: BLOCKING_STATUSES },
              ...(excludeReservationId
                ? { id: { not: excludeReservationId } }
                : {}),
            },
          },
        },
        select: { id: true },
      });
      if (occupiedPhysicalRoom) {
        throw new ConflictException(
          'Une chambre choisie est déjà réservée sur cette période',
        );
      }
    }

    const roomCounts = await Promise.all(
      typeIds.map(
        async (typeId) =>
          [
            typeId,
            await tx.room.count({
              where: { branchId, roomTypeId: typeId, isOutOfService: false },
            }),
          ] as const,
      ),
    );
    const roomsByType = new Map(roomCounts);
    const existingBookings = await tx.reservationRoom.findMany({
      where: {
        roomTypeId: { in: typeIds },
        checkInDate: { lt: period.checkOut },
        checkOutDate: { gt: period.checkIn },
        reservation: {
          is: {
            branchId,
            status: { in: BLOCKING_STATUSES },
            ...(excludeReservationId
              ? { id: { not: excludeReservationId } }
              : {}),
          },
        },
      },
      select: { roomTypeId: true, checkInDate: true, checkOutDate: true },
    });

    for (const typeId of typeIds) {
      const totalRooms = roomsByType.get(typeId) ?? 0;
      const requestedCount = requestedRooms.filter(
        (room) => room.roomTypeId === typeId,
      ).length;
      if (totalRooms < requestedCount) {
        throw new ConflictException(
          'Le nombre de chambres demandé dépasse le stock disponible',
        );
      }
      for (
        let day = period.checkIn.getTime();
        day < period.checkOut.getTime();
        day += DAY_MS
      ) {
        const dayStart = new Date(day);
        const dayEnd = new Date(day + DAY_MS);
        const occupied = existingBookings.filter(
          (booking) =>
            booking.roomTypeId === typeId &&
            booking.checkInDate < dayEnd &&
            booking.checkOutDate > dayStart,
        ).length;
        if (occupied + requestedCount > totalRooms) {
          throw new ConflictException(
            'Aucune chambre de ce type n’est disponible sur toute la période',
          );
        }
      }
    }

    return typesById;
  }

  private async createReservationRooms(
    tx: Prisma.TransactionClient,
    reservationId: number,
    period: DateRange,
    requestedRooms: RequestedRoom[],
    types: Map<
      number,
      { id: number; capacity: number; basePrice: Prisma.Decimal }
    >,
  ): Promise<void> {
    await tx.reservationRoom.createMany({
      data: requestedRooms.map((room) => ({
        reservationId,
        roomTypeId: room.roomTypeId,
        roomId: room.roomId ?? null,
        checkInDate: period.checkIn,
        checkOutDate: period.checkOut,
        nightlyRate:
          types.get(room.roomTypeId)?.basePrice ?? new Prisma.Decimal(0),
      })),
    });
  }

  private calculateTotal(
    types: Map<
      number,
      { id: number; capacity: number; basePrice: Prisma.Decimal }
    >,
    requestedRooms: RequestedRoom[],
    nights: number,
  ): Prisma.Decimal {
    const nightlyTotal = requestedRooms.reduce(
      (total, room) =>
        total.add(
          types.get(room.roomTypeId)?.basePrice ?? new Prisma.Decimal(0),
        ),
      new Prisma.Decimal(0),
    );
    return nightlyTotal.mul(nights);
  }

  private normalizeRooms(rooms: ReservationRoomDto[]): RequestedRoom[] {
    if (!rooms?.length) {
      throw new BadRequestException(
        'La réservation doit contenir au moins une chambre',
      );
    }
    return rooms.map((room) => ({
      roomTypeId: room.roomTypeId,
      ...(room.roomId !== undefined && room.roomId !== null
        ? { roomId: room.roomId }
        : {}),
    }));
  }

  private makePeriod(checkInValue: string, checkOutValue: string): DateRange {
    const checkIn = this.parseDate(checkInValue);
    const checkOut = this.parseDate(checkOutValue);
    const duration = checkOut.getTime() - checkIn.getTime();
    if (duration <= 0) {
      throw new BadRequestException(
        'La date de départ doit être après la date d’arrivée',
      );
    }
    const nights = duration / DAY_MS;
    if (!Number.isInteger(nights) || nights > 365) {
      throw new BadRequestException(
        'La durée du séjour doit être comprise entre 1 et 365 nuits',
      );
    }
    return { checkIn, checkOut, nights };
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

  private formatDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private validateGuestCount(adults: number, children: number): void {
    if (adults < 1 || children < 0 || adults + children > 40) {
      throw new BadRequestException('Le nombre de voyageurs est invalide');
    }
  }

  private generateCode(): string {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `RES-${date}-${randomBytes(5).toString('hex').toUpperCase()}`;
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entityId: number,
    metadata?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'Reservation',
        entityId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }

  private async withSerializableRetry<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (!this.isSerializationConflict(error) || attempt >= 2) {
          throw error;
        }
      }
    }
  }

  private isSerializationConflict(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    );
  }
}
