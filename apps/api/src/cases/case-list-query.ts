import type { User } from '@otc/contract';
import { type OrmFunctions, or } from '@prisma/orm-postgres/orm-client';
import { z } from 'zod';
import type { Db, Tx } from '../db/db.js';
import { queryValue } from '../http/schemas.js';
import type { Contract } from '../prisma/contract.js';

const DEFAULT_PAGE_SIZE = 20;
const LARGEST_PAGE_SIZE = 100;
/** In code points: what an import accepts (decision D11). A case's id is shorter. */
const LONGEST_CLIENT_NAME = 200;

function wholeNumber(max: number) {
  return z
    .string()
    .refine(
      (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max,
      `has to be a whole number from 1 to ${max}`,
    )
    .transform(Number);
}

/** What narrows the list and its export. */
export const caseFilter = z.object({
  status: queryValue(
    z.enum(['PENDING', 'APPROVED', 'PARTIALLY_SETTLED', 'REJECTED', 'SETTLED', 'CANCELLED']),
  ),
  deskId: queryValue(z.string()),
  q: queryValue(z.string()),
  /** `true`: only the cases that the person owns now (decision D37). */
  mine: queryValue(z.enum(['true', 'false'])),
});

export type CaseFilter = z.infer<typeof caseFilter>;

export const casePageQuery = caseFilter.extend({
  page: queryValue(wholeNumber(Number.MAX_SAFE_INTEGER)).transform((page) => page ?? 1),
  pageSize: queryValue(wholeNumber(LARGEST_PAGE_SIZE)).transform(
    (pageSize) => pageSize ?? DEFAULT_PAGE_SIZE,
  ),
});

export type CasePageQuery = z.infer<typeof casePageQuery>;

/** The cases that the person may see and that meet every filter, in no order. */
export function matchingCases(on: Db | Tx, user: User, { status, deskId, q, mine }: CaseFilter) {
  return visibleTo(on, user)
    .with((cases) => status !== undefined && cases.where({ status }))
    .with((cases) => deskId !== undefined && cases.where({ deskId }))
    .with((cases) => mine === 'true' && cases.where({ ownerId: user.id }))
    .with((cases) => {
      if (q === undefined) return undefined;
      const pattern = containing(q);
      return cases.where((row) =>
        or(
          row.id.ilike(pattern),
          row.client.some((client, { fns }) => {
            const name = comparable(fns, client.name);
            const wanted = comparable(fns, q);
            return or(
              client.name.ilike(pattern),
              // Text of marks alone leaves nothing to look for, and `strpos` would find that everywhere
              fns.raw`strpos(${name}, nullif(btrim(${wanted}), '')) > 0`.returns('pg/bool@1'),
            );
          }),
        ),
      );
    });
}

/**
 * The text as the search compares it (decision D32). `searchable` of the page Clients does the same.
 * What is left is composed again, so that the parts of a Korean syllable or a Japanese letter stay together.
 * The capital letters are listed too, because `lower` knows only ASCII under some collations.
 */
function comparable(
  fns: OrmFunctions<Contract>,
  text: Parameters<OrmFunctions<Contract>['raw']>[1],
) {
  return fns.raw`
    replace(replace(replace(replace(replace(replace(translate(
      lower(normalize(regexp_replace(normalize(${text}::text, NFKD), '[\\u0300-\\u036F]', '', 'g'), NFC)),
      'øØłŁđĐ', 'oolldd'),
      'ß', 'ss'), 'ẞ', 'ss'), 'æ', 'ae'), 'Æ', 'ae'), 'œ', 'oe'), 'Œ', 'oe')`.returns('pg/text@1');
}

function visibleTo(on: Db | Tx, { id, role, teamId }: User) {
  const { Case } = on.orm.public;
  if (role === 'ADMIN') return Case;
  if (teamId === null) throw new Error(`${id} has no team`);
  return Case.where({ teamId });
}

/** Whether the search can be answered without the database, because nothing can contain the text. */
export function isLongerThanAnyName(q: string | undefined): boolean {
  if (q === undefined) return false;
  // Separate marks make the typed text longer than the name, and a few letters are longer composed
  return [q, q.normalize('NFC')].every((text) => Array.from(text).length > LONGEST_CLIENT_NAME);
}

/** The pattern of `ILIKE` for a text anywhere in a value, without wildcards of its own. */
export function containing(text: string): string {
  return `%${text.replaceAll(/[\\%_]/g, String.raw`\$&`)}%`;
}

/** How many cases stand before the page; `null` when the page comes after the last one. */
export function offsetOf(
  { page, pageSize }: Pick<CasePageQuery, 'page' | 'pageSize'>,
  total: number,
): number | null {
  // Compared as pages, because the offset of a very large page is not a safe integer
  if (page > Math.ceil(total / pageSize)) return null;
  return (page - 1) * pageSize;
}
