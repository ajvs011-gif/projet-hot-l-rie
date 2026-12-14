import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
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
  CreateBoutiqueOutletDto,
  CreateBoutiqueReturnDto,
  CreateBoutiqueSaleDto,
  ListBoutiqueSalesQueryDto,
} from './dto/boutique.dto';
import { BoutiqueService } from './boutique.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('boutique')
@ApiBearerAuth()
@Controller('boutique')
export class BoutiqueController {
  constructor(private readonly boutique: BoutiqueService) {}

  @Get('outlets')
  @RequirePermissions('boutique:sell')
  listOutlets(@CurrentUser() actor: AuthenticatedUser) {
    return this.boutique.listOutlets(actor);
  }

  @Post('outlets')
  @RequirePermissions('boutique:manage')
  createOutlet(
    @Body() dto: CreateBoutiqueOutletDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.boutique.createOutlet(dto, actor, requestMeta(req));
  }
  @Get('sales')
  @RequirePermissions('boutique:sell')
  listSales(
    @Query() query: ListBoutiqueSalesQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.boutique.listSales(actor, query.branchId);
  }

  @Post('sales')
  @RequirePermissions('boutique:sell')
  createSale(
    @Body() dto: CreateBoutiqueSaleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.boutique.createSale(dto, actor, requestMeta(req));
  }

  @Get('sales/:id')
  @RequirePermissions('boutique:sell')
  getSale(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.boutique.getSale(id, actor);
  }

  @Get('sales/:id/returns')
  @RequirePermissions('boutique:sell')
  async listSaleReturns(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const sale = await this.boutique.getSale(id, actor);
    return sale.boutiqueReturns;
  }

  @Post('sales/:id/returns')
  @RequirePermissions('boutique:sell')
  createReturn(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateBoutiqueReturnDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.boutique.createReturn(id, dto, actor, requestMeta(req));
  }
}
