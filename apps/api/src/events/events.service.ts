import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventBookingStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CancelEventBookingDto,
  CreateEventBookingDto,
  EventAvailabilityQueryDto,
  ListEventBookingsQueryDto,
  ListSpacesQueryDto,
  UpdateEventBookingDto,
} from './dto/event-booking.dto';

const HOUR_MS = 60 * 60 * 1000;
const FULL_DAY_HOURS = 8;
const HALF_DAY_HOURS = 4;
const BLOCKING_STATUSES = [
  EventBookingStatus.TENTATIVE,
  EventBookingStatus.CONFIRMED,
];

const spaceSelect = {
  id: true,
  branchId: true,
  pavilionId: true,
  type: true,
  name: true,
  floor: true,
  capacity: true,
  halfDayRate: true,
  fullDayRate: true,
  isActive: true,
  branch: { select: { id: true, code: true, name: true, currency: true } },
  pavilion: { select: { id: true, code: true, name: true } },
} satisfies Prisma.SpaceSelect;

const bookingSelect = {
  id: true,
  code: true,
  branchId: true,
  spaceId: true,
  guestId: true,
  title: true,
  organizerName: true,
  companyName: true,
  status: true,
  startAt: true,
  endAt: true,
  attendees: true,
  setup: true,
  price: true,
  notes: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true, currency: true } },
  space: {
    select: {
      id: true,
      name: true,
      type: true,
      floor: true,
      capacity: true,
      pavilion: { select: { id: true, code: true, name: true } },
    },
  },
  guest: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  },
  createdBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.EventBookingSelect;

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async listSpaces(query: ListSpacesQueryDto, actor: AuthenticatedUser) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    return this.prisma.space.findMany({
      where: {
        ...(branchId === undefined ? {} : { branchId }),
        isActive: true,
        isBookable: true,
        ...(query.type === undefined ? {} : { type: query.type }),
        ...(query.pavilionId === undefined
          ? {}
          : { pavilionId: query.pavilionId }),
        ...(query.floor === undefined ? {} : { floor: query.floor }),
        ...(query.minCapacity === undefined
          ? {}
          : { capacity: { gte: query.minCapacity } }),
      },
      select: spaceSelect,
      orderBy: [{ pavilionId: 'asc' }, { floor: 'asc' }, { name: 'asc' }],
    });
  }

  async availability(
    query: EventAvailabilityQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const period = this.dateRange(query.startAt, query.endAt);
    const spaces = await this.prisma.space.findMany({
      where: {
        ...(branchId === undefined ? {} : { branchId }),
        isActive: true,
        isBookable: true,
        ...(query.type === undefined ? {} : { type: query.type }),
        ...(query.pavilionId === undefined
          ? {}
          : { pavilionId: query.pavilionId }),
        ...(query.floor === undefined ? {} : { floor: query.floor }),
        ...(query.attendees === undefined
          ? {}
          : {
              OR: [{ capacity: null }, { capacity: { gte: query.attendees } }],
            }),
        eventBookings: {
          none: {
            status: { in: BLOCKING_STATUSES },
            startAt: { lt: period.endAt },
            endAt: { gt: period.startAt },
          },
        },
      },
      select: spaceSelect,
      orderBy: [{ pavilionId: 'asc' }, { floor: 'asc' }, { name: 'asc' }],
    });
    return {
      startAt: period.startAt,
      endAt: period.endAt,
      count: spaces.length,
      spaces,
    };
  }

  async listBookings(
    query: ListEventBookingsQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    this.assertDateOrder(from, to);
    const where: Prisma.EventBookingWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      ...(query.spaceId === undefined ? {} : { spaceId: query.spaceId }),
      ...(query.guestId === undefined ? {} : { guestId: query.guestId }),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(from ? { endAt: { gt: from } } : {}),
      ...(to ? { startAt: { lt: to } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.eventBooking.findMany({
        where,
        select: bookingSelect,
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.eventBooking.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getBooking(id: number, actor: AuthenticatedUser) {
    const booking = await this.prisma.eventBooking.findFirst({
      where: { id, ...this.branchWhere(actor) },
      select: bookingSelect,
    });
    if (!booking)
      throw new NotFoundException('Réservation d’espace introuvable');
    return booking;
  }

  async createBooking(
    dto: CreateEventBookingDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    const period = this.dateRange(dto.startAt, dto.endAt);
    return this.withSerializableRetry(async (tx) => {
      await this.assertActiveBranch(tx, branchId);
      const space = await this.getBookableSpace(tx, dto.spaceId, branchId);
      this.assertCapacity(space.capacity, dto.attendees);
      await this.assertGuestExists(tx, dto.guestId);
      await this.assertNoConflict(
        tx,
        dto.spaceId,
        period.startAt,
        period.endAt,
      );
      const price = this.calculatePrice(
        period.startAt,
        period.endAt,
        space.halfDayRate,
        space.fullDayRate,
      );
      const booking = await tx.eventBooking.create({
        data: {
          code: this.generateCode(),
          branchId,
          spaceId: dto.spaceId,
          guestId: dto.guestId,
          title: dto.title.trim(),
          organizerName: dto.organizerName?.trim() || null,
          companyName: dto.companyName?.trim() || null,
          startAt: period.startAt,
          endAt: period.endAt,
          attendees: dto.attendees,
          setup: dto.setup?.trim() || null,
          price,
          notes: dto.notes?.trim() || null,
          createdById: actor.id,
        },
        select: { id: true },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'EVENT_BOOKING_CREATED',
        booking.id,
        {
          branchId,
          spaceId: dto.spaceId,
          startAt: period.startAt.toISOString(),
          endAt: period.endAt.toISOString(),
          price: price.toString(),
        },
      );
      return tx.eventBooking.findUniqueOrThrow({
        where: { id: booking.id },
        select: bookingSelect,
      });
    });
  }

  async updateBooking(
    id: number,
    dto: UpdateEventBookingDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.withSerializableRetry(async (tx) => {
      const current = await tx.eventBooking.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: {
          id: true,
          branchId: true,
          spaceId: true,
          guestId: true,
          startAt: true,
          endAt: true,
          attendees: true,
          status: true,
        },
      });
      if (!current)
        throw new NotFoundException('Réservation d’espace introuvable');
      this.assertEditable(current.status);
      const spaceId = dto.spaceId ?? current.spaceId;
      const startAt = dto.startAt ? new Date(dto.startAt) : current.startAt;
      const endAt = dto.endAt ? new Date(dto.endAt) : current.endAt;
      this.assertDateRange(startAt, endAt);
      const space = await this.getBookableSpace(tx, spaceId, current.branchId);
      this.assertCapacity(
        space.capacity,
        dto.attendees === undefined ? current.attendees : dto.attendees,
      );
      if (dto.guestId) await this.assertGuestExists(tx, dto.guestId);
      await this.assertNoConflict(tx, spaceId, startAt, endAt, id);
      const price = this.calculatePrice(
        startAt,
        endAt,
        space.halfDayRate,
        space.fullDayRate,
      );
      await tx.eventBooking.update({
        where: { id },
        data: {
          ...(dto.spaceId === undefined ? {} : { spaceId }),
          ...(dto.guestId === undefined ? {} : { guestId: dto.guestId }),
          ...(dto.title === undefined ? {} : { title: dto.title.trim() }),
          ...(dto.organizerName === undefined
            ? {}
            : { organizerName: dto.organizerName?.trim() || null }),
          ...(dto.companyName === undefined
            ? {}
            : { companyName: dto.companyName?.trim() || null }),
          ...(dto.startAt === undefined ? {} : { startAt }),
          ...(dto.endAt === undefined ? {} : { endAt }),
          ...(dto.attendees === undefined ? {} : { attendees: dto.attendees }),
          ...(dto.setup === undefined
            ? {}
            : { setup: dto.setup?.trim() || null }),
          ...(dto.notes === undefined
            ? {}
            : { notes: dto.notes?.trim() || null }),
          price,
        },
      });
      await this.audit(tx, actor.id, meta, 'EVENT_BOOKING_UPDATED', id, {
        changedFields: Object.keys(dto),
        price: price.toString(),
      });
      return tx.eventBooking.findUniqueOrThrow({
        where: { id },
        select: bookingSelect,
      });
    });
  }

  async confirmBooking(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.withSerializableRetry(async (tx) => {
      const current = await tx.eventBooking.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: {
          id: true,
          spaceId: true,
          startAt: true,
          endAt: true,
          status: true,
        },
      });
      if (!current)
        throw new NotFoundException('Réservation d’espace introuvable');
      if (current.status !== EventBookingStatus.TENTATIVE) {
        throw new ConflictException(
          'Seule une réservation provisoire peut être confirmée',
        );
      }
      await this.assertNoConflict(
        tx,
        current.spaceId,
        current.startAt,
        current.endAt,
        id,
      );
      await tx.eventBooking.update({
        where: { id },
        data: { status: EventBookingStatus.CONFIRMED },
      });
      await this.audit(tx, actor.id, meta, 'EVENT_BOOKING_CONFIRMED', id);
      return tx.eventBooking.findUniqueOrThrow({
        where: { id },
        select: bookingSelect,
      });
    });
  }

  async cancelBooking(
    id: number,
    dto: CancelEventBookingDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.eventBooking.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: { id: true, status: true },
      });
      if (!current)
        throw new NotFoundException('Réservation d’espace introuvable');
      if (
        current.status !== EventBookingStatus.TENTATIVE &&
        current.status !== EventBookingStatus.CONFIRMED
      ) {
        throw new ConflictException(
          'Cette réservation ne peut plus être annulée',
        );
      }
      await tx.eventBooking.update({
        where: { id },
        data: { status: EventBookingStatus.CANCELLED },
      });
      await this.audit(tx, actor.id, meta, 'EVENT_BOOKING_CANCELLED', id, {
        reason: dto.reason?.trim() || null,
      });
      return tx.eventBooking.findUniqueOrThrow({
        where: { id },
        select: bookingSelect,
      });
    });
  }

  async completeBooking(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.eventBooking.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: { id: true, status: true, endAt: true },
      });
      if (!current)
        throw new NotFoundException('Réservation d’espace introuvable');
      if (current.status !== EventBookingStatus.CONFIRMED) {
        throw new ConflictException(
          'Seule une réservation confirmée peut être terminée',
        );
      }
      if (current.endAt > new Date()) {
        throw new ConflictException(
          'L’événement ne peut pas être terminé avant son heure de fin',
        );
      }
      await tx.eventBooking.update({
        where: { id },
        data: { status: EventBookingStatus.COMPLETED },
      });
      await this.audit(tx, actor.id, meta, 'EVENT_BOOKING_COMPLETED', id);
      return tx.eventBooking.findUniqueOrThrow({
        where: { id },
        select: bookingSelect,
      });
    });
  }

  private async getBookableSpace(
    tx: Prisma.TransactionClient,
    spaceId: number,
    branchId: number,
  ) {
    const space = await tx.space.findFirst({
      where: { id: spaceId, branchId, isActive: true, isBookable: true },
      select: {
        id: true,
        capacity: true,
        halfDayRate: true,
        fullDayRate: true,
      },
    });
    if (!space) {
      throw new BadRequestException(
        'Espace introuvable, inactif ou non réservable',
      );
    }
    return space;
  }

  private async assertNoConflict(
    tx: Prisma.TransactionClient,
    spaceId: number,
    startAt: Date,
    endAt: Date,
    excludeId?: number,
  ) {
    const conflict = await tx.eventBooking.findFirst({
      where: {
        spaceId,
        ...(excludeId === undefined ? {} : { id: { not: excludeId } }),
        status: { in: BLOCKING_STATUSES },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true, code: true },
    });
    if (conflict) {
      throw new ConflictException(
        `L’espace est déjà réservé sur ce créneau (${conflict.code})`,
      );
    }
  }

  private async assertGuestExists(
    tx: Prisma.TransactionClient,
    guestId?: number,
  ) {
    if (guestId === undefined) return;
    const guest = await tx.guest.findUnique({
      where: { id: guestId },
      select: { id: true },
    });
    if (!guest) throw new BadRequestException('Client introuvable');
  }

  private assertCapacity(capacity: number | null, attendees?: number | null) {
    if (
      capacity !== null &&
      attendees !== undefined &&
      attendees !== null &&
      attendees > capacity
    ) {
      throw new BadRequestException(
        `La capacité de cet espace est limitée à ${capacity} personnes`,
      );
    }
  }

  private calculatePrice(
    startAt: Date,
    endAt: Date,
    halfDayRate: Prisma.Decimal | null,
    fullDayRate: Prisma.Decimal | null,
  ) {
    const durationHours = (endAt.getTime() - startAt.getTime()) / HOUR_MS;
    const fullBlocks = Math.floor(durationHours / FULL_DAY_HOURS);
    const remainder = durationHours - fullBlocks * FULL_DAY_HOURS;
    const fullRate =
      fullDayRate ?? halfDayRate?.mul(2) ?? new Prisma.Decimal(0);
    const halfRate =
      halfDayRate ?? fullDayRate?.div(2) ?? new Prisma.Decimal(0);
    let total = fullRate.mul(fullBlocks);
    if (remainder > 0) {
      total = total.plus(remainder <= HALF_DAY_HOURS ? halfRate : fullRate);
    }
    return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  private dateRange(startValue: string, endValue: string) {
    const startAt = new Date(startValue);
    const endAt = new Date(endValue);
    this.assertDateRange(startAt, endAt);
    return { startAt, endAt };
  }

  private assertDateRange(startAt: Date, endAt: Date) {
    if (
      Number.isNaN(startAt.getTime()) ||
      Number.isNaN(endAt.getTime()) ||
      startAt >= endAt
    ) {
      throw new BadRequestException(
        'La date de fin doit être postérieure à la date de début',
      );
    }
  }

  private assertDateOrder(from?: Date, to?: Date) {
    if (from && to && from >= to) {
      throw new BadRequestException(
        'La date de début doit précéder la date de fin',
      );
    }
  }

  private assertEditable(status: EventBookingStatus) {
    if (
      status !== EventBookingStatus.TENTATIVE &&
      status !== EventBookingStatus.CONFIRMED
    ) {
      throw new ConflictException(
        'Seule une réservation provisoire ou confirmée peut être modifiée',
      );
    }
  }

  private resolveBranchId(
    requested: number | undefined,
    actor: AuthenticatedUser,
    required = false,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId) {
        throw new BadRequestException(
          'La branche demandée ne correspond pas à votre compte',
        );
      }
      return actor.branchId;
    }
    if (required && requested === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    return requested;
  }

  private branchWhere(actor: AuthenticatedUser) {
    return actor.branchId === null ? {} : { branchId: actor.branchId };
  }

  private async assertActiveBranch(
    tx: Prisma.TransactionClient,
    branchId: number,
  ) {
    const branch = await tx.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { id: true },
    });
    if (!branch)
      throw new BadRequestException('Branche introuvable ou inactive');
  }

  private generateCode() {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `EVT-${date}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    bookingId: number,
    metadata?: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'EventBooking',
        entityId: bookingId,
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
        if (!this.isSerializationConflict(error) || attempt >= 2) throw error;
      }
    }
  }

  private isSerializationConflict(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    );
  }
}
