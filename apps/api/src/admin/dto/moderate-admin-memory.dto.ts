import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class ModerateAdminMemoryDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'HIDE'] })
  @IsIn(['APPROVE', 'REJECT', 'HIDE'])
  action!: 'APPROVE' | 'REJECT' | 'HIDE';

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
