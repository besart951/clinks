import { z } from 'zod';
import { uuid } from './fields.ts';
import { userDto } from './profile.ts';
import { membershipDto, roleDto } from './team.ts';
import { tenantDto } from './tenant.ts';

export const meResponse = z.object({
	user: userDto,
	tenantId: uuid.nullable(),
	tenants: z.array(tenantDto),
	roles: z.array(roleDto),
	memberships: z.array(membershipDto),
});

export type MeResponse = z.infer<typeof meResponse>;
