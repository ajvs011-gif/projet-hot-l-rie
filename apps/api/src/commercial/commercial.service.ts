import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  Prisma,
  CommercialCommissionStatus,
  CommercialQuoteStatus,
} from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePartnerDto,
  CreateQuoteDto,
  ListCommercialQueryDto,
  PayCommissionDto,
  UpdatePartnerDto,
} from './dto/commercial.dto';

const partnerSelect = {
  id: true,
  branchId: true,
  salesUserId: true,
  type: true,
  name: true,
  legalName: true,
  contactName: true,
  email: true,
  phone: true,
  address: true,
  commissionRate: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true } },
  salesUser: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.CommercialPartnerSelect;

const quoteSelect = {
  id: true,
  code: true,
  branchId: true,
  partnerId: true,
  createdById: true,
  guestName: true,
  guestEmail: true,
  guestPhone: true,
  checkInDate: true,
  checkOutDate: true,
  adults: true,
  children: true,
  roomTypeName: true,
  roomCount: true,
  subtotal: true,
  discountAmount: true,
  totalAmount: true,
  currency: true,
  status: true,
  validUntil: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  partner: { select: { id: true, type: true, name: true } },
} satisfies Prisma.CommercialQuoteSelect;

@Injectable()
export class CommercialService {
  constructor(private readonly prisma: PrismaService) {}

  listPartners(query: ListCommercialQueryDto, actor: AuthenticatedUser) {
    this.assertBranch(query.branchId, actor);
    return this.prisma.commercialPartner.findMany({
      where:
        actor.branchId !== null
          ? { branchId: actor.branchId }
          : query.branchId
            ? { branchId: query.branchId }
            : {},
      select: partnerSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: query.limit,
      skip: query.offset,
    });
  }

