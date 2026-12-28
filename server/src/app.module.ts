import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { PatchNotesService } from './info/patch-notes.service';
import { AuthGuard } from './common/auth';
import { PrismaModule } from './prisma/prisma.service';
import { RiotModule } from './riot/riot.module';
import { AuthController } from './auth/auth.controller';
import { AdminController } from './admin/admin.controller';
import { MembersController } from './users/members.controller';
import { StatsService } from './users/stats.service';
import { AdminResultsController, MatchesController, TournamentCallbackController } from './matches/matches.controller';
import { MatchesService } from './matches/matches.service';
import { ResultsService } from './matches/results.service';
import { InfoController } from './info/info.controller';
import { RiotRefreshService } from './info/riot-refresh.service';
import { HealthController } from './health.controller';
import { NoticesController } from './notices/notices.controller';
import { CommentsController, CommunityController } from './community/community.controller';

@Module({
  imports: [ScheduleModule.forRoot(), PrismaModule, RiotModule],
  controllers: [
    HealthController,
    AuthController,
    AdminController,
    MembersController,
    MatchesController,
    AdminResultsController,
    TournamentCallbackController,
    InfoController,
    NoticesController,
    CommunityController,
    CommentsController,
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }, StatsService, MatchesService, ResultsService, RiotRefreshService, PatchNotesService],
})
export class AppModule {}
