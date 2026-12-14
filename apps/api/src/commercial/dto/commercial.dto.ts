import {
  CommercialCommissionStatus,
  CommercialPartnerType,
  CommercialQuoteStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePartnerDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) branchId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) salesUserId?: number;
  @IsEnum(CommercialPartnerType) type!: CommercialPartnerType;
  @IsString() @MaxLength(150) name!: string;
  @IsOptional() @IsString() @MaxLength(150) legalName?: string;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @IsOptional() @IsEmail() @MaxLength(120) email?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(255) address?: string;
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  commissionRate?: number;
}

export class UpdatePartnerDto {
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : value))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  salesUserId?: number | null;
  @IsOptional() @IsEnum(CommercialPartnerType) type?: CommercialPartnerType;
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(150) legalName?: string | null;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string | null;
  @IsOptional() @IsEmail() @MaxLength(120) email?: string | null;
  @IsOptional() @IsString() @MaxLength(30) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(255) address?: string | null;
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  commissionRate?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreateQuoteDto {
  @Type(() => Number) @IsInt() @Min(1) partnerId!: number;
  @IsString() @MaxLength(160) guestName!: string;
  @IsOptional() @IsEmail() @MaxLength(120) guestEmail?: string;
  @IsOptional() @IsString() @MaxLength(30) guestPhone?: string;
  @IsDateString() checkInDate!: string;
  @IsDateString() checkOutDate!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) adults?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20) children?: number;
  @IsString() @MaxLength(80) roomTypeName!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) roomCount!: number;
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  subtotal!: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;
  @IsOptional() @IsDateString() validUntil?: string;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string;
}

export class ListCommercialQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) branchId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) partnerId?: number;
  @IsOptional()
  @IsEnum(CommercialQuoteStatus)
  quoteStatus?: CommercialQuoteStatus;
  @IsOptional()
  @IsEnum(CommercialCommissionStatus)
  commissionStatus?: CommercialCommissionStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 50;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset = 0;
}

export class PayCommissionDto {
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
}

export class UpdateQuoteStatusDto {
  @IsEnum(CommercialQuoteStatus) status!: CommercialQuoteStatus;
}
