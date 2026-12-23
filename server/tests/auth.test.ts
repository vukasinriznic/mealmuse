import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { api, bearer, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('POST /api/auth/register', () => {
  it('creates a user and returns a token without exposing the password', async () => {
    const res = await api()
      .post('/api/auth/register')
      .send({ email: 'a@example.com', password: 'password123', name: 'Ana' });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(Number), email: 'a@example.com', name: 'Ana' });
    expect(res.body.token).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toContain('password123');
  });

  it('stores a bcrypt hash, not the plain password', async () => {
    await registerUser('a@example.com', 'password123');

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'a@example.com' } });
    expect(stored.password).not.toBe('password123');
    expect(await bcrypt.compare('password123', stored.password)).toBe(true);
  });

  it('rejects a duplicate email with 400', async () => {
    await registerUser('a@example.com');
    const res = await api()
      .post('/api/auth/register')
      .send({ email: 'a@example.com', password: 'other-password', name: 'Other' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('User already exists');
    expect(await prisma.user.count()).toBe(1);
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token for valid credentials', async () => {
    await registerUser('a@example.com', 'password123', 'Ana');
    const res = await api().post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'a@example.com', name: 'Ana' });
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('rejects a wrong password with 400', async () => {
    await registerUser('a@example.com', 'password123');
    const res = await api().post('/api/auth/login').send({ email: 'a@example.com', password: 'wrong-password' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid credentials');
    expect(res.body.token).toBeUndefined();
  });

  it('gives the same error for an unknown email (no account enumeration)', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'password123' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid credentials');
  });
});

describe('JWT', () => {
  it('carries the user id and expires in 7 days', async () => {
    const { token, user } = await registerUser();
    const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as jwt.JwtPayload;

    expect(decoded.userId).toBe(user.id);
    expect((decoded.exp as number) - (decoded.iat as number)).toBe(7 * 24 * 60 * 60);
  });

  it('is accepted by a protected endpoint', async () => {
    const { token } = await registerUser();
    const res = await api().get('/api/recipes/favorites/list').set(bearer(token));

    expect(res.status).toBe(200);
  });

  it('is rejected when signed with a different secret', async () => {
    const forged = jwt.sign({ userId: 1 }, 'some-other-secret');
    const res = await api().get('/api/recipes/favorites/list').set(bearer(forged));

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid token');
  });

  it('is rejected when expired', async () => {
    const expired = jwt.sign({ userId: 1 }, process.env.JWT_SECRET as string, { expiresIn: -10 });
    const res = await api().get('/api/recipes/favorites/list').set(bearer(expired));

    expect(res.status).toBe(401);
  });
});

describe('protected routes require a token', () => {
  const cases: Array<[string, string]> = [
    ['get', '/api/recipes/favorites/list'],
    ['post', '/api/recipes/favorites/toggle'],
    ['get', '/api/mealplan'],
    ['post', '/api/mealplan'],
    ['delete', '/api/mealplan/1'],
  ];

  it.each(cases)('%s %s returns 401 without a token', async (method, path) => {
    const res = await (api() as any)[method](path);

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('No token provided');
  });

  it('returns 401 for a malformed token', async () => {
    const res = await api().get('/api/mealplan').set(bearer('not-a-jwt'));

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid token');
  });
});
