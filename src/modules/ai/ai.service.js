
import { env } from '../../config/env.js';
import { courseService } from '../courses/course.service.js';
import { aiClient } from './ai.client.js';
import { aiActivityRepository } from './ai.activity.repository.js';

export const aiService = {

    // ==========================================
    // Topic Statistics
    // ==========================================

    async getTopicStats(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/topic-stats`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Phase 4: Chat
    // ==========================================

    async chat(ctx, courseId, payload) {
        // Verify that the authenticated user owns the course.
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/chat`,
            {
                user_id: ctx.user.id,
                question: payload.question,
                session_id: payload.session_id ?? null,
                depth: payload.depth ?? 'detailed',
                simplify: payload.simplify ?? false,
                include_examples: payload.include_examples ?? false,
            }
        );
    },


    async listChatSessions(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions`,
            {
                user_id: ctx.user.id,
                limit: 30,
            }
        );
    },


    async getChatSession(ctx, courseId, sessionId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions/${sessionId}`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Practice Questions and Sessions
    // ==========================================

    async generateQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/generate`,
            {
                user_id: ctx.user.id,
                ...payload,
            },
            {
                timeoutMs: env.ai.mcqTimeoutMs,
            }
        );
    },


    async listQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/questions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async startPractice(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Branch-Based Practice
    // ==========================================

    async startBranchPractice(ctx, courseId, topicId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/topics/${topicId}/branch-session`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitAttempt(ctx, courseId, sessionId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/attempts`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Step 5: Practice Session Report
    // ==========================================

    async getPracticeSessionReport(ctx, courseId, sessionId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/report`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Step 6: Format-Based Practice
    // ==========================================

    async generateFormatQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/generate`,
            {
                user_id: ctx.user.id,
                ...payload,
            },
            {
                timeoutMs: env.ai.mcqTimeoutMs,
            }
        );
    },


    async startFormatPractice(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitFormatAttempt(ctx, courseId, sessionId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/sessions/${sessionId}/attempts`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Intelligent Agents and Search Algorithms
    // ==========================================

    async getAgentDashboard(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/dashboard`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getPrerequisitePath(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/prerequisites/${topicId}`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getSyllabusSubtree(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/syllabus/${topicId}/subtree`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Study Plan
    // ==========================================

    async generateStudyPlan(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/generate`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getCurrentStudyPlan(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/current`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async completeStudyPlanItem(ctx, courseId, itemId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/complete`,
            {
                user_id: ctx.user.id,
                item_id: itemId,
            }
        );
    },


    async updateStudyPlanItem(ctx, courseId, itemId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.patch(
            `/internal/courses/${course.id}/agents/study-plan/items/${itemId}`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Quiz Duel
    // ==========================================

    async startQuizDuel(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/quiz-duel/start`,
            {
                user_id: ctx.user.id,
                topic_id: topicId,
            }
        );
    },


    async submitQuizDuelAnswer(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/quiz-duel/${payload.game_id}/answer`,
            {
                user_id: ctx.user.id,
                question_id: payload.question_id,
                selected_option_id: payload.selected_option_id,
                position: payload.position,
            }
        );
    },


    async getCourseDashboard(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/course-dashboard`,
            { user_id: ctx.user.id }
        );
    },

    async getActivityHistory(ctx, courseId, limit = 30) {
        const course = await courseService.getOwned(ctx, courseId);

        const [sessions, completedTasks] = await Promise.all([
            aiActivityRepository.getPracticeSessions(
                ctx.db,
                ctx.user.id,
                course.id,
                limit
            ),

            aiActivityRepository.getCompletedTasks(
                ctx.db,
                ctx.user.id,
                course.id,
                limit
            ),
        ]);

        const topicIds = [
            ...new Set([
                ...sessions.map(item => item.topic_id),
                ...completedTasks.map(item => item.topic_id),
            ].filter(Boolean)),
        ];

        const topics = await aiActivityRepository.getTopicNames(
            ctx.db,
            ctx.user.id,
            course.id,
            topicIds
        );

        const topicMap = new Map(
            topics.map(topic => [topic.id, topic.title])
        );

        const practiceActivities = sessions.map(session => ({
            id: session.id,
            activity_type: 'practice_session',
            title: session.topic_id
                ? `Practice: ${topicMap.get(session.topic_id) || 'Topic'}`
                : 'General practice session',
            topic_id: session.topic_id,
            topic_title: session.topic_id
                ? topicMap.get(session.topic_id) || null
                : null,
            status: session.status,
            total_questions: session.total_questions,
            correct_answers: session.correct_answers,
            accuracy_percentage: session.accuracy_percentage,
            activity_date: session.completed_at || session.started_at,
        }));

        const taskActivities = completedTasks.map(task => ({
            id: task.id,
            activity_type: 'revision_task',
            title: `${task.task_type || 'Revision'} completed`,
            topic_id: task.topic_id,
            topic_title: topicMap.get(task.topic_id) || null,
            task_type: task.task_type,
            estimated_minutes: task.estimated_minutes,
            status: 'done',
            planned_date: task.planned_date,
            activity_date: task.done_at || task.created_at,
        }));

        const activities = [
            ...practiceActivities,
            ...taskActivities,
        ];

        activities.sort((a, b) => {
            return new Date(b.activity_date) - new Date(a.activity_date);
        });

        return {
            course_id: course.id,
            total: activities.length,
            activities: activities.slice(0, limit),
        };
    },

};
