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
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { PaymentsService } from './payments.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments/methods')
  @RequirePermissions('payment:create')
  methods() {
    return this.payments.methods();
  }
  @Get('payments')
  @RequirePermissions('invoice:read')
  list(
    @Query() query: ListPaymentsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.payments.list(query, actor);
  }

  @Post('invoices/:invoiceId/payments')
  @RequirePermissions('payment:create')
  record(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.payments.record(invoiceId, dto, actor, requestMeta(req));
  }
}
