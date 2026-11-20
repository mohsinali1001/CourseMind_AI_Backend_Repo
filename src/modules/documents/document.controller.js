
import { documentService } from './document.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

const context = (req) => ({
    db: req.db,
    user: req.user
});


export const documentController = {

    async upload(req, res) {

        const doc = await documentService.upload(
            context(req),
            req.validated.params.courseId,
            req.file,
            req.validated.body
        );

        return sendSuccess(
            res,
            doc,
            { status: 201 }
        );
    },


    async list(req, res) {

        const {
            documents,
            meta
        } = await documentService.list(
            context(req),
            req.validated.params.courseId,
            req.validated.query
        );

        return sendSuccess(
            res,
            documents,
            { meta }
        );
    },


    async getById(req, res) {

        return sendSuccess(
            res,
            await documentService.getById(
                context(req),
                req.validated.params.id
            )
        );
    },


    async download(req, res) {

        return sendSuccess(
            res,
            await documentService.getDownloadUrl(
                context(req),
                req.validated.params.id
            )
        );
    },


    async retry(req, res) {

        return sendSuccess(
            res,
            await documentService.retry(
                context(req),
                req.validated.params.id
            ),
            { status: 202 }
        );
    },


    async retryExtraction(req, res) {

        return sendSuccess(
            res,
            await documentService.retryExtraction(
                context(req),
                req.validated.params.id
            ),
            { status: 202 }
        );
    },


    async remove(req, res) {

        return sendSuccess(
            res,
            await documentService.remove(
                context(req),
                req.validated.params.id
            )
        );
    },

};
