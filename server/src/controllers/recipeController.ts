import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const SPOONACULAR_API_KEY = process.env.SPOONACULAR_API_KEY;
const SPOONACULAR_BASE_URL = 'https://api.spoonacular.com';

// Returns true if the upstream response was handled (an error was sent).
// Never answer 502/503 here: the client treats those as a Render cold start and retries for ~55s.
const rejectUpstreamError = (upstream: globalThis.Response, res: Response, fallbackMessage: string): boolean => {
  if (upstream.ok) return false;
  if (upstream.status === 402 || upstream.status === 429) {
    res.status(429).json({ message: 'Recipe provider quota exceeded. Try again later.' });
  } else if (upstream.status === 404) {
    res.status(404).json({ message: 'Recipe not found' });
  } else {
    res.status(500).json({ message: fallbackMessage });
  }
  return true;
};

export const searchRecipes = async (req: Request, res: Response) => {
  try {
    const { query, cuisine, diet, number = 12 } = req.query;

    const params = new URLSearchParams({
      apiKey: SPOONACULAR_API_KEY as string,
      number: number as string,
      addRecipeInformation: 'true',
      ...(query && { query: query as string }),
      ...(cuisine && { cuisine: cuisine as string }),
      ...(diet && { diet: diet as string }),
    });

    const response = await fetch(`${SPOONACULAR_BASE_URL}/recipes/complexSearch?${params}`);
    if (rejectUpstreamError(response, res, 'Error fetching recipes')) return;
    const data = await response.json();

    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching recipes' });
  }
};

export const getRecipeById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const response = await fetch(
      `${SPOONACULAR_BASE_URL}/recipes/${id}/information?apiKey=${SPOONACULAR_API_KEY}`
    );
    if (rejectUpstreamError(response, res, 'Error fetching recipe')) return;
    const data = await response.json();

    res.json(data);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching recipe' });
  }
};

export const toggleFavorite = async (req: AuthRequest, res: Response) => {
  try {
    const { recipeId } = req.body;
    const userId = req.userId as number;

    const existing = await prisma.favorite.findFirst({
      where: { userId, recipeId },
    });

    if (existing) {
      // deleteMany is idempotent: a concurrent request may already have removed the row,
      // and delete() would throw P2025 (record not found) and turn that into a 500.
      await prisma.favorite.deleteMany({ where: { id: existing.id } });
      return res.json({ message: 'Removed from favorites' });
    }

    const favorite = await prisma.favorite.create({
      data: { userId, recipeId },
    });

    res.status(201).json(favorite);
  } catch (error) {
    // A concurrent request inserted the same favorite first (unique constraint on userId + recipeId).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.json({ message: 'Already in favorites' });
    }
    res.status(500).json({ message: 'Server error' });
  }
};

export const getFavorites = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId as number;

    const favorites = await prisma.favorite.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    res.json(favorites);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};