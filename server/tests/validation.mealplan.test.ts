import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const valid = { date: '2026-03-10T00:00:00.000Z', mealType: 'Lunch', recipeId: 716429 };

describe('POST /api/mealplan validation', () => {
  it.each([
    ['missing fields', {}],
    ['unparseable date', { ...valid, date: 'not-a-date' }],
    ['numeric date', { ...valid, date: 20260310 }],
    ['unknown mealType', { ...valid, mealType: 'Brunch' }],
    ['lowercase mealType', { ...valid, mealType: 'lunch' }],
    ['string recipeId', { ...valid, recipeId: '716429' }],
    ['non-integer recipeId', { ...valid, recipeId: 1.5 }],
    ['zero recipeId', { ...valid, recipeId: 0 }],
    ['negative recipeId', { ...valid, recipeId: -3 }],
  ])('rejects %s with 400 and stores nothing', async (_label, body) => {
    const { token } = await registerUser();
    const res = await api().post('/api/mealplan').set(bearer(token)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.any(Array));
    expect(await prisma.mealPlan.count()).toBe(0);
  });

  it.each(['Breakfast', 'Lunch', 'Dinner'])('accepts mealType %s', async (mealType) => {
    const { token } = await registerUser();
    const res = await api().post('/api/mealplan').set(bearer(token)).send({ ...valid, mealType });

    expect(res.status).toBe(201);
  });

  it('accepts a date-only value', async () => {
    const { token } = await registerUser();
    const res = await api().post('/api/mealplan').set(bearer(token)).send({ ...valid, date: '2026-03-10' });

    expect(res.status).toBe(201);
  });

  it('checks the token before validating the body', async () => {
    const res = await api().post('/api/mealplan').send({});

    expect(res.status).toBe(401);
  });
});

describe('GET /api/mealplan validation', () => {
  it.each([
    ['missing both dates', {}],
    ['missing endDate', { startDate: '2026-03-01T00:00:00.000Z' }],
    ['unparseable startDate', { startDate: 'yesterday', endDate: '2026-03-31T00:00:00.000Z' }],
  ])('rejects %s with 400 instead of a server error', async (_label, query) => {
    const { token } = await registerUser();
    const res = await api().get('/api/mealplan').query(query).set(bearer(token));

    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/mealplan/:id validation', () => {
  it.each(['abc', '1.5', '-1', '0'])('rejects id "%s" with 400', async (id) => {
    const { token } = await registerUser();
    const res = await api().delete(`/api/mealplan/${id}`).set(bearer(token));

    expect(res.status).toBe(400);
  });
});
