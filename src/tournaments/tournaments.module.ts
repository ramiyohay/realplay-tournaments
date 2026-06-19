import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TournamentsController } from './tournaments.controller';
import { TournamentsService } from './tournaments.service';
import { FINALIZE_TOURNAMENT_QUEUE } from './constants';

@Module({
  imports: [BullModule.registerQueue({ name: FINALIZE_TOURNAMENT_QUEUE })],
  controllers: [TournamentsController],
  providers: [TournamentsService],
  exports: [TournamentsService],
})
export class TournamentsModule {}
