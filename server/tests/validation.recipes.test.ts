import { beforeEach, afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { api, bearer, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());
afterAll(() => prisma.$disconnect());

const stubFetch = () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('POST /api/recipes/favorites/toggle validation', () => {
  it.each([
    ['empty body', {}],
    ['string recipeId', { recipeId: 'abc' }],
    ['numeric string recipeId', { recipeId: '42' }],
    ['non-integer recipeId', { recipeId: 1.5 }],
    ['zero recipeId', { recipeId: 0 }],
    ['negative recipeId', { recipeId: -1 }],
    ['null recipeId', { recipeId: null }],
  ])('rejects %s with 400 and stores nothing', async (_label, body) => {
    const { token } = await registerUser();
    const res = await api().post('/api/recipes/favorites/toggle').set(bearer(token)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.any(Array));
    expect(await prisma.favorite.count()).toBe(0);
  });

  it('still accepts a valid recipeId', async () => {
    const { token } = await registerUser();
    const res = await api().post('/api/recipes/favorites/toggle').set(bearer(token)).send({ recipeId: 42 });

    expect(res.status).toBe(201);
  });

  it('checks the token before validating the body', async () => {
    const res = await api().post('/api/recipes/favorites/toggle').send({});

    expect(res.status).toBe(401);
  });
});

describe('GET /api/recipes/search validation', () => {
  it.each([
    ['non-numeric number', { number: 'abc' }],
    ['number below 1', { number: 0 }],
    ['number above 100', { number: 101 }],
    ['fractional number', { number: 1.5 }],
    ['query longer than 100 characters', { query: 'a'.repeat(101) }],
    ['cuisine longer than 100 characters', { cuisine: 'a'.repeat(101) }],
    ['diet longer than 100 characters', { diet: 'a'.repeat(101) }],
  ])('rejects %s with 400 and never calls Spoonacular', async (_label, query) => {
    const fetchMock = stubFetch();
    const res = await api().get('/api/recipes/search').query(query);

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a repeated query parameter', async () => {
    const fetchMock = stubFetch();
    const res = await api().get('/api/recipes/search?query=a&query=b');

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts what the client sends, including empty strings', async () => {
    stubFetch();
    const res = await api().get('/api/recipes/search').query({ query: '', cuisine: '', diet: '', number: 12 });

    expect(res.status).toBe(200);
  });

  it('accepts no parameters at all', async () => {
    stubFetch();
    const res = await api().get('/api/recipes/search');

    expect(res.status).toBe(200);
  });
});

describe('GET /api/recipes/:id validation', () => {
  it.each(['abc', '1.5', '0', '-4', '12abc', '..%2F..%2Fother'])('rejects id "%s" with 400', async (id) => {
    const fetchMock = stubFetch();
    const res = await api().get(`/api/recipes/${id}`);

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not shadow /favorites/list', async () => {
    const { token } = await registerUser();
    const res = await api().get('/api/recipes/favorites/list').set(bearer(token));

    expect(res.status).toBe(200);
  });
});
