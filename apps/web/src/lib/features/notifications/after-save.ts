import type { AppNotification } from '@clinks/domain/activity';
import type { TenantId, UserId } from '@clinks/domain/ids';
import type { Workspace } from '../../workspace-context.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';

export type NotificationSource = ScopedSource & {
	readonly api: Pick<Workspace['api'], 'notify'>;
	readonly notify: Pick<Workspace['notify'], 'success' | 'warning'>;
};

type Notice = Pick<AppNotification, 'kind' | 'message' | 'href'> & { recipients: readonly UserId[] };

/** Once the local write succeeds, a delivery failure must never invite a duplicate submission. */
export async function saveAndNotify<Row extends { tenantId: TenantId }>(
	source: NotificationSource,
	commit: () => Promise<Row>,
	notice: (saved: Row) => Notice | null,
	success?: string,
): Promise<Row | null> {
	const scope = sessionScope(source);
	const saved = await commit();
	if (!scope.active() || saved.tenantId !== scope.tenantId) return null;
	try {
		const message = notice(saved);
		if (message?.recipients.length) {
			await source.api.notify(message.recipients, message.kind, message.message, message.href);
		}
	} catch {
		if (!scope.active()) return null;
		source.notify.warning(source.t('ui.ws.notification.delivery_incomplete'));
		return saved;
	}
	if (!scope.active()) return null;
	if (success) source.notify.success(source.t(success));
	return saved;
}
