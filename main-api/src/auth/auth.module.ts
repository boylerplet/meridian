import { Module } from '@nestjs/common';

import { AUTH_TOKEN_VERIFIER } from './auth.constants';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { StubTokenVerifier } from './stub-token-verifier';

@Module({
  controllers: [AuthController],
  providers: [
    StubTokenVerifier,
    { provide: AUTH_TOKEN_VERIFIER, useExisting: StubTokenVerifier },
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
