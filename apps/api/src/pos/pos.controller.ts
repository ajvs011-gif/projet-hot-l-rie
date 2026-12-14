import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { DocumentsService } from '../documents/documents.service';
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
import { PosService } from './pos.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('pos')
@ApiBearerAuth()
@Controller('pos')
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly documents: DocumentsService,
  ) {}

  @Get('outlets')
  @RequirePermissions('pos:use')
  listOutlets(@CurrentUser() actor: AuthenticatedUser) {
    return this.pos.listOutlets(actor);
  }

  @Post('outlets')
  @RequirePermissions('pos:manage')
  createOutlet(
    @Body() dto: CreatePosOutletDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.createOutlet(dto, actor, requestMeta(req));
  }

  @Get('outlets/:id/menu')
  @RequirePermissions('pos:use')
  getMenu(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.pos.getMenu(id, actor);
  }

  @Post('outlets/:id/categories')
  @RequirePermissions('pos:manage')
  createCategory(
    @Param('id', ParseIntPipe) outletId: number,
    @Body() dto: CreateMenuCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.createCategory(outletId, dto, actor, requestMeta(req));
  }

  @Post('categories/:id/items')
  @RequirePermissions('pos:manage')
  createMenuItem(
    @Param('id', ParseIntPipe) categoryId: number,
    @Body() dto: CreateMenuItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.createMenuItem(categoryId, dto, actor, requestMeta(req));
  }

  @Patch('items/:id')
  @RequirePermissions('pos:manage')
  updateMenuItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMenuItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.updateMenuItem(id, dto, actor, requestMeta(req));
  }

  @Get('items/:id/recipe')
  @RequirePermissions('pos:use')
  getRecipe(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.pos.getRecipe(id, actor);
  }

  @Post('items/:id/recipe')
  @RequirePermissions('pos:manage')
  addRecipeIngredient(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateRecipeIngredientDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.addRecipeIngredient(id, dto, actor, requestMeta(req));
  }

  @Patch('items/:id/recipe/:ingredientId')
  @RequirePermissions('pos:manage')
  updateRecipeIngredient(
    @Param('id', ParseIntPipe) id: number,
    @Param('ingredientId', ParseIntPipe) ingredientId: number,
    @Body() dto: UpdateRecipeIngredientDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.updateRecipeIngredient(
      id,
      ingredientId,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Post('orders')
  @RequirePermissions('pos:use')
  createOrder(
    @Body() dto: CreatePosOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.createOrder(dto, actor, requestMeta(req));
  }
  @Get('orders')
  @RequirePermissions('pos:use')
  listOrders(
    @Query() query: ListPosOrdersQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.pos.listOrders(query, actor);
  }
  @Get('kitchen/orders')
  @RequirePermissions('pos:use')
  kitchenOrders(
    @Query() query: ListKitchenOrdersQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.pos.kitchenOrders(query, actor);
  }

  @Get('orders/:id')
  @RequirePermissions('pos:use')
  getOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.pos.getOrder(id, actor);
  }

  @Get('orders/:id/receipt.pdf')
  @RequirePermissions('pos:use')
  async receiptPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const file = await this.documents.receiptPdf(id, actor);
    return new StreamableFile(file.buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.filename}"`,
      length: file.buffer.length,
    });
  }

  @Post('orders/:id/items')
  @RequirePermissions('pos:use')
  addItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddPosOrderItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.addItem(id, dto, actor, requestMeta(req));
  }

  @Patch('orders/:id/items/:itemId')
  @RequirePermissions('pos:use')
  updateItem(
    @Param('id', ParseIntPipe) orderId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdatePosOrderItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.updateItem(orderId, itemId, dto, actor, requestMeta(req));
  }

  @Delete('orders/:id/items/:itemId')
  @RequirePermissions('pos:use')
  removeItem(
    @Param('id', ParseIntPipe) orderId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.removeItem(orderId, itemId, actor, requestMeta(req));
  }

  @Post('orders/:id/send')
  @RequirePermissions('pos:use')
  sendToKitchen(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.sendToKitchen(id, actor, requestMeta(req));
  }

  @Patch('orders/:id/items/:itemId/kitchen-status')
  @RequirePermissions('pos:use')
  updateKitchenStatus(
    @Param('id', ParseIntPipe) orderId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateKitchenStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.updateKitchenStatus(
      orderId,
      itemId,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Post('orders/:id/serve')
  @RequirePermissions('pos:use')
  serveOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.serveOrder(id, actor, requestMeta(req));
  }

  @Post('orders/:id/cancel')
  @RequirePermissions('pos:use')
  cancelOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.pos.cancelOrder(id, actor, requestMeta(req));
  }
}
