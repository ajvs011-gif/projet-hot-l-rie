import { Module } from '@nestjs/common';
import { InvoicesController } from './invoices.controller';
import { PaymentsController } from './payments.controller';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [DocumentsModule],
  controllers: [InvoicesController, PaymentsController],
  providers: [InvoicesService, PaymentsService],
})
export class BillingModule {}
