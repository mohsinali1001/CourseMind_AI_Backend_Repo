
import dotenv from 'dotenv';

dotenv.config();

const REQUIRED_VARIABLES = [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
];

const missing = REQUIRED_VARIABLES.filter((name) => !process.env[name]);

if (missing.length > 0) {
    throw new Error(
        `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill in the values.'
    );
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

const defaultLogLevel = isTest ? 'silent' : isProduction ? 'info' : 'debug';

const configuredPasswordResetRedirectUrl =
    process.env.PASSWORD_RESET_REDIRECT_URL?.trim();
const defaultPasswordResetRedirectUrl =
    `${(process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim()}/reset-password`;
const passwordResetRedirectUrl =
    configuredPasswordResetRedirectUrl || defaultPasswordResetRedirectUrl;

function sanitizeUrlForLog(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        return `${parsed.origin}${parsed.pathname}`;
    } catch {
        return rawUrl;
    }
}

if (!isTest) {
    const safeRedirectUrl = sanitizeUrlForLog(passwordResetRedirectUrl);
    if (!configuredPasswordResetRedirectUrl) {
        console.warn(
            `[env] PASSWORD_RESET_REDIRECT_URL is not set; falling back to ${safeRedirectUrl}`
        );
    }
    console.info(`[env] Password reset redirect URL: ${safeRedirectUrl}`);
}

export const env = Object.freeze({
    nodeEnv,
    isProduction,
    isTest,
    port: Number(process.env.PORT) || 5000,

    clientUrls: (process.env.CLIENT_URL || 'http://localhost:5173')
        .split(',')
        .map((url) => url.trim())
        .filter(Boolean),

    logLevel: process.env.LOG_LEVEL || defaultLogLevel,

    supabase: Object.freeze({
        url: process.env.SUPABASE_URL,
        anonKey: process.env.SUPABASE_ANON_KEY,
        serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    }),

    auth: Object.freeze({
        passwordResetRedirectUrl,
    }),

    // AI Service Configuration
    ai: Object.freeze({
        serviceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
        internalKey: process.env.AI_INTERNAL_KEY || '',
        timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 20000,
        mcqTimeoutMs: Number(process.env.AI_MCQ_TIMEOUT_MS) || 60000,
        dailyLimit: Number(process.env.DAILY_AI_LIMIT) || 100,
        mlTimeoutMs: Number(process.env.AI_ML_TIMEOUT_MS) || 60000,
        idempotencyWindowSeconds:
            Number(process.env.IDEMPOTENCY_WINDOW_SECONDS) || 120,
    }),
});
