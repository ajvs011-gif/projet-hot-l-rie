import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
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
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  ListPurchaseOrdersQueryDto,
  ReceivePurchaseOrderDto,
} from './dto/purchasing.dto';
import { PurchasingService } from './purchasing.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('purchasing')
@ApiBearerAuth()
@Controller('purchasing')
export class PurchasingController {
  constructor(
    private readonly purchasing: PurchasingService,
    private readonly documents: DocumentsService,
  ) {}
  @Get('suppliers')
  @RequirePermissions('stock:read')
  listSuppliers(
    @Query() query: ListPurchaseOrdersQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasing.listSuppliers(actor, query.branchId);
  }

  @Post('suppliers')
  @RequirePermissions('stock:manage')
  createSupplier(
    @Body() dto: CreateSupplierDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.purchasing.createSupplier(dto, actor, requestMeta(req));
  }
  @Get('orders')
  @RequirePermissions('stock:read')
  listOrders(
    @Query() query: ListPurchaseOrdersQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasing.listOrders(query, actor);
  }

  @Post('orders')
  @RequirePermissions('stock:manage')
  createOrder(
    @Body() dto: CreatePurchaseOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.purchasing.createOrder(dto, actor, requestMeta(req));
  }

  @Get('orders/:id')
  @RequirePermissions('stock:read')
  getOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasing.getOrder(id, actor);
  }

  @Get('orders/:id/pdf')
  @RequirePermissions('stock:manage')
  async orderPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const file = await this.documents.purchaseOrderPdf(id, actor);
    return new StreamableFile(file.buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.filename}"`,
      length: file.buffer.length,
    });
  }

  @Post('orders/:id/issue')
  @RequirePermissions('stock:manage')
  issueOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.purchasing.issueOrder(id, actor, requestMeta(req));
  }

  @Post('orders/:id/receive')
  @RequirePermissions('stock:manage')
  receiveItems(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceivePurchaseOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.purchasing.receiveItems(id, dto, actor, requestMeta(req));
  }

  @Post('orders/:id/cancel')
  @RequirePermissions('stock:manage')
  cancelOrder(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.purchasing.cancelOrder(id, actor, requestMeta(req));
  }
}
