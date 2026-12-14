import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class AssignHousekeepingTaskDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assignedToId!: number;
}
