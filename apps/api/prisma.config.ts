import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

const connection = process.env['DATABASE_URL'];

export default definePrismaConfig({
  // A configuration file further up, outside this package, never applies here.
  parent: false,
  orm: ormConfig({
    contract: 'src/prisma/contract.prisma',
    ...(connection ? { db: { connection } } : {}),
  }),
});
