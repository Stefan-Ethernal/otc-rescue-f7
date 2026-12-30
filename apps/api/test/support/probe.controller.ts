import { Controller, Get, Post } from '@nestjs/common';
import type { User } from '@otc/contract';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../../src/http/api-error.js';
import {
  AsOf,
  CsvBody,
  CurrentUser,
  Public,
  Roles,
  ValidBody,
  ValidQuery,
} from '../../src/http/decorators.js';
import { queryValue, text } from '../../src/http/schemas.js';

const noteBody = z.object({ note: text(20), tags: z.array(z.string()).optional() });
const noteQuery = z.object({ side: queryValue(z.enum(['BUY', 'SELL'])) });
const reasonBody = z.object({ reason: text(500).optional() }).optional();

export const SECRET_SQL = 'SELECT "passwordHash" FROM "user"';

/** Routes of every kind, for tests of what stands in front of a route. */
@Controller('api/probe')
export class ProbeController {
  @Public()
  @Get('time')
  time(@AsOf() asOf: Date) {
    return { asOf: asOf.toISOString() };
  }

  /** Echoes what reaches a handler. The note `unknown` stands for an id that does not exist. */
  @Roles('TRADER')
  @Post('notes')
  note(
    @ValidBody(noteBody) body: z.infer<typeof noteBody>,
    @ValidQuery(noteQuery) query: z.infer<typeof noteQuery>,
    @CurrentUser() user: User,
  ) {
    if (body.note === 'unknown') throw new ApiError('NOT_FOUND', 'There is no such note.');
    return { body, query, user };
  }

  @Post('optional')
  optional(@ValidBody(reasonBody) body: z.infer<typeof reasonBody>) {
    return { received: body ?? 'nothing' };
  }

  @Roles('ADMIN')
  @Post('csv')
  csv(@CsvBody() bytes: Buffer) {
    return { length: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }

  @Get('failure')
  fail() {
    throw new Error(`Failed: ${SECRET_SQL}`, { cause: new Error('the disk is full') });
  }
}
