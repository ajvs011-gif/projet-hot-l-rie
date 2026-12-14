import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class UpdateUserRoleDto {
  @ApiProperty({ example: 3, description: 'Identifiant du nouveau rôle' })
  @IsInt()
  @Min(1)
  roleId!: number;
}
