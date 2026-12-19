import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { GLOBAL_ROLES, type GlobalRole } from '@wearehere/contracts';

export class AssignRoleDto {
  @ApiProperty({ enum: GLOBAL_ROLES })
  @IsIn(GLOBAL_ROLES)
  role!: GlobalRole;
}
