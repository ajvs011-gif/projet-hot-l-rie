import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateProductCategoryDto,
  CreateProductDto,
  CreateStockMovementDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/stock.dto';

const productSelect = {
  id: true,
  branchId: true,
  sku: true,
  name: true,
  description: true,
  categoryId: true,
  artisanId: true,
  price: true,
  costPrice: true,
  isUniquePiece: true,
  lowStockAlert: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
  artisan: { select: { id: true, name: true } },
  branch: { select: { id: true, code: true, name: true, currency: true } },
} satisfies Prisma.ProductSelect;

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  listCategories() {
    return this.prisma.productCategory.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(
    dto: CreateProductCategoryDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const category = await tx.productCategory.create({
          data: { name: dto.name.trim() },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'PRODUCT_CATEGORY_CREATED',
          'ProductCategory',
          category.id,
          {
            name: category.name,
          },
        );
        return category;
      });
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new ConflictException('Cette catégorie existe déjà');
      }
      throw error;
    }
  }

  async listProducts(query: ListProductsQueryDto, actor: AuthenticatedUser) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const products = await this.prisma.product.findMany({
      where: {
        ...(branchId === undefined ? {} : { branchId }),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search?.trim()
          ? {
              OR: [
                { name: { contains: query.search.trim() } },
                { sku: { contains: query.search.trim() } },
              ],
            }
          : {}),
      },
      select: productSelect,
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
    const balances = await this.getBalances(
      products.map((product) => product.id),
    );
    const withStock = products.map((product) => {
      const stock = balances.get(product.id) ?? 0;
      return {
        ...product,
        currentStock: stock,
        isLowStock: stock <= product.lowStockAlert,
      };
    });
    const filtered = query.lowStock
      ? withStock.filter((product) => product.isLowStock)
      : withStock;
    return {
      items: filtered.slice(query.offset, query.offset + query.limit),
      total: filtered.length,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getProduct(id: number, actor: AuthenticatedUser) {
    const product = await this.findProduct(id, actor);
    const [balance, movements] = await Promise.all([
      this.getBalance(id),
      this.prisma.stockMovement.findMany({
        where: { productId: id },
        select: {
          id: true,
          type: true,
          quantity: true,
          unitCost: true,
          note: true,
          posOrderItemId: true,
          createdAt: true,
          createdBy: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return {
      ...product,
      currentStock: balance,
      isLowStock: balance <= product.lowStockAlert,
      movements,
    };
  }

  async getMovements(id: number, actor: AuthenticatedUser) {
    await this.findProduct(id, actor);
    return this.prisma.stockMovement.findMany({
      where: { productId: id },
      select: {
        id: true,
        type: true,
        quantity: true,
        unitCost: true,
        note: true,
        posOrderItemId: true,
        createdAt: true,
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProduct(
    dto: CreateProductDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    const openingStock = dto.openingStock ?? 0;
    if (dto.isUniquePiece && openingStock > 1) {
      throw new BadRequestException(
        'Une pièce unique ne peut avoir qu’un stock initial de 0 ou 1',
      );
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [branch, category, artisan] = await Promise.all([
          tx.branch.findFirst({
            where: { id: branchId, isActive: true },
            select: { id: true },
          }),
          tx.productCategory.findUnique({
            where: { id: dto.categoryId },
            select: { id: true },
          }),
          dto.artisanId
            ? tx.artisan.findUnique({
                where: { id: dto.artisanId },
                select: { id: true },
              })
            : Promise.resolve(null),
        ]);
        if (!branch)
          throw new BadRequestException('Branche introuvable ou inactive');
        if (!category) throw new BadRequestException('Catégorie introuvable');
        if (dto.artisanId && !artisan)
          throw new BadRequestException('Artisan introuvable');
        const product = await tx.product.create({
          data: {
            branchId,
            sku: dto.sku.trim(),
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            categoryId: dto.categoryId,
            artisanId: dto.artisanId ?? null,
            price: dto.price,
            costPrice: dto.costPrice ?? null,
            isUniquePiece: dto.isUniquePiece ?? false,
            lowStockAlert: dto.lowStockAlert ?? 1,
            ...(openingStock > 0
              ? {
                  stockMovements: {
                    create: {
                      type: StockMovementType.RECEIPT,
                      quantity: openingStock,
                      unitCost: dto.costPrice,
                      note: 'Stock initial',
                      createdById: actor.id,
                    },
                  },
                }
              : {}),
          },
          select: productSelect,
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'PRODUCT_CREATED',
          'Product',
          product.id,
          {
            sku: product.sku,
            openingStock,
          },
        );
        return {
          ...product,
          currentStock: openingStock,
          isLowStock: openingStock <= product.lowStockAlert,
        };
      });
    } catch (error) {
      if (this.isUniqueError(error))
        throw new ConflictException('Ce SKU est déjà utilisé');
      throw error;
    }
  }

  async updateProduct(
    id: number,
    dto: UpdateProductDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const current = await this.findProduct(id, actor);
    if (dto.isUniquePiece === true && (await this.getBalance(id)) > 1) {
      throw new BadRequestException(
        'Le stock doit être inférieur ou égal à 1 pour une pièce unique',
      );
    }
    if (dto.categoryId !== undefined) {
      const category = await this.prisma.productCategory.findUnique({
        where: { id: dto.categoryId },
        select: { id: true },
      });
      if (!category) throw new BadRequestException('Catégorie introuvable');
    }
    if (dto.artisanId) {
      const artisan = await this.prisma.artisan.findUnique({
        where: { id: dto.artisanId },
        select: { id: true },
      });
      if (!artisan) throw new BadRequestException('Artisan introuvable');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.categoryId !== undefined
            ? { categoryId: dto.categoryId }
            : {}),
          ...(dto.artisanId !== undefined ? { artisanId: dto.artisanId } : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.costPrice !== undefined ? { costPrice: dto.costPrice } : {}),
          ...(dto.isUniquePiece !== undefined
            ? { isUniquePiece: dto.isUniquePiece }
            : {}),
          ...(dto.lowStockAlert !== undefined
            ? { lowStockAlert: dto.lowStockAlert }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        select: productSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'PRODUCT_UPDATED',
        'Product',
        product.id,
        {
          beforeName: current.name,
          afterName: product.name,
        },
      );
      return product;
    });
    const currentStock = await this.getBalance(id);
    return {
      ...updated,
      currentStock,
      isLowStock: currentStock <= updated.lowStockAlert,
    };
  }

  async createMovement(
    productId: number,
    dto: CreateStockMovementDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (dto.quantity === 0)
      throw new BadRequestException('La quantité doit être différente de zéro');
    if (dto.type !== StockMovementType.ADJUSTMENT && dto.quantity < 1) {
      throw new BadRequestException(
        'La quantité doit être positive pour ce type de mouvement',
      );
    }
    const signedQuantity =
      dto.type === StockMovementType.SALE ? -dto.quantity : dto.quantity;
    return this.prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({
          where: {
            id: productId,
            ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
          },
          select: { id: true, isUniquePiece: true },
        });
        if (!product) throw new NotFoundException('Article introuvable');
        const aggregate = await tx.stockMovement.aggregate({
          where: { productId },
          _sum: { quantity: true },
        });
        const currentStock = aggregate._sum.quantity ?? 0;
        const nextStock = currentStock + signedQuantity;
        if (nextStock < 0)
          throw new ConflictException(
            `Stock insuffisant : ${currentStock} disponible(s)`,
          );
        if (product.isUniquePiece && nextStock > 1) {
          throw new ConflictException(
            'Le stock d’une pièce unique ne peut pas dépasser 1',
          );
        }
        const movement = await tx.stockMovement.create({
          data: {
            productId,
            type: dto.type,
            quantity: signedQuantity,
            unitCost: dto.unitCost,
            note: dto.note?.trim() || null,
            createdById: actor.id,
          },
          select: {
            id: true,
            productId: true,
            type: true,
            quantity: true,
            unitCost: true,
            note: true,
            createdAt: true,
          },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'STOCK_MOVEMENT_CREATED',
          'StockMovement',
          movement.id,
          {
            productId,
            type: dto.type,
            quantity: signedQuantity,
            currentStock: nextStock,
          },
        );
        return { ...movement, currentStock: nextStock };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async findProduct(id: number, actor: AuthenticatedUser) {
    const product = await this.prisma.product.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: productSelect,
    });
    if (!product) throw new NotFoundException('Article introuvable');
    return product;
  }

  private async getBalance(productId: number) {
    const result = await this.prisma.stockMovement.aggregate({
      where: { productId },
      _sum: { quantity: true },
    });
    return result._sum.quantity ?? 0;
  }

  private async getBalances(productIds: number[]) {
    if (productIds.length === 0) return new Map<number, number>();
    const rows = await this.prisma.stockMovement.groupBy({
      by: ['productId'],
      where: { productId: { in: productIds } },
      _sum: { quantity: true },
    });
    return new Map(rows.map((row) => [row.productId, row._sum.quantity ?? 0]));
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
    if (required && requested === undefined) return undefined;
    return requested;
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

  private isUniqueError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
