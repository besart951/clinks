import { ApiError } from '../../errors.ts';

export const missing = () => new ApiError(404, 'error.ws.not_found');
export const conflict = () => new ApiError(409, 'error.booking.slot_unavailable');
