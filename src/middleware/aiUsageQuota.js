
import { supabaseAdmin } from '../config/supabase.js';
import { TooManyRequestsError, DatabaseError } from '../shared/errors/index.js';
import { env } from '../config/env.js';

export async function aiUsageQuota(req, res, next) {
    try {
        if (!req.user?.id) {
            return next();
        }

        const { data, error } = await supabaseAdmin.rpc(
            'consume_ai_usage',
            {
                p_user_id: req.user.id,
                p_daily_limit: env.ai.dailyLimit,
            }
        );

        if (error) {
            throw new DatabaseError(error);
        }

        const result = Array.isArray(data) ? data[0] : data;

        if (!result?.allowed) {
            throw new TooManyRequestsError(
                'You have reached your daily AI usage limit. Try again tomorrow.'
            );
        }

        res.setHeader(
            'X-AI-Requests-Remaining',
            Math.max(0, env.ai.dailyLimit - result.requests_used)
        );

        return next();
    } catch (error) {
        return next(error);
    }
}
