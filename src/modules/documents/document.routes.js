
import { Router } from 'express';

import { documentController as c }
    from './document.controller.js';

import { authenticate }
    from '../../middleware/authenticate.js';

import { aiUsageQuota }
    from '../../middleware/aiUsageQuota.js';

import { validateRequest }
    from '../../middleware/validateRequest.js';

import {
    idParamSchema,
    courseIdParamSchema
} from '../../shared/validators/common.js';

import {
    uploadBodySchema,
    listDocumentsQuerySchema
} from './document.validation.js';

import { uploadPdf }
    from './document.upload.js';


const router = Router();


router.post(
    '/courses/:courseId/documents',
    authenticate,
    uploadPdf,
    validateRequest({
        params: courseIdParamSchema,
        body: uploadBodySchema
    }),
    aiUsageQuota,
    c.upload
);


router.get(
    '/courses/:courseId/documents',
    authenticate,
    validateRequest({
        params: courseIdParamSchema,
        query: listDocumentsQuerySchema
    }),
    c.list
);


router.get(
    '/documents/:id',
    authenticate,
    validateRequest({
        params: idParamSchema
    }),
    c.getById
);


router.get(
    '/documents/:id/download',
    authenticate,
    validateRequest({
        params: idParamSchema
    }),
    c.download
);


router.post(
    '/documents/:id/retry',
    authenticate,
    validateRequest({
        params: idParamSchema
    }),
    aiUsageQuota,
    c.retry
);


router.post(
    '/documents/:id/extraction/retry',
    authenticate,
    validateRequest({
        params: idParamSchema
    }),
    aiUsageQuota,
    c.retryExtraction
);


router.delete(
    '/documents/:id',
    authenticate,
    validateRequest({
        params: idParamSchema
    }),
    c.remove
);


export default router;
