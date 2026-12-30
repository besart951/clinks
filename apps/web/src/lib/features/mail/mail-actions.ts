import type { MailMessage } from '@clinks/domain/mail';
import type { MailId } from '@clinks/domain/ids';
import { ApiError } from '../../data/api-error.ts';
import { inversePatch } from '../../data/record-changes.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { RunOptions } from '../../state/actions.ts';
import type { Workspace } from '../../workspace-context.ts';
import { ReadReceipts } from './read-receipts.ts';

export type MailActionContext = ScopedSource &
	Pick<Workspace, 'run'> & {
		readonly api: { mails: Pick<Workspace['api']['mails'], 'get' | 'update' | 'remove' | 'restore'> };
	};

function flags({ read, starred, folder, snoozedUntil }: MailMessage) {
	return { read, starred, folder, snoozedUntil: snoozedUntil ?? null };
}
type Flags = ReturnType<typeof flags>;
type Change = { id: MailId; before: Flags; after: Flags };
type Notice = Pick<RunOptions, 'success' | 'successParams'> & { undo?: boolean };

export class MailActions {
	readonly #scope: ReturnType<typeof sessionScope>;
	readonly #receipts: ReadReceipts;

	constructor(private readonly workspace: MailActionContext) {
		this.#scope = sessionScope(workspace);
		this.#receipts = new ReadReceipts(workspace.api.mails);
	}

	#check(rows: readonly MailMessage[]) {
		this.#scope.check();
		if (rows.some((row) => row.tenantId !== this.#scope.tenantId)) {
			throw new ApiError('unauthorized', this.workspace.t('error.unauthorized'));
		}
	}

	async markOpened(rows: MailMessage[], refresh: () => Promise<void>) {
		if (!this.#scope.active()) return;
		this.#check(rows);
		await this.#receipts.mark(rows, async () => {
			if (this.#scope.active()) await refresh();
		});
	}

	async remove(mails: MailMessage[]) {
		const api = this.workspace.api.mails;
		await this.workspace.run(
			async () => {
				this.#check(mails);
				for (const mail of mails) {
					await this.#receipts.revisionOf(mail);
					this.#scope.check();
					await api.remove(mail.id);
				}
			},
			{
				success: mails.length > 1 ? 'ui.ws.mail.deleted_many' : 'ui.ws.mail.deleted',
				successParams: { count: mails.length },
				undo: async () => {
					for (const mail of mails) {
						this.#scope.check();
						await api.restore(mail);
					}
				},
			},
		);
	}

	async update(mails: MailMessage[], patch: Partial<Flags>, notice: Notice = {}) {
		const fields = Object.keys(patch) as (keyof Flags)[];
		const changed = mails.filter((mail) => fields.some((key) => (mail[key] ?? null) !== patch[key]));
		if (!changed.length) return;
		const api = this.workspace.api.mails;
		await this.workspace.run(
			async () => {
				this.#check(changed);
				const applied: Change[] = [];
				for (const mail of changed) {
					this.#scope.check();
					const revision = await this.#receipts.revisionOf(mail);
					this.#scope.check();
					const saved = await api.update(mail.id, revision, patch);
					applied.push({ id: mail.id, before: flags(mail), after: flags(saved) });
				}
				return applied;
			},
			{
				success: notice.success,
				successParams: notice.successParams,
				undo: notice.undo ? (applied) => this.#undo(applied, patch) : undefined,
			},
		);
	}

	/** Check all fields before the first write. A star changed later can survive a folder undo. */
	async #undo(changes: readonly Change[], patch: Partial<Flags>) {
		const api = this.workspace.api.mails;
		const updates = [];
		for (const { id, before, after } of changes) {
			this.#scope.check();
			const current = await api.get(id);
			this.#check([current]);
			const previous = inversePatch(before, after, flags(current), patch);
			if (!previous) throw new ApiError('conflict', this.workspace.t('error.conflict'));
			if (Object.keys(previous).length) updates.push({ id, revision: current.revision, previous });
		}
		for (const { id, revision, previous } of updates) {
			this.#scope.check();
			await api.update(id, revision, previous);
		}
	}
}
