import { ChatChannelType } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateChatChannelDto {
  @ApiPropertyOptional({
    enum: ChatChannelType,
    default: ChatChannelType.DIRECT,
  })
  @IsOptional()
  @IsEnum(ChatChannelType)
  type?: ChatChannelType;

  @ApiPropertyOptional({ maxLength: 80, example: 'Équipe de nuit' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiProperty({ type: [Number], example: [2, 5] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(49)
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  participantIds!: number[];
}

export class ListChatQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}

export class SendChatMessageDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 4000,
    example: 'La chambre 12 est prête.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;
}
