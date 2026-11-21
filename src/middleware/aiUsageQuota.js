
import { supabaseAdmin } from '../config/supabase.js';
import { TooManyRequestsError, DatabaseError } from '../shared/errors/index.js';

const DAILY_AI_LIMIT = 100;

export async function aiUsageQuota(req, res, next) {
    try {
        if (!req.user?.id) {
            return next();
        }

        const { data, error } = await supabaseAdmin.rpc(
            'consume_ai_usage',
            {
                p_user_id: req.user.id,
                p_daily_limit: DAILY_AI_LIMIT,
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
            Math.max(0, DAILY_AI_LIMIT - result.requests_used)
        );

        return next();
    } catch (error) {
        return next(error);
    }
}
