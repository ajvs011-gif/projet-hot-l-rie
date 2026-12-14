import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateRoomTypeDto } from './room-type.dto';

export class UpdateRoomTypeDto extends PartialType(
  OmitType(CreateRoomTypeDto, ['branchId'] as const),
) {}
