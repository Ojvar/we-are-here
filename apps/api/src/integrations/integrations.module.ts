import { Module } from '@nestjs/common';

/**
 * Adapter tokens and interfaces live here so Phase 2+ modules can bind
 * Iran and international providers without leaking SDK types into domain code.
 * No concrete provider is registered in Phase 1.
 */
@Module({})
export class IntegrationsModule {}
