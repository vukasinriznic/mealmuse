import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().trim().pipe(z.email('Invalid email address')),
  // bcrypt only hashes the first 72 bytes, so longer passwords are rejected instead of silently truncated.
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name must be at most 100 characters'),
});

// Login does not enforce the registration rules so accounts created before validation still work.
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required'),
  password: z.string().min(1, 'Password is required'),
});
