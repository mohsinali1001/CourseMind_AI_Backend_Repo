import { supabaseAdmin } from '../../src/config/supabase.js';
import { env } from '../../src/config/env.js';

/**
 * Sets today's AI request count for a user (0 removes the row).
 * Goes through the real consume_ai_usage function so the row gets the
 * database's own idea of "today" (no timezone guessing).
 */
export async function setAiUsage(userId, count) {
    const { error: deleteError } = await supabaseAdmin
        .from('ai_usage_daily')
        .delete()
        .eq('user_id', userId);

    if (deleteError) throw new Error(`setAiUsage: ${deleteError.message}`);
    if (count <= 0) return;

    const { error: rpcError } = await supabaseAdmin.rpc('consume_ai_usage', {
        p_user_id: userId,
        p_daily_limit: env.ai.dailyLimit,
    });

    if (rpcError) throw new Error(`setAiUsage: ${rpcError.message}`);

    if (count > 1) {
        const { error: updateError } = await supabaseAdmin
            .from('ai_usage_daily')
            .update({ request_count: count })
            .eq('user_id', userId);

        if (updateError) throw new Error(`setAiUsage: ${updateError.message}`);
    }
}

export async function getAiUsage(userId) {
    const { data, error } = await supabaseAdmin
        .from('ai_usage_daily')
        .select('request_count')
        .eq('user_id', userId)
        .order('usage_date', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) throw new Error(`getAiUsage: ${error.message}`);
    return data?.request_count ?? 0;
}
