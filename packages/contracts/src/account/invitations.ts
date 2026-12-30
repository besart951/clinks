import { z } from 'zod';
import { email, name, password, uuid } from './fields.ts';
import { sessionResponse } from './sign-in.ts';

export const inviteRequest = z.object({ email, roleId: uuid });
export const acceptInvitationRequest = z.object({
	firstName: name,
	lastName: name,
	/** Needed only when the invited address has no account yet. */
	password: password.optional(),
});

export const invitationDto = z.object({
	invitedBy: uuid,
	createdAt: z.iso.datetime(),
	id: uuid,
	email: z.string(),
	roleId: uuid,
	status: z.enum(['pending', 'accepted', 'revoked']),
	expiresAt: z.iso.datetime(),
});

export const invitationDetailsResponse = z.object({
	tenantName: z.string(),
	email: z.string(),
	roleName: z.string(),
	expiresAt: z.iso.datetime(),
	/** Whether the invited address already has an account (then it signs in instead of choosing a password). */
	hasAccount: z.boolean(),
});

export const acceptInvitationResponse = z.object({ tenantId: uuid, session: sessionResponse.optional() });

export type InvitationDetails = z.infer<typeof invitationDetailsResponse>;
