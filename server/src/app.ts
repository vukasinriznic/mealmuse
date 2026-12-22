import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes';
import recipeRoutes from './routes/recipeRoutes';
import mealPlanRoutes from './routes/mealPlanRoutes';

const app = express();

app.use(cors({
  origin: [
    'http://localhost:5173',
    'https://recipe-app-tau-gold-49.vercel.app',
    'https://recipe-app-git-main-vukasinriznics-projects.vercel.app',
    'https://mealmuse.vercel.app',
    'https://mealmuserecipe.vercel.app'
  ],
  credentials: true,
}));
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'Server is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api/recipes', recipeRoutes);
app.use('/api/mealplan', mealPlanRoutes);

export default app;
