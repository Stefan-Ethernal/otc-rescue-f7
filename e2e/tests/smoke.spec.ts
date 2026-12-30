import type { APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { get } from 'node:http';
import { join } from 'node:path';
import { expect, repositoryRoot, startServer, test } from '../support/app.js';

/** Sends the path as it is written; a browser and `fetch` would resolve the dots first. */
function getRaw(baseURL: string, path: string): Promise<{ status: number; body: string }> {
  const { hostname, port } = new URL(baseURL);
  return new Promise((resolve, reject) => {
    get({ hostname, port, path }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
      response.on('error', reject);
    }).on('error', reject);
  });
}

async function firstScript(request: APIRequestContext): Promise<string> {
  const html = await (await request.get('/')).text();
  const path = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  if (path === undefined) throw new Error(`no script in ${html}`);
  return path;
}

test('the page is served at every address of the application', async ({
  apiAs,
  page,
  resetData,
  signIn,
}) => {
  await resetData();
  const data = {
    clientId: 'client-03',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000',
    deskId: 'desk-quarry',
    requestId: randomUUID(),
  };
  const created = await (await apiAs('user-nora')).post('/api/cases', { data });
  expect(created.status()).toBe(201);
  await signIn(page, 'user-nora');
  for (const [path, title] of [
    ['/', 'Cases'],
    ['/cases/case-0001', 'case-0001'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page).toHaveTitle(`${title} · OTC Rescue`);
  }
});

test('an unknown asset and an unknown API route are 404', async ({ request }) => {
  for (const path of ['/assets/none.js', '/api/none']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()['content-type'], path).toContain('application/json');
  }
});

test('the page works over plain HTTP and is never stale', async ({ page, request, signIn }) => {
  // Before that the browser reports the 401 of someone who is not signed in as an error.
  await signIn(page, 'user-nora');
  await expect(page).toHaveURL('/cases');
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) =>
      console.error(`${violatedDirective} forbids ${blockedURI}`),
    );
  });
  for (const [path, title] of [
    ['/cases', 'Cases'],
    ['/cases/new', 'New request'],
    ['/clients', 'Clients'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
  expect(problems).toEqual([]);

  const headers = (await request.get('/')).headers();
  const policy = headers['content-security-policy'];
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("script-src 'self'");
  expect(policy).not.toContain('unsafe-inline');
  expect(policy).not.toContain('upgrade-insecure-requests');
  expect(headers).not.toHaveProperty('strict-transport-security');

  for (const path of ['/', '/index.html', '/cases/case-0001']) {
    expect((await request.get(path)).headers()['cache-control'], path).toBe('no-cache');
  }
  const asset = await request.get(await firstScript(request));
  expect(asset.status()).toBe(200);
  expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('the fallback stops at whole path segments', async ({ baseURL, request }) => {
  for (const response of [
    await request.get('/api'),
    await request.get('/api/'),
    await request.post('/cases'),
  ]) {
    expect(response.status(), response.url()).toBe(404);
    expect(response.headers()['content-type'], response.url()).toContain('application/json');
  }

  const page = await request.get('/apiary');
  expect(page.status()).toBe(200);
  expect(page.headers()['content-type']).toContain('text/html');

  // Each of these names apps/web/package.json, seen from apps/web/dist/assets.
  for (const path of [
    '/assets/../../package.json',
    '/assets/..%2f..%2fpackage.json',
    '/assets/%2e%2e/%2e%2e/package.json',
    '/assets/%2e%2e%2f%2e%2e%2fpackage.json',
  ]) {
    const answer = await getRaw(baseURL!, path);
    expect(answer.status, path).toBe(404);
    expect(answer.body, path).not.toContain('@otc/web');
  }
});

test('the page does not depend on the working directory', async ({ database, request }) => {
  for (const cwd of [repositoryRoot, join(repositoryRoot, 'apps/api')]) {
    const server = await startServer({ databaseUrl: database.url, cwd });
    try {
      const response = await request.get(`${server.url}/`);
      expect(response.status(), cwd).toBe(200);
      expect(await response.text(), cwd).toContain('<title>OTC Rescue</title>');
    } finally {
      await server.stop();
    }
  }
});
