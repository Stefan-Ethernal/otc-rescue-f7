import type { FactoryProvider } from '@nestjs/common';
import { z } from 'zod';

export interface Config {
  readonly port: number;
  readonly databaseUrl: string;
  /** Whether the header `X-As-Of` sets the time of a request. */
  readonly testClock: boolean;
  /** Whether the session cookie is sent over HTTPS only. */
  readonly cookieSecure: boolean;
  readonly dbPoolMax: number;
}

/** A whole number written in digits; an empty variable counts as missing. */
function wholeNumber(fallback: number, max: number, message: string) {
  return z
    .string()
    .optional()
    .transform((text) => text || String(fallback))
    .pipe(
      z
        .string()
        .regex(/^\d+$/, message)
        .transform(Number)
        .pipe(z.int(message).min(1, message).max(max, message)),
    );
}

const flag = z
  .string()
  .optional()
  .transform((text) => text === '1');

function isPostgresUrl(text: string): boolean {
  return /^postgres(ql)?:\/\//.test(text) && URL.canParse(text);
}

const DATABASE_URL_FORM = 'has to be an address like postgres://user@host:5432/database';

const environment = z.object({
  PORT: wholeNumber(3000, 65_535, 'has to be a whole number from 1 to 65535'),
  DATABASE_URL: z
    .string(`is missing; it ${DATABASE_URL_FORM}`)
    .min(1, { error: `is missing; it ${DATABASE_URL_FORM}`, abort: true })
    .refine(isPostgresUrl, DATABASE_URL_FORM),
  TEST_CLOCK: flag,
  COOKIE_SECURE: flag,
  DB_POOL_MAX: wholeNumber(10, Number.MAX_SAFE_INTEGER, 'has to be a whole number above 0'),
});

/**
 * Reads the settings, or throws an error that names every wrong variable. The values stay out of
 * the message: `DATABASE_URL` holds a password.
 */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const result = environment.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
    throw new Error(`Wrong settings in the environment:\n${problems.toSorted().join('\n')}`);
  }
  const { PORT, DATABASE_URL, TEST_CLOCK, COOKIE_SECURE, DB_POOL_MAX } = result.data;
  return {
    port: PORT,
    databaseUrl: DATABASE_URL,
    testClock: TEST_CLOCK,
    cookieSecure: COOKIE_SECURE,
    dbPoolMax: DB_POOL_MAX,
  };
}

/** The token of the settings: `@Inject(CONFIG) config: Config`. */
export const CONFIG = Symbol('Config');

export const configProvider: FactoryProvider<Config> = {
  provide: CONFIG,
  useFactory: () => readConfig(process.env),
};
