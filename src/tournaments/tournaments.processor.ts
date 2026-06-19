import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { FINALIZE_TOURNAMENT_QUEUE } from "./constants";
import { TournamentsService } from "./tournaments.service";

@Injectable()
@Processor(FINALIZE_TOURNAMENT_QUEUE)
// this processor is responsible for finalizing tournaments when their end time is reached
export class TournamentFinalizerProcessor extends WorkerHost {
  private readonly logger = new Logger(TournamentFinalizerProcessor.name);

  constructor(private readonly tournamentsService: TournamentsService) {
    super();
  }

  // this method is called when a job is processed by the worker
  // status int the queue is changed from WAITING to ACTIVE
  async process(job: Job<{ tournamentId: string }>) {
    const { tournamentId } = job.data;

    this.logger.log(`Finalizing tournament ${tournamentId}`);

    try {
      const result =
        await this.tournamentsService.finalizeTournament(tournamentId);

      this.logger.log(
        `Tournament ${tournamentId} finalized successfully: ${JSON.stringify(result)}`,
      );

      return result;
    } catch (error) {
      this.logger.error(
        `Failed to finalize tournament ${tournamentId}`,
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }
}
