import { describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.mock('../../src/modules/courses/course.repository.js', () => ({
    courseRepository: {
        findManyByUser: vi.fn(),
        findById: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        remove: vi.fn(),
    },
}));

import { courseRepository } from '../../src/modules/courses/course.repository.js';
import { courseService } from '../../src/modules/courses/course.service.js';
import { NotFoundError } from '../../src/shared/errors/index.js';

const db = { fake: 'client' };
const owner = { id: randomUUID(), role: 'user' };
const stranger = { id: randomUUID(), role: 'user' };
const admin = { id: randomUUID(), role: 'admin' };
const courseId = randomUUID();
const ownedCourse = { id: courseId, user_id: owner.id, title: 'Data Structures' };

describe('courseService.getById', () => {
    it('returns the course to its owner', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getById({ db, user: owner }, courseId)).resolves.toEqual(ownedCourse);
    });

    it('returns any course to an admin', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getById({ db, user: admin }, courseId)).resolves.toEqual(ownedCourse);
    });

    it('answers NotFound for a course owned by someone else', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getById({ db, user: stranger }, courseId)).rejects.toBeInstanceOf(
            NotFoundError
        );
    });

    it('answers NotFound for a course that does not exist', async () => {
        courseRepository.findById.mockResolvedValue(null);
        await expect(courseService.getById({ db, user: owner }, courseId)).rejects.toBeInstanceOf(
            NotFoundError
        );
    });
});

describe('courseService.getOwned', () => {
    it('returns the course to its owner', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getOwned({ db, user: owner }, courseId)).resolves.toEqual(ownedCourse);
    });

    it('rejects an admin for another user course with NotFound', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getOwned({ db, user: admin }, courseId)).rejects.toBeInstanceOf(
            NotFoundError
        );
    });

    it('rejects a stranger with NotFound', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        await expect(courseService.getOwned({ db, user: stranger }, courseId)).rejects.toBeInstanceOf(
            NotFoundError
        );
    });
});

describe('courseService.create', () => {
    it('always sets user_id from the authenticated user', async () => {
        courseRepository.create.mockResolvedValue({ id: courseId });

        await courseService.create({ db, user: owner }, { title: 'X', user_id: 'someone-else' });

        expect(courseRepository.create).toHaveBeenCalledWith(db, { title: 'X', user_id: owner.id });
    });
});

describe('courseService.update', () => {
    it('updates an owned course', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        courseRepository.update.mockResolvedValue({ ...ownedCourse, title: 'New' });

        const result = await courseService.update({ db, user: owner }, courseId, { title: 'New' });

        expect(courseRepository.update).toHaveBeenCalledWith(db, courseId, { title: 'New' });
        expect(result.title).toBe('New');
    });

    it('never touches the database for a foreign course', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);

        await expect(
            courseService.update({ db, user: stranger }, courseId, { title: 'Hacked' })
        ).rejects.toBeInstanceOf(NotFoundError);
        expect(courseRepository.update).not.toHaveBeenCalled();
    });

    it('throws NotFound if the row vanished before the update', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        courseRepository.update.mockResolvedValue(null);

        await expect(
            courseService.update({ db, user: owner }, courseId, { title: 'New' })
        ).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe('courseService.remove', () => {
    it('returns the deleted id', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);
        courseRepository.remove.mockResolvedValue({ id: courseId });

        await expect(courseService.remove({ db, user: owner }, courseId)).resolves.toEqual({ id: courseId });
    });

    it('never deletes a foreign course', async () => {
        courseRepository.findById.mockResolvedValue(ownedCourse);

        await expect(courseService.remove({ db, user: stranger }, courseId)).rejects.toBeInstanceOf(
            NotFoundError
        );
        expect(courseRepository.remove).not.toHaveBeenCalled();
    });
});

describe('courseService.list', () => {
    it('translates paging and sorting options for the repository and builds meta', async () => {
        courseRepository.findManyByUser.mockResolvedValue({ rows: [{ id: '1' }], total: 25 });

        const result = await courseService.list(
            { db, user: owner },
            { page: 2, limit: 10, search: 'algo', sort_by: 'title', order: 'asc' }
        );

        expect(courseRepository.findManyByUser).toHaveBeenCalledWith(db, owner.id, {
            from: 10,
            to: 19,
            search: 'algo',
            sortBy: 'title',
            order: 'asc',
        });
        expect(result.courses).toEqual([{ id: '1' }]);
        expect(result.meta).toMatchObject({ page: 2, total: 25, total_pages: 3, has_next: true });
    });
});