import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateModerationActionDto {
  @ApiProperty({
    enum: [
      'MEMORY',
      'COMMENT',
      'REVIEW',
      'COMPLAINT',
      'MEDIA',
      'TOUR',
      'TOUR_GROUP',
      'USER',
      'ORGANIZATION',
    ],
  })
  @IsIn([
    'MEMORY',
    'COMMENT',
    'REVIEW',
    'COMPLAINT',
    'MEDIA',
    'TOUR',
    'TOUR_GROUP',
    'USER',
    'ORGANIZATION',
  ])
  targetType!:
    | 'MEMORY'
    | 'COMMENT'
    | 'REVIEW'
    | 'COMPLAINT'
    | 'MEDIA'
    | 'TOUR'
    | 'TOUR_GROUP'
    | 'USER'
    | 'ORGANIZATION';

  @ApiProperty()
  @IsUUID()
  targetId!: string;

  @ApiProperty({
    enum: ['APPROVE', 'REJECT', 'HIDE', 'REMOVE', 'WARN', 'RESOLVE_COMPLAINT', 'DISMISS_COMPLAINT'],
  })
  @IsIn(['APPROVE', 'REJECT', 'HIDE', 'REMOVE', 'WARN', 'RESOLVE_COMPLAINT', 'DISMISS_COMPLAINT'])
  action!:
    'APPROVE' | 'REJECT' | 'HIDE' | 'REMOVE' | 'WARN' | 'RESOLVE_COMPLAINT' | 'DISMISS_COMPLAINT';

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}
