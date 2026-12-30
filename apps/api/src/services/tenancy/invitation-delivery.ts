import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { InvitationRow } from '@clinks/db/schema';
import { type Tx } from '@clinks/db/scope';
import { issueLink } from '../auth/one-time.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { invitationMail } from './invitation-mail.ts';

export interface InvitationDelivery {
	tenant: { name: string; logoDataUrl: string | null };
	email: string;
	roleName: string;
	token: string;
}

export async function issueInvitation(
	tx: Tx,
	invitation: InvitationRow,
	roleName: string,
	now: Date,
): Promise<InvitationDelivery> {
	const { tenantId, email, id: invitationId } = invitation;
	const { token } = await issueLink(tx, { purpose: 'invitation', invitationId, tenantId, now });
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'logoDataUrl'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	return { tenant, email, roleName, token };
}

export function invitationSender({ mailer, config }: Pick<Services, 'mailer'> & WithConfig<'WEB_ORIGIN'>) {
	return ({ email, tenant, roleName, token }: InvitationDelivery, locale: Caller['locale']) =>
		mailer.send({
			to: email,
			...invitationMail({
				locale,
				tenant: tenant.name,
				role: roleName,
				logo: tenant.logoDataUrl,
				link: webLink(config.WEB_ORIGIN, publicRoutes.invitation(token)),
			}),
		});
}
