import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

describe('health (e2e)', () => {
  let app: NestExpressApplication | undefined;

  async function start(webRoot?: string): Promise<NestExpressApplication> {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app, webRoot);
    return app.init();
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('health answers ok', async () => {
    const response = await request((await start()).getHttpServer()).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('health answers without a web build', async () => {
    const server = (await start(join(import.meta.dirname, 'no-such-build'))).getHttpServer();
    expect((await request(server).get('/api/health')).status).toBe(200);
    expect((await request(server).get('/')).status).toBe(404);
  });
});
