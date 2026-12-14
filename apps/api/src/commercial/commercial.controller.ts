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
import { CommercialService } from './commercial.service';
import {
  CreatePartnerDto,
  CreateQuoteDto,
  ListCommercialQueryDto,
  PayCommissionDto,
  UpdatePartnerDto,
  UpdateQuoteStatusDto,
} from './dto/commercial.dto';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('commercial')
@ApiBearerAuth()
@Controller('commercial')
export class CommercialController {
  constructor(private readonly commercial: CommercialService) {}
  @Get('partners')
  @RequirePermissions('commercial:read')
  listPartners(
    @Query() query: ListCommercialQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.commercial.listPartners(query, actor);
  }

  @Post('partners')
  @RequirePermissions('commercial:manage')
  createPartner(
    @Body() dto: CreatePartnerDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.createPartner(dto, actor, requestMeta(req));
  }

  @Patch('partners/:id')
  @RequirePermissions('commercial:manage')
  updatePartner(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePartnerDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.updatePartner(id, dto, actor, requestMeta(req));
  }
  @Get('partners/:id/reservations')
  @RequirePermissions('commercial:read')
  partnerReservations(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListCommercialQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.commercial.partnerReservations(id, query, actor);
  }
  @Get('my-reservations')
  @RequirePermissions('commercial:portal')
  myReservations(
    @Query() query: ListCommercialQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.commercial.myReservations(query, actor);
  }
  @Get('quotes')
  @RequirePermissions('commercial:read')
  listQuotes(
    @Query() query: ListCommercialQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.commercial.listQuotes(query, actor);
  }

  @Post('quotes')
  @RequirePermissions('commercial:manage')
  createQuote(
    @Body() dto: CreateQuoteDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.createQuote(dto, actor, requestMeta(req));
  }

  @Patch('quotes/:id/status')
  @RequirePermissions('commercial:manage')
  updateQuoteStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateQuoteStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.updateQuoteStatus(
      id,
      dto.status,
      actor,
      requestMeta(req),
    );
  }
  @Get('commissions')
  @RequirePermissions('commercial:read')
  listCommissions(
    @Query() query: ListCommercialQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.commercial.listCommissions(query, actor);
  }

  @Post('commissions/:id/approve')
  @RequirePermissions('commercial:manage')
  approveCommission(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.approveCommission(id, actor, requestMeta(req));
  }

  @Post('commissions/:id/pay')
  @RequirePermissions('commercial:manage')
  payCommission(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PayCommissionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.commercial.payCommission(id, dto, actor, requestMeta(req));
  }
}
