import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ReservationSource } from '@prisma/client';
import { ReservationRoomDto } from './reservation-room.dto';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateReservationDto {
  @ApiProperty({ example: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  guestId!: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId?: number;

  @ApiProperty({ example: '2026-12-18' })
  @IsString()
  @Matches(DATE_ONLY, { message: 'La date doit être au format AAAA-MM-JJ' })
  checkInDate!: string;

  @ApiProperty({ example: '2026-12-21' })
  @IsString()
  @Matches(DATE_ONLY, { message: 'La date doit être au format AAAA-MM-JJ' })
  checkOutDate!: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  adults!: number;

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20)
  children!: number;

  @ApiPropertyOptional({
    description:
      'Partenaire commercial ou agence à l’origine de la réservation',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  commercialPartnerId?: number;

  @ApiPropertyOptional({
    enum: ReservationSource,
    default: ReservationSource.WALK_IN,
  })
  @IsOptional()
  @IsEnum(ReservationSource)
  source!: ReservationSource;

  @ApiProperty({ type: [ReservationRoomDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ReservationRoomDto)
  rooms!: ReservationRoomDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export { DATE_ONLY };
