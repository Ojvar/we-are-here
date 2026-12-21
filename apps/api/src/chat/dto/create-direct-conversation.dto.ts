import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class CreateDirectConversationDto {
  @ApiProperty()
  @IsUUID()
  peerUserId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tourGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
