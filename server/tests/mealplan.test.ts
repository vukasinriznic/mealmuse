import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const addMeal = (token: string, body: { date: string; mealType: string; recipeId: number }) =>
  api().post('/api/mealplan').set(bearer(token)).send(body);

describe('meal plan', () => {
  it('adds an entry for the authenticated user', async () => {
    const { token, user } = await registerUser();
    const res = await addMeal(token, { date: '2026-03-10T00:00:00.000Z', mealType: 'Lunch', recipeId: 716429 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ userId: user.id, mealType: 'Lunch', recipeId: 716429 });
    expect(new Date(res.body.date).toISOString()).toBe('2026-03-10T00:00:00.000Z');
  });

  it('returns only entries inside the date range, ordered by date', async () => {
    const { token } = await registerUser();
    await addMeal(token, { date: '2026-03-12T00:00:00.000Z', mealType: 'Dinner', recipeId: 3 });
    await addMeal(token, { date: '2026-03-09T00:00:00.000Z', mealType: 'Breakfast', recipeId: 1 });
    await addMeal(token, { date: '2026-03-20T00:00:00.000Z', mealType: 'Lunch', recipeId: 99 });

    const res = await api()
      .get('/api/mealplan')
      .query({ startDate: '2026-03-09T00:00:00.000Z', endDate: '2026-03-15T00:00:00.000Z' })
      .set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.map((m: { recipeId: number }) => m.recipeId)).toEqual([1, 3]);
  });

  it('deletes an entry owned by the user', async () => {
    const { token } = await registerUser();
    const created = await addMeal(token, { date: '2026-03-10T00:00:00.000Z', mealType: 'Lunch', recipeId: 5 });

    const res = await api().delete(`/api/mealplan/${created.body.id}`).set(bearer(token));

    expect(res.status).toBe(200);
    expect(await prisma.mealPlan.count()).toBe(0);
  });

  it('returns 404 when deleting an entry that does not exist', async () => {
    const { token } = await registerUser();
    const res = await api().delete('/api/mealplan/9999').set(bearer(token));

    expect(res.status).toBe(404);
  });
});

describe('meal plan isolation between users', () => {
  const range = { startDate: '2026-03-01T00:00:00.000Z', endDate: '2026-03-31T00:00:00.000Z' };

  it("does not return another user's entries", async () => {
    const alice = await registerUser('alice@example.com');
    const bob = await registerUser('bob@example.com');
    await addMeal(alice.token, { date: '2026-03-10T00:00:00.000Z', mealType: 'Lunch', recipeId: 1 });

    const res = await api().get('/api/mealplan').query(range).set(bearer(bob.token));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("cannot delete another user's entry", async () => {
    const alice = await registerUser('alice@example.com');
    const bob = await registerUser('bob@example.com');
    const created = await addMeal(alice.token, { date: '2026-03-10T00:00:00.000Z', mealType: 'Lunch', recipeId: 1 });

    const res = await api().delete(`/api/mealplan/${created.body.id}`).set(bearer(bob.token));

    expect(res.status).toBe(404);
    expect(await prisma.mealPlan.count()).toBe(1);
  });
});
