import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';

export const app = express();

// Behind Render/Vercel proxies the real client IP is in X-Forwarded-For.
app.set('trust proxy', env.isProduction ? 1 : false);

app.use(
    pinoHttp({
        logger,
        genReqId: (req, res) => {
            const incoming = req.headers['x-request-id'];
            const id =
                typeof incoming === 'string' && incoming.length > 0 && incoming.length <= 100
                    ? incoming
                    : randomUUID();
            res.setHeader('X-Request-Id', id);
            return id;
        },
        customLogLevel: (_req, res, err) => {
            if (err || res.statusCode >= 500) return 'error';
            if (res.statusCode >= 400) return 'warn';
            return 'info';
        },
        autoLogging: {
            ignore: (req) => req.url === '/api/v1/health',
        },
    })
);

app.use(helmet());
const allowedOrigins = [
    'http://localhost:5173',
    'https://course-mind-ai-frontend-repo.vercel.app',
];

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            return callback(new Error('Not allowed by CORS'));
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
        exposedHeaders: ['X-AI-Requests-Remaining', 'Idempotency-Key', 'X-Request-Id'],
        credentials: true,
        maxAge: 600,
    })
);
app.use(express.json({ limit: '1mb' }));

app.use('/api/v1', apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);

export default app;