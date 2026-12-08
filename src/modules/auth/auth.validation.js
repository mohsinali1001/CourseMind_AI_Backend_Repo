
import { z } from 'zod';
import { nullableText } from '../../shared/validators/common.js';

const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address')
    .max(254, 'Email is too long');

const passwordSchema = z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z
    .object({
        email: emailSchema,
        password: passwordSchema,
        full_name: z
            .string()
            .trim()
            .min(2, 'Full name must be at least 2 characters')
            .max(150, 'Full name must be at most 150 characters'),
    })
    .strict();

export const loginSchema = z
    .object({
        email: emailSchema,
        password: z.string().min(1, 'Password is required').max(72),
    })
    .strict();

export const refreshSchema = z
    .object({
        refresh_token: z.string().min(1, 'Refresh token is required'),
    })
    .strict();

export const updateProfileSchema = z
    .object({
        full_name: z
            .string()
            .trim()
            .min(2, 'Full name must be at least 2 characters')
            .max(150, 'Full name must be at most 150 characters')
            .optional(),

        avatar_url: z
            .string()
            .trim()
            .url('Avatar must be a valid URL')
            .max(2048)
            .nullish(),

        program: z
            .string()
            .trim()
            .min(2)
            .max(150)
            .nullish(),

        semester: z
            .string()
            .trim()
            .min(1)
            .max(50)
            .nullish(),

        preferred_language: z
            .string()
            .trim()
            .min(2)
            .max(30)
            .optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
        message: 'Provide at least one field to update',
    });

// Re-exported so other modules never need to import zod helpers directly.
export { nullableText };

export const forgotPasswordSchema = z.object({
    email: emailSchema,
}).strict();

export const resetPasswordSchema = z
    .object({
        token_hash: z.string().trim().min(1, 'Token hash is required').optional(),
        access_token: z.string().trim().min(1, 'Access token is required').optional(),
        password: passwordSchema,
    })
    .strict()
    .superRefine((data, ctx) => {
        const hasTokenHash = Boolean(data.token_hash);
        const hasAccessToken = Boolean(data.access_token);

        if (!hasTokenHash && !hasAccessToken) {
            ctx.addIssue({
                code: 'custom',
                path: ['token_hash'],
                message: 'Either token_hash or access_token is required',
            });
            return;
        }

        if (hasTokenHash && hasAccessToken) {
            ctx.addIssue({
                code: 'custom',
                path: ['access_token'],
                message: 'Provide either token_hash or access_token, not both',
            });
        }
    });
