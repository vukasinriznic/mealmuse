import { z } from 'zod';

const isoDate = z.union([z.iso.datetime({ offset: true }), z.iso.date()], {
  error: 'Must be an ISO 8601 date',
});

// The client only offers these three slots.
export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner'] as const;

export const addMealPlanSchema = z.object({
  date: isoDate,
  mealType: z.enum(MEAL_TYPES, { error: 'mealType must be Breakfast, Lunch or Dinner' }),
  recipeId: z.number({ error: 'recipeId must be a number' }).int().positive('recipeId must be a positive integer'),
});

export const mealPlanQuerySchema = z.object({
  startDate: isoDate,
  endDate: isoDate,
});

export const mealPlanIdParamSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'id must be a positive integer'),
});
