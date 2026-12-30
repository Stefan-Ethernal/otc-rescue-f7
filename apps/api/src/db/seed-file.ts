import { join } from 'node:path';
import { z } from 'zod';

/** Seen from `src/db` as well as from `dist/db`. */
export const SEED_FILE = join(import.meta.dirname, '../../../../spec/seed.json');

const text = z.string().min(1);
const hundredths = z.string().regex(/^\d+\.\d{2}$/, 'has to be a number with two decimals');

const seedFile = z.strictObject({
  teams: z.array(z.strictObject({ id: text, name: text })),
  users: z.array(
    z.strictObject({
      id: text,
      name: text,
      email: z.email().lowercase(),
      role: z.enum(['TRADER', 'APPROVER', 'ADMIN']),
      teamId: text.nullable(),
      password: text,
    }),
  ),
  desks: z.array(
    z.strictObject({
      id: text,
      name: text,
      min: hundredths,
      max: hundredths,
      currencies: z.array(text),
      perimeter: z.array(text),
      feeTiers: z.array(z.strictObject({ upTo: hundredths, feePct: hundredths })),
      hasAgreement: z.boolean(),
      timezone: text,
      cutoff: z.iso.time({ precision: -1 }),
      openLimit: hundredths,
    }),
  ),
  clients: z.array(
    z.strictObject({
      id: text,
      name: text,
      jurisdiction: text,
      consentExpiresOn: z.iso.date(),
      teamId: text,
    }),
  ),
});

export type Seed = z.infer<typeof seedFile>;

/** Reads the seed, or throws an error that names every missing, unknown or wrong field. */
export function parseSeed(content: string): Seed {
  const result = seedFile.safeParse(JSON.parse(content));
  if (!result.success) {
    throw new Error(`The seed is not as expected:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
