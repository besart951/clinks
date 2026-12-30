import { permissions } from '@clinks/domain/modules';
import { z } from 'zod';
import { uuid } from './fields.ts';
import { userDto } from './profile.ts';

export const roleDto = z.object({
	id: uuid,
	tenantId: uuid,
	name: z.string(),
	kind: z.enum(['administrator', 'user', 'custom']),
	permissions: z.array(z.enum(permissions)),
	template: z.string().nullable(),
});

export const membershipDto = z.object({
	id: uuid,
	tenantId: uuid,
	userId: uuid,
	roleId: uuid,
	status: z.enum(['active', 'inactive']),
	jobTitle: z.string(),
});

export const memberUpdate = z
	.strictObject({
		roleId: uuid,
		status: z.enum(['active', 'inactive']),
		jobTitle: z.string().max(128),
		/** With `status: 'inactive'`: the person's future Spitex visits go back to the open visits. */
		releaseVisits: z.boolean(),
	})
	.partial();
export const roleUpdate = z.strictObject({
	id: uuid.nullable(),
	name: z.string().trim().min(1).max(128),
	permissions: z.array(z.enum(permissions)).max(permissions.length),
});
export const teamResponse = z.object({
	roles: z.array(roleDto),
	people: z.array(
		z.object({
			membership: membershipDto,
			user: userDto.pick({
				id: true,
				email: true,
				firstName: true,
				lastName: true,
				avatarColor: true,
				avatarDataUrl: true,
			}),
			/** Sign-in activity in this workspace; only for those who manage the team. */
			access: z.object({ lastActiveAt: z.iso.datetime().nullable(), devices: z.number().int() }).nullable(),
		}),
	),
});
export type TeamResponse = z.infer<typeof teamResponse>;
