import { Injectable } from '@nestjs/common';
import type { Desk } from '@otc/contract';
import { z } from 'zod';
import { DbService } from '../db/db.service.js';
import { formatHundredths, toHundredths } from '../domain/money.js';
import { byName } from '../domain/names.js';

const hundredths = z.string().transform((text) => formatHundredths(toHundredths(text)));

/** The database keeps the tiers as JSON, so it does not check them. */
const feeTiers = z.array(z.object({ upTo: hundredths, feePct: hundredths }));

@Injectable()
export class DesksService {
  constructor(private readonly database: DbService) {}

  /** All desks, by name. */
  async list(): Promise<Desk[]> {
    const desks = await this.database.db.orm.public.Desk.all();
    return desks
      .map((desk) => ({
        id: desk.id,
        name: desk.name,
        min: desk.min,
        max: desk.max,
        currencies: [...desk.currencies],
        perimeter: [...desk.perimeter],
        feeTiers: feeTiers.parse(desk.feeTiers),
        hasAgreement: desk.hasAgreement,
        timezone: desk.timezone,
        cutoff: desk.cutoff,
        openLimit: desk.openLimit,
      }))
      .toSorted(byName);
  }
}
