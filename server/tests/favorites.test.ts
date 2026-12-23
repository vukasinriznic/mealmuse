import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const toggle = (token: string, recipeId: number) =>
  api().post('/api/recipes/favorites/toggle').set(bearer(token)).send({ recipeId });

describe('favorites toggle', () => {
  it('adds a favorite on the first call and removes it on the second', async () => {
    const { token, user } = await registerUser();

    const added = await toggle(token, 42);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ userId: user.id, recipeId: 42 });
    expect(await prisma.favorite.count()).toBe(1);

    const removed = await toggle(token, 42);
    expect(removed.status).toBe(200);
    expect(removed.body.message).toBe('Removed from favorites');
    expect(await prisma.favorite.count()).toBe(0);
  });

  it('lists favorites newest first', async () => {
    const { token } = await registerUser();
    await toggle(token, 1);
    await toggle(token, 2);
    await toggle(token, 3);

    const res = await api().get('/api/recipes/favorites/list').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.map((f: { recipeId: number }) => f.recipeId)).toEqual([3, 2, 1]);
  });

  it('keeps favorites separate per user', async () => {
    const alice = await registerUser('alice@example.com');
    const bob = await registerUser('bob@example.com');
    await toggle(alice.token, 7);

    const bobList = await api().get('/api/recipes/favorites/list').set(bearer(bob.token));
    expect(bobList.body).toEqual([]);

    // Bob toggling the same recipe adds his own row instead of removing Alice's.
    const bobToggle = await toggle(bob.token, 7);
    expect(bobToggle.status).toBe(201);
    expect(await prisma.favorite.count()).toBe(2);
  });
});

describe('favorites uniqueness', () => {
  it('never stores more than one row per (user, recipe), even for concurrent toggles', async () => {
    const { token, user } = await registerUser();

    const responses = await Promise.all(Array.from({ length: 8 }, () => toggle(token, 42)));

    expect(responses.every((r) => r.status < 500)).toBe(true);
    expect(await prisma.favorite.count({ where: { userId: user.id, recipeId: 42 } })).toBeLessThanOrEqual(1);
  });

  it('never answers 5xx when many concurrent toggles race over several rounds', async () => {
    const { token, user } = await registerUser();

    // Start each round from a state where the favorite exists, so that concurrent
    // requests race on deleting it (a plain delete() would throw P2025 here).
    for (let round = 0; round < 10; round++) {
      await prisma.favorite.createMany({
        data: [{ userId: user.id, recipeId: 42 }],
        skipDuplicates: true,
      });

      const responses = await Promise.all(Array.from({ length: 20 }, () => toggle(token, 42)));

      const statuses = responses.map((r) => r.status);
      expect(statuses.filter((s) => s >= 500), `round ${round}: ${statuses.join(',')}`).toEqual([]);
      expect(await prisma.favorite.count({ where: { userId: user.id, recipeId: 42 } })).toBeLessThanOrEqual(1);
    }
  });

  it('rejects a duplicate row at the database level', async () => {
    const { user } = await registerUser();
    await prisma.favorite.create({ data: { userId: user.id, recipeId: 7 } });

    await expect(prisma.favorite.create({ data: { userId: user.id, recipeId: 7 } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });
});
