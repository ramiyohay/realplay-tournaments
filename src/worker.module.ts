import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { BullModule } from "@nestjs/bullmq";
import { PrismaModule } from "./prisma/prisma.module";
import { RedisModule } from "./redis/redis.module";
import { TournamentsModule } from "./tournaments/tournaments.module";
import { TournamentFinalizerProcessor } from "./tournaments/tournaments.processor";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>("REDIS_HOST", "localhost"),
          port: config.get<number>("REDIS_PORT", 6379),
        },
      }),
    }),
    PrismaModule,
    RedisModule,
    TournamentsModule,
  ],
  providers: [TournamentFinalizerProcessor], // register the worker processor as a provider in the module
})
export class WorkerModule {}
