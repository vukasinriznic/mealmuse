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
