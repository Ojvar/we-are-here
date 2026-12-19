import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { VERIFICATION_CHANNELS, type VerificationChannel } from '@wearehere/contracts';

export class RequestVerificationDto {
  @ApiProperty({ enum: VERIFICATION_CHANNELS })
  @IsIn(VERIFICATION_CHANNELS)
  channel!: VerificationChannel;
}

export class ConfirmVerificationDto {
  @ApiProperty({ enum: VERIFICATION_CHANNELS })
  @IsIn(VERIFICATION_CHANNELS)
  channel!: VerificationChannel;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6)
  code!: string;
}
