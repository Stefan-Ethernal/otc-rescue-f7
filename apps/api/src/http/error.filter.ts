import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { ErrorBody, ErrorCode } from '@otc/contract';
import type { Request, Response } from 'express';
import { ApiError } from './api-error.js';

/** `INTERNAL_ERROR` is not in the table of `spec/api.md`, which lists what a caller can cause. */
type AnyErrorCode = ErrorCode | 'INTERNAL_ERROR';

interface Answer {
  readonly status: number;
  readonly body: Omit<ErrorBody, 'code'> & { readonly code: AnyErrorCode };
}

const NOTHING_HERE: Answer = {
  status: 404,
  body: { code: 'NOT_FOUND', message: 'There is nothing at this address.' },
};

const FOREIGN_PAGE: Answer = {
  status: 403,
  body: {
    code: 'FORBIDDEN',
    message: 'This came from a page of another site. Please open OTC Rescue itself and try again.',
  },
};

const UNEXPECTED: Answer = {
  status: 500,
  body: {
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on our side. Please try again in a moment.',
  },
};

/** Else Nest and Express refuse a request only for its address: an unknown or an unreadable one. */
function isRefusedAddress(exception: unknown): boolean {
  if (exception instanceof HttpException) return exception.getStatus() < 500;
  return (
    exception instanceof Error &&
    'statusCode' in exception &&
    typeof exception.statusCode === 'number' &&
    exception.statusCode < 500
  );
}

function answerTo(exception: unknown): Answer {
  if (exception instanceof ApiError) {
    const { status, code, message, details } = exception;
    return { status, body: { code, message, details } };
  }
  // Only `app.enableCsrfProtection()` throws it: the guards throw an `ApiError`.
  if (exception instanceof ForbiddenException) return FOREIGN_PAGE;
  return isRefusedAddress(exception) ? NOTHING_HERE : UNEXPECTED;
}

function traceOf(exception: unknown): string {
  if (!(exception instanceof Error)) return String(exception);
  const trace = exception.stack ?? exception.message;
  return exception.cause === undefined ? trace : `${trace}\nCaused by: ${traceOf(exception.cause)}`;
}

/** Gives every error the shape of the contract, and keeps what is unexpected for the log. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const request = host.switchToHttp().getRequest<Request>();
    const response = host.switchToHttp().getResponse<Response>();
    const answer = answerTo(exception);
    if (answer === UNEXPECTED) {
      this.logger.error(`${request.method} ${request.path} failed: ${traceOf(exception)}`);
    }
    if (answer === FOREIGN_PAGE) {
      this.logger.warn(`Refused ${request.method} ${request.path} from a page of another origin`);
    }
    if (response.headersSent) {
      response.destroy(); // so that the caller does not take half an answer for a whole one
      return;
    }
    response.status(answer.status).type('json').send(JSON.stringify(answer.body));
  }
}
