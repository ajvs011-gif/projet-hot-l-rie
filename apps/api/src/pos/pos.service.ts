import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  KitchenStatus,
  OutletType,
  PosOrderStatus,
  Prisma,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddPosOrderItemDto,
  CreateMenuCategoryDto,
  CreateMenuItemDto,
  CreatePosOrderDto,
  CreatePosOutletDto,
  CreateRecipeIngredientDto,
  ListKitchenOrdersQueryDto,
  ListPosOrdersQueryDto,
  UpdateKitchenStatusDto,
  UpdateMenuItemDto,
  UpdatePosOrderItemDto,
  UpdateRecipeIngredientDto,
} from './dto/pos.dto';

const orderSelect = {
  id: true,
  code: true,
  outletId: true,
  status: true,
  tableLabel: true,
  reservationId: true,
  roomInvoiceId: true,
  servedById: true,
  total: true,
  createdAt: true,
  updatedAt: true,
  outlet: {
    select: {
      id: true,
      name: true,
      type: true,
      branch: { select: { id: true, code: true, name: true, currency: true } },
    },
  },
  reservation: { select: { id: true, code: true, status: true } },
  servedBy: { select: { id: true, firstName: true, lastName: true } },
  items: {
    select: {
      id: true,
      menuItemId: true,
      productId: true,
      quantity: true,
      unitPrice: true,
      notes: true,
      kitchenStatus: true,
      menuItem: { select: { id: true, name: true, description: true } },
      product: { select: { id: true, sku: true, name: true } },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.PosOrderSelect;

const menuItemSelect = {
  id: true,
  categoryId: true,
  name: true,
  description: true,
  price: true,
  isAvailable: true,
  category: { select: { id: true, name: true, outletId: true } },
} satisfies Prisma.MenuItemSelect;

@Injectable()
export class PosService {
  constructor(private readonly prisma: PrismaService) {}

  listOutlets(actor: AuthenticatedUser) {
    return this.prisma.posOutlet.findMany({
      where: {
        isActive: true,
        type: { not: OutletType.BOUTIQUE },
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        id: true,
        branchId: true,
        name: true,
        type: true,
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
  }

  async createOutlet(
    dto: CreatePosOutletDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    if (dto.type === OutletType.BOUTIQUE) {
      throw new BadRequestException(
        'Les points de vente boutique seront gérés par le module boutique',
      );
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertActiveBranch(tx, branchId);
        const outlet = await tx.posOutlet.create({
          data: {
            branchId,
            name: dto.name.trim(),
            type: dto.type ?? OutletType.RESTAURANT,
          },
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
          'POS_OUTLET_CREATED',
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
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Ce point de vente existe déjà dans cette branche',
        );
      }
      throw error;
    }
  }

  async getMenu(outletId: number, actor: AuthenticatedUser) {
    const outlet = await this.prisma.posOutlet.findFirst({
      where: {
        id: outletId,
        isActive: true,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        id: true,
        name: true,
        type: true,
        categories: {
          select: {
            id: true,
            name: true,
            sortOrder: true,
            items: {
              where: { isAvailable: true },
              select: {
                id: true,
                name: true,
                description: true,
                price: true,
              },
              orderBy: { name: 'asc' },
            },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
      },
    });
    if (!outlet)
      throw new NotFoundException('Point de vente introuvable ou inactif');
    return outlet;
  }

  async createCategory(
    outletId: number,
    dto: CreateMenuCategoryDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const outlet = await tx.posOutlet.findFirst({
        where: { id: outletId, ...this.branchWhere(actor) },
        select: { id: true, isActive: true, type: true },
      });
      if (!outlet || !outlet.isActive) {
        throw new NotFoundException('Point de vente introuvable ou inactif');
      }
      if (outlet.type === OutletType.BOUTIQUE) {
        throw new BadRequestException(
          'Les catégories boutique seront gérées par le module boutique',
        );
      }
      const category = await tx.menuCategory.create({
        data: {
          outletId,
          name: dto.name.trim(),
          sortOrder: dto.sortOrder ?? 0,
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_CATEGORY_CREATED',
        'MenuCategory',
        category.id,
        {
          outletId,
        },
      );
      return category;
    });
  }

  async createMenuItem(
    categoryId: number,
    dto: CreateMenuItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.menuCategory.findFirst({
        where: { id: categoryId, outlet: this.branchWhere(actor) },
        select: {
          id: true,
          outlet: { select: { isActive: true, type: true } },
        },
      });
      if (!category || !category.outlet.isActive) {
        throw new NotFoundException(
          'Catégorie introuvable ou point de vente inactif',
        );
      }
      if (category.outlet.type === OutletType.BOUTIQUE) {
        throw new BadRequestException(
          'Les articles boutique seront gérés par le module boutique',
        );
      }
      const item = await tx.menuItem.create({
        data: {
          categoryId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          price: new Prisma.Decimal(dto.price),
          isAvailable: dto.isAvailable ?? true,
        },
        select: menuItemSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_MENU_ITEM_CREATED',
        'MenuItem',
        item.id,
        {
          categoryId,
          price: item.price.toString(),
        },
      );
      return item;
    });
  }

  async updateMenuItem(
    id: number,
    dto: UpdateMenuItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.menuItem.findFirst({
        where: { id, category: { outlet: this.branchWhere(actor) } },
        select: { id: true },
      });
      if (!current) throw new NotFoundException('Article du menu introuvable');
      const item = await tx.menuItem.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.description === undefined
            ? {}
            : { description: dto.description?.trim() || null }),
          ...(dto.price === undefined
            ? {}
            : { price: new Prisma.Decimal(dto.price) }),
          ...(dto.isAvailable === undefined
            ? {}
            : { isAvailable: dto.isAvailable }),
        },
        select: menuItemSelect,
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_MENU_ITEM_UPDATED',
        'MenuItem',
        id,
        {
          changedFields: Object.keys(dto),
        },
      );
      return item;
    });
  }

  async getRecipe(menuItemId: number, actor: AuthenticatedUser) {
    const menuItem = await this.findMenuItemForActor(menuItemId, actor);
    const ingredients = await this.prisma.menuRecipeIngredient.findMany({
      where: { menuItemId },
      select: {
        id: true,
        productId: true,
        quantityPerUnit: true,
        isActive: true,
        product: {
          select: {
            sku: true,
            name: true,
            costPrice: true,
            isActive: true,
          },
        },
      },
      orderBy: { id: 'asc' },
    });
    const balances = await this.stockBalances(
      ingredients.map((ingredient) => ingredient.productId),
    );
    return {
      menuItem,
      ingredients: ingredients.map((ingredient) => ({
        ...ingredient,
        currentStock: balances.get(ingredient.productId) ?? 0,
      })),
    };
  }

  async addRecipeIngredient(
    menuItemId: number,
    dto: CreateRecipeIngredientDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const menuItem = await tx.menuItem.findFirst({
        where: {
          id: menuItemId,
          category: { outlet: this.branchWhere(actor) },
        },
        select: {
          id: true,
          category: { select: { outlet: { select: { branchId: true } } } },
        },
      });
      if (!menuItem) throw new NotFoundException('Article du menu introuvable');
      const product = await tx.product.findFirst({
        where: {
          id: dto.productId,
          branchId: menuItem.category.outlet.branchId,
          isActive: true,
        },
        select: { id: true },
      });
      if (!product) {
        throw new BadRequestException(
          'L’ingrédient doit être un produit actif du stock de la même branche',
        );
      }
      try {
        const ingredient = await tx.menuRecipeIngredient.create({
          data: {
            menuItemId,
            productId: product.id,
            quantityPerUnit: dto.quantityPerUnit,
          },
          select: {
            id: true,
            menuItemId: true,
            productId: true,
            quantityPerUnit: true,
            isActive: true,
          },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'POS_RECIPE_INGREDIENT_ADDED',
          'MenuRecipeIngredient',
          ingredient.id,
          {
            menuItemId,
            productId: product.id,
            quantityPerUnit: dto.quantityPerUnit,
          },
        );
        return ingredient;
      } catch (error) {
        if (this.isUniqueConstraintError(error)) {
          throw new ConflictException(
            'Cet ingrédient existe déjà dans la recette',
          );
        }
        throw error;
      }
    });
  }

  async updateRecipeIngredient(
    menuItemId: number,
    ingredientId: number,
    dto: UpdateRecipeIngredientDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.findMenuItemForActor(menuItemId, actor, tx);
      const current = await tx.menuRecipeIngredient.findFirst({
        where: { id: ingredientId, menuItemId },
        select: { id: true, quantityPerUnit: true, isActive: true },
      });
      if (!current)
        throw new NotFoundException('Ingrédient de recette introuvable');
      const ingredient = await tx.menuRecipeIngredient.update({
        where: { id: ingredientId },
        data: {
          ...(dto.quantityPerUnit !== undefined
            ? { quantityPerUnit: dto.quantityPerUnit }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        select: {
          id: true,
          menuItemId: true,
          productId: true,
          quantityPerUnit: true,
          isActive: true,
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_RECIPE_INGREDIENT_UPDATED',
        'MenuRecipeIngredient',
        ingredient.id,
        {
          changedFields: Object.keys(dto),
        },
      );
      return ingredient;
    });
  }

  async createOrder(
    dto: CreatePosOrderDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const menuItemIds = dto.items.map((item) => item.menuItemId);
    if (new Set(menuItemIds).size !== menuItemIds.length) {
      throw new BadRequestException(
        'Chaque article doit apparaître une seule fois dans la commande',
      );
    }
    return this.withSerializableRetry(async (tx) => {
      const outlet = await tx.posOutlet.findFirst({
        where: {
          id: dto.outletId,
          isActive: true,
          ...this.branchWhere(actor),
        },
        select: { id: true, branchId: true, type: true },
      });
      if (!outlet)
        throw new NotFoundException('Point de vente introuvable ou inactif');
      if (outlet.type === OutletType.BOUTIQUE) {
        throw new BadRequestException(
          'Les ventes boutique utilisent le module de stock',
        );
      }
      if (dto.reservationId !== undefined) {
        const stay = await tx.reservation.findFirst({
          where: {
            id: dto.reservationId,
            branchId: outlet.branchId,
            status: 'CHECKED_IN',
          },
          select: { id: true },
        });
        if (!stay) {
          throw new BadRequestException(
            'La réservation doit correspondre à un séjour en cours',
          );
        }
      }
      const menuItems = await tx.menuItem.findMany({
        where: {
          id: { in: menuItemIds },
          isAvailable: true,
          category: { outletId: outlet.id },
        },
        select: { id: true, name: true, price: true },
      });
      if (menuItems.length !== menuItemIds.length) {
        throw new BadRequestException(
          'Un article du menu est indisponible ou appartient à un autre point de vente',
        );
      }
      const items = dto.items.map((line) => {
        const menuItem = menuItems.find(
          (candidate) => candidate.id === line.menuItemId,
        );
        if (!menuItem)
          throw new BadRequestException('Article du menu introuvable');
        return {
          menuItemId: menuItem.id,
          quantity: line.quantity ?? 1,
          unitPrice: menuItem.price,
          notes: line.notes?.trim() || null,
          kitchenStatus: KitchenStatus.PENDING,
        };
      });
      const total = this.totalFor(items);
      const order = await tx.posOrder.create({
        data: {
          code: this.generateCode(),
          outletId: outlet.id,
          tableLabel: dto.tableLabel?.trim() || null,
          reservationId: dto.reservationId,
          servedById: actor.id,
          total,
          items: { create: items },
        },
        select: { id: true },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_CREATED',
        'PosOrder',
        order.id,
        {
          outletId: outlet.id,
          reservationId: dto.reservationId ?? null,
          total: total.toString(),
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: order.id },
        select: orderSelect,
      });
    });
  }

  async listOrders(query: ListPosOrdersQueryDto, actor: AuthenticatedUser) {
    const where: Prisma.PosOrderWhereInput = {
      outlet: {
        ...(actor.branchId === null
          ? query.branchId === undefined
            ? {}
            : { branchId: query.branchId }
          : { branchId: actor.branchId }),
      },
      ...(query.outletId === undefined ? {} : { outletId: query.outletId }),
      ...(query.reservationId === undefined
        ? {}
        : { reservationId: query.reservationId }),
      ...(query.status === undefined ? {} : { status: query.status }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.posOrder.findMany({
        where,
        select: orderSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.posOrder.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getOrder(id: number, actor: AuthenticatedUser) {
    const order = await this.prisma.posOrder.findFirst({
      where: { id, outlet: this.branchWhere(actor) },
      select: orderSelect,
    });
    if (!order) throw new NotFoundException('Commande introuvable');
    return order;
  }

  async kitchenOrders(
    query: ListKitchenOrdersQueryDto,
    actor: AuthenticatedUser,
  ) {
    this.assertBranchQuery(query.branchId, actor);
    return this.prisma.posOrder.findMany({
      where: {
        status: PosOrderStatus.SENT_TO_KITCHEN,
        outlet: {
          ...(actor.branchId === null
            ? query.branchId === undefined
              ? {}
              : { branchId: query.branchId }
            : { branchId: actor.branchId }),
        },
        ...(query.outletId === undefined ? {} : { outletId: query.outletId }),
      },
      select: orderSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async addItem(
    orderId: number,
    dto: AddPosOrderItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.findEditableOrder(orderId, actor, tx);
      const menuItem = await tx.menuItem.findFirst({
        where: {
          id: dto.menuItemId,
          isAvailable: true,
          category: { outletId: order.outletId },
        },
        select: { id: true, price: true },
      });
      if (!menuItem)
        throw new BadRequestException(
          'Article indisponible pour ce point de vente',
        );
      await tx.posOrderItem.create({
        data: {
          orderId,
          menuItemId: menuItem.id,
          quantity: dto.quantity ?? 1,
          unitPrice: menuItem.price,
          notes: dto.notes?.trim() || null,
        },
      });
      await this.recalculateOrder(tx, orderId);
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_ITEM_ADDED',
        'PosOrder',
        orderId,
        {
          menuItemId: menuItem.id,
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: orderId },
        select: orderSelect,
      });
    });
  }

  async updateItem(
    orderId: number,
    itemId: number,
    dto: UpdatePosOrderItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.findEditableOrder(orderId, actor, tx);
      const item = await tx.posOrderItem.findFirst({
        where: { id: itemId, orderId },
        select: { id: true },
      });
      if (!item) throw new NotFoundException('Ligne de commande introuvable');
      await tx.posOrderItem.update({
        where: { id: itemId },
        data: {
          ...(dto.quantity === undefined ? {} : { quantity: dto.quantity }),
          ...(dto.notes === undefined
            ? {}
            : { notes: dto.notes?.trim() || null }),
        },
      });
      await this.recalculateOrder(tx, orderId);
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_ITEM_UPDATED',
        'PosOrder',
        orderId,
        {
          itemId,
          changedFields: Object.keys(dto),
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: orderId },
        select: orderSelect,
      });
    });
  }

  async removeItem(
    orderId: number,
    itemId: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.findEditableOrder(orderId, actor, tx);
      const item = await tx.posOrderItem.findFirst({
        where: { id: itemId, orderId },
        select: { id: true },
      });
      if (!item) throw new NotFoundException('Ligne de commande introuvable');
      await tx.posOrderItem.delete({ where: { id: itemId } });
      await this.recalculateOrder(tx, orderId);
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_ITEM_REMOVED',
        'PosOrder',
        orderId,
        {
          itemId,
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: orderId },
        select: orderSelect,
      });
    });
  }

  async sendToKitchen(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.findOrder(id, actor, tx);
      if (order.status !== PosOrderStatus.OPEN) {
        throw new ConflictException(
          'Seule une commande ouverte peut être envoyée en cuisine',
        );
      }
      if (!order.items.length || order.total.lte(0)) {
        throw new BadRequestException(
          'La commande doit contenir au moins un article payant',
        );
      }
      await tx.posOrder.update({
        where: { id },
        data: { status: PosOrderStatus.SENT_TO_KITCHEN },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_SENT_TO_KITCHEN',
        'PosOrder',
        id,
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id },
        select: orderSelect,
      });
    });
  }

  async updateKitchenStatus(
    orderId: number,
    itemId: number,
    dto: UpdateKitchenStatusDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.findOrder(orderId, actor, tx);
      if (order.status !== PosOrderStatus.SENT_TO_KITCHEN) {
        throw new ConflictException('La commande n’est pas en préparation');
      }
      const item = order.items.find((row) => row.id === itemId);
      if (!item) throw new NotFoundException('Ligne de commande introuvable');
      const allowed: Record<KitchenStatus, KitchenStatus[]> = {
        [KitchenStatus.PENDING]: [KitchenStatus.PREPARING],
        [KitchenStatus.PREPARING]: [KitchenStatus.READY],
        [KitchenStatus.READY]: [KitchenStatus.DELIVERED],
        [KitchenStatus.DELIVERED]: [],
      };
      if (!allowed[item.kitchenStatus].includes(dto.status)) {
        throw new ConflictException(
          `Transition de cuisine impossible depuis ${item.kitchenStatus}`,
        );
      }
      await tx.posOrderItem.update({
        where: { id: itemId },
        data: { kitchenStatus: dto.status },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_KITCHEN_STATUS_UPDATED',
        'PosOrder',
        orderId,
        {
          itemId,
          status: dto.status,
        },
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id: orderId },
        select: orderSelect,
      });
    });
  }

  async serveOrder(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.withSerializableRetry(async (tx) => {
      const order = await this.findOrder(id, actor, tx);
      if (order.status !== PosOrderStatus.SENT_TO_KITCHEN) {
        throw new ConflictException(
          'Seule une commande envoyée en cuisine peut être servie',
        );
      }
      if (
        order.items.some(
          (item) => item.kitchenStatus !== KitchenStatus.DELIVERED,
        )
      ) {
        throw new ConflictException(
          'Tous les articles doivent être livrés avant de servir la commande',
        );
      }
      const ingredientLines = order.items.flatMap((item) =>
        item.menuItemId === null
          ? []
          : (item.menuItem?.recipe ?? []).map((ingredient) => ({
              orderItemId: item.id,
              productId: ingredient.productId,
              productName: ingredient.product.name,
              productBranchId: ingredient.product.branchId,
              productIsActive: ingredient.product.isActive,
              unitCost: ingredient.product.costPrice,
              quantity: ingredient.quantityPerUnit * item.quantity,
            })),
      );
      const requiredByProduct = new Map<number, number>();
      for (const line of ingredientLines) {
        if (
          line.productBranchId !== order.outlet.branchId ||
          !line.productIsActive
        ) {
          throw new ConflictException(
            `L’ingrédient ${line.productName} est inactif ou rattaché à une autre branche`,
          );
        }
        requiredByProduct.set(
          line.productId,
          (requiredByProduct.get(line.productId) ?? 0) + line.quantity,
        );
      }
      for (const [productId, required] of requiredByProduct) {
        const balance = await tx.stockMovement.aggregate({
          where: { productId },
          _sum: { quantity: true },
        });
        const available = balance._sum.quantity ?? 0;
        if (available < required) {
          const productName = ingredientLines.find(
            (line) => line.productId === productId,
          )?.productName;
          throw new ConflictException(
            `Stock insuffisant pour ${productName ?? `le produit ${productId}`} : ${available} disponible(s), ${required} requis`,
          );
        }
      }
      for (const line of ingredientLines) {
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            type: 'SALE',
            quantity: -line.quantity,
            unitCost: line.unitCost,
            note: `Consommation POS ${order.id}`,
            posOrderItemId: line.orderItemId,
            createdById: actor.id,
          },
        });
      }
      await tx.posOrder.update({
        where: { id },
        data: { status: PosOrderStatus.SERVED },
      });
      await this.audit(tx, actor.id, meta, 'POS_ORDER_SERVED', 'PosOrder', id, {
        ingredientMovementCount: ingredientLines.length,
      });
      return tx.posOrder.findUniqueOrThrow({
        where: { id },
        select: orderSelect,
      });
    });
  }

  async cancelOrder(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.findOrder(id, actor, tx);
      if (order.status !== PosOrderStatus.OPEN) {
        throw new ConflictException(
          'Seule une commande ouverte peut être annulée',
        );
      }
      await tx.posOrder.update({
        where: { id },
        data: { status: PosOrderStatus.CANCELLED },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'POS_ORDER_CANCELLED',
        'PosOrder',
        id,
      );
      return tx.posOrder.findUniqueOrThrow({
        where: { id },
        select: orderSelect,
      });
    });
  }

  private async findOrder(
    id: number,
    actor: AuthenticatedUser,
    tx: Prisma.TransactionClient,
  ) {
    const order = await tx.posOrder.findFirst({
      where: { id, outlet: this.branchWhere(actor) },
      select: {
        id: true,
        outletId: true,
        status: true,
        total: true,
        outlet: { select: { branchId: true } },
        items: {
          select: {
            id: true,
            menuItemId: true,
            quantity: true,
            kitchenStatus: true,
            menuItem: {
              select: {
                recipe: {
                  where: { isActive: true },
                  select: {
                    productId: true,
                    quantityPerUnit: true,
                    product: {
                      select: {
                        name: true,
                        branchId: true,
                        isActive: true,
                        costPrice: true,
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Commande introuvable');
    return order;
  }

  private async findEditableOrder(
    id: number,
    actor: AuthenticatedUser,
    tx: Prisma.TransactionClient,
  ) {
    const order = await tx.posOrder.findFirst({
      where: { id, outlet: this.branchWhere(actor) },
      select: { id: true, outletId: true, status: true },
    });
    if (!order) throw new NotFoundException('Commande introuvable');
    if (order.status !== PosOrderStatus.OPEN) {
      throw new ConflictException(
        'Seule une commande ouverte peut être modifiée',
      );
    }
    return order;
  }

  private async recalculateOrder(
    tx: Prisma.TransactionClient,
    orderId: number,
  ) {
    const lines = await tx.posOrderItem.findMany({
      where: { orderId },
      select: { quantity: true, unitPrice: true },
    });
    const total = this.totalFor(lines);
    await tx.posOrder.update({ where: { id: orderId }, data: { total } });
    return total;
  }

  private totalFor(
    items: Array<{ quantity: number; unitPrice: Prisma.Decimal }>,
  ) {
    return items
      .reduce(
        (sum, item) => sum.plus(item.unitPrice.mul(item.quantity)),
        new Prisma.Decimal(0),
      )
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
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

  private assertBranchQuery(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (
      actor.branchId !== null &&
      requested !== undefined &&
      requested !== actor.branchId
    ) {
      throw new BadRequestException(
        'La branche demandée ne correspond pas à votre compte',
      );
    }
  }

  private branchWhere(actor: AuthenticatedUser) {
    return actor.branchId === null ? {} : { branchId: actor.branchId };
  }

  private async findMenuItemForActor(
    menuItemId: number,
    actor: AuthenticatedUser,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    const menuItem = await client.menuItem.findFirst({
      where: {
        id: menuItemId,
        category: { outlet: this.branchWhere(actor) },
      },
      select: {
        id: true,
        name: true,
        price: true,
        category: {
          select: {
            id: true,
            outlet: { select: { id: true, branchId: true, name: true } },
          },
        },
      },
    });
    if (!menuItem) throw new NotFoundException('Article du menu introuvable');
    return menuItem;
  }

  private async stockBalances(productIds: number[]) {
    if (productIds.length === 0) return new Map<number, number>();
    const balances = await this.prisma.stockMovement.groupBy({
      by: ['productId'],
      where: { productId: { in: productIds } },
      _sum: { quantity: true },
    });
    return new Map(
      balances.map((balance) => [
        balance.productId,
        balance._sum.quantity ?? 0,
      ]),
    );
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
    return `POS-${date}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entity: string,
    entityId: number,
    metadata?: Prisma.InputJsonObject,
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

  private isUniqueConstraintError(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
