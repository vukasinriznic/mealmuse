import { Router } from 'express';
import { getMealPlan, addToMealPlan, removeFromMealPlan } from '../controllers/mealPlanController';
import { authMiddleware } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { addMealPlanSchema, mealPlanQuerySchema, mealPlanIdParamSchema } from '../validation/mealPlanSchemas';

const router = Router();

router.get('/', authMiddleware, validate({ query: mealPlanQuerySchema }), getMealPlan);
router.post('/', authMiddleware, validate({ body: addMealPlanSchema }), addToMealPlan);
router.delete('/:id', authMiddleware, validate({ params: mealPlanIdParamSchema }), removeFromMealPlan);

export default router;
