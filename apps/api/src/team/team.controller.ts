import { Controller, Get } from '@nestjs/common';
import type { TeamMember, User } from '@otc/contract';
import { CurrentUser, Roles } from '../http/decorators.js';
import { TeamService } from './team.service.js';

@Controller('api/team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Roles('TRADER', 'APPROVER')
  @Get()
  list(@CurrentUser() user: User): Promise<TeamMember[]> {
    return this.team.listFor(user);
  }
}
