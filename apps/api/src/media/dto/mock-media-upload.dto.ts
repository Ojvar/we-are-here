import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class MockMediaUploadDto {
  @ApiProperty({ description: 'Base64-encoded object bytes for the sandbox adapter' })
  @IsString()
  @MinLength(1)
  contentBase64!: string;
}