  async createPartner(
    dto: CreatePartnerDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranch(dto.branchId, actor);
    if (!branchId)
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { id: true },
    });
    if (!branch)
      throw new BadRequestException('Branche introuvable ou inactive');
    if (dto.salesUserId) await this.ensureSalesUser(dto.salesUserId, branchId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const partner = await tx.commercialPartner.create({
          data: {
            branchId,
            salesUserId: dto.salesUserId,
            type: dto.type,
            name: dto.name.trim(),
            legalName: dto.legalName?.trim() || null,
            contactName: dto.contactName?.trim() || null,
            email: dto.email?.trim().toLowerCase() || null,
            phone: dto.phone?.trim() || null,
            address: dto.address?.trim() || null,
            commissionRate: dto.commissionRate ?? 0,
          },
          select: partnerSelect,
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'COMMERCIAL_PARTNER_CREATED',
          'CommercialPartner',
          partner.id,
          { type: partner.type, branchId },
        );
        return partner;
      });
    } catch (error) {
      if (this.isUnique(error))
        throw new ConflictException(
          'Un partenaire avec ce nom ou ce compte commercial existe déjà dans cette branche',
        );
      throw error;
    }
  }

  async updatePartner(
    id: number,
    dto: UpdatePartnerDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const current = await this.partnerForActor(id, actor);
    if (dto.salesUserId && dto.salesUserId !== current.salesUserId)
      await this.ensureSalesUser(dto.salesUserId, current.branchId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const partner = await tx.commercialPartner.update({
          where: { id },
          data: {
            ...(dto.salesUserId !== undefined
              ? { salesUserId: dto.salesUserId }
              : {}),
            ...(dto.type !== undefined ? { type: dto.type } : {}),
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.legalName !== undefined
              ? { legalName: dto.legalName?.trim() || null }
              : {}),
            ...(dto.contactName !== undefined
              ? { contactName: dto.contactName?.trim() || null }
              : {}),
            ...(dto.email !== undefined
              ? { email: dto.email?.trim().toLowerCase() || null }
              : {}),
            ...(dto.phone !== undefined
              ? { phone: dto.phone?.trim() || null }
              : {}),
            ...(dto.address !== undefined
              ? { address: dto.address?.trim() || null }
              : {}),
            ...(dto.commissionRate !== undefined
              ? { commissionRate: dto.commissionRate }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
          select: partnerSelect,
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'COMMERCIAL_PARTNER_UPDATED',
          'CommercialPartner',
          id,
          { changedFields: Object.keys(dto) },
        );
        return partner;
      });
    } catch (error) {
      if (this.isUnique(error))
        throw new ConflictException(
          'Ce nom ou ce compte commercial est déjà utilisé',
        );
      throw error;
    }
  }

  async partnerReservations(
    id: number,
    query: ListCommercialQueryDto,
    actor: AuthenticatedUser,
  ) {
    await this.partnerForActor(id, actor);
    return this.reservationList({ ...query, partnerId: id }, actor);
  }

  myReservations(query: ListCommercialQueryDto, actor: AuthenticatedUser) {
    return this.reservationList(query, actor, true);
  }

  private async reservationList(
    query: ListCommercialQueryDto,
    actor: AuthenticatedUser,
    own = false,
  ) {
    this.assertBranch(query.branchId, actor);
    const partnerFilter = own
      ? { salesUserId: actor.id }
      : query.partnerId
        ? { id: query.partnerId }
        : {};
    const partners = await this.prisma.commercialPartner.findMany({
      where: {
        ...partnerFilter,
        ...(actor.branchId !== null
          ? { branchId: actor.branchId }
          : query.branchId
            ? { branchId: query.branchId }
            : {}),
      },
      select: { id: true },
    });
    const where: Prisma.ReservationWhereInput = {
      commercialPartnerId: { in: partners.map((p) => p.id) },
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reservation.findMany({
        where,
        select: {
          id: true,
          code: true,
          branchId: true,
          status: true,
          source: true,
          checkInDate: true,
          checkOutDate: true,
          totalAmount: true,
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
          commercialPartner: {
            select: { id: true, name: true, commissionRate: true },
          },
          commercialCommission: {
            select: {
              id: true,
              rate: true,
              amount: true,
              status: true,
              paidAt: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.reservation.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async createQuote(
    dto: CreateQuoteDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const partner = await this.partnerForActor(dto.partnerId, actor);
    if (!partner.isActive)
      throw new BadRequestException('Ce partenaire est désactivé');
    const branch = await this.prisma.branch.findUnique({
      where: { id: partner.branchId },
      select: { currency: true },
    });
    const checkInDate = new Date(
      `${dto.checkInDate.slice(0, 10)}T00:00:00.000Z`,
    );
    const checkOutDate = new Date(
      `${dto.checkOutDate.slice(0, 10)}T00:00:00.000Z`,
    );
    if (checkInDate >= checkOutDate)
      throw new BadRequestException(
        'La date de départ doit être après la date d’arrivée',
      );
    const subtotal = new Prisma.Decimal(dto.subtotal);
    const discountAmount = new Prisma.Decimal(dto.discountAmount ?? 0);
    if (discountAmount.gt(subtotal))
      throw new BadRequestException(
        'La remise ne peut pas dépasser le sous-total',
      );
    return this.prisma.$transaction(async (tx) => {
      const quote = await tx.commercialQuote.create({
        data: {
          code: `DEV-${new Date().getUTCFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`,
          branchId: partner.branchId,
          partnerId: partner.id,
          createdById: actor.id,
          guestName: dto.guestName.trim(),
          guestEmail: dto.guestEmail?.trim().toLowerCase(),
          guestPhone: dto.guestPhone?.trim(),
          checkInDate,
          checkOutDate,
          adults: dto.adults ?? 1,
          children: dto.children ?? 0,
          roomTypeName: dto.roomTypeName.trim(),
          roomCount: dto.roomCount,
          subtotal,
          discountAmount,
          totalAmount: subtotal.sub(discountAmount),
          currency: branch?.currency ?? 'XOF',
          validUntil: dto.validUntil
            ? new Date(`${dto.validUntil.slice(0, 10)}T00:00:00.000Z`)
            : undefined,
          notes: dto.notes?.trim(),
        },
        select: quoteSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'COMMERCIAL_QUOTE_CREATED',
        'CommercialQuote',
        quote.id,
        { partnerId: quote.partnerId },
      );
      return quote;
    });
  }

  async listQuotes(query: ListCommercialQueryDto, actor: AuthenticatedUser) {
    this.assertBranch(query.branchId, actor);
    const where: Prisma.CommercialQuoteWhereInput = {
      ...(actor.branchId !== null
        ? { branchId: actor.branchId }
        : query.branchId
          ? { branchId: query.branchId }
          : {}),
      ...(query.partnerId ? { partnerId: query.partnerId } : {}),
      ...(query.quoteStatus ? { status: query.quoteStatus } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.commercialQuote.findMany({
        where,
        select: quoteSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.commercialQuote.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async updateQuoteStatus(
    id: number,
    status: CommercialQuoteStatus,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const quote = await this.prisma.commercialQuote.findFirst({
      where: {
        id,
        ...(actor.branchId !== null ? { branchId: actor.branchId } : {}),
      },
      select: { id: true, status: true },
    });
    if (!quote) throw new NotFoundException('Devis introuvable');
    const transitions: Record<CommercialQuoteStatus, CommercialQuoteStatus[]> =
      {
        DRAFT: [CommercialQuoteStatus.SENT],
        SENT: [
          CommercialQuoteStatus.ACCEPTED,
          CommercialQuoteStatus.REJECTED,
          CommercialQuoteStatus.EXPIRED,
        ],
        ACCEPTED: [CommercialQuoteStatus.CONVERTED],
        REJECTED: [],
        EXPIRED: [],
        CONVERTED: [],
      };
    if (!transitions[quote.status].includes(status))
      throw new ConflictException('Transition de statut du devis impossible');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.commercialQuote.update({
        where: { id },
        data: { status },
        select: quoteSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'COMMERCIAL_QUOTE_STATUS_CHANGED',
        'CommercialQuote',
        id,
        { from: quote.status, to: status },
      );
      return updated;
    });
  }

  async listCommissions(
    query: ListCommercialQueryDto,
    actor: AuthenticatedUser,
  ) {
    this.assertBranch(query.branchId, actor);
    const where: Prisma.CommercialCommissionWhereInput = {
      ...(actor.branchId !== null
        ? { branchId: actor.branchId }
        : query.branchId
          ? { branchId: query.branchId }
          : {}),
      ...(query.partnerId ? { partnerId: query.partnerId } : {}),
      ...(query.commissionStatus ? { status: query.commissionStatus } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.commercialCommission.findMany({
        where,
        include: {
          partner: { select: { id: true, name: true, type: true } },
          reservation: {
            select: {
              id: true,
              code: true,
              status: true,
              totalAmount: true,
              guest: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.commercialCommission.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async payCommission(
    id: number,
    dto: PayCommissionDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.commercialCommission.findFirst({
      where: {
        id,
        ...(actor.branchId !== null ? { branchId: actor.branchId } : {}),
      },
      select: { id: true, status: true },
    });
    if (!current) throw new NotFoundException('Commission introuvable');
    if (current.status !== CommercialCommissionStatus.APPROVED)
      throw new ConflictException(
        'Seule une commission approuvée peut être payée',
      );
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.commercialCommission.update({
        where: { id },
        data: {
          status: CommercialCommissionStatus.PAID,
          paidAt: new Date(),
          reference: dto.reference?.trim() || null,
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'COMMERCIAL_COMMISSION_PAID',
        'CommercialCommission',
        id,
        { reference: dto.reference },
      );
      return result;
    });
  }

  async approveCommission(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.commercialCommission.findFirst({
      where: {
        id,
        ...(actor.branchId !== null ? { branchId: actor.branchId } : {}),
      },
      select: { id: true, status: true },
    });
    if (!current) throw new NotFoundException('Commission introuvable');
    if (current.status !== CommercialCommissionStatus.PENDING)
      throw new ConflictException(
        'Seule une commission en attente peut être approuvée',
      );
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.commercialCommission.update({
        where: { id },
        data: { status: CommercialCommissionStatus.APPROVED },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'COMMERCIAL_COMMISSION_APPROVED',
        'CommercialCommission',
        id,
        {},
      );
      return result;
    });
  }

  private async partnerForActor(id: number, actor: AuthenticatedUser) {
    const partner = await this.prisma.commercialPartner.findFirst({
      where: {
        id,
        ...(actor.branchId !== null ? { branchId: actor.branchId } : {}),
      },
      select: { id: true, branchId: true, salesUserId: true, isActive: true },
    });
    if (!partner)
      throw new NotFoundException('Partenaire commercial introuvable');
    return partner;
  }

  private async ensureSalesUser(userId: number, branchId: number) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isActive: true,
        branchId,
        role: { name: 'COMMERCIAL_AGENT' },
      },
      select: { id: true },
    });
    if (!user)
      throw new BadRequestException(
        'Le compte doit être actif, rattaché à la même branche et avoir le rôle COMMERCIAL_AGENT',
      );
    const linked = await this.prisma.commercialPartner.findFirst({
      where: { salesUserId: userId },
      select: { id: true },
    });
    if (linked)
      throw new ConflictException(
        'Ce compte est déjà rattaché à un partenaire commercial',
      );
  }

  private assertBranch(branchId: number | undefined, actor: AuthenticatedUser) {
    if (
      actor.branchId !== null &&
      branchId !== undefined &&
      branchId !== actor.branchId
    )
      throw new ForbiddenException('Accès interdit à cette branche');
  }
  private resolveBranch(
    branchId: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (actor.branchId !== null) return actor.branchId;
    return branchId;
  }
  private async audit(
    tx: Prisma.TransactionClient,
    userId: number,
    meta: RequestMeta,
    action: string,
    entity: string,
    entityId: number,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }
  private isUnique(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
