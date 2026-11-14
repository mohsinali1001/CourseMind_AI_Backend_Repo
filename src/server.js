import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

const server = app.listen(env.port, () => {
    logger.info(`CourseMind API listening on port ${env.port} (${env.nodeEnv})`);
});

server.on('error', (error) => {
    logger.fatal({ err: error }, 'Server failed to start');
    process.exit(1);
});

function shutdown(signal) {
    logger.info(`${signal} received, shutting down gracefully`);

    server.close(() => {
        logger.info('HTTP server closed');
        process.exit(0);
    });

    // Force exit if connections refuse to close.
    setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
    }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    process.exit(1);
});