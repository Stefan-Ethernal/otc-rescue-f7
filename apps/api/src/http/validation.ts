import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ApiError } from './api-error.js';

const PARTS = {
  body: { whole: 'The body', field: 'The field' },
  query: { whole: 'The query', field: 'The query parameter' },
} as const;

type Part = keyof typeof PARTS;

/** What is wrong with a value, worded to follow its name. A schema can bring its own words. */
function describeIssue(issue: z.core.$ZodRawIssue): string {
  if (issue.input === undefined) return 'is missing';
  if (issue.code === 'invalid_type') {
    return `has to be ${/^[aeiou]/.test(issue.expected) ? 'an' : 'a'} ${issue.expected}`;
  }
  if (issue.code === 'invalid_value') {
    return `has to be one of ${issue.values.map(String).join(', ')}`;
  }
  return 'is not valid';
}

/** PostgreSQL cannot store U+0000 in a text. */
function holdsNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000');
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value).some(holdsNul);
}

/** The output of the schema; refuses anything else with a sentence that names the first problem. */
function validate<T>(schema: z.ZodType<T>, input: unknown, part: Part): T {
  const { whole, field } = PARTS[part];
  const result = schema.safeParse(input, { error: describeIssue });
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join('.');
    const subject = path ? `${field} "${path}"` : whole;
    throw new ApiError('VALIDATION_ERROR', `${subject} ${issue?.message ?? 'is not valid'}.`);
  }
  if (holdsNul(result.data)) {
    throw new ApiError('VALIDATION_ERROR', `${whole} has a character that no text can have.`);
  }
  return result.data;
}

/** The pipe that `validate`s what a parameter decorator finds in the request. */
export function validating<T>(schema: z.ZodType<T>, part: Part): PipeTransform<unknown, T> {
  return { transform: (input) => validate(schema, input, part) };
}
