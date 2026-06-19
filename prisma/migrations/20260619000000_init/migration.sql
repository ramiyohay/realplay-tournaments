CREATE TABLE "Tournament" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "finalizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Tournament_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AcceptedBet" (
  "id" TEXT NOT NULL,
  "tournamentId" TEXT NOT NULL,
  "externalBetId" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL,
  "insertedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcceptedBet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinalResult" (
  "id" TEXT NOT NULL,
  "tournamentId" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "placement" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinalResult_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Tournament_startsAt_endsAt_idx" ON "Tournament"("startsAt", "endsAt");
CREATE UNIQUE INDEX "AcceptedBet_tournamentId_externalBetId_key" ON "AcceptedBet"("tournamentId", "externalBetId");
CREATE INDEX "AcceptedBet_tournamentId_playerId_idx" ON "AcceptedBet"("tournamentId", "playerId");
CREATE UNIQUE INDEX "FinalResult_tournamentId_playerId_key" ON "FinalResult"("tournamentId", "playerId");
CREATE UNIQUE INDEX "FinalResult_tournamentId_placement_key" ON "FinalResult"("tournamentId", "placement");
CREATE INDEX "FinalResult_tournamentId_score_idx" ON "FinalResult"("tournamentId", "score");

ALTER TABLE "AcceptedBet" ADD CONSTRAINT "AcceptedBet_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinalResult" ADD CONSTRAINT "FinalResult_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;
