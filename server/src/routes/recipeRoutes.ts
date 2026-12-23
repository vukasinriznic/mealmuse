import { Router } from 'express';
import { searchRecipes, getRecipeById, toggleFavorite, getFavorites } from '../controllers/recipeController';
import { authMiddleware } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { searchQuerySchema, recipeIdParamSchema, toggleFavoriteSchema } from '../validation/recipeSchemas';

const router = Router();

router.get('/search', validate({ query: searchQuerySchema }), searchRecipes);
router.get('/favorites/list', authMiddleware, getFavorites);
router.post('/favorites/toggle', authMiddleware, validate({ body: toggleFavoriteSchema }), toggleFavorite);
router.get('/:id', validate({ params: recipeIdParamSchema }), getRecipeById);

export default router;
