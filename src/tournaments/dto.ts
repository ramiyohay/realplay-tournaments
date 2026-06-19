import { Type } from "class-transformer";
import { IsDate, IsInt, IsOptional, IsString, Min } from "class-validator";

// this DTO is used for creating a new tournament
export class CreateTournamentDto {
  @IsString()
  name!: string;

  @Type(() => Date)
  @IsDate()
  startsAt!: Date;

  @Type(() => Date)
  @IsDate()
  endsAt!: Date;
}

// this DTO is used for ingesting bets into the system
export class BetDto {
  @IsString()
  externalBetId!: string;

  @IsString()
  playerId!: string;

  @IsInt()
  @Min(1)
  amount!: number;

  @IsString()
  currency!: string;

  @Type(() => Date)
  @IsDate()
  createdAt!: Date;
}

// this DTO is used for the query parameters of the leaderboard endpoint for pagination
export class LeaderboardQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}
