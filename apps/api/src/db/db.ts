import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../prisma/contract.js';
import contractJson from '../prisma/contract.json' with { type: 'json' };

const contract = contractFromJson<Contract>(contractJson);

/** Opens no connection before the first query. */
export function createDb(url: string, poolMax: number) {
  return postgres({ contract, url, poolOptions: { max: poolMax } });
}

export type Db = ReturnType<typeof createDb>;

/** What a callback of `db.transaction` gets: the queries of `Db`, inside the transaction. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
