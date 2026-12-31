import { Injectable } from '@nestjs/common';
import type { TeamMember, User } from '@otc/contract';
import { DbService } from '../db/db.service.js';
import { byName } from '../domain/names.js';

@Injectable()
export class TeamService {
  constructor(private readonly database: DbService) {}

  /** The traders and approvers in the team of the person, by name, and no more about them than their role. */
  async listFor({ id: userId, teamId }: User): Promise<TeamMember[]> {
    if (teamId === null) throw new Error(`${userId} has no team`);
    const people = await this.database.db.orm.public.User.where({ teamId })
      .where((person) => person.role.in(['TRADER', 'APPROVER']))
      .select('id', 'name', 'role')
      .all();
    return people.map(({ id, name, role }) => ({ id, name, role })).toSorted(byName);
  }
}
