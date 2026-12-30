import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { CONFIG, configProvider } from '../config.js';
import { BodyInterceptor } from './body.interceptor.js';
import { ErrorFilter } from './error.filter.js';

/** What every route shares: its errors, its body and the settings. The guards are in `SessionModule`. */
@Module({
  providers: [
    configProvider,
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: BodyInterceptor },
  ],
  exports: [CONFIG],
})
export class HttpModule {}
