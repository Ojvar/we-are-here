import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class AssignGroupLeaderDto {
  @ApiProperty()
  @IsUUID()
  userId!: string;

  @ApiPropertyOptional({ enum: ['PRIMARY', 'CO_LEADER'], default: 'CO_LEADER' })
  @IsOptional()
  @IsIn(['PRIMARY', 'CO_LEADER'])
  role?: 'PRIMARY' | 'CO_LEADER';
}
