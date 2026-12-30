import type { MessageInput, TeamMessage } from '@clinks/contracts/messaging/messages';
import { newId } from '@clinks/domain/ids';
import type { Workspace } from '../../workspace-context.ts';

type ChatContext = Pick<Workspace, 'teamMessages' | 't'> & { session: Pick<Workspace['session'], 'user' | 'tenantId'> };
export class TeamChatModel {
	rows = $state.raw<TeamMessage[]>([]);
	draft = $state('');
	error = $state('');
	busy = $state(false);
	target = $state.raw<TeamMessage | null>(null);
	before = $state<string>();
	#pending?: MessageInput;
	#workspace: ChatContext;
	#alive = true;
	constructor(workspace: ChatContext) {
		this.#workspace = workspace;
	}
	dispose() {
		this.#alive = false;
	}
	cancel() {
		this.target = null;
		this.draft = '';
		this.#pending = undefined;
	}
	#message() {
		const target = this.target;
		const recipientId = target?.recipientId
			? target.authorId === this.#workspace.session.user?.id
				? target.recipientId
				: target.authorId
			: null;
		const appointmentId = target?.appointmentId ?? null;
		const body = this.draft.trim();
		const prior = this.#pending;
		if (prior && prior.body === body && prior.recipientId === recipientId && prior.appointmentId === appointmentId)
			return prior;
		return (this.#pending = { id: newId(), body, recipientId, appointmentId });
	}
	async load(command: 'send' | 'read' | 'list' | 'older' | 'newest', id?: string) {
		const workspace = this.#workspace;
		if (this.busy || !workspace.teamMessages) return;
		const tenant = workspace.session.tenantId;
		const active = () => this.#alive && tenant === workspace.session.tenantId;
		this.busy = true;
		try {
			if (command === 'send') {
				await workspace.teamMessages.send(this.#message());
				if (!active()) return;
				this.cancel();
			} else if (command === 'read' && id) {
				await workspace.teamMessages.markRead(id);
				if (!active()) return;
			}
			const cursor =
				command === 'older'
					? this.rows.at(-1)?.id
					: command === 'newest' || command === 'send'
						? undefined
						: this.before;
			const result = await workspace.teamMessages.list(cursor);
			if (!active()) return;
			this.rows = result;
			this.before = cursor;
			this.error = '';
		} catch (e) {
			if (active()) this.error = e instanceof Error ? e.message : workspace.t('error.internal');
		} finally {
			this.busy = false;
		}
	}
}
