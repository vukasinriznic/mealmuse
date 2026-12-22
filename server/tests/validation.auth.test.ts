import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { api, prisma, registerUser, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const valid = { email: 'a@example.com', password: 'password123', name: 'Ana' };

describe('POST /api/auth/register validation', () => {
  it.each([
    ['missing body fields', {}],
    ['malformed email', { ...valid, email: 'not-an-email' }],
    ['empty email', { ...valid, email: '' }],
    ['password shorter than 8 characters', { ...valid, password: 'short' }],
    ['password longer than 72 characters (bcrypt limit)', { ...valid, password: 'a'.repeat(73) }],
    ['non-string password', { ...valid, password: 12345678 }],
    ['empty name', { ...valid, name: '   ' }],
    ['name longer than 100 characters', { ...valid, name: 'a'.repeat(101) }],
  ])('rejects %s with 400 and creates no user', async (_label, body) => {
    const res = await api().post('/api/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.message).toEqual(expect.any(String));
    expect(res.body.errors).toEqual(expect.any(Array));
    expect(await prisma.user.count()).toBe(0);
  });

  it('reports which field is invalid', async () => {
    const res = await api().post('/api/auth/register').send({ ...valid, password: 'short' });

    expect(res.body.errors[0].path).toBe('password');
  });

  it('trims the email before storing it', async () => {
    const res = await api().post('/api/auth/register').send({ ...valid, email: '  a@example.com  ' });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('a@example.com');
  });
});

describe('POST /api/auth/login validation', () => {
  it.each([
    ['missing fields', {}],
    ['non-string email', { email: { $ne: null }, password: 'password123' }],
    ['non-string password', { email: 'a@example.com', password: { $ne: null } }],
    ['empty password', { email: 'a@example.com', password: '' }],
  ])('rejects %s with 400', async (_label, body) => {
    const res = await api().post('/api/auth/login').send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.any(Array));
  });

  it('does not enforce the registration password rules on login', async () => {
    // Accounts created before validation existed may have short passwords.
    await prisma.user.create({
      data: { email: 'old@example.com', name: 'Old', password: await (await import('bcryptjs')).default.hash('abc', 10) },
    });

    const res = await api().post('/api/auth/login').send({ email: 'old@example.com', password: 'abc' });

    expect(res.status).toBe(200);
  });

  it('still works for a normally registered user', async () => {
    await registerUser('a@example.com', 'password123');
    const res = await api().post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' });

    expect(res.status).toBe(200);
  });
});
