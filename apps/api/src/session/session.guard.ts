import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiError } from '../http/api-error.js';
import { type ApiRequest, IS_PUBLIC } from '../http/decorators.js';
import { SessionService } from './session.service.js';

export const SESSION_COOKIE = 'otc_session';

const TOKEN = new RegExp(`(?:^|;)\\s*${SESSION_COOKIE}=([\\w-]{43})\\s*(?:;|$)`);

/** The token in the cookie. Anything that cannot be one counts as no session. */
export function tokenOf(request: Request): string | null {
  return TOKEN.exec(request.headers.cookie ?? '')?.[1] ?? null;
}

/** Lets only people with a valid session pass, except on a route with `@Public()`. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, route)) return true;

    const request = context.switchToHttp().getRequest<ApiRequest>();
    const token = tokenOf(request);
    const user = token && request.asOf ? await this.sessions.userOf(token, request.asOf) : null;
    if (!user) throw new ApiError('NOT_SIGNED_IN', 'You are not signed in. Please sign in.');
    request.user = user;
    return true;
  }
}
