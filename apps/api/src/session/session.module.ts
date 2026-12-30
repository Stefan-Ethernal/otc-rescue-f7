import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { verifyPassword } from '../db/passwords.js';
import { ClockGuard } from '../http/clock.guard.js';
import { HttpModule } from '../http/http.module.js';
import { RolesGuard } from './roles.guard.js';
import { SessionController } from './session.controller.js';
import { SessionGuard } from './session.guard.js';
import { SessionService, VERIFY_PASSWORD } from './session.service.js';

@Module({
  imports: [HttpModule],
  controllers: [SessionController],
  providers: [
    SessionService,
    { provide: VERIFY_PASSWORD, useValue: verifyPassword },
    // They run in this order: a session is judged at the time of the request, a role by the session.
    { provide: APP_GUARD, useClass: ClockGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class SessionModule {}
