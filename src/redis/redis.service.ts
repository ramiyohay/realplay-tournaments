import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis({
      host: config.get<string>("REDIS_HOST", "localhost"),
      port: config.get<number>("REDIS_PORT", 6379),
      maxRetriesPerRequest: null,
    });
  }

  // get the leaderboard key for a specific tournament
  leaderboardKey(tournamentId: string) {
    return `tournament:${tournamentId}:leaderboard`;
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
