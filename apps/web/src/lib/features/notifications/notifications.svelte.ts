import { orderNoticeKey, plansOrders } from '@clinks/domain/order-notice';
import { sessionRoleCheck } from '../../data/parties/directory.ts';
import type { AppNotification } from '@clinks/domain/activity';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type NotificationsContext = Pick<Workspace, 'changes' | 'orderNotices' | 'run' | 't'> & {
	readonly api: Pick<Workspace['api'], 'notifications'>;
	readonly platform: Pick<Workspace['platform'], 'notifier'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule' | 'tenantId' | 'user'>;
};

/** The signed-in person's notifications, newest first. */
export class NotificationsModel {
	readonly resource: Resource<AppNotification[]>;
	#workspace: NotificationsContext;
	/** Unread notifications already announced; null until the first load, which announces nothing. */
	#announced: Set<string> | null = null;

	/** `announce: false` for a second view of the same list (the phone's tab bar), so nothing is announced twice. */
	constructor(workspace: NotificationsContext, { announce = true }: { announce?: boolean } = {}) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['notifications', 'memberships', 'roles', 'tenants'], async () => {
			const userId = workspace.session.user?.id;
			const rows = await workspace.api.notifications.list((row) => row.userId === userId);
			if (announce) this.#announce(rows.filter((n) => this.#visible(n)));
			return rows.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
		});
	}

	/** New unread notifications become system notifications while the app is in the background. */
	#announce(rows: AppNotification[]) {
		const unread = rows.filter((row) => !row.read);
		if (this.#announced) {
			for (const row of unread.filter((candidate) => !this.#announced!.has(candidate.id)))
				this.#workspace.platform.notifier.notify('CLinks', this.text(row));
		}
		this.#announced = new Set(unread.map((row) => row.id));
	}

	#visible(row: AppNotification) {
		const { session } = this.#workspace;
		return (
			row.userId === session.user?.id &&
			row.tenantId === session.tenantId &&
			(row.message.key !== orderNoticeKey || plansOrders(sessionRoleCheck(this.#workspace)))
		);
	}

	get rows() {
		return (this.resource.data ?? []).filter((n) => this.#visible(n));
	}

	/** Recheck access on the server, then verify the session again after each wait.
	 * A stale or reassigned notice must never open a file in another workspace. */
	async openTarget(notification: AppNotification) {
		if (!this.#visible(notification)) return null;
		let target = notification.href;
		if (notification.message.key === orderNoticeKey) {
			const file = await this.#workspace.run(() => this.#workspace.orderNotices.target(notification.id));
			if (!file || !this.#visible(notification)) return null;
			target = '/spitex/clients/' + encodeURIComponent(file.partyId) + '?section=order';
		}
		await this.markRead(notification);
		return this.#visible(notification) ? target : null;
	}

	get unread() {
		return this.rows.filter((notification) => !notification.read).length;
	}

	text(notification: AppNotification) {
		return this.#workspace.t(notification.message.key, notification.message.params);
	}

	async markRead(notification: AppNotification) {
		if (notification.read) return;
		this.resource.patch((rows) => rows.map((row) => (row.id === notification.id ? { ...row, read: true } : row)));
		await this.#workspace.run(() =>
			this.#workspace.api.notifications.update(notification.id, notification.revision, { read: true }),
		);
	}

	async markAllRead() {
		const unread = this.rows.filter((row) => !row.read);
		this.resource.patch((rows) => rows.map((row) => ({ ...row, read: true })));
		await this.#workspace.run(
			() =>
				Promise.all(
					unread.map((row) => this.#workspace.api.notifications.update(row.id, row.revision, { read: true })),
				),
			{ success: 'ui.ws.notifications.all_read' },
		);
	}
}
