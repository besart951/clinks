import { z } from 'zod';
import { image, name, uuid } from './fields.ts';

const preferences = z.object({
	inApp: z.boolean(),
	email: z.boolean(),
	push: z.boolean(),
	digest: z.enum(['never', 'daily', 'weekly']),
});
export const profileUpdate = z
	.strictObject({
		firstName: name,
		lastName: name,
		locale: z.enum(['de-CH', 'en-US']),
		avatarDataUrl: image,
		notificationPreferences: preferences,
		mailSignature: z.string().max(1000),
	})
	.partial();
export const userDto = z.object({
	id: uuid,
	email: z.string(),
	firstName: z.string(),
	lastName: z.string(),
	avatarColor: z.string(),
	locale: z.string(),
	avatarDataUrl: image,
	notificationPreferences: preferences,
	mailSignature: z.string(),
	globalRole: z.literal('super_administrator').nullable(),
	emailVerified: z.boolean(),
	twoFactorEnabled: z.boolean(),
});

export type UserDto = z.infer<typeof userDto>;
