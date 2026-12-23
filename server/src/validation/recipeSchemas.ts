import { z } from 'zod';

const filter = z.string().max(100, 'Must be at most 100 characters').optional();

// Empty strings are allowed: the client sends them for unset filters.
export const searchQuerySchema = z.object({
  query: filter,
  cuisine: filter,
  diet: filter,
  number: z.coerce.number({ error: 'number must be an integer' }).int().min(1).max(100, 'number must be at most 100').optional(),
});

export const recipeIdParamSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'id must be a positive integer'),
});

export const toggleFavoriteSchema = z.object({
  recipeId: z.number({ error: 'recipeId must be a number' }).int().positive('recipeId must be a positive integer'),
});
