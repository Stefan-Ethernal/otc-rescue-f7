import { Controller, Delete, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { User } from '@otc/contract';
import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { CONFIG, type Config } from '../config.js';
import type { Clock } from '../http/clock.js';
import { CurrentUser, Public, RequestClock, ValidBody } from '../http/decorators.js';
import { characters, text } from '../http/schemas.js';
import { SESSION_COOKIE, tokenOf } from './session.guard.js';
import { SESSION_MS, SessionService } from './session.service.js';

/** The limits keep the work of hashing and the stored attempts small. */
const credentials = z.object({ email: text(254), password: characters(200) });

@Controller('api/session')
export class SessionController {
  constructor(
    private readonly sessions: SessionService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Public()
  @Post()
  @HttpCode(200)
  async signIn(
    @ValidBody(credentials) body: z.infer<typeof credentials>,
    @RequestClock() clock: Clock,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<User> {
    const { user, token } = await this.sessions.signIn(body, tokenOf(request), clock);
    response.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: SESSION_MS });
    return user;
  }

  @Get()
  read(@CurrentUser() user: User): User {
    return user;
  }

  @Delete()
  @HttpCode(204)
  async signOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = tokenOf(request);
    if (token) await this.sessions.signOut(token);
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  private cookieOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', path: '/', secure: this.config.cookieSecure };
  }
}
