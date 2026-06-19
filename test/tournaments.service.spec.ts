import { TournamentsService } from '../src/tournaments/tournaments.service';

function createHarness() {
  const tournaments: any[] = [];
  const accepted = new Set<string>();
  const scores = new Map<string, Map<string, number>>();

  const prisma = {
    tournament: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `t_${tournaments.length + 1}`, finalizedAt: null, createdAt: new Date(), ...data };

        tournaments.push(row);

        return row;
      }),
      findMany: jest.fn(async ({ where }) =>
        tournaments.filter((t) => t.startsAt <= where.startsAt.lte && t.endsAt >= where.endsAt.gte),
      ),
      findUnique: jest.fn(async ({ where }) => tournaments.find((t) => t.id === where.id) ?? null),
      update: jest.fn(),
    },
    acceptedBet: {
      create: jest.fn(async ({ data }) => {
        const key = `${data.tournamentId}:${data.externalBetId}`;
        if (accepted.has(key)) {
          const err: any = new Error('duplicate');

          err.code = 'P2002';
          err.constructor = { name: 'PrismaClientKnownRequestError' };

          throw err;
        }
        accepted.add(key);
        return { id: `b_${accepted.size}`, ...data };
      }),
    },
    finalResult: { createMany: jest.fn() },
    $transaction: jest.fn(async (fn) => fn({ finalResult: { createMany: jest.fn() }, tournament: { update: jest.fn() } })),
  };

  const redis = {
    leaderboardKey: (id: string) => `lb:${id}`,
    client: {
      zincrby: jest.fn(async (key: string, amount: number, playerId: string) => {
        const board = scores.get(key) ?? new Map<string, number>();

        board.set(playerId, (board.get(playerId) ?? 0) + amount);
        scores.set(key, board);
      }),
      zrevrange: jest.fn(async (key: string, start: number, stop: number) => {
        const sorted = [...(scores.get(key) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]);
        const sliced = sorted.slice(start, stop === -1 ? undefined : stop + 1);
        return sliced.flatMap(([playerId, score]) => [playerId, String(score)]);
      }),
      zcard: jest.fn(async (key: string) => (scores.get(key) ?? new Map()).size),
    },
  };

  const queue = { add: jest.fn() };
  const service = new TournamentsService(prisma as any, redis as any, queue as any);
  
  return { service, prisma, redis, queue };
}

describe('TournamentsService', () => {
  it('ingests a valid bet and updates Redis leaderboard', async () => {
    const { service, redis } = createHarness();
    const startsAt = new Date('2026-06-04T00:00:00.000Z');
    const endsAt = new Date('2026-06-05T00:00:00.000Z');
    const tournament = await service.createTournament({ name: 'June', startsAt, endsAt });

    const result = await service.ingestBet({
      externalBetId: 'bet_1',
      playerId: 'player_1',
      amount: 250,
      currency: 'USD',
      createdAt: new Date('2026-06-04T12:00:00.000Z'),
    });

    expect(result.status).toBe('accepted');
    expect(result.acceptedTournamentIds).toEqual([tournament.id]);
    expect(redis.client.zincrby).toHaveBeenCalledWith(`lb:${tournament.id}`, 250, 'player_1');
  });

  it('handles duplicate externalBetId idempotently without incrementing score twice', async () => {
    const { service, redis } = createHarness();
    await service.createTournament({
      name: 'June',
      startsAt: new Date('2026-06-04T00:00:00.000Z'),
      endsAt: new Date('2026-06-05T00:00:00.000Z'),
    });
    const bet = {
      externalBetId: 'bet_1',
      playerId: 'player_1',
      amount: 250,
      currency: 'USD',
      createdAt: new Date('2026-06-04T12:00:00.000Z'),
    };

    await service.ingestBet(bet);
    const second = await service.ingestBet(bet);

    expect(second.status).toBe('duplicate');
    expect(redis.client.zincrby).toHaveBeenCalledTimes(1);
  });

  it('returns leaderboard ordered by score descending', async () => {
    const { service } = createHarness();
    const tournament = await service.createTournament({
      name: 'June',
      startsAt: new Date('2026-06-04T00:00:00.000Z'),
      endsAt: new Date('2026-06-05T00:00:00.000Z'),
    });

    await service.ingestBet({ externalBetId: 'bet_1', playerId: 'low', amount: 100, currency: 'USD', createdAt: new Date('2026-06-04T12:00:00.000Z') });
    await service.ingestBet({ externalBetId: 'bet_2', playerId: 'high', amount: 300, currency: 'USD', createdAt: new Date('2026-06-04T12:01:00.000Z') });
    await service.ingestBet({ externalBetId: 'bet_3', playerId: 'mid', amount: 200, currency: 'USD', createdAt: new Date('2026-06-04T12:02:00.000Z') });

    const leaderboard = await service.getLeaderboard(tournament.id, 10, 0);

    expect(leaderboard.players.map((p) => p.playerId)).toEqual(['high', 'mid', 'low']);
    expect(leaderboard.players.map((p) => p.placement)).toEqual([1, 2, 3]);
  });
});
