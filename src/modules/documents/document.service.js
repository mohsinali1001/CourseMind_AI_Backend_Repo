
import { createHash, randomUUID } from 'node:crypto';
import { documentRepository as repo } from './document.repository.js';
import { courseService } from '../courses/course.service.js';
import { logger } from '../../config/logger.js';
import {
    getPagination,
    buildPaginationMeta,
    buildSearchPattern
} from '../../shared/utils/pagination.js';
import {
    BadRequestError,
    ConflictError,
    NotFoundError,
    ServiceUnavailableError,
} from '../../shared/errors/index.js';

const publicView = ({ storage_path, ...rest }) => rest;

async function getOwnedDocument({ db, user }, id) {
    const doc = await repo.findById(db, id);

    // user.id check: admins can read via RLS but get no access to a student's files.
    if (!doc || doc.user_id !== user.id) {
        throw new NotFoundError('Document not found');
    }

    return doc;
}

// Multer reads filenames as latin1; convert back so Urdu/accented names survive.
const fixFilename = (name) =>
    Buffer.from(name, 'latin1').toString('utf8').slice(0, 255);


export const documentService = {

    async upload(ctx, courseId, file, data) {

        await courseService.getOwned(ctx, courseId);

        if (!file) {
            throw new BadRequestError(
                'Attach a PDF in the "file" field'
            );
        }

        if (
            file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-'
        ) {
            throw new BadRequestError(
                'The file is not a valid PDF'
            );
        }

        const hash = createHash('sha256')
            .update(file.buffer)
            .digest('hex');

        if (
            await repo.findByHash(
                ctx.db,
                ctx.user.id,
                courseId,
                hash
            )
        ) {
            throw new ConflictError(
                'This file is already uploaded to this course'
            );
        }

        const filename = fixFilename(
            file.originalname || 'document.pdf'
        );

        const storagePath =
            `${ctx.user.id}/${courseId}/${randomUUID()}.pdf`;

        try {
            await repo.uploadFile(
                storagePath,
                file.buffer
            );
        } catch (err) {
            logger.error(
                { err },
                'Storage upload failed'
            );

            throw new ServiceUnavailableError(
                'File storage is temporarily unavailable'
            );
        }

        let doc;

        try {

            doc = await repo.insert({
                course_id: courseId,
                user_id: ctx.user.id,
                title: data.title ??
                    filename.replace(/\.pdf$/i, '').slice(0, 200),
                original_filename: filename,
                document_type: data.document_type,
                storage_path: storagePath,
                file_size_bytes: file.size,
                file_hash: hash,
                academic_year: data.academic_year ?? null,
                status: 'queued',
            });

            await repo.insertJob({
                document_id: doc.id,
                course_id: courseId,
                user_id: ctx.user.id,
                job_type: 'process_document',
                priority:
                    data.document_type === 'syllabus'
                        ? 50
                        : 100,
            });

        } catch (err) {

            // Roll back so there are no orphan files or rows.
            if (doc) {
                await repo.remove(doc.id).catch(() => {});
            }

            await repo.removeFile(storagePath).catch(() => {});

            throw err;
        }

        return doc;
    },


    async list(ctx, courseId, query) {

        await courseService.getOwned(ctx, courseId);

        const {
            page,
            limit,
            from,
            to
        } = getPagination(query);

        const {
            rows,
            total
        } = await repo.findManyByCourse(
            ctx.db,
            ctx.user.id,
            courseId,
            {
                from,
                to,
                search: buildSearchPattern(query.search),
                documentType: query.document_type,
                status: query.status,
            }
        );

        return {
            documents: rows,
            meta: buildPaginationMeta({
                page,
                limit,
                total
            })
        };
    },


    async getById(ctx, id) {

        return publicView(
            await getOwnedDocument(ctx, id)
        );
    },


    async getDownloadUrl(ctx, id) {

        const doc = await getOwnedDocument(ctx, id);

        try {

            return {
                url: await repo.signedUrl(
                    doc.storage_path,
                    doc.original_filename
                ),
                expires_in: 60
            };

        } catch (err) {

            logger.error(
                { err },
                'Signed URL failed'
            );

            throw new ServiceUnavailableError(
                'File storage is temporarily unavailable'
            );
        }
    },


    async retry(ctx, id) {

        const doc = await getOwnedDocument(ctx, id);

        if (doc.status !== 'failed') {
            throw new ConflictError(
                'Only failed documents can be retried'
            );
        }

        // The old failed job stays as history;
        // the unique index only blocks ACTIVE jobs.
        await repo.insertJob({
            document_id: doc.id,
            course_id: doc.course_id,
            user_id: doc.user_id,
            job_type: 'process_document',
        });

        return repo.update(
            doc.id,
            {
                status: 'queued',
                processing_error: null
            }
        );
    },


    async retryExtraction(ctx, id) {

        const doc = await getOwnedDocument(ctx, id);

        if (doc.status !== 'ready') {
            throw new ConflictError(
                'The document must finish processing before extraction can be rerun'
            );
        }

        const jobType =
            doc.document_type === 'syllabus'
                ? 'extract_syllabus_topics'
                : doc.document_type === 'past_paper'
                    ? 'extract_past_paper_questions'
                    : null;

        if (!jobType) {
            throw new BadRequestError(
                'Extraction rerun is only available for syllabus and past-paper documents'
            );
        }

        const idempotencyKey =
            `${doc.id}:${jobType}:${randomUUID()}`;

        await repo.insertJob({
            document_id: doc.id,
            course_id: doc.course_id,
            user_id: doc.user_id,
            job_type: jobType,
            priority:
                jobType === 'extract_syllabus_topics'
                    ? 60
                    : 70,
            idempotency_key: idempotencyKey,
        });

        return {
            document_id: doc.id,
            job_type: jobType,
            status: 'queued'
        };
    },


    async remove(ctx, id) {

        const doc = await getOwnedDocument(ctx, id);

        if (doc.status === 'processing') {
            throw new ConflictError(
                'Document is being processed. Try again in a moment.'
            );
        }

        // File first: if the row delete fails,
        // the user can simply retry the delete.
        try {

            await repo.removeFile(
                doc.storage_path
            );

        } catch (err) {

            logger.error(
                { err },
                'Storage delete failed'
            );

            throw new ServiceUnavailableError(
                'File storage is temporarily unavailable'
            );
        }

        await repo.remove(doc.id);

        // Cascades to jobs, chunks and mappings.
        return {
            id: doc.id
        };
    },

};
