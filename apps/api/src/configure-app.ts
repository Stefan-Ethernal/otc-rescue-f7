import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';

/** The build of `apps/web`, seen from `src/` as well as from `dist/`. */
const WEB_ROOT = join(import.meta.dirname, '../../web/dist');

const ASSET_CACHE = 'public, max-age=31536000, immutable';
const PAGE_CACHE = 'no-cache';

/** Addresses that never fall back to the page. Express matches routes in any letter case. */
const NOT_A_PAGE = /^\/(api|assets)(\/|$)/i;

/** Security headers, the files of the web application, and its page for every address of it. */
export function configureApp(app: NestExpressApplication, webRoot: string = WEB_ROOT): void {
  app.use(
    helmet({
      // Without upgrade-insecure-requests and HSTS: the application is also served over plain HTTP.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          objectSrc: ["'none'"],
        },
      },
      strictTransportSecurity: false,
    }),
  );

  app.use('/api', (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  // SameSite=Lax takes another port of the same host for the same site; this does not. It comes
  // after the headers above, which its refusals need too.
  app.enableCsrfProtection();

  if (!existsSync(join(webRoot, 'index.html'))) {
    new Logger('configureApp').warn('There is no web build, so only the API is served.');
    return;
  }

  const assets = join(webRoot, 'assets') + sep;
  app.useStaticAssets(webRoot, {
    index: false,
    redirect: false,
    setHeaders: (response: Response, path: string) => {
      response.setHeader('Cache-Control', path.startsWith(assets) ? ASSET_CACHE : PAGE_CACHE);
    },
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    if (!isRead || NOT_A_PAGE.test(request.path)) {
      next();
      return;
    }
    response.sendFile('index.html', {
      root: webRoot,
      cacheControl: false,
      headers: { 'Cache-Control': PAGE_CACHE },
    });
  });
}
