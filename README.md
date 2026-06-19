# RealPlay Tournaments Service

A small NestJS/Fastify backend for creating tournaments, ingesting bet events, serving a live Redis leaderboard, and finalizing tournament placements to Postgres with BullMQ.

## Stack

- NestJS + Fastify
- TypeScript
- Postgres + Prisma ORM
- Redis sorted sets for live leaderboard
- BullMQ for scheduled finalization jobs
- Jest tests

## Requirements

- Node.js 20+
- Docker + Docker Compose

## Setup

```bash
cp .env.example .env
docker compose up -d
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

In another terminal, run the worker:

```bash
npm run worker
```

The API runs on `http://localhost:3000` by default.

## API

### Create tournament

```http
POST /tournaments
Content-Type: application/json

{
  "name": "June Tournament",
  "startsAt": "2026-06-04T00:00:00.000Z",
  "endsAt": "2026-06-05T00:00:00.000Z"
}
```

When a tournament is created, the service schedules a BullMQ delayed job for `endsAt`.

### Ingest bet

```http
POST /bet
Content-Type: application/json

{
  "externalBetId": "bet_123456",
  "playerId": "player_42",
  "amount": 250,
  "currency": "USD",
  "createdAt": "2026-06-04T12:30:00.000Z"
}
```

Response example:

```json
{
  "ok": true,
  "status": "accepted",
  "acceptedTournamentIds": ["..."],
  "duplicateTournamentIds": []
}
```

### Leaderboard

```http
GET /tournaments/:id/leaderboard?limit=10&offset=0
```

Response example:

```json
{
  "tournamentId": "...",
  "limit": 10,
  "offset": 0,
  "total": 3,
  "players": [
    { "placement": 1, "playerId": "player_42", "score": 250 }
  ]
}
```

## Data model

### Tournament

Stores the tournament metadata and `finalizedAt` once the snapshot job succeeds.

### AcceptedBet

Stores only accepted bet events. The unique constraint on `(tournamentId, externalBetId)` provides the idempotency guarantee.

### FinalResult

Stores final player placements after `endsAt`.

## Redis model

Live leaderboard is stored in a sorted set:

```text
tournament:{tournamentId}:leaderboard
```

- member: `playerId`
- score: running sum of accepted bet amounts in cents

## Assumptions and tradeoffs

- A bet may count for every tournament whose time window contains `createdAt`. If overlapping tournaments are not allowed in the product, add a DB/application rule to prevent overlaps.
- Idempotency is enforced in Postgres with a unique constraint. Redis is updated only after the DB insert succeeds.
- The finalizer reads the Redis sorted set and writes a snapshot to Postgres. In a larger production setup, I would add monitoring, dead-letter alerts, and a reconciliation job that can rebuild Redis from `AcceptedBet` rows.
- Ties currently receive sequential placements according to Redis ordering. If true tied ranks are needed, the ranking algorithm should assign equal placements for equal scores.
- Currency is stored per accepted bet but scores are summed without conversion. This follows the task payload, but a real money system should either restrict one currency per tournament or convert amounts before scoring.

## Tests

```bash
npm test
```

Covered cases:

- valid bet ingestion updates the live leaderboard,
- duplicate `externalBetId` is idempotent and does not increase score twice,
- leaderboard ordering is score descending.
