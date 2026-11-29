import { pastQuestionRepository as repo } from './pastQuestion.repository.js';
import { topicRepository } from '../topics/topic.repository.js';
import { courseService } from '../courses/course.service.js';
import { getPagination, buildPaginationMeta } from '../../shared/utils/pagination.js';
import { BadRequestError, NotFoundError } from '../../shared/errors/index.js';

async function getOwnedQuestion({ db, user }, id) {
    const question = await repo.findById(db, id);
    if (!question || question.user_id !== user.id) throw new NotFoundError('Question not found');
    return question;
}

export const pastQuestionService = {
    async list(ctx, courseId, query) {
        await courseService.getOwned(ctx, courseId);
        const { page, limit, from, to } = getPagination(query);

        const { rows, total } = await repo.findManyByCourse(ctx.db, ctx.user.id, courseId, {
            from,
            to,
            search: query.search,
            reviewStatus: query.review_status,
            paperYear: query.paper_year,
            documentId: query.document_id,
            predicted_difficulty: query.predicted_difficulty,
        });

        const mappings = await repo.findMappings(ctx.db, rows.map((q) => q.id));
        const questions = rows.map((q) => ({
            ...q,
            topics: mappings
                .filter((m) => m.past_paper_question_id === q.id)
                .map(({ topic_id, mapping_method, confidence }) => ({ topic_id, mapping_method, confidence })),
        }));

        return { questions, meta: buildPaginationMeta({ page, limit, total }) };
    },

    async create(ctx, courseId, data) {
        await courseService.getOwned(ctx, courseId);

        const doc = await repo.findDocumentById(ctx.db, data.document_id);
        if (!doc || doc.user_id !== ctx.user.id || doc.course_id !== courseId) {
            throw new BadRequestError('Document not found in this course');
        }
        if (doc.document_type !== 'past_paper') {
            throw new BadRequestError('Document must be of type past_paper');
        }

        return repo.create(ctx.db, {
            ...data,
            paper_year: data.paper_year ?? doc.academic_year ?? null,
            course_id: courseId,
            user_id: ctx.user.id,
        });
    },

    async update(ctx, id, changes) {
        await getOwnedQuestion(ctx, id);
        const updated = await repo.update(ctx.db, id, changes);
        if (!updated) throw new NotFoundError('Question not found');
        return updated;
    },

    async remove(ctx, id) {
        await getOwnedQuestion(ctx, id);
        const removed = await repo.remove(ctx.db, id);
        if (!removed) throw new NotFoundError('Question not found');
        return { id: removed.id };
    },

    async mapTopic(ctx, questionId, topicId) {
        const question = await getOwnedQuestion(ctx, questionId);

        const topic = await topicRepository.findById(ctx.db, topicId);
        if (!topic || topic.user_id !== ctx.user.id || topic.course_id !== question.course_id) {
            throw new BadRequestError('Topic must belong to the same course as the question');
        }

        return repo.createMapping(ctx.db, {
            past_paper_question_id: question.id,
            topic_id: topic.id,
            user_id: ctx.user.id,
            mapping_method: 'manual',
        });
    },

    async unmapTopic(ctx, questionId, topicId) {
        await getOwnedQuestion(ctx, questionId);
        const removed = await repo.removeMapping(ctx.db, questionId, topicId);
        if (!removed) throw new NotFoundError('Mapping not found');
        return { id: removed.id };
    },

    async confirmTopicMapping(ctx, questionId, topicId) {
        await getOwnedQuestion(ctx, questionId);

        const mapping = await repo.findMapping(ctx.db, questionId, topicId, ctx.user.id);
        if (!mapping) throw new NotFoundError('Mapping not found');

        if (mapping.mapping_method === 'manual') {
            const { user_id: _userId, ...existing } = mapping;
            return existing;
        }

        const removed = await repo.removeMappingById(ctx.db, mapping.id);
        if (!removed) throw new NotFoundError('Mapping not found');

        try {
            return await repo.createMapping(ctx.db, {
                past_paper_question_id: questionId,
                topic_id: topicId,
                user_id: ctx.user.id,
                mapping_method: 'manual',
                confidence: null,
            });
        } catch (err) {
            await repo
                .createMapping(ctx.db, {
                    id: mapping.id,
                    past_paper_question_id: mapping.past_paper_question_id,
                    topic_id: mapping.topic_id,
                    user_id: mapping.user_id,
                    mapping_method: mapping.mapping_method,
                    confidence: mapping.confidence,
                    created_at: mapping.created_at,
                })
                .catch(() => {});
            throw err;
        }
    },
};