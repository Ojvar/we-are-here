import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class StartCallDto {
  @ApiProperty({ enum: ['VOICE', 'VIDEO', 'PTT'] })
  @IsIn(['VOICE', 'VIDEO', 'PTT'])
  kind!: 'VOICE' | 'VIDEO' | 'PTT';
}
