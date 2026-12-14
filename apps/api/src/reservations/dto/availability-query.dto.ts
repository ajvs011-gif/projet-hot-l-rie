import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';
import { DATE_ONLY } from './create-reservation.dto';

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-18' })
  @IsString()
  @Matches(DATE_ONLY)
  checkInDate!: string;

  @ApiProperty({ example: '2026-12-21' })
  @IsString()
  @Matches(DATE_ONLY)
  checkOutDate!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId?: number;
}
