import { z } from 'zod';

/** 1 to `max` characters, counted in code points. */
export function characters(max: number) {
  return z.string().refine((value) => {
    const { length } = Array.from(value);
    return length >= 1 && length <= max;
  }, `has to have 1 to ${max} characters`);
}

/** What a person types: 1 to `max` characters without U+0000, and not only spaces. */
export function text(max: number) {
  return characters(max)
    .refine((value) => value.trim() !== '', 'has to have more than spaces')
    .refine((value) => !value.includes('\u0000'), 'has a character that no text can have');
}

/**
 * One parameter of a query. Missing or empty it is `undefined`, given more than once it is refused,
 * and else the schema decides.
 */
export function queryValue<S extends z.ZodType<unknown, string>>(schema: S) {
  return z
    .string({
      error: ({ input }) => (Array.isArray(input) ? 'is given more than once' : undefined),
    })
    .optional()
    .transform((value) => value || undefined)
    .pipe(schema.optional());
}
