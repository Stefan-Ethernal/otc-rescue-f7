import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { ApiError } from './api-error.js';
import { type ApiRequest, BODY_KIND, type BodyKind } from './decorators.js';

interface BodyRules {
  readonly type: string;
  readonly maxBytes: number;
  /** `maxBytes` for a person. */
  readonly max: string;
  readonly parse: (bytes: Buffer) => unknown;
}

const RULES: Readonly<Record<BodyKind, BodyRules>> = {
  json: { type: 'application/json', maxBytes: 100 * 1024, max: '100 kB', parse: parseJson },
  csv: { type: 'text/csv', maxBytes: 5 * 1024 * 1024, max: '5 MB', parse: (bytes) => bytes },
};

function invalid(message: string): ApiError {
  return new ApiError('VALIDATION_ERROR', message);
}

function parseJson(bytes: Buffer): unknown {
  if (bytes.length === 0) return undefined;
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw invalid('The body is not valid JSON in UTF-8.');
  }
}

/** Reads on after the limit without keeping anything, so that the caller gets to the answer. */
function readBytes(request: Request, { maxBytes, max }: BodyRules): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
  const chunks: Buffer[] = [];
  let length = 0;
  request.on('data', (chunk: Buffer) => {
    length += chunk.length;
    if (length <= maxBytes) {
      chunks.push(chunk);
    } else {
      chunks.length = 0;
      reject(invalid(`The body is larger than ${max}.`));
    }
  });
  request.on('end', () => resolve(Buffer.concat(chunks)));
  request.on('error', () => reject(invalid('The body did not arrive completely.')));
  return promise;
}

/**
 * Reads and parses the body of a route with `@ValidBody` or `@CsvBody`. It is an interceptor and
 * not a body parser because the guards have to refuse first (decision D4).
 */
@Injectable()
export class BodyInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const kind = this.reflector.get<BodyKind | undefined>(BODY_KIND, context.getHandler());
    if (kind) {
      const request = context.switchToHttp().getRequest<ApiRequest>();
      const rules = RULES[kind];
      const bytes = await readBytes(request, rules);
      if (bytes.length > 0 && !request.is(rules.type)) {
        throw invalid(`The body has to be sent as ${rules.type}.`);
      }
      request.content = rules.parse(bytes);
    }
    return next.handle();
  }
}
