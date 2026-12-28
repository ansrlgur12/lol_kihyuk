import { Global, Module } from '@nestjs/common';
import { RiotApiClient } from './riot-api.client';
import { RiotCacheService } from './riot-cache.service';
import { DdragonService } from './ddragon.service';
import { RiotService } from './riot.service';
import { TournamentService } from './tournament.service';

@Global()
@Module({
  providers: [RiotApiClient, RiotCacheService, DdragonService, RiotService, TournamentService],
  exports: [RiotApiClient, RiotCacheService, DdragonService, RiotService, TournamentService],
})
export class RiotModule {}
