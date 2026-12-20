import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateGroupMemberDto {
  @ApiProperty({ enum: ['INVITED', 'ACTIVE', 'LEFT', 'REMOVED'] })
  @IsIn(['INVITED', 'ACTIVE', 'LEFT', 'REMOVED'])
  status!: 'INVITED' | 'ACTIVE' | 'LEFT' | 'REMOVED';
}
