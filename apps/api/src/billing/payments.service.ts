import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  PaymentMethod,
  PaymentProvider,
  Prisma,
} from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';

const paymentSelect = {
  id: true,
  invoiceId: true,
  method: true,
  provider: true,
  amount: true,
  reference: true,
  paidAt: true,
  createdAt: true,
  invoice: {
    select: {
      id: true,
      number: true,
      branchId: true,
      status: true,
      total: true,
      currency: true,
    },
  },
  receivedBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.PaymentSelect;

const PROVIDERS = [
  { code: PaymentProvider.WAVE, label: 'Wave' },
  { code: PaymentProvider.ORANGE_MONEY, label: 'Orange Money' },
  { code: PaymentProvider.MTN_MONEY, label: 'MTN Mobile Money' },
  { code: PaymentProvider.MOOV_MONEY, label: 'Moov Money' },
  { code: PaymentProvider.OTHER, label: 'Autre' },
];

const PAYMENT_METHODS = [
  { code: PaymentMethod.CASH, label: 'Espèces', requiresReference: false },
  { code: PaymentMethod.VISA, label: 'Visa', requiresReference: false },
  { code: PaymentMethod.CHEQUE, label: 'Chèque', requiresReference: true },
  {
    code: PaymentMethod.MOBILE_MONEY,
    label: 'Mobile money',
    requiresProvider: true,
    requiresReference: true,
    providers: PROVIDERS,
  },
  {
    code: PaymentMethod.CARD,
    label: 'Carte bancaire',
    requiresReference: false,
  },
  {
    code: PaymentMethod.BANK_TRANSFER,
    label: 'Virement bancaire',
    requiresReference: false,
  },
];

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  methods() {
    return PAYMENT_METHODS;
  }

  list(query: ListPaymentsQueryDto, actor: AuthenticatedUser) {
    if (
      actor.branchId !== null &&
      query.branchId !== undefined &&
      query.branchId !== actor.branchId
    ) {
      throw new ForbiddenException('Accès limité à votre branche');
    }
    return this.prisma.payment.findMany({
      where: {
        ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
        ...(query.method ? { method: query.method } : {}),
        invoice: {
          is: {
            ...(actor.branchId === null
              ? query.branchId
                ? { branchId: query.branchId }
                : {}
              : { branchId: actor.branchId }),
          },
        },
      },
      select: paymentSelect,
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
      skip: query.offset,
    });
  }

  async record(
    invoiceId: number,
    dto: RecordPaymentDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    this.validateMethodDetails(dto);
    const amount = new Prisma.Decimal(dto.amount.toFixed(2));
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime()) || paidAt > new Date()) {
      throw new BadRequestException(
        'La date de paiement est invalide ou future',
      );
    }

    return this.withSerializableRetry(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: {
          id: invoiceId,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          number: true,
          posOrderId: true,
          branchId: true,
          status: true,
          total: true,
          currency: true,
        },
      });
      if (!invoice) {
        throw new NotFoundException('Facture introuvable');
      }
      if (
        invoice.status !== InvoiceStatus.ISSUED &&
        invoice.status !== InvoiceStatus.PARTIALLY_PAID
      ) {
        throw new ConflictException(
          'Seule une facture émise et non soldée peut recevoir un paiement',
        );
      }

      const paid = await tx.payment.aggregate({
        where: { invoiceId },
        _sum: { amount: true },
      });
      const amountAlreadyPaid = paid._sum.amount ?? new Prisma.Decimal(0);
      const balance = invoice.total.sub(amountAlreadyPaid);
      if (balance.lte(0)) {
        throw new ConflictException('Cette facture est déjà réglée');
      }
      if (amount.gt(balance)) {
        throw new BadRequestException(
          `Le paiement dépasse le solde restant (${balance.toFixed(2)} ${invoice.currency})`,
        );
      }

      const payment = await tx.payment.create({
        data: {
          invoiceId,
          method: dto.method,
          provider: dto.provider,
          amount,
          reference: dto.reference?.trim() || null,
          paidAt,
          receivedById: actor.id,
        },
        select: { id: true },
      });
      const newPaidTotal = amountAlreadyPaid.add(amount);
      const nextStatus = newPaidTotal.gte(invoice.total)
        ? InvoiceStatus.PAID
        : InvoiceStatus.PARTIALLY_PAID;
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: nextStatus },
      });
      if (nextStatus === InvoiceStatus.PAID && invoice.posOrderId !== null) {
        await tx.posOrder.update({
          where: { id: invoice.posOrderId },
          data: { status: 'PAID' },
        });
      }
      await this.writeAudit(tx, actor.id, meta, payment.id, {
        invoiceNumber: invoice.number,
        method: dto.method,
        provider: dto.provider ?? null,
        amount: amount.toFixed(2),
      });
      return tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        select: paymentSelect,
      });
    });
  }

  private validateMethodDetails(dto: RecordPaymentDto): void {
    const reference = dto.reference?.trim();
    if (dto.method === PaymentMethod.MOBILE_MONEY) {
      if (!dto.provider) {
        throw new BadRequestException(
          'Le fournisseur mobile money est obligatoire (Wave, Orange Money, etc.)',
        );
      }
      if (!reference) {
        throw new BadRequestException(
          'La référence de transaction mobile money est obligatoire',
        );
      }
      return;
    }
    if (dto.provider) {
      throw new BadRequestException(
        'Le fournisseur ne s’applique qu’aux paiements mobile money',
      );
    }
    if (dto.method === PaymentMethod.CHEQUE && !reference) {
      throw new BadRequestException('Le numéro du chèque est obligatoire');
    }
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    paymentId: number,
    metadata: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'PAYMENT_RECORDED',
        entity: 'Payment',
        entityId: paymentId,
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
