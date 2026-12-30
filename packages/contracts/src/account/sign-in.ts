import { z } from 'zod';
import { code, email, name, password, uuid } from './fields.ts';

export const signUpRequest = z.object({ firstName: name, lastName: name, email, password });
export const signInRequest = z.object({ email, password: z.string().min(1).max(200) });
export const twoFactorRequest = z.object({
	challengeId: uuid,
	/** A 6-digit TOTP code or a recovery code (xxxx-xxxx-xxxx). */
	code: z.string().trim().min(6).max(20),
});
export const verifyEmailRequest = z.object({ verificationId: uuid, code });
export const resendVerificationRequest = z.object({ verificationId: uuid });
export const passwordResetRequest = z.object({ email });
export const passwordResetConfirm = z.object({ token: z.string().min(20).max(200), password });
export const refreshRequest = z.object({ refreshToken: z.string().min(20).max(200).optional() });
export const switchTenantRequest = z.object({ tenantId: uuid });
/** A signed-in device. The refresh token is in the body only for native clients; browsers get a cookie. */
export const sessionResponse = z.object({
	accessToken: z.string(),
	/** Stable through rotation, changes for a different sign-in or active workspace. Absent on older servers. */
	scopeKey: z.string().min(1).optional(),
	expiresAt: z.iso.datetime(),
	refreshToken: z.string().optional(),
});

export const signInResponse = z.discriminatedUnion('status', [
	z.object({ status: z.literal('authenticated'), session: sessionResponse }),
	z.object({
		status: z.literal('two_factor'),
		challengeId: uuid,
		phone: z.object({ number: z.string(), secret: z.string() }).optional(),
	}),
	z.object({ status: z.literal('verify_email'), verificationId: uuid }),
]);

export const verificationResponse = z.object({ verificationId: uuid });

export type SignUpRequest = z.input<typeof signUpRequest>;
export type SignInResponse = z.infer<typeof signInResponse>;
export type SessionResponse = z.infer<typeof sessionResponse>;
