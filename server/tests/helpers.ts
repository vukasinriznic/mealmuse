import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import app from '../src/app';

export const prisma = new PrismaClient();
export const api = () => request(app);

export const resetDb = async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "MealPlan", "Favorite", "User" RESTART IDENTITY CASCADE'
  );
};

export const registerUser = async (
  email = 'user@example.com',
  password = 'password123',
  name = 'Test User'
) => {
  const res = await api().post('/api/auth/register').send({ email, password, name });
  return { token: res.body.token as string, user: res.body.user as { id: number; email: string; name: string }, res };
};

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
