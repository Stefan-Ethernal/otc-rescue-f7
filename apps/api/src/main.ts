import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { readConfig } from './config.js';
import { configureApp } from './configure-app.js';

const { port } = readConfig(process.env);
const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
configureApp(app);
app.enableShutdownHooks();
await app.listen(port);
new Logger('main').log(`Listening on port ${port}`);
