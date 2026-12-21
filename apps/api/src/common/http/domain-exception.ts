import { ConflictException, ForbiddenException } from '@nestjs/common';

export function forbiddenWithCode(message: string, code: string): ForbiddenException {
  return new ForbiddenException({
    statusCode: 403,
    error: 'Forbidden',
    message,
    code,
  });
}

export function conflictWithCode(message: string, code: string): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message,
    code,
  });
}
