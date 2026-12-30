import { z } from 'zod';

export const required = z.string().trim().min(1, { error: 'error.ws.required' });
export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'error.ws.invalid_date' });
export const uuid = z.uuid();
