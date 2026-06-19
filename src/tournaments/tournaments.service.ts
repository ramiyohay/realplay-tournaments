import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { Prisma } from "@prisma/client";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";
import { BetDto, CreateTournamentDto } from "./dto";
import {
  FINALIZE_TOURNAMENT_JOB,
  FINALIZE_TOURNAMENT_QUEUE,
} from "./constants";

export type BetStatus = "accepted" | "duplicate" | "outside_tournament_window";

@Injectable()
export class TournamentsService {
  private readonly logger = new Logger(TournamentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @InjectQueue(FINALIZE_TOURNAMENT_QUEUE)
    private readonly finalizerQueue: Queue,
  ) {}

  // create a new tournament
  async createTournament(dto: CreateTournamentDto) {
    this.logger.log(
      `Creating tournament "${dto.name}" from ${dto.startsAt.toISOString()} to ${dto.endsAt.toISOString()}`,
    );

    if (dto.endsAt <= dto.startsAt) {
      this.logger.warn(
        `Failed to create tournament "${dto.name}": endsAt must be after startsAt`,
      );

      throw new BadRequestException("endsAt must be after startsAt");
    }

    const tournament = await this.prisma.tournament.create({
      data: dto,
    });

    this.logger.log(
      `Tournament created: id=${tournament.id}, name="${tournament.name}"`,
    );

    const delay = Math.max(dto.endsAt.getTime() - Date.now(), 0);

    await this.finalizerQueue.add(
      FINALIZE_TOURNAMENT_JOB,
      { tournamentId: tournament.id },
      {
        delay,
        jobId: `${FINALIZE_TOURNAMENT_JOB}-${tournament.id}`,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1_000,
        },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );

    this.logger.log(
      `Scheduled finalization job for tournament ${tournament.id} with delay=${delay}ms`,
    );

    return tournament;
  }

  // create a new bet
  async ingestBet(dto: BetDto) {
    this.logger.log(
      `Ingesting bet externalBetId=${dto.externalBetId}, playerId=${dto.playerId}, amount=${dto.amount}, createdAt=${dto.createdAt.toISOString()}`,
    );

    const tournaments = await this.prisma.tournament.findMany({
      where: {
        startsAt: {
          lte: dto.createdAt,
        },
        endsAt: {
          gte: dto.createdAt,
        },
      },
    });

    // validates the bet within the tournament window
    if (tournaments.length === 0) {
      this.logger.warn(
        `Bet externalBetId=${dto.externalBetId} is outside all tournament windows`,
      );

      return {
        ok: true,
        status: "outside_tournament_window" satisfies BetStatus,
        acceptedTournamentIds: [],
      };
    }

    const acceptedTournamentIds: string[] = [];
    const duplicateTournamentIds: string[] = [];

    for (const tournament of tournaments) {
      try {
        await this.prisma.acceptedBet.create({
          data: {
            tournamentId: tournament.id,
            externalBetId: dto.externalBetId,
            playerId: dto.playerId,
            amount: dto.amount,
            currency: dto.currency,
            createdAt: dto.createdAt,
          },
        });

        await this.redis.client.zincrby(
          this.redis.leaderboardKey(tournament.id),
          dto.amount,
          dto.playerId,
        );

        acceptedTournamentIds.push(tournament.id);

        this.logger.log(
          `Accepted bet externalBetId=${dto.externalBetId} for tournament=${tournament.id}, playerId=${dto.playerId}, amount=${dto.amount}`,
        );
      } catch (error) {
        if (this.isUniqueConstraintError(error)) {
          duplicateTournamentIds.push(tournament.id);

          this.logger.warn(
            `Duplicate bet ignored externalBetId=${dto.externalBetId} for tournament=${tournament.id}`,
          );

          continue;
        }

        this.logger.error(
          `Failed to ingest bet externalBetId=${dto.externalBetId} for tournament=${tournament.id}`,
          error instanceof Error ? error.stack : String(error),
        );

        throw error;
      }
    }

    const status =
      acceptedTournamentIds.length > 0
        ? "accepted"
        : ("duplicate" satisfies BetStatus);

    this.logger.log(
      `Bet ingestion completed externalBetId=${dto.externalBetId}, status=${status}, accepted=${acceptedTournamentIds.length}, duplicates=${duplicateTournamentIds.length}`,
    );

    return {
      ok: true,
      status,
      acceptedTournamentIds,
      duplicateTournamentIds,
    };
  }

  // get the leaderboard for a specific tournament
  async getLeaderboard(tournamentId: string, limit = 50, offset = 0) {
    const tournament = await this.prisma.tournament.findUnique({
      where: {
        id: tournamentId,
      },
    });

    if (!tournament) {
      throw new NotFoundException("Tournament not found");
    }

    const start = offset;
    const stop = offset + limit - 1;
    const rows = await this.redis.client.zrevrange(
      this.redis.leaderboardKey(tournamentId),
      start,
      stop,
      "WITHSCORES",
    );

    const players: Array<{
      placement: number;
      playerId: string;
      score: number;
    }> = [];

    for (let i = 0; i < rows.length; i += 2) {
      players.push({
        placement: offset + i / 2 + 1,
        playerId: rows[i],
        score: Number(rows[i + 1]),
      });
    }

    // get the total number of players in the leaderboard for pagination metadata
    const total = await this.redis.client.zcard(
      this.redis.leaderboardKey(tournamentId),
    );

    return {
      tournamentId,
      limit,
      offset,
      total,
      players,
    };
  }

  // finalize a tournament and store the final results in the database
  // this is called by the TournamentFinalizerProcessor (the worker) when the tournament ends
  async finalizeTournament(tournamentId: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: {
        id: tournamentId,
      },
    });

    if (!tournament) {
      throw new NotFoundException("Tournament not found");
    }

    if (tournament.finalizedAt) {
      return {
        tournamentId,
        alreadyFinalized: true,
      };
    }

    const rows = await this.redis.client.zrevrange(
      this.redis.leaderboardKey(tournamentId),
      0,
      -1,
      "WITHSCORES",
    );

    const results: Array<{
      tournamentId: string;
      playerId: string;
      score: number;
      placement: number;
    }> = [];

    for (let i = 0; i < rows.length; i += 2) {
      results.push({
        tournamentId,
        playerId: rows[i],
        score: Number(rows[i + 1]),
        placement: i / 2 + 1,
      });
    }

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (results.length > 0) {
        await tx.finalResult.createMany({
          data: results,
          skipDuplicates: true,
        });
      }

      await tx.tournament.update({
        where: {
          id: tournamentId,
        },
        data: {
          finalizedAt: new Date(),
        },
      });
    });

    return {
      tournamentId,
      finalized: true,
      placements: results.length,
    };
  }

  // check if the error is a unique constraint violation error from Prisma
  private isUniqueConstraintError(error: unknown): boolean {
    if (error instanceof PrismaClientKnownRequestError) {
      return error.code === "P2002";
    }

    if (typeof error === "object" && error !== null && "code" in error) {
      return (error as { code?: string }).code === "P2002";
    }

    return false;
  }
}
