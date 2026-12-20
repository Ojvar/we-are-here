import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ORGANIZATION_MEMBER_ROLES, type OrganizationMemberRole } from '@wearehere/contracts';

export class UpdateMemberDto {
  @ApiProperty({ enum: ORGANIZATION_MEMBER_ROLES })
  @IsIn(ORGANIZATION_MEMBER_ROLES)
  role!: OrganizationMemberRole;
}
