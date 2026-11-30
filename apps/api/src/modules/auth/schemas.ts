import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Email is required.').max(254).email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128, 'Password is too long.'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).max(200).optional(),
});
