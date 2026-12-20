import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsUUID, Matches, ValidateIf } from 'class-validator';
import { ORGANIZATION_MEMBER_ROLES, type OrganizationMemberRole } from '@wearehere/contracts';

export class InviteMemberDto {
  @ApiPropertyOptional()
  @ValidateIf((dto: InviteMemberDto) => dto.userId !== undefined)
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional()
  @ValidateIf((dto: InviteMemberDto) => dto.email !== undefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @ValidateIf((dto: InviteMemberDto) => dto.phoneE164 !== undefined)
  @Matches(/^\+[1-9]\d{7,14}$/)
  phoneE164?: string;

  @ApiProperty({ enum: ORGANIZATION_MEMBER_ROLES })
  @IsIn(ORGANIZATION_MEMBER_ROLES)
  role!: OrganizationMemberRole;
}
