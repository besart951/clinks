import { z } from 'zod';
import { uuid } from './fields.ts';
import { recoveryCodesResponse } from './security.ts';
import { sessionResponse } from './sign-in.ts';

export const phonePairStart = z.object({ password: z.string().min(1).max(200), code: z.string().max(20).optional() });
export const phoneLink = z.object({ token: z.string().length(43) });
export const phonePair = phoneLink.extend({
	publicKey: z.string().min(300).max(900),
	proof: z.string().max(2000),
	label: z.string().trim().min(1).max(80),
});
export const pendingPhone = recoveryCodesResponse.extend({ id: uuid });
export const phoneConfirmation = z.object({ id: uuid, proof: z.string().max(2000) });
export const phoneDecision = z.object({
	nonce: z.string().length(43),
	proof: z.string().max(2000),
	answer: z.union([z.literal('deny'), z.string().regex(/^\d{2}$/)]),
});
export const phonePoll = z.object({ challengeId: uuid, secret: z.string().length(43) });
export const phoneStatus = z.object({
	awaitingConfirmation: z.boolean(),
	devices: z.array(z.object({ id: uuid, label: z.string(), current: z.boolean() })),
	requests: z.array(z.object({ nonce: z.string(), label: z.string(), expiresAt: z.iso.datetime() })),
});
export type PhoneStatus = z.infer<typeof phoneStatus>;
export const phoneResult = z.discriminatedUnion('status', [
	z.object({ status: z.literal('authenticated'), session: sessionResponse }),
	z.object({ status: z.enum(['denied', 'pending']) }),
]);
