import { Injectable } from '@nestjs/common';
import type { Client, User } from '@otc/contract';
import { DbService } from '../db/db.service.js';
import { isConsentValid } from '../domain/consent.js';
import { byName } from '../domain/names.js';

@Injectable()
export class ClientsService {
  constructor(private readonly database: DbService) {}

  /** The clients that the person may see, by name. */
  async listFor(user: User, now: Date): Promise<Client[]> {
    const clients = await this.visibleTo(user).all();
    return clients
      .map(({ id, name, jurisdiction, consentExpiresOn, teamId }) => ({
        id,
        name,
        jurisdiction,
        consentExpiresOn,
        teamId,
        consentValid: isConsentValid(consentExpiresOn, now),
      }))
      .toSorted(byName);
  }

  private visibleTo({ id, role, teamId }: User) {
    const { Client } = this.database.db.orm.public;
    if (role === 'ADMIN') return Client;
    if (teamId === null) throw new Error(`${id} has no team`);
    return Client.where({ teamId });
  }
}
