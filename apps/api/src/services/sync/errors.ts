import { ApiError, forbidden } from '../../errors.ts';

/** A foreign key refused the write: a missing reference (23503), or since PostgreSQL 18 a restricted delete (23001). */
export const restricted: ReadonlySet<string> = new Set(['23001', '23503']);

export function rejectWrite(error: unknown): never {
	const code =
		error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
	if (code === '42501') throw forbidden();
	// A missing reference, a record others still need, or a second row where one is allowed (the same link twice).
	if (restricted.has(code ?? '') || code === '23505' || code === '23P01') throw new ApiError(409, 'error.conflict');
	if (code === '23502' || code === '23514' || code?.startsWith('22')) throw new ApiError(400, 'error.validation');
	throw error;
}
