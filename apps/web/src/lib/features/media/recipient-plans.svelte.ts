import type { PlanDesk, PlanView } from '@clinks/contracts/media-assignments';
import type { MediaScope } from '@clinks/domain/media';
import { addDays } from '@clinks/domain/dates';
import { InlineAction, type ActionContext } from '../../state/inline-action.svelte.ts';
import type { MediaAssignmentRepository } from '../../data/media/assignments.ts';
import { PlanAssignment } from './plan-assignment.svelte.ts';
import { PlanCommand } from './plan-command.ts';

interface PlanContext extends ActionContext {
	readonly mediaAssignments: Pick<MediaAssignmentRepository, 'desk' | 'invite' | 'change' | 'save'>;
	t(key: string): string;
}
interface Recipient {
	scope: MediaScope;
	recipient: string;
	version?: string;
}
type PlanEdit = { id: string; revision: number; action: 'extend' | 'revoke'; through: string };

export class RecipientPlansModel {
	readonly action: InlineAction;
	readonly #command = new PlanCommand();
	desk = $state.raw<PlanDesk | null>(null);
	form = $state.raw<PlanAssignment | null>(null);
	email = $state('');
	link = $state<string | null>(null);
	notice = $state('');
	operation = $state<PlanEdit | null>(null);

	constructor(
		private readonly source: PlanContext,
		private readonly owner: Recipient,
	) {
		this.action = new InlineAction(source);
	}

	get busy() {
		return this.action.busy || !!this.form?.action.busy;
	}
	get canAssign() {
		const { version } = this.owner;
		return !!(
			this.desk?.verified &&
			this.desk.enabled &&
			this.desk.options.length &&
			(!version || this.desk.options.some((o) => o.id === version))
		);
	}

	async #read() {
		const { scope, recipient, version } = this.owner;
		const desk = await this.source.mediaAssignments.desk(scope, recipient);
		if (!this.action.active) return;
		this.desk = desk;
		this.link = null;
		this.email = desk.addresses[0] ?? '';
		if (version && !desk.enabled) this.action.error = this.source.t('ui.ws.studio.disabled');
		else if (version && !this.canAssign && !desk.options.some((o) => o.id === version))
			this.action.error = this.source.t('ui.ws.studio.missing');
	}

	refresh() {
		if (this.busy) return;
		this.notice = '';
		return this.action.run(
			() => this.#read(),
			() => {
				this.operation = null;
			},
		);
	}

	selectEmail(email: string) {
		if (email === this.email) return;
		this.email = email;
		this.notice = '';
		this.link = null;
	}

	invite() {
		const { email, desk } = this;
		if (this.busy || !desk?.enabled || desk.verified || !desk.addresses.includes(email)) return;
		this.notice = '';
		this.link = null;
		return this.action.run(
			() => this.source.mediaAssignments.invite(this.owner.recipient, email),
			(link) => {
				if (this.email !== email) return;
				this.link = link;
				this.notice = this.source.t('ui.ws.media_plan.invited');
			},
		);
	}

	start(replaces: PlanView | null = null) {
		if (this.busy || !this.canAssign || !this.desk) return;
		this.close();
		const { source, owner } = this;
		this.form = new PlanAssignment(
			{
				session: source.session,
				message: (e) => source.message(e),
				save: (input) => source.mediaAssignments.save(owner.scope, owner.recipient, input),
				saved: () => {
					this.form = null;
					void this.action.run(
						() => this.#read(),
						() => this.#saved(),
					);
				},
			},
			{ ...this.desk, version: owner.version },
			replaces,
		);
	}

	close() {
		if (this.busy) return;
		this.form?.action.dispose();
		this.form = null;
	}

	#saved() {
		this.notice = this.source.t('ui.ws.media_plan.saved');
	}

	edit(plan: PlanView, action: PlanEdit['action']) {
		if (this.busy || plan.revoked) return;
		this.operation = {
			id: plan.id,
			revision: plan.revision,
			action,
			through: action === 'extend' ? addDays(plan.through, 1) : '',
		};
	}

	confirm() {
		const pending = this.operation;
		if (!pending) return;
		const { id, action, through, revision } = pending;
		return this.#change(id, action === 'extend' ? { action, revision, through } : { action, revision });
	}

	resend(plan: PlanView) {
		if (!plan.revoked) return this.#change(plan.id, { action: 'resend', revision: plan.revision });
	}

	#change(
		id: string,
		change: { action: 'extend'; through: string; revision: number } | { action: 'revoke' | 'resend'; revision: number },
	) {
		if (this.busy) return;
		const { scope, recipient } = this.owner;
		this.notice = '';
		return this.action.run(
			() => {
				const operationId = this.#command.identify({ id, ...change });
				return this.source.mediaAssignments.change(scope, recipient, id, { ...change, operationId });
			},
			async () => {
				this.#command.complete();
				this.operation = null;
				await this.#read();
				if (this.action.active) this.#saved();
			},
		);
	}

	dispose() {
		this.action.dispose();
		this.form?.action.dispose();
	}
}
