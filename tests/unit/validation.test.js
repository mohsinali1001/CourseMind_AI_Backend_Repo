import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
    registerSchema,
    loginSchema,
    refreshSchema,
    updateProfileSchema,
} from '../../src/modules/auth/auth.validation.js';
import {
    createCourseSchema,
    updateCourseSchema,
    listCoursesQuerySchema,
} from '../../src/modules/courses/course.validation.js';
import {
    idParamSchema,
    listQuerySchema,
    paginationQuerySchema,
} from '../../src/shared/validators/common.js';
import {
    listQuestionsQuerySchema,
    unmapParamSchema,
} from '../../src/modules/past-questions/pastQuestion.validation.js';

const validRegistration = {
    email: 'student@example.com',
    password: 'Passw0rd123',
    full_name: 'Test Student',
};

describe('registerSchema', () => {
    it('accepts valid input', () => {
        expect(registerSchema.safeParse(validRegistration).success).toBe(true);
    });

    it('trims and lowercases the email', () => {
        const result = registerSchema.parse({ ...validRegistration, email: '  Student@Example.COM ' });
        expect(result.email).toBe('student@example.com');
    });

    it('rejects an invalid email', () => {
        expect(registerSchema.safeParse({ ...validRegistration, email: 'not-an-email' }).success).toBe(false);
    });

    it.each([
        ['too short', 'Ab1'],
        ['no number', 'Passwordonly'],
        ['no letter', '12345678'],
        ['too long', `A1${'x'.repeat(80)}`],
    ])('rejects a password that is %s', (_label, password) => {
        expect(registerSchema.safeParse({ ...validRegistration, password }).success).toBe(false);
    });

    it('rejects a one-character name', () => {
        expect(registerSchema.safeParse({ ...validRegistration, full_name: 'A' }).success).toBe(false);
    });

    it('rejects unknown fields such as role (privilege escalation)', () => {
        expect(registerSchema.safeParse({ ...validRegistration, role: 'admin' }).success).toBe(false);
    });
});

describe('loginSchema', () => {
    it('accepts valid input', () => {
        expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
    });

    it('requires a password', () => {
        expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
    });

    it('rejects unknown fields', () => {
        expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x', admin: true }).success).toBe(false);
    });
});

describe('refreshSchema', () => {
    it('requires a refresh token', () => {
        expect(refreshSchema.safeParse({}).success).toBe(false);
        expect(refreshSchema.safeParse({ refresh_token: 'abc' }).success).toBe(true);
    });
});

describe('updateProfileSchema', () => {
    it('accepts a name change', () => {
        expect(updateProfileSchema.safeParse({ full_name: 'New Name' }).success).toBe(true);
    });

    it('accepts clearing the avatar', () => {
        expect(updateProfileSchema.safeParse({ avatar_url: null }).success).toBe(true);
    });

    it('rejects an empty object', () => {
        expect(updateProfileSchema.safeParse({}).success).toBe(false);
    });

    it('rejects a non-URL avatar', () => {
        expect(updateProfileSchema.safeParse({ avatar_url: 'not a url' }).success).toBe(false);
    });

    it('rejects the role field', () => {
        expect(updateProfileSchema.safeParse({ role: 'admin' }).success).toBe(false);
    });
});

describe('createCourseSchema', () => {
    it('accepts a title only', () => {
        expect(createCourseSchema.safeParse({ title: 'Data Structures' }).success).toBe(true);
    });

    it('trims text fields', () => {
        const result = createCourseSchema.parse({ title: '  Data Structures  ', course_code: ' CS-201 ' });
        expect(result.title).toBe('Data Structures');
        expect(result.course_code).toBe('CS-201');
    });

    it('turns blank optional fields into null', () => {
        const result = createCourseSchema.parse({ title: 'X', course_code: '', semester: '   ', description: '' });
        expect(result.course_code).toBeNull();
        expect(result.semester).toBeNull();
        expect(result.description).toBeNull();
    });

    it('requires a title', () => {
        expect(createCourseSchema.safeParse({}).success).toBe(false);
        expect(createCourseSchema.safeParse({ title: '   ' }).success).toBe(false);
    });

    it('enforces maximum lengths', () => {
        expect(createCourseSchema.safeParse({ title: 'x'.repeat(201) }).success).toBe(false);
        expect(createCourseSchema.safeParse({ title: 'x', course_code: 'x'.repeat(51) }).success).toBe(false);
        expect(createCourseSchema.safeParse({ title: 'x', description: 'x'.repeat(2001) }).success).toBe(false);
    });

    it('rejects user_id and other unknown fields', () => {
        expect(createCourseSchema.safeParse({ title: 'x', user_id: randomUUID() }).success).toBe(false);
        expect(createCourseSchema.safeParse({ title: 'x', created_at: '2020-01-01' }).success).toBe(false);
    });
});

