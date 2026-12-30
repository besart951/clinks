import { z } from 'zod';
import { contractScopes } from '@clinks/domain/contracts';
export const id = z.uuid();
export const title = z.string().trim().min(1).max(160);
export const short = z.string().trim().max(300);
export const key = z
	.string()
	.regex(/^[a-zA-Z0-9_-]{1,80}$/u)
	.refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
export const contractScope = z.enum(contractScopes);
export const locale = z.enum(['de-CH', 'en-US']);
