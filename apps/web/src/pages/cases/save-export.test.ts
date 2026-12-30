import { http, HttpResponse } from 'msw/http';
import { beforeEach, expect, it, vi } from 'vitest';
import { refusal, startTestServer } from '../../test-server';
import { saveExport } from './save-export';

const server = startTestServer();

/** The files that the browser was given. jsdom can neither make their addresses nor save them. */
let saved: { name: string; content: Blob }[] = [];

beforeEach(() => {
  saved = [];
  const contents = new Map<string, Blob>();
  URL.createObjectURL = vi.fn<typeof URL.createObjectURL>((content) => {
    const address = `blob:test/${contents.size}`;
    contents.set(address, content as Blob);
    return address;
  });
  URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, content: contents.get(this.href)! });
  });
});

it('the file starts with a byte order mark and has the name of the server, with the time', async () => {
  server.use(
    http.get('/api/cases/export', () =>
      HttpResponse.text('id,client\ncase-0001,Zoë\n', {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename=otc-cases-2027-03-10.csv',
        },
      }),
    ),
  );
  vi.setSystemTime(new Date('2027-03-10T09:05:07Z'));
  const fileName = await saveExport('/api/cases/export');
  vi.useRealTimers();
  expect(fileName).toBe('otc-cases-2027-03-10-090507.csv');
  expect(saved.map(({ name }) => name)).toEqual([fileName]);
  const bytes = new Uint8Array(await saved[0]!.content.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(new TextDecoder().decode(bytes)).toBe('id,client\ncase-0001,Zoë\n');
});

it('a failure saves nothing', async () => {
  server.use(http.get('/api/cases/export', () => refusal(500, 'INTERNAL_ERROR')));
  await expect(saveExport('/api/cases/export')).rejects.toThrow('No.');
  expect(saved).toEqual([]);
});
