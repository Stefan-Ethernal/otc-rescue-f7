import { Inject, Injectable, Logger } from '@nestjs/common';
import type { User } from '@otc/contract';
import { createHash, randomBytes } from 'node:crypto';
import { CONFIG, type Config } from '../config.js';
import type { Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { hashPassword, type verifyPassword } from '../db/passwords.js';
import { isLocked } from '../domain/sign-in-lock.js';
import { ApiError } from '../http/api-error.js';
import type { Clock } from '../http/clock.js';

export const SESSION_MS = 8 * 60 * 60 * 1000;

/** The token of the function that compares a password with a hash. */
export const VERIFY_PASSWORD = Symbol('verifyPassword');

export interface Credentials {
  readonly email: string;
  readonly password: string;
}

export interface SignedIn {
  readonly user: User;
  /** The secret of the session. Only its hash is stored. */
  readonly token: string;
}

type Outcome = 'locked' | 'wrong' | SignedIn;

function newToken(): string {
  return randomBytes(32).toString('base64url');
}

function hashOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A person without the hash of the password. */
function toUser({ id, name, email, role, teamId }: User): User {
  return { id, name, email, role, teamId };
}

/** Makes the sign-ins of one address wait for each other until the transaction ends. */
async function lockAddress(tx: Tx, address: string): Promise<void> {
  await tx.execute(
    tx.raw.sql`SELECT pg_advisory_xact_lock(hashtextextended(${address}, 0))`
      .affectedCount()
      .build(),
  );
}

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  /** Verified for an unknown address, so that the answer takes as long as for a known one. */
  private readonly nobodysHash = hashPassword(newToken());

  constructor(
    private readonly database: DbService,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(VERIFY_PASSWORD) private readonly verify: typeof verifyPassword,
  ) {}

  /**
   * `formerToken` is the one that the browser already has: its session ends when the new one starts.
   *
   * The clock is read once the address is locked, or attempts made meanwhile would be missed.
   */
  async signIn(
    { email, password }: Credentials,
    formerToken: string | null,
    clock: Clock,
  ): Promise<SignedIn> {
    const address = email.toLowerCase();
    const person = await this.database.db.orm.public.User.first({ email: address });
    const isRight = await this.verify(person?.passwordHash ?? (await this.nobodysHash), password);
    const user = person && isRight ? toUser(person) : null;

    const outcome = await this.database.db.transaction(async (tx) => {
      await lockAddress(tx, address);
      const result = await this.attempt(tx, address, user, clock());
      if (formerToken && result !== 'locked' && result !== 'wrong') {
        await tx.orm.public.Session.where({ tokenHash: hashOf(formerToken) }).deleteFirst();
      }
      return result;
    });

    const who = person?.id ?? 'an unknown address';
    if (outcome === 'locked') {
      this.logger.warn(`Signing in is locked for ${who}`);
      throw new ApiError(
        'TOO_MANY_ATTEMPTS',
        'There were too many wrong passwords for this address. Please try again in 15 minutes.',
      );
    }
    if (outcome === 'wrong') {
      this.logger.warn(`A wrong password was given for ${who}`);
      throw new ApiError(
        'WRONG_CREDENTIALS',
        'The e-mail address or the password is wrong. Please check both and try again.',
      );
    }
    this.logger.log(`${who} signed in`);
    return outcome;
  }

  /** The person whose session the token opens at that time. */
  async userOf(token: string, now: Date): Promise<User | null> {
    const session = await this.database.db.orm.public.Session.include('user').first({
      tokenHash: hashOf(token),
    });
    if (!session || now.getTime() >= session.signedInAt.getTime() + SESSION_MS) return null;
    return toUser(session.user);
  }

  async signOut(token: string): Promise<void> {
    const { Session } = this.database.db.orm.public;
    const session = await Session.where({ tokenHash: hashOf(token) }).deleteFirst();
    if (session) this.logger.log(`${session.userId} signed out`);
  }

  /** `user` is `null` when the address or the password is wrong. */
  private async attempt(tx: Tx, address: string, user: User | null, now: Date): Promise<Outcome> {
    const { SignInAttempt, Session } = tx.orm.public;
    const attempts = await SignInAttempt.where({ address })
      .orderBy((row) => row.seq.asc())
      .all();
    if (isLocked(attempts, now)) return 'locked';

    const { seq } = await SignInAttempt.create({ address, at: now, succeeded: user !== null });
    if (!user) return 'wrong';

    if (!this.config.testClock) await this.tidyUp(tx, address, seq, user.id, now);
    const token = newToken();
    await Session.create({ tokenHash: hashOf(token), userId: user.id, signedInAt: now });
    return { user, token };
  }

  /**
   * Deletes what no later request can need. With the test clock one could: its requests may go back
   * in time.
   */
  private async tidyUp(
    tx: Tx,
    address: string,
    successSeq: number,
    userId: string,
    now: Date,
  ): Promise<void> {
    const { SignInAttempt, Session } = tx.orm.public;
    const lastExpired = new Date(now.getTime() - SESSION_MS);
    await SignInAttempt.where({ address })
      .where((row) => row.seq.lt(successSeq))
      .deleteAndCount();
    await Session.where({ userId })
      .where((row) => row.signedInAt.lte(lastExpired))
      .deleteAndCount();
  }
}
