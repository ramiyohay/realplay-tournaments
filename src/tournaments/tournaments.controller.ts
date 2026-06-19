import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { BetDto, CreateTournamentDto, LeaderboardQueryDto } from "./dto";
import { TournamentsService } from "./tournaments.service";

@Controller()
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  // create a new tournament
  @Post("tournaments")
  createTournament(@Body() dto: CreateTournamentDto) {
    return this.tournaments.createTournament(dto);
  }

  // create a new bet
  @Post("bet")
  ingestBet(@Body() dto: BetDto) {
    return this.tournaments.ingestBet(dto);
  }

  // get the leaderboard for a specific tournament
  @Get("tournaments/:id/leaderboard")
  leaderboard(@Param("id") id: string, @Query() query: LeaderboardQueryDto) {
    return this.tournaments.getLeaderboard(id, query.limit, query.offset);
  }
}
