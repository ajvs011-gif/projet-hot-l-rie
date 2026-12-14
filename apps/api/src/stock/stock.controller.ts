import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import {
  CreateProductCategoryDto,
  CreateProductDto,
  CreateStockMovementDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/stock.dto';
import { StockService } from './stock.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('categories')
  @RequirePermissions('stock:read')
  listCategories() {
    return this.stock.listCategories();
  }

  @Post('categories')
  @RequirePermissions('boutique:manage')
  createCategory(
    @Body() dto: CreateProductCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.stock.createCategory(dto, actor, requestMeta(req));
  }
  @Get('products')
  @RequirePermissions('stock:read')
  listProducts(
    @Query() query: ListProductsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.stock.listProducts(query, actor);
  }

  @Post('products')
  @RequirePermissions('boutique:manage')
  createProduct(
    @Body() dto: CreateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.stock.createProduct(dto, actor, requestMeta(req));
  }

  @Get('products/:id')
  @RequirePermissions('stock:read')
  getProduct(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.stock.getProduct(id, actor);
  }

  @Patch('products/:id')
  @RequirePermissions('boutique:manage')
  updateProduct(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.stock.updateProduct(id, dto, actor, requestMeta(req));
  }

  @Get('products/:id/movements')
  @RequirePermissions('stock:read')
  getProductMovements(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.stock.getMovements(id, actor);
  }

  @Post('products/:id/movements')
  @RequirePermissions('stock:manage')
  createMovement(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateStockMovementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.stock.createMovement(id, dto, actor, requestMeta(req));
  }
}
