import { type CanActivate, type ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@otc/contract';
import { ApiError } from '../http/api-error.js';
import { type ApiRequest, ROLES } from '../http/decorators.js';

/** Refuses people whose role is not among the `@Roles()` of the route. */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const route = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, route);
    const { user, method, path } = context.switchToHttp().getRequest<ApiRequest>();
    if (!roles || (user && roles.includes(user.role))) return true;

    this.logger.warn(`${user?.id ?? 'Nobody'} may not ${method} ${path}`);
    throw new ApiError('FORBIDDEN', 'Your role does not allow this.');
  }
}
