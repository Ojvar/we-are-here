import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewPayoutDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'PAID'] })
  @IsIn(['APPROVED', 'REJECTED', 'PAID'])
  status!: 'APPROVED' | 'REJECTED' | 'PAID';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  rejectionReason?: string;
}
