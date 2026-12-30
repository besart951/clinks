import { type Tx } from '@clinks/db/scope';
import { type VacationStatus } from '@clinks/domain/vacations';
import { uuid } from '../../crypto.ts';
import { type MemberScope } from '../permissions.ts';
import { vacationAudience } from '@clinks/domain/vacation-decision';

export async function notify(tx: Tx, scope: MemberScope, userId: string, status: VacationStatus) {
	const { tenantId } = scope;
	const recipients =
		vacationAudience(status) === 'approvers'
			? (
					await tx
						.selectFrom('syncAccess')
						.select(['userId', 'readPermissions'])
						.where('tenantId', '=', tenantId)
						.execute()
				)
					.filter((r) => r.readPermissions.includes('time.approve'))
					.map((r) => r.userId)
			: [userId];

	const messages = recipients
		.filter((who) => who !== scope.userId)
		.map((who) => ({
			id: uuid(),
			tenantId,
			userId: who,
			kind: 'system',
			isRead: false,
			href: '/time?view=vacations',
			message: { key: `ui.ws.vacation.notice_${status}`, params: {} },
		}));
	if (messages.length) await tx.insertInto('notifications').values(messages).execute();
}
