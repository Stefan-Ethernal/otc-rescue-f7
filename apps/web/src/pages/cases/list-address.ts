import type { CaseStatus } from '@otc/contract';
import { HOME } from '../../lib/return-to';
import { statusWords } from '../../lib/words';

/** What the list shows. The address holds it, so that people can send it to each other. */
export interface CaseList {
  readonly status: CaseStatus | undefined;
  readonly deskId: string | undefined;
  /** What is searched for, without spaces around it. */
  readonly q: string;
  /** Only the cases that the reader owns now. */
  readonly mine: boolean;
  /** Starts at 1. */
  readonly page: number;
}

export const EVERY_CASE: CaseList = {
  status: undefined,
  deskId: undefined,
  q: '',
  mine: false,
  page: 1,
};

/** Reads the query of an address. What the API would refuse is dropped, and of a repeated value the first counts. */
export function readList(search: string): CaseList {
  const params = new URLSearchParams(search);
  return {
    status: readStatus(params.get('status')),
    deskId: withoutNull(params.get('deskId')) || undefined,
    q: searchText(params.get('q')),
    mine: params.get('mine') === 'true',
    page: readPage(params.get('page')),
  };
}

export function addressOf(list: CaseList): string {
  return HOME + queryOf(list);
}

/** Whether the query says `list` in the one way that `addressOf` writes it. */
export function isWellFormed(search: string, list: CaseList): boolean {
  return new URLSearchParams(search).toString() === paramsOf(list).toString();
}

export function listPath(list: CaseList): string {
  return `/api/cases${queryOf(list)}`;
}

/** The file has every page. */
export function exportPath(list: CaseList): string {
  return `/api/cases/export${queryOf({ ...list, page: 1 })}`;
}

export function isNarrowed({ status, deskId, q, mine }: CaseList): boolean {
  return status !== undefined || deskId !== undefined || q !== '' || mine;
}

export function readStatus(value: string | null): CaseStatus | undefined {
  return value !== null && isStatus(value) ? value : undefined;
}

function isStatus(value: string): value is CaseStatus {
  return Object.hasOwn(statusWords, value);
}

function readPage(value: string | null): number {
  const page = /^\d+$/.test(value ?? '') ? Number(value) : 1;
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

/** What is searched for when somebody has typed this. */
export function searchText(typed: string | null): string {
  return withoutNull(typed).trim();
}

/** U+0000 can be in an address, but in no text that the API takes. */
function withoutNull(value: string | null): string {
  return (value ?? '').replaceAll('\u0000', '');
}

/** The API names its parameters like the address does. */
function paramsOf({ status, deskId, q, mine, page }: CaseList): URLSearchParams {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (deskId) params.set('deskId', deskId);
  if (q) params.set('q', q);
  if (mine) params.set('mine', 'true');
  if (page > 1) params.set('page', String(page));
  return params;
}

function queryOf(list: CaseList): string {
  const query = paramsOf(list).toString();
  return query && `?${query}`;
}
