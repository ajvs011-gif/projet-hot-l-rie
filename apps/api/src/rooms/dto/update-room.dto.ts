import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateRoomDto } from './room.dto';

export class UpdateRoomDto extends PartialType(
  OmitType(CreateRoomDto, ['branchId'] as const),
) {}
