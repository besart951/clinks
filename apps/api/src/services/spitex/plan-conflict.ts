import { ApiError } from '../../errors.ts';

export const conflict = () => new ApiError(409, 'error.conflict');

export function planningFailure(error: unknown): never {
	// A reserved or booked slot protects the therapist even during a concurrent assignment.
	if (error && typeof error === 'object' && 'code' in error && error.code === '23P01') throw conflict();
	throw error;
}
