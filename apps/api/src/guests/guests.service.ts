import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGuestDto } from './dto/create-guest.dto';
import { ListGuestsQueryDto } from './dto/list-guests-query.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';

const guestSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  nationality: true,
  dateOfBirth: true,
  address: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.GuestSelect;

@Injectable()
export class GuestsService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: ListGuestsQueryDto) {
    const search = query.search?.trim();
    return this.prisma.guest.findMany({
      where: search
        ? {
            OR: [
              { firstName: { contains: search } },
              { lastName: { contains: search } },
              { email: { contains: search } },
              { phone: { contains: search } },
            ],
          }
        : undefined,
      select: guestSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: query.limit,
      skip: query.offset,
    });
  }

  async get(id: number) {
    const guest = await this.prisma.guest.findUnique({
      where: { id },
      select: guestSelect,
    });
    if (!guest) {
      throw new NotFoundException('Client introuvable');
    }
    return guest;
  }

  create(dto: CreateGuestDto, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const guest = await tx.guest.create({
        data: {
          ...dto,
          dateOfBirth: dto.dateOfBirth
            ? this.toDate(dto.dateOfBirth)
            : undefined,
        },
        select: guestSelect,
      });
      await this.writeAudit(tx, actor.id, meta, 'GUEST_CREATED', guest.id, dto);
      return guest;
    });
  }

  async update(
    id: number,
    dto: UpdateGuestDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.guest.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!current) {
        throw new NotFoundException('Client introuvable');
      }
      const guest = await tx.guest.update({
        where: { id },
        data: {
          ...dto,
          dateOfBirth:
            dto.dateOfBirth === undefined
              ? undefined
              : dto.dateOfBirth === null
                ? null
                : this.toDate(dto.dateOfBirth),
        },
        select: guestSelect,
      });
      await this.writeAudit(tx, actor.id, meta, 'GUEST_UPDATED', guest.id, dto);
      return guest;
    });
  }

  private toDate(value: string): Date {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    guestId: number,
    dto: CreateGuestDto | UpdateGuestDto,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'Guest',
        entityId: guestId,
        ipAddress: meta.ipAddress,
        metadata: { changedFields: Object.keys(dto) },
      },
    });
  }
}
