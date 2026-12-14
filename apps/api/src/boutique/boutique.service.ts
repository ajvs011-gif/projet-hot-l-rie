import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OutletType,
  PaymentMethod,
  PosOrderStatus,
  Prisma,
  StockMovementType,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBoutiqueOutletDto,
  CreateBoutiqueReturnDto,
  CreateBoutiqueSaleDto,
} from './dto/boutique.dto';

const saleSelect = {
  id: true,
  code: true,
  outletId: true,
  status: true,
  reservationId: true,
  servedById: true,
  total: true,
  createdAt: true,
  outlet: { select: { id: true, name: true, branchId: true } },
  reservation: { select: { id: true, code: true, status: true } },
  servedBy: { select: { id: true, firstName: true, lastName: true } },
  invoice: { select: { id: true, number: true, status: true, total: true } },
  items: {
    select: {
      id: true,
      productId: true,
      quantity: true,
      unitPrice: true,
      product: { select: { sku: true, name: true } },
    },
    orderBy: { id: 'asc' },
  },
  boutiqueReturns: {
    select: {
      id: true,
      code: true,
      reason: true,
      amount: true,
      refundMethod: true,
      refundProvider: true,
      refundReference: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          orderItemId: true,
          productId: true,
          quantity: true,
          unitPrice: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  },
} satisfies Prisma.PosOrderSelect;

@Injectable()
export class BoutiqueService {
  constructor(private readonly prisma: PrismaService) {}

  listOutlets(actor: AuthenticatedUser) {
    return this.prisma.posOutlet.findMany({
      where: {
        type: OutletType.BOUTIQUE,
        isActive: true,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        id: true,
        branchId: true,
        name: true,
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
  }

  async createOutlet(
    dto: CreateBoutiqueOutletDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranch(dto.branchId, actor);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.findFirst({
          where: { id: branchId, isActive: true },
          select: { id: true },
        });
        if (!branch)
          throw new BadRequestException('Branche introuvable ou inactive');
        const outlet = await tx.posOutlet.create({
          data: { branchId, name: dto.name.trim(), type: OutletType.BOUTIQUE },
          select: {
            id: true,
            branchId: true,
            name: true,
            type: true,
            isActive: true,
          },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'BOUTIQUE_OUTLET_CREATED',
          'PosOutlet',
          outlet.id,
          {
            branchId,
            name: outlet.name,
          },
        );
        return outlet;
      });
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new ConflictException(
          'Cette boutique existe déjà dans cette branche',
        );
      }
      throw error;
    }
  }

  async createSale(
    dto: CreateBoutiqueSaleDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const productIds = dto.items.map((line) => line.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'Chaque produit doit apparaître une seule fois dans la vente',
      );
    }
    return this.withSerializableRetry(async (tx) => {
      const outlet = await tx.posOutlet.findFirst({
        where: {
          id: dto.outletId,
          type: OutletType.BOUTIQUE,
          isActive: true,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: { id: true, branchId: true },
      });
      if (!outlet)
        throw new NotFoundException('Boutique introuvable ou inactive');
      if (dto.reservationId !== undefined) {
        const stay = await tx.reservation.findFirst({
          where: {
            id: dto.reservationId,
            branchId: outlet.branchId,
            status: 'CHECKED_IN',
          },
          select: { id: true },
        });
        if (!stay)
          throw new BadRequestException(
            'La réservation doit correspondre à un séjour en cours',
          );
      }

      const products = await tx.product.findMany({
        where: {
          id: { in: productIds },
          branchId: outlet.branchId,
          isActive: true,
        },
        select: {
          id: true,
          sku: true,
          name: true,
          price: true,
          costPrice: true,
          isUniquePiece: true,
        },
      });
      if (products.length !== productIds.length) {
        throw new BadRequestException(
          'Un produit est inactif, introuvable ou appartient à une autre branche',
        );
      }
      const movements = await tx.stockMovement.groupBy({
        by: ['productId'],
        where: { productId: { in: productIds } },
        _sum: { quantity: true },
      });
      const stockByProduct = new Map(
        movements.map((row) => [row.productId, row._sum.quantity ?? 0]),
      );
      const items = dto.items.map((line) => {
        const product = products.find(
          (candidate) => candidate.id === line.productId,
        );
        if (!product) throw new BadRequestException('Produit introuvable');
        const quantity = line.quantity ?? 1;
        const available = stockByProduct.get(product.id) ?? 0;
        if (available < quantity) {
          throw new ConflictException(
            `Stock insuffisant pour ${product.name} : ${available} disponible(s)`,
          );
        }
        if (product.isUniquePiece && quantity > 1) {
          throw new BadRequestException(
            `La pièce unique ${product.name} ne peut être vendue qu'à l'unité`,
          );
        }
        return {
          productId: product.id,
          quantity,
          unitPrice: product.price,
          productCost: product.costPrice,
        };
      });
      const total = items.reduce(
        (sum, line) => sum.add(line.unitPrice.mul(line.quantity)),
        new Prisma.Decimal(0),
      );
      if (total.lte(0))
        throw new BadRequestException(
          'Le montant de la vente doit être supérieur à zéro',
        );

      const order = await tx.posOrder.create({
        data: {
          code: this.generateCode(),
          outletId: outlet.id,
          status: PosOrderStatus.SERVED,
          tableLabel: dto.tableLabel?.trim() || 'Boutique',
          reservationId: dto.reservationId,
          servedById: actor.id,
          total,
          items: {
            create: items.map(({ productId, quantity, unitPrice }) => ({
              productId,
              quantity,
              unitPrice,
            })),
          },
        },
        select: { id: true, code: true },
      });
      const orderItems = await tx.posOrderItem.findMany({
        where: { orderId: order.id },
        select: { id: true, productId: true, quantity: true },
      });
      for (const sold of orderItems) {
        const product = items.find(
          (candidate) => candidate.productId === sold.productId,
        );
        await tx.stockMovement.create({
          data: {
            productId: sold.productId!,
            posOrderItemId: sold.id,
            type: StockMovementType.SALE,
            quantity: -sold.quantity,
            unitCost: product?.productCost ?? undefined,
            note: `Vente boutique ${order.code}`,
            createdById: actor.id,
          },
        });
      }
      await this.audit(
        tx,
        actor.id,
        meta,
        'BOUTIQUE_SALE_CREATED',
        'PosOrder',
        order.id,
        {
          code: order.code,
          outletId: outlet.id,
          total: total.toString(),
          productCount: orderItems.length,
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: order.id },
        select: saleSelect,
      });
    });
  }

  async listSales(actor: AuthenticatedUser, branchId?: number) {
    if (
      actor.branchId !== null &&
      branchId !== undefined &&
      branchId !== actor.branchId
    ) {
      throw new BadRequestException(
        'La branche demandée ne correspond pas à votre compte',
      );
    }
    return this.prisma.posOrder.findMany({
      where: {
        outlet: {
          type: OutletType.BOUTIQUE,
          ...(actor.branchId !== null
            ? { branchId: actor.branchId }
            : branchId === undefined
              ? {}
              : { branchId }),
        },
      },
      select: saleSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  async getSale(id: number, actor: AuthenticatedUser) {
    const sale = await this.prisma.posOrder.findFirst({
      where: {
        id,
        outlet: {
          type: OutletType.BOUTIQUE,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
      },
      select: saleSelect,
    });
    if (!sale) throw new NotFoundException('Vente boutique introuvable');
    return sale;
  }

  async createReturn(
    saleId: number,
    dto: CreateBoutiqueReturnDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const orderItemIds = dto.items.map((line) => line.orderItemId);
    if (new Set(orderItemIds).size !== orderItemIds.length) {
      throw new BadRequestException(
        'Chaque ligne de vente doit apparaître une seule fois dans le retour',
      );
    }
    const reference = dto.refundReference?.trim();
    this.validateRefundMethod(dto, reference);

    return this.withSerializableRetry(async (tx) => {
      const sale = await tx.posOrder.findFirst({
        where: {
          id: saleId,
          status: { in: [PosOrderStatus.SERVED, PosOrderStatus.PAID] },
          outlet: {
            type: OutletType.BOUTIQUE,
            ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
          },
        },
        select: {
          id: true,
          code: true,
          status: true,
          invoice: { select: { id: true, status: true, total: true } },
        },
      });
      if (!sale) throw new NotFoundException('Vente boutique introuvable');
      if (!sale.invoice || sale.invoice.status !== 'PAID') {
        throw new ConflictException(
          'La facture de la vente doit être entièrement payée avant un retour remboursé',
        );
      }

      const soldLines = await tx.posOrderItem.findMany({
        where: {
          id: { in: orderItemIds },
          orderId: sale.id,
          productId: { not: null },
        },
        select: {
          id: true,
          productId: true,
          quantity: true,
          unitPrice: true,
          product: { select: { name: true, isUniquePiece: true } },
        },
      });
      if (soldLines.length !== orderItemIds.length) {
        throw new BadRequestException(
          'Une ou plusieurs lignes ne correspondent pas à cette vente boutique',
        );
      }

      const previousReturns = await tx.boutiqueReturnItem.groupBy({
        by: ['orderItemId'],
        where: {
          orderItemId: { in: orderItemIds },
          boutiqueReturn: { posOrderId: sale.id },
        },
        _sum: { quantity: true },
      });
      const alreadyReturned = new Map(
        previousReturns.map((row) => [row.orderItemId, row._sum.quantity ?? 0]),
      );
      const returnLines = dto.items.map((line) => {
        const soldLine = soldLines.find(
          (candidate) => candidate.id === line.orderItemId,
        );
        if (!soldLine || soldLine.productId === null) {
          throw new BadRequestException('Ligne de vente introuvable');
        }
        const quantityRemaining =
          soldLine.quantity - (alreadyReturned.get(soldLine.id) ?? 0);
        if (line.quantity > quantityRemaining) {
          throw new ConflictException(
            `Quantité retournée trop élevée pour ${soldLine.product?.name ?? 'cet article'} : ${quantityRemaining} restante(s)`,
          );
        }
        return {
          orderItemId: soldLine.id,
          productId: soldLine.productId,
          quantity: line.quantity,
          unitPrice: soldLine.unitPrice,
          isUniquePiece: soldLine.product?.isUniquePiece ?? false,
        };
      });
      const refundAmount = returnLines.reduce(
        (sum, line) => sum.add(line.unitPrice.mul(line.quantity)),
        new Prisma.Decimal(0),
      );
      const [paidAggregate, refundedAggregate, stockRows] = await Promise.all([
        tx.payment.aggregate({
          where: { invoiceId: sale.invoice.id },
          _sum: { amount: true },
        }),
        tx.boutiqueReturn.aggregate({
          where: { invoiceId: sale.invoice.id },
          _sum: { amount: true },
        }),
        tx.stockMovement.groupBy({
          by: ['productId'],
          where: {
            productId: { in: returnLines.map((line) => line.productId) },
          },
          _sum: { quantity: true },
        }),
      ]);
      const paid = paidAggregate._sum.amount ?? new Prisma.Decimal(0);
      const refunded = refundedAggregate._sum.amount ?? new Prisma.Decimal(0);
      if (refundAmount.gt(paid.sub(refunded))) {
        throw new ConflictException(
          'Le remboursement dépasse le montant payé restant pour cette facture',
        );
      }
      const stockByProduct = new Map(
        stockRows.map((row) => [row.productId, row._sum.quantity ?? 0]),
      );
      for (const line of returnLines) {
        if (
          line.isUniquePiece &&
          (stockByProduct.get(line.productId) ?? 0) + line.quantity > 1
        ) {
          throw new ConflictException(
            'Le stock retourné ferait dépasser 1 unité pour une pièce unique',
          );
        }
      }

      const code = this.generateReturnCode();
      const returned = await tx.boutiqueReturn.create({
        data: {
          code,
          posOrderId: sale.id,
          invoiceId: sale.invoice.id,
          reason: dto.reason.trim(),
          amount: refundAmount,
          refundMethod: dto.refundMethod,
          refundProvider: dto.refundProvider,
          refundReference: reference || null,
          processedById: actor.id,
          items: {
            create: returnLines.map(
              ({ orderItemId, productId, quantity, unitPrice }) => ({
                orderItemId,
                productId,
                quantity,
                unitPrice,
              }),
            ),
          },
        },
        select: {
          id: true,
          code: true,
          posOrderId: true,
          invoiceId: true,
          reason: true,
          amount: true,
          refundMethod: true,
          refundProvider: true,
          refundReference: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              orderItemId: true,
              productId: true,
              quantity: true,
              unitPrice: true,
            },
          },
        },
      });
      for (const line of returned.items) {
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            type: StockMovementType.RETURN,
            quantity: line.quantity,
            boutiqueReturnItemId: line.id,
            note: `Retour ${returned.code}`,
            createdById: actor.id,
          },
        });
      }
      await this.audit(
        tx,
        actor.id,
        meta,
        'BOUTIQUE_RETURN_REFUNDED',
        'BoutiqueReturn',
        returned.id,
        {
          code: returned.code,
          posOrderId: sale.id,
          invoiceId: sale.invoice.id,
          amount: refundAmount.toString(),
          refundMethod: dto.refundMethod,
          refundProvider: dto.refundProvider ?? null,
        },
      );
      return returned;
    });
  }

  private validateRefundMethod(
    dto: CreateBoutiqueReturnDto,
    reference?: string,
  ) {
    if (dto.refundMethod === PaymentMethod.MOBILE_MONEY) {
      if (!dto.refundProvider) {
        throw new BadRequestException(
          'Le fournisseur mobile money est obligatoire pour le remboursement',
        );
      }
      if (!reference) {
        throw new BadRequestException(
          'La référence de transaction est obligatoire pour le remboursement mobile money',
        );
      }
      return;
    }
    if (dto.refundProvider) {
      throw new BadRequestException(
        'Le fournisseur ne s’applique qu’aux remboursements mobile money',
      );
    }
    if (dto.refundMethod === PaymentMethod.CHEQUE && !reference) {
      throw new BadRequestException(
        'Le numéro du chèque de remboursement est obligatoire',
      );
    }
  }

  private resolveBranch(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId) {
        throw new BadRequestException(
          'La branche demandée ne correspond pas à votre compte',
        );
      }
      return actor.branchId;
    }
    return requested;
  }

  private generateCode() {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `BTQ-${date}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private generateReturnCode() {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `RBT-${date}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entity: string,
    entityId: number,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity,
        entityId,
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

  private isUniqueError(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
