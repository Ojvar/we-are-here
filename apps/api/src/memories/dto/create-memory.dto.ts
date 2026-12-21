import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateMemoryDto {
  @ApiProperty()
  @IsUUID()
  mediaAssetId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  caption?: string;

  @ApiPropertyOptional({ enum: ['PRIVATE', 'GROUP'] })
  @IsOptional()
  @IsIn(['PRIVATE', 'GROUP'])
  visibility?: 'PRIVATE' | 'GROUP';
}
