import { PaymentMethod, PaymentProvider } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateBoutiqueOutletDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId?: number;

  @IsString()
  @MaxLength(80)
  name!: string;
}

export class BoutiqueSaleLineDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity?: number;
}

export class CreateBoutiqueSaleDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  outletId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  tableLabel?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  reservationId?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BoutiqueSaleLineDto)
  items!: BoutiqueSaleLineDto[];
}

export class ListBoutiqueSalesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId?: number;
}

export class BoutiqueReturnLineDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderItemId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity!: number;
}

export class CreateBoutiqueReturnDto {
  @IsString()
  @MaxLength(255)
  reason!: string;

  @IsEnum(PaymentMethod)
  refundMethod!: PaymentMethod;

  @IsOptional()
  @IsEnum(PaymentProvider)
  refundProvider?: PaymentProvider;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  refundReference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BoutiqueReturnLineDto)
  items!: BoutiqueReturnLineDto[];
}
