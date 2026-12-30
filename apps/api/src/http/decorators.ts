import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role, User } from '@otc/contract';
import type { Request } from 'express';
import type { z } from 'zod';
import type { Clock } from './clock.js';
import { validating } from './validation.js';

/** A request with what the guards and the interceptor in front of a handler found out. */
export interface ApiRequest extends Request {
  clock?: Clock;
  asOf?: Date;
  user?: User;
  /** The body: parsed JSON, the bytes of a CSV file, or `undefined` when there is none. */
  content?: unknown;
}

export type BodyKind = 'json' | 'csv';

export const IS_PUBLIC = Symbol('is public');
export const ROLES = Symbol('roles');
export const BODY_KIND = Symbol('body kind');

/** The route needs no session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles may use the route. Without it, everybody who is signed in may. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

function requestOf(context: ExecutionContext): ApiRequest {
  return context.switchToHttp().getRequest<ApiRequest>();
}

function found<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`The request has no ${what}`);
  return value;
}

/** The person who is signed in, as a `User`. */
export const CurrentUser = createParamDecorator((_: void, context) =>
  found(requestOf(context).user, 'user'),
);

/** The time of the request, as a `Date`. */
export const AsOf = createParamDecorator((_: void, context) =>
  found(requestOf(context).asOf, 'time'),
);

/** The `Clock` of the request, for signing in only: everything else goes by `@AsOf()`. */
export const RequestClock = createParamDecorator((_: void, context) =>
  found(requestOf(context).clock, 'clock'),
);

const Content = createParamDecorator((_: void, context) => requestOf(context).content);

const Parameters = createParamDecorator((_: void, context) => requestOf(context).query);

/** Tells `BodyInterceptor` which body the route of the parameter takes. */
function withBody(kind: BodyKind, parameter: ParameterDecorator): ParameterDecorator {
  return (controller, method, index) => {
    parameter(controller, method, index);
    const handler: unknown = method === undefined ? undefined : Reflect.get(controller, method);
    if (typeof handler === 'function') SetMetadata(BODY_KIND, kind)(handler);
  };
}

/** The JSON body, as the output of the schema. */
export const ValidBody = (schema: z.ZodType) =>
  withBody('json', Content(validating(schema, 'body')));

/** The bytes of the `text/csv` body, as a `Buffer`; an absent body is an empty one. */
export const CsvBody = () => withBody('csv', Content());

/** The query, as the output of the schema. Its fields are made with `queryValue`. */
export const ValidQuery = (schema: z.ZodType) => Parameters(validating(schema, 'query'));
