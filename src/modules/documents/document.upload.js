import multer from 'multer';
import { AppError, BadRequestError } from '../../shared/errors/index.js';
import { ERROR_CODES } from '../../shared/constants/errorCodes.js';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // matches the bucket limit

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

export function uploadPdf(req, res, next) {
    upload.single('file')(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return next(new AppError({
                    statusCode: 413,
                    code: ERROR_CODES.PAYLOAD_TOO_LARGE,
                    message: 'PDF must be 25 MB or smaller',
                }));
            }
            return next(new BadRequestError('Upload failed: send one PDF in the "file" field'));
        }
        return next(err);
    });
}