import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PurchaseOrderStatus, StockMovementType } from '@prisma/client';
import { randomBytes } from 'crypto';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  ListPurchaseOrdersQueryDto,
  ReceivePurchaseOrderDto,
} from './dto/purchasing.dto';

const supplierSelect = {
  id: true,
  branchId: true,
  name: true,
  contactName: true,
  email: true,
  phone: true,
  address: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true } },
} satisfies Prisma.SupplierSelect;

const purchaseOrderSelect = {
  id: true,
  code: true,
  branchId: true,
  supplierId: true,
  createdById: true,
  status: true,
  currency: true,
  subtotal: true,
  expectedAt: true,
  issuedAt: true,
  receivedAt: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  branch: {
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      phone: true,
      email: true,
    },
  },
  supplier: {
    select: {
      id: true,
      name: true,
      contactName: true,
      email: true,
      phone: true,
      address: true,
    },
  },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  items: {
    select: {
      id: true,
      productId: true,
      quantityOrdered: true,
      quantityReceived: true,
      unitCost: true,
      lineTotal: true,
      product: { select: { id: true, sku: true, name: true } },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.PurchaseOrderSelect;

@Injectable()
export class PurchasingService {
  constructor(private readonly prisma: PrismaService) {}

  listSuppliers(actor: AuthenticatedUser, branchId?: number) {
    this.assertBranch(branchId, actor);
    return this.prisma.supplier.findMany({
      where: {
        isActive: true,
        ...(actor.branchId !== null
          ? { branchId: actor.branchId }
          : branchId
            ? { branchId }
            : {}),
      },
      select: supplierSelect,
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(
    dto: CreateSupplierDto,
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
        const supplier = await tx.supplier.create({
          data: {
            branchId,
            name: dto.name.trim(),
            contactName: dto.contactName?.trim() || null,
            email: dto.email?.trim().toLowerCase() || null,
            phone: dto.phone?.trim() || null,
            address: dto.address?.trim() || null,
          },
          select: supplierSelect,
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'SUPPLIER_CREATED',
          'Supplier',
          supplier.id,
          { name: supplier.name, branchId },
        );
        return supplier;
      });
    } catch (error) {
      if (this.isUniqueError(error))
        throw new ConflictException(
          'Ce fournisseur existe déjà dans cette branche',
        );
      throw error;
    }
  }

  async listOrders(
    query: ListPurchaseOrdersQueryDto,
    actor: AuthenticatedUser,
  ) {
    this.assertBranch(query.branchId, actor);
    const where: Prisma.PurchaseOrderWhereInput = {
      ...(actor.branchId !== null
        ? { branchId: actor.branchId }
        : query.branchId
          ? { branchId: query.branchId }
          : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        select: purchaseOrderSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async createOrder(
    dto: CreatePurchaseOrderDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranch(dto.branchId, actor);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    const productIds = dto.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'Chaque produit doit apparaître une seule fois dans le bon de commande',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const [branch, supplier, products] = await Promise.all([
        tx.branch.findFirst({
          where: { id: branchId, isActive: true },
          select: { id: true, currency: true },
        }),
        tx.supplier.findFirst({
          where: { id: dto.supplierId, branchId, isActive: true },
          select: { id: true },
        }),
        tx.product.findMany({
          where: { id: { in: productIds }, branchId, isActive: true },
          select: { id: true, name: true },
        }),
      ]);
      if (!branch)
        throw new BadRequestException('Branche introuvable ou inactive');
      if (!supplier)
        throw new BadRequestException(
          'Fournisseur introuvable ou inactif dans cette branche',
        );
      if (products.length !== productIds.length)
        throw new BadRequestException('Un produit est introuvable ou inactif');
      const lines = dto.items.map((item) => ({
        productId: item.productId,
        quantityOrdered: item.quantity,
        unitCost: new Prisma.Decimal(item.unitCost),
        lineTotal: new Prisma.Decimal(item.unitCost).mul(item.quantity),
      }));
      const subtotal = lines.reduce(
        (sum, line) => sum.add(line.lineTotal),
        new Prisma.Decimal(0),
      );
      const order = await tx.purchaseOrder.create({
        data: {
          code: this.generateCode(),
          branchId,
          supplierId: supplier.id,
          createdById: actor.id,
          currency: branch.currency,
          subtotal,
          expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : null,
          notes: dto.notes?.trim() || null,
          items: { create: lines },
        },
        select: { id: true, code: true },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'PURCHASE_ORDER_CREATED',
        'PurchaseOrder',
        order.id,
        {
          code: order.code,
          supplierId: supplier.id,
          subtotal: subtotal.toString(),
        },
      );
      return tx.purchaseOrder.findUniqueOrThrow({
        where: { id: order.id },
        select: purchaseOrderSelect,
      });
    });
  }

  async getOrder(id: number, actor: AuthenticatedUser) {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: purchaseOrderSelect,
    });
    if (!order) throw new NotFoundException('Bon de commande introuvable');
    return order;
  }

  async issueOrder(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: { id: true, code: true, status: true },
      });
      if (!order) throw new NotFoundException('Bon de commande introuvable');
      if (order.status !== PurchaseOrderStatus.DRAFT)
        throw new ConflictException(
          'Seul un brouillon peut être envoyé au fournisseur',
        );
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.ISSUED, issuedAt: new Date() },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'PURCHASE_ORDER_ISSUED',
        'PurchaseOrder',
        id,
        { code: order.code },
      );
      return tx.purchaseOrder.findUniqueOrThrow({
        where: { id },
        select: purchaseOrderSelect,
      });
    });
  }

  async receiveItems(
    id: number,
    dto: ReceivePurchaseOrderDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const itemIds = dto.items.map((item) => item.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
      throw new BadRequestException(
        'Chaque ligne doit apparaître une seule fois par réception',
      );
    }
    return this.withSerializableRetry(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          code: true,
          status: true,
          items: {
            select: {
              id: true,
              productId: true,
              quantityOrdered: true,
              quantityReceived: true,
              unitCost: true,
            },
          },
        },
      });
      if (!order) throw new NotFoundException('Bon de commande introuvable');
      if (
        order.status !== PurchaseOrderStatus.ISSUED &&
        order.status !== PurchaseOrderStatus.PARTIALLY_RECEIVED
      ) {
        throw new ConflictException(
          'Le bon de commande doit être envoyé et non clôturé pour recevoir des articles',
        );
      }
      const received = dto.items.map((input) => {
        const line = order.items.find(
          (candidate) => candidate.id === input.itemId,
        );
        if (!line)
          throw new BadRequestException(
            `Ligne ${input.itemId} absente de ce bon de commande`,
          );
        if (line.quantityReceived + input.quantity > line.quantityOrdered) {
          throw new ConflictException(
            `La réception dépasse la quantité commandée pour la ligne ${line.id}`,
          );
        }
        return { ...line, added: input.quantity };
      });
      for (const line of received) {
        await tx.purchaseOrderItem.update({
          where: { id: line.id },
          data: { quantityReceived: { increment: line.added } },
        });
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            purchaseOrderItemId: line.id,
            type: StockMovementType.RECEIPT,
            quantity: line.added,
            unitCost: line.unitCost,
            note: `Réception ${order.code}`,
            createdById: actor.id,
          },
        });
      }
      const refreshed = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: id },
        select: { quantityOrdered: true, quantityReceived: true },
      });
      const isComplete = refreshed.every(
        (line) => line.quantityReceived === line.quantityOrdered,
      );
      const isPartial = refreshed.some((line) => line.quantityReceived > 0);
      const status = isComplete
        ? PurchaseOrderStatus.RECEIVED
        : isPartial
          ? PurchaseOrderStatus.PARTIALLY_RECEIVED
          : PurchaseOrderStatus.ISSUED;
      await tx.purchaseOrder.update({
        where: { id },
        data: { status, ...(isComplete ? { receivedAt: new Date() } : {}) },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'PURCHASE_ORDER_ITEMS_RECEIVED',
        'PurchaseOrder',
        id,
        {
          code: order.code,
          receivedLines: received.length,
          status,
        },
      );
      return tx.purchaseOrder.findUniqueOrThrow({
        where: { id },
        select: purchaseOrderSelect,
      });
    });
  }

  async cancelOrder(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: {
          id,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: {
          id: true,
          code: true,
          status: true,
          items: { select: { quantityReceived: true } },
        },
      });
      if (!order) throw new NotFoundException('Bon de commande introuvable');
      if (
        (order.status !== PurchaseOrderStatus.DRAFT &&
          order.status !== PurchaseOrderStatus.ISSUED) ||
        order.items.some((line) => line.quantityReceived > 0)
      ) {
        throw new ConflictException(
          'Ce bon de commande ne peut plus être annulé',
        );
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.CANCELLED },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'PURCHASE_ORDER_CANCELLED',
        'PurchaseOrder',
        id,
        { code: order.code },
      );
      return tx.purchaseOrder.findUniqueOrThrow({
        where: { id },
        select: purchaseOrderSelect,
      });
    });
  }

  private resolveBranch(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId)
        throw new ForbiddenException('Accès limité à votre branche');
      return actor.branchId;
    }
    return requested;
  }

  private assertBranch(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (
      actor.branchId !== null &&
      requested !== undefined &&
      requested !== actor.branchId
    ) {
      throw new ForbiddenException('Accès limité à votre branche');
    }
  }

  private generateCode() {
    const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `BC-${date}-${randomBytes(4).toString('hex').toUpperCase()}`;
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
        )
          throw error;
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
