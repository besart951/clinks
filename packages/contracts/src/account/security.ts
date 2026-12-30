import { z } from 'zod';
import { code, password, uuid } from './fields.ts';

export const changePasswordRequest = z.object({ currentPassword: z.string().min(1).max(200), newPassword: password });
export const twoFactorCodeRequest = z.object({ code });
export const disableTwoFactorRequest = z.object({
	/** A 6-digit TOTP code or a recovery code (xxxx-xxxx-xxxx). */
	code: z.string().trim().min(6).max(20),
	password: z.string().min(1).max(200),
});
export const deviceSessionDto = z.object({
	id: uuid,
	device: z.string(),
	ip: z.string().nullable(),
	lastActiveAt: z.iso.datetime(),
	current: z.boolean(),
});

export const twoFactorSetupResponse = z.object({ secret: z.string(), otpauthUri: z.string() });
export const recoveryCodesResponse = z.object({ recoveryCodes: z.array(z.string()) });

export type DeviceSessionDto = z.infer<typeof deviceSessionDto>;
