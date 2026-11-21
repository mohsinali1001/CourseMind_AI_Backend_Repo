import { supabaseAdmin } from '../../config/supabase.js';
import { aiClient } from '../ai/ai.client.js';
import { sendSuccess } from '../../shared/utils/response.js';

export const healthController = {
    async full(req, res) {
        const checks = {
            api: {
                status: 'healthy',
            },
        };

        // Database check.
        try {
            const { error } = await supabaseAdmin
                .from('courses')
                .select('id')
                .limit(1);

            if (error) throw error;

            checks.database = {
                status: 'healthy',
            };
        } catch {
            checks.database = {
                status: 'unhealthy',
            };
        }

        // AI service, worker, and provider configuration checks.
        try {
            const aiHealth = await aiClient.get('/internal/health/full');

            checks.ai_service = {
                status: aiHealth.status || 'unknown',
                checks: aiHealth.checks || {},
            };
        } catch {
            checks.ai_service = {
                status: 'unhealthy',
            };
        }

        const aiChecks = checks.ai_service.checks || {};

        const overallHealthy =
            checks.api.status === 'healthy' &&
            checks.database.status === 'healthy' &&
            checks.ai_service.status === 'healthy';

        return sendSuccess(res, {
            status: overallHealthy ? 'healthy' : 'degraded',
            checks,
        }, {
            status: overallHealthy ? 200 : 503,
        });
    },
};