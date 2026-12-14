import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  InvoiceItemType,
  OutletType,
  PosOrderStatus,
  Prisma,
  ReservationStatus,
} from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { ListInvoicesQueryDto } from './dto/list-invoices-query.dto';

const invoiceSelect = {
  id: true,
  number: true,
  branchId: true,
  reservationId: true,
  posOrderId: true,
  status: true,
  subtotal: true,
  taxAmount: true,
  discountAmount: true,
  total: true,
  currency: true,
  issuedAt: true,
  createdAt: true,
  branch: { select: { id: true, code: true, name: true } },
  reservation: {
    select: {
      id: true,
      code: true,
      guest: { select: { id: true, firstName: true, lastName: true } },
    },
  },
  items: {
    select: {
      id: true,
      itemType: true,
      description: true,
      quantity: true,
      unitPrice: true,
      taxRate: true,
      total: true,
    },
    orderBy: { id: 'asc' as const },
  },
  payments: {
    select: {
      id: true,
      method: true,
      provider: true,
      amount: true,
      reference: true,
      paidAt: true,
    },
    orderBy: { paidAt: 'asc' as const },
  },
} satisfies Prisma.InvoiceSelect;

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: ListInvoicesQueryDto, actor: AuthenticatedUser) {
    if (
      actor.branchId !== null &&
      query.branchId !== undefined &&
      query.branchId !== actor.branchId
    ) {
      throw new ForbiddenException('Accès limité à votre branche');
    }
    return this.prisma.invoice.findMany({
      where: {
        ...(actor.branchId === null
          ? query.branchId
            ? { branchId: query.branchId }
            : {}
          : { branchId: actor.branchId }),
        ...(query.status ? { status: query.status } : {}),
        ...(query.reservationId ? { reservationId: query.reservationId } : {}),
      },
      select: invoiceSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
      skip: query.offset,
    });
  }

  async get(id: number, actor: AuthenticatedUser) {
    const invoice = await this.prisma.invoice.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: invoiceSelect,
    });
    if (!invoice) {
      throw new NotFoundException('Facture introuvable');
    }
    return invoice;
  }

  async createFromReservation(
    dto: CreateInvoiceDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const reservation = await tx.reservation.findFirst({
            where: {
              id: dto.reservationId,
              ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
            },
            select: {
              id: true,
              code: true,
              branchId: true,
              status: true,
              branch: { select: { code: true, currency: true } },
              rooms: {
                select: {
                  checkInDate: true,
                  checkOutDate: true,
                  nightlyRate: true,
                  roomType: { select: { name: true } },
                  room: { select: { number: true } },
                },
              },
            },
          });
          if (!reservation) {
            throw new NotFoundException('Réservation introuvable');
          }
          if (
            reservation.status === ReservationStatus.CANCELLED ||
            reservation.status === ReservationStatus.NO_SHOW
          ) {
            throw new ConflictException(
              'Une réservation annulée ou non présentée ne peut pas être facturée',
            );
          }
          if (!reservation.rooms.length) {
            throw new BadRequestException(
              'La réservation ne contient aucune chambre à facturer',
            );
          }
          const existing = await tx.invoice.findFirst({
            where: {
              reservationId: reservation.id,
              status: { not: InvoiceStatus.VOID },
              posOrderId: null,
            },
            select: { id: true },
          });
          if (existing) {
            throw new ConflictException(
              'Une facture active existe déjà pour cette réservation',
            );
          }

          const items = reservation.rooms.map((room) => {
            const nights =
              (room.checkOutDate.getTime() - room.checkInDate.getTime()) /
              (24 * 60 * 60 * 1000);
            if (!Number.isInteger(nights) || nights < 1) {
              throw new BadRequestException(
                'Les dates d’une chambre de la réservation sont invalides',
              );
            }
            const total = room.nightlyRate.mul(nights);
            const physicalRoom = room.room
              ? `, chambre ${room.room.number}`
              : '';
            return {
              itemType: InvoiceItemType.ROOM,
              description: `Hébergement - ${room.roomType.name}${physicalRoom}`,
              quantity: nights,
              unitPrice: room.nightlyRate,
              taxRate: new Prisma.Decimal(0),
              total,
            };
          });
          const subtotal = items.reduce(
            (sum, item) => sum.add(item.total),
            new Prisma.Decimal(0),
          );
          if (subtotal.lte(0)) {
            throw new BadRequestException(
              'Le montant de la réservation doit être supérieur à zéro',
            );
          }

          const prefix = this.invoicePrefix(
            reservation.branch.code,
            new Date().getUTCFullYear(),
          );
          const previous = await tx.invoice.findFirst({
            where: { number: { startsWith: prefix } },
            orderBy: { number: 'desc' },
            select: { number: true },
          });
          const previousSequence = previous
            ? Number(previous.number.slice(prefix.length)) || 0
            : 0;
          const number = `${prefix}${String(previousSequence + 1).padStart(6, '0')}`;

          const invoice = await tx.invoice.create({
            data: {
              number,
              branchId: reservation.branchId,
              reservationId: reservation.id,
              subtotal,
              taxAmount: new Prisma.Decimal(0),
              discountAmount: new Prisma.Decimal(0),
              total: subtotal,
              currency: reservation.branch.currency,
              items: { create: items },
            },
            select: { id: true },
          });
          await this.writeAudit(
            tx,
            actor.id,
            meta,
            'INVOICE_CREATED',
            invoice.id,
            { reservationCode: reservation.code },
          );
          return tx.invoice.findUniqueOrThrow({
            where: { id: invoice.id },
            select: invoiceSelect,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Le numéro de facture existe déjà ; réessayez la création',
        );
      }
      throw error;
    }
  }

  async createFromPosOrder(
    orderId: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const order = await tx.posOrder.findFirst({
            where: {
              id: orderId,
              status: PosOrderStatus.SERVED,
              outlet:
                actor.branchId === null ? {} : { branchId: actor.branchId },
            },
            select: {
              id: true,
              code: true,
              reservationId: true,
              roomInvoiceId: true,
              total: true,
              outlet: {
                select: {
                  type: true,
                  branch: { select: { id: true, code: true, currency: true } },
                },
              },
              items: {
                select: {
                  quantity: true,
                  unitPrice: true,
                  menuItem: { select: { name: true } },
                  product: { select: { name: true } },
                },
              },
            },
          });
          if (!order) {
            throw new NotFoundException('Commande servie introuvable');
          }
          if (!order.items.length || order.total.lte(0)) {
            throw new BadRequestException(
              'La commande doit contenir des articles facturables',
            );
          }
          if (order.roomInvoiceId !== null) {
            const linkedInvoice = await tx.invoice.findUnique({
              where: { id: order.roomInvoiceId },
              select: { status: true },
            });
            if (linkedInvoice && linkedInvoice.status !== InvoiceStatus.VOID) {
              throw new ConflictException(
                'Cette commande est déjà enregistrée sur une facture',
              );
            }
            await tx.posOrder.update({
              where: { id: order.id },
              data: { roomInvoiceId: null },
            });
          }
          const existing = await tx.invoice.findUnique({
            where: { posOrderId: order.id },
            select: { id: true, status: true },
          });
          if (existing) {
            throw new ConflictException(
              'Une facture existe déjà pour cette commande',
            );
          }
          const items = order.items.map((line) => ({
            itemType:
              order.outlet.type === OutletType.BOUTIQUE
                ? InvoiceItemType.OTHER
                : order.outlet.type === OutletType.BAR
                  ? InvoiceItemType.BEVERAGE
                  : order.outlet.type === OutletType.RESTAURANT
                    ? InvoiceItemType.FOOD
                    : InvoiceItemType.SERVICE,
            description:
              line.menuItem?.name ?? line.product?.name ?? 'Article POS',
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: new Prisma.Decimal(0),
            total: line.unitPrice.mul(line.quantity),
          }));
          const subtotal = items.reduce(
            (sum, item) => sum.add(item.total),
            new Prisma.Decimal(0),
          );
          if (order.reservationId !== null) {
            const roomInvoice = await tx.invoice.findFirst({
              where: {
                reservationId: order.reservationId,
                status: InvoiceStatus.DRAFT,
                posOrderId: null,
              },
              select: {
                id: true,
                subtotal: true,
                taxAmount: true,
                discountAmount: true,
              },
            });
            if (roomInvoice) {
              const nextSubtotal = roomInvoice.subtotal.add(subtotal);
              const nextTotal = nextSubtotal
                .add(roomInvoice.taxAmount)
                .sub(roomInvoice.discountAmount);
              await tx.invoiceItem.createMany({
                data: items.map((item) => ({
                  ...item,
                  invoiceId: roomInvoice.id,
                })),
              });
              await tx.invoice.update({
                where: { id: roomInvoice.id },
                data: { subtotal: nextSubtotal, total: nextTotal },
              });
              await tx.posOrder.update({
                where: { id: order.id },
                data: { roomInvoiceId: roomInvoice.id },
              });
              await this.writeAudit(
                tx,
                actor.id,
                meta,
                'POS_ORDER_POSTED_TO_ROOM_INVOICE',
                roomInvoice.id,
                {
                  orderCode: order.code,
                  posOrderId: order.id,
                  subtotal: subtotal.toFixed(2),
                },
              );
              return tx.invoice.findUniqueOrThrow({
                where: { id: roomInvoice.id },
                select: invoiceSelect,
              });
            }
          }
          const prefix = this.invoicePrefix(
            order.outlet.branch.code,
            new Date().getUTCFullYear(),
          );
          const previous = await tx.invoice.findFirst({
            where: { number: { startsWith: prefix } },
            orderBy: { number: 'desc' },
            select: { number: true },
          });
          const sequence = previous
            ? Number(previous.number.slice(prefix.length)) || 0
            : 0;
          const number = `${prefix}${String(sequence + 1).padStart(6, '0')}`;
          const invoice = await tx.invoice.create({
            data: {
              number,
              branchId: order.outlet.branch.id,
              reservationId: order.reservationId,
              posOrderId: order.id,
              subtotal,
              taxAmount: new Prisma.Decimal(0),
              discountAmount: new Prisma.Decimal(0),
              total: subtotal,
              currency: order.outlet.branch.currency,
              items: { create: items },
            },
            select: { id: true },
          });
          await this.writeAudit(
            tx,
            actor.id,
            meta,
            'INVOICE_CREATED_FROM_POS',
            invoice.id,
            { orderCode: order.code, posOrderId: order.id },
          );
          return tx.invoice.findUniqueOrThrow({
            where: { id: invoice.id },
            select: invoiceSelect,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Une facture existe déjà ou le numéro généré est déjà utilisé',
        );
      }
      throw error;
    }
  }

  async issue(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          status: true,
          total: true,
          items: { select: { id: true } },
          reservation: { select: { status: true } },
        },
      });
      if (!invoice) {
        throw new NotFoundException('Facture introuvable');
      }
      if (invoice.status !== InvoiceStatus.DRAFT) {
        throw new ConflictException(
          'Seule une facture brouillon peut être émise',
        );
      }
      if (
        invoice.reservation?.status === ReservationStatus.CANCELLED ||
        invoice.reservation?.status === ReservationStatus.NO_SHOW
      ) {
        throw new ConflictException(
          'Une réservation annulée ou non présentée ne peut pas être facturée',
        );
      }
      if (!invoice.items.length || invoice.total.lte(0)) {
        throw new BadRequestException(
          'Une facture doit avoir un montant positif',
        );
      }
      await tx.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.ISSUED, issuedAt: new Date() },
      });
      await this.writeAudit(tx, actor.id, meta, 'INVOICE_ISSUED', id);
      return tx.invoice.findUniqueOrThrow({
        where: { id },
        select: invoiceSelect,
      });
    });
  }

  async void(
    id: number,
    reason: string | undefined,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          status: true,
          payments: { select: { id: true } },
        },
      });
      if (!invoice) {
        throw new NotFoundException('Facture introuvable');
      }
      if (invoice.payments.length > 0) {
        throw new ConflictException(
          'Une facture ayant reçu un paiement ne peut pas être annulée',
        );
      }
      if (
        invoice.status !== InvoiceStatus.DRAFT &&
        invoice.status !== InvoiceStatus.ISSUED
      ) {
        throw new ConflictException('Cette facture ne peut pas être annulée');
      }
      await tx.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.VOID },
      });
      await this.writeAudit(
        tx,
        actor.id,
        meta,
        'INVOICE_VOIDED',
        id,
        reason?.trim() ? { reason: reason.trim() } : undefined,
      );
      return tx.invoice.findUniqueOrThrow({
        where: { id },
        select: invoiceSelect,
      });
    });
  }

  private invoicePrefix(branchCode: string, year: number): string {
    const safeBranch = branchCode
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 8)
      .toUpperCase();
    return `FAC-${safeBranch}-${year}-`;
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    invoiceId: number,
    metadata?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'Invoice',
        entityId: invoiceId,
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
