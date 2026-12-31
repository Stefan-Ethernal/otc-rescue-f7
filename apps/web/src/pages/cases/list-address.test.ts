import { describe, expect, it } from 'vitest';
import { addressOf, exportPath, isNarrowed, listPath, readList } from './list-address';

const everything = { status: undefined, deskId: undefined, q: '', mine: false, page: 1 };

describe('the address holds what is narrowed', () => {
  it.each([
    [everything, '/cases'],
    [{ ...everything, page: 3 }, '/cases?page=3'],
    [{ ...everything, status: 'PARTIALLY_SETTLED' as const }, '/cases?status=PARTIALLY_SETTLED'],
    [{ ...everything, q: 'Bramble & Finch' }, '/cases?q=Bramble+%26+Finch'],
    [{ ...everything, mine: true }, '/cases?mine=true'],
    [
      { status: 'PENDING' as const, deskId: 'desk-quarry', q: '50%', mine: true, page: 2 },
      '/cases?status=PENDING&deskId=desk-quarry&q=50%25&mine=true&page=2',
    ],
  ])('%o', (list, address) => {
    expect(addressOf(list)).toBe(address);
    expect(readList(new URL(address, 'http://localhost').search)).toEqual(list);
  });
});

describe('wrong values are dropped', () => {
  it.each([
    ['?status=NONE&page=-4', everything],
    ['?status=toString&page=1.5', everything],
    ['?status=&deskId=&q=&page=', everything],
    ['?page=0', everything],
    ['?page=99999999999999999999', everything],
    ['?q=%00', everything],
    ['?q=al%00der', { ...everything, q: 'alder' }],
    ['?status=PENDING&status=SETTLED', { ...everything, status: 'PENDING' }],
    ['?mine=yes', everything],
    ['?mine=', everything],
    ['?mine=false', everything],
    ['?mine=true&mine=false', { ...everything, mine: true }],
    ['?q=%20alder%20%20quay%20', { ...everything, q: 'alder  quay' }],
  ])('%s', (search, list) => {
    expect(readList(search)).toEqual(list);
  });
});

it('the file is asked for like the list, without a page', () => {
  const list = { status: 'SETTLED' as const, deskId: undefined, q: 'quay', mine: true, page: 2 };
  expect(listPath(list)).toBe('/api/cases?status=SETTLED&q=quay&mine=true&page=2');
  expect(exportPath(list)).toBe('/api/cases/export?status=SETTLED&q=quay&mine=true');
});

it('a page alone narrows nothing', () => {
  expect(isNarrowed({ ...everything, page: 2 })).toBe(false);
  expect(isNarrowed({ ...everything, status: 'SETTLED' })).toBe(true);
  expect(isNarrowed({ ...everything, deskId: 'desk-quarry' })).toBe(true);
  expect(isNarrowed({ ...everything, q: 'a' })).toBe(true);
  expect(isNarrowed({ ...everything, mine: true })).toBe(true);
});
