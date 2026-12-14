import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class RoomAvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(DATE_ONLY)
  checkInDate!: string;

  @ApiProperty({ example: '2026-12-23' })
  @IsString()
  @Matches(DATE_ONLY)
  checkOutDate!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId?: number;

  @ApiPropertyOptional({ example: 6 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pavilionId?: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'Peut être négatif pour un sous-sol',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  floor?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  roomTypeId?: number;
}
