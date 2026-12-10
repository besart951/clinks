import type { AppNotification } from '@clinks/domain/activity';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** The signed-in person's notifications, newest first. */
export class NotificationsModel {
	readonly resource: Resource<AppNotification[]>;
	#workspace: Workspace;
	/** Unread notifications already announced; null until the first load, which announces nothing. */
	#announced: Set<string> | null = null;

	/** `announce: false` for a second view of the same list (the phone's tab bar), so nothing is announced twice. */
	constructor(workspace: Workspace, { announce = true }: { announce?: boolean } = {}) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['notifications'], async () => {
			const userId = workspace.session.user?.id;
			const rows = await workspace.api.notifications.list((row) => row.userId === userId);
			if (announce) this.#announce(rows);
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

	get unread() {
		return (this.resource.data ?? []).filter((notification) => !notification.read).length;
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
		const unread = (this.resource.data ?? []).filter((row) => !row.read);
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
