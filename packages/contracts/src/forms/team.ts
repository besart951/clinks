import { z } from 'zod';
import { required } from './fields.ts';

export const roleSchema = z.object({ name: required }).loose();
export const invitationSchema = z.object({ email: z.email({ error: 'error.ws.invalid_email' }) }).loose();
