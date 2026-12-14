import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class VoidInvoiceDto {
  @ApiPropertyOptional({ example: 'Facture créée par erreur' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
