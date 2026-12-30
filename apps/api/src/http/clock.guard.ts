import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { ApiError } from './api-error.js';
import { type Clock, parseAsOf } from './clock.js';
import type { ApiRequest } from './decorators.js';

/** Sets the time of the request: the one of `X-As-Of` with the test clock on, else the real one. */
@Injectable()
export class ClockGuard implements CanActivate, OnModuleInit {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  onModuleInit(): void {
    if (!this.config.testClock) return;
    new Logger(ClockGuard.name).warn(
      'TEST_CLOCK=1: anybody can set the time of a request with X-As-Of. This is for tests only.',
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<ApiRequest>();
    request.clock = this.clockOf(request);
    request.asOf = request.clock();
    return true;
  }

  private clockOf(request: ApiRequest): Clock {
    const header = this.config.testClock ? request.get('X-As-Of') : undefined;
    if (header === undefined) return () => new Date();
    const asOf = parseAsOf(header);
    if (!asOf) {
      throw new ApiError(
        'VALIDATION_ERROR',
        'The header X-As-Of has to be a time with an offset, like 2027-03-10T09:00:00Z.',
      );
    }
    return () => asOf;
  }
}
