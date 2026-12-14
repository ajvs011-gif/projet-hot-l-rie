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
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { ListInvoicesQueryDto } from './dto/list-invoices-query.dto';
import { VoidInvoiceDto } from './dto/void-invoice.dto';
import { InvoicesService } from './invoices.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly documents: DocumentsService,
  ) {}
  @Get()
  @RequirePermissions('invoice:read')
  list(
    @Query() query: ListInvoicesQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.invoices.list(query, actor);
  }

  @Get(':id')
  @RequirePermissions('invoice:read')
  get(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.invoices.get(id, actor);
  }

  @Get(':id/pdf')
  @RequirePermissions('invoice:read')
  async pdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const file = await this.documents.invoicePdf(id, actor);
    return new StreamableFile(file.buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.filename}"`,
      length: file.buffer.length,
    });
  }

  @Post()
  @RequirePermissions('invoice:create')
  create(
    @Body() dto: CreateInvoiceDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.invoices.createFromReservation(dto, actor, requestMeta(req));
  }

  @Post('from-pos-order/:orderId')
  @RequirePermissions('invoice:create')
  createFromPosOrder(
    @Param('orderId', ParseIntPipe) orderId: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.invoices.createFromPosOrder(orderId, actor, requestMeta(req));
  }

  @Post(':id/issue')
  @RequirePermissions('invoice:create')
  issue(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.invoices.issue(id, actor, requestMeta(req));
  }

  @Post(':id/void')
  @RequirePermissions('invoice:void')
  void(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: VoidInvoiceDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.invoices.void(id, dto.reason, actor, requestMeta(req));
  }
}
