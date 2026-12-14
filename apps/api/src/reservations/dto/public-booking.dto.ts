import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DATE_ONLY } from './create-reservation.dto';
import { ReservationRoomDto } from './reservation-room.dto';

export class PublicBookingGuestDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName!: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;
}

export class PublicCreateBookingDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branchId!: number;

  @IsString()
  @Matches(DATE_ONLY)
  checkInDate!: string;

  @IsString()
  @Matches(DATE_ONLY)
  checkOutDate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  adults = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20)
  children = 0;

  @ValidateNested()
  @Type(() => PublicBookingGuestDto)
  guest!: PublicBookingGuestDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ReservationRoomDto)
  rooms!: ReservationRoomDto[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