describe('updateCourseSchema', () => {
    it('accepts a partial update', () => {
        expect(updateCourseSchema.safeParse({ semester: 'Spring 2027' }).success).toBe(true);
    });

    it('accepts null to clear a field', () => {
        expect(updateCourseSchema.parse({ course_code: null }).course_code).toBeNull();
    });

    it('rejects an empty object', () => {
        expect(updateCourseSchema.safeParse({}).success).toBe(false);
    });

    it('rejects a blank title', () => {
        expect(updateCourseSchema.safeParse({ title: '' }).success).toBe(false);
    });

    it('rejects unknown fields', () => {
        expect(updateCourseSchema.safeParse({ user_id: randomUUID() }).success).toBe(false);
    });
});

describe('listCoursesQuerySchema', () => {
    it('applies defaults', () => {
        expect(listCoursesQuerySchema.parse({})).toEqual({
            page: 1,
            limit: 10,
            sort_by: 'created_at',
            order: 'desc',
        });
    });

    it('coerces numeric strings from the query string', () => {
        const result = listCoursesQuerySchema.parse({ page: '2', limit: '5' });
        expect(result.page).toBe(2);
        expect(result.limit).toBe(5);
    });

    it('rejects invalid values', () => {
        expect(listCoursesQuerySchema.safeParse({ page: '0' }).success).toBe(false);
        expect(listCoursesQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
        expect(listCoursesQuerySchema.safeParse({ sort_by: 'password' }).success).toBe(false);
        expect(listCoursesQuerySchema.safeParse({ order: 'sideways' }).success).toBe(false);
    });
});

describe('common validators', () => {
    it('idParamSchema accepts a UUID and rejects other strings', () => {
        expect(idParamSchema.safeParse({ id: randomUUID() }).success).toBe(true);
        expect(idParamSchema.safeParse({ id: '123' }).success).toBe(false);
    });

    it('listQuerySchema trims the search term', () => {
        expect(listQuerySchema.parse({ search: '  algo  ' }).search).toBe('algo');
    });

    it('paginationQuerySchema caps the limit at 50', () => {
        expect(paginationQuerySchema.safeParse({ limit: '50' }).success).toBe(true);
        expect(paginationQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    });
});

describe('pastQuestions validation schemas', () => {
    it('listQuestionsQuerySchema accepts predicted_difficulty and rejects invalid or unknown fields', () => {
        expect(listQuestionsQuerySchema.safeParse({ predicted_difficulty: 'medium' }).success).toBe(true);
        expect(listQuestionsQuerySchema.safeParse({ predicted_difficulty: 'extreme' }).success).toBe(false);
        expect(listQuestionsQuerySchema.safeParse({ unknown_param: '1' }).success).toBe(false);
    });

    it('unmapParamSchema requires valid UUIDs for id and topicId and rejects unknown params', () => {
        expect(unmapParamSchema.safeParse({ id: randomUUID(), topicId: randomUUID() }).success).toBe(true);
        expect(unmapParamSchema.safeParse({ id: 'bad', topicId: randomUUID() }).success).toBe(false);
        expect(unmapParamSchema.safeParse({ id: randomUUID(), topicId: 'bad' }).success).toBe(false);
        expect(unmapParamSchema.safeParse({ id: randomUUID(), topicId: randomUUID(), extra: '1' }).success).toBe(false);
    });
});