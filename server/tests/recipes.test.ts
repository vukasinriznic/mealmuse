import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './helpers';

// The only thing mocked is the HTTP boundary to Spoonacular (global fetch).
const mockSpoonacular = (body: unknown, status = 200) => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GET /api/recipes/search', () => {
  it('forwards the filters and the server-side API key to Spoonacular', async () => {
    const fetchMock = mockSpoonacular({ results: [{ id: 1, title: 'Pasta' }], totalResults: 1 });

    const res = await api().get('/api/recipes/search').query({ query: 'pasta', cuisine: 'Italian', diet: 'vegan' });

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([{ id: 1, title: 'Pasta' }]);

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.origin + url.pathname).toBe('https://api.spoonacular.com/recipes/complexSearch');
    expect(url.searchParams.get('query')).toBe('pasta');
    expect(url.searchParams.get('cuisine')).toBe('Italian');
    expect(url.searchParams.get('diet')).toBe('vegan');
    expect(url.searchParams.get('number')).toBe('12');
    expect(url.searchParams.get('apiKey')).toBe('test-spoonacular-key');
  });

  it('does not require authentication', async () => {
    mockSpoonacular({ results: [] });
    const res = await api().get('/api/recipes/search');

    expect(res.status).toBe(200);
  });

  it('returns 500 when the upstream request fails at the network level', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const res = await api().get('/api/recipes/search');

    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Error fetching recipes');
  });
});

describe('GET /api/recipes/:id', () => {
  it('proxies the recipe information request', async () => {
    const fetchMock = mockSpoonacular({ id: 716429, title: 'Pasta with Garlic' });

    const res = await api().get('/api/recipes/716429');

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Pasta with Garlic');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.spoonacular.com/recipes/716429/information?apiKey=test-spoonacular-key'
    );
  });
});

describe('upstream (Spoonacular) error handling', () => {
  const quotaBody = { status: 'failure', code: 402, message: 'Your daily points limit has been reached.' };

  it('search maps an exhausted quota to 429 instead of returning the upstream body as 200', async () => {
    mockSpoonacular(quotaBody, 402);
    const res = await api().get('/api/recipes/search').query({ query: 'pasta' });

    expect(res.status).toBe(429);
    expect(res.body.message).toBe('Recipe provider quota exceeded. Try again later.');
    expect(res.body.results).toBeUndefined();
  });

  it('recipe details map an exhausted quota to 429', async () => {
    mockSpoonacular(quotaBody, 402);
    const res = await api().get('/api/recipes/716429');

    expect(res.status).toBe(429);
  });

  it('recipe details pass a 404 through as "not found"', async () => {
    mockSpoonacular({ status: 'failure', code: 404, message: 'not found' }, 404);
    const res = await api().get('/api/recipes/1');

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Recipe not found');
  });

  it('other upstream failures become 500, never 502/503', async () => {
    // The client treats 502/503 as a Render cold start and retries for ~55s.
    mockSpoonacular({ status: 'failure' }, 503);
    const res = await api().get('/api/recipes/search');

    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Error fetching recipes');
  });
});
