
import { courseService } from '../courses/course.service.js';

import {
    practiceHistoryRepository,
} from './practiceHistory.repository.js';


async function buildAttemptDetails(
    db,
    attempt,
    session,
    userId,
    courseId
) {
    const question = await practiceHistoryRepository.findQuestion(
        db,
        attempt.question_id,
        userId,
        courseId
    );

    if (!question) return null;

    const topic = await practiceHistoryRepository.findTopic(
        db,
        question.topic_id,
        userId,
        courseId
    );

    const selectedOption =
        await practiceHistoryRepository.findSelectedOption(
            db,
            attempt.selected_option_id,
            attempt.question_id
        );

    const correctOption =
        await practiceHistoryRepository.findCorrectOption(
            db,
            attempt.question_id
        );

    return {
        attempt_id: attempt.id,

        session: {
            id: session.id,
            status: session.status,
            started_at: session.started_at,
            completed_at: session.completed_at,
        },

        question: {
            id: question.id,
            question_text: question.question_text,
            explanation: question.explanation,
            difficulty: question.difficulty,
        },

        topic: topic
            ? {
                id: topic.id,
                title: topic.title,
            }
            : null,

        answer: {
            selected_option: selectedOption
                ? {
                    id: selectedOption.id,
                    option_text: selectedOption.option_text,
                }
                : null,

            correct_option: correctOption
                ? {
                    id: correctOption.id,
                    option_text: correctOption.option_text,
                }
                : null,

            is_correct: attempt.is_correct,
        },

        response_time_seconds: attempt.response_time_seconds,
        answered_at: attempt.answered_at,
    };
}


async function getPracticeRecords(
    ctx,
    courseId,
    {
        incorrectOnly = false,
        page = 1,
        limit = 20,
    } = {}
) {
    // Confirm that the logged-in user can access this course.
    const course = await courseService.getById(ctx, courseId);

    const sessions =
        await practiceHistoryRepository.findSessionsByCourse(
            ctx.db,
            ctx.user.id,
            course.id
        );

    const sessionIds = sessions.map((session) => session.id);

    const sessionMap = new Map(
        sessions.map((session) => [session.id, session])
    );

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const result = await practiceHistoryRepository.findAttempts(
        ctx.db,
        ctx.user.id,
        sessionIds,
        {
            incorrectOnly,
            from,
            to,
        }
    );

    const records = [];

    for (const attempt of result.rows) {
        const session = sessionMap.get(attempt.session_id);

        if (!session) continue;

        const details = await buildAttemptDetails(
            ctx.db,
            attempt,
            session,
            ctx.user.id,
            course.id
        );

        if (details) {
            records.push(details);
        }
    }

    return {
        records,
        meta: {
            page,
            limit,
            total: result.total,
            total_pages: Math.ceil(result.total / limit),
        },
    };
}


export const practiceHistoryService = {

    // ==========================================
    // Task 11.1: Attempt History
    // ==========================================

    async getAttemptHistory(ctx, courseId, query) {
        return getPracticeRecords(
            ctx,
            courseId,
            {
                incorrectOnly: false,
                page: query.page,
                limit: query.limit,
            }
        );
    },


    // ==========================================
    // Task 11.2: Incorrect Questions
    // ==========================================

    async getIncorrectQuestions(ctx, courseId, query) {
        return getPracticeRecords(
            ctx,
            courseId,
            {
                incorrectOnly: true,
                page: query.page,
                limit: query.limit,
            }
        );
    },

};
