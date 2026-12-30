import type { MailSenderInput, MailSenderView, MailSettingsView } from '@clinks/contracts/mail';
import type { DomainPurpose, SenderKind } from '@clinks/domain/mail-domains';
import type { Member } from '../../data/account.ts';
import type { MailAdministration } from '../../data/mail/settings.ts';
import { FormSubmission, type FormFeedback } from '../../state/form-submission.svelte.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type MailContext = FormFeedback &
	ScopedSource &
	Pick<Workspace, 'changes' | 'demo' | 'run'> & {
		readonly account: Pick<Workspace['account'], 'members'>;
		readonly mailSettings: MailAdministration;
		readonly platform: { files: Pick<Workspace['platform']['files'], 'copyText'> };
		readonly session: Pick<Workspace['session'], 'tenant'> & ScopedSource['session'];
	};

/** The sender dialog's fields; `id` null for a new sender. */
export type SenderDraft = MailSenderInput & { id: string | null };

/** Settings › E-Mail: sender domains with their DNS records, and the addresses mail goes out from. */
export class MailSettingsModel {
	readonly resource: Resource<{ settings: MailSettingsView; members: Member[] }>;
	domain = $state('');
	purpose = $state<DomainPurpose>('business');

	draft = $state<SenderDraft | null>(null);
	readonly #submission: FormSubmission;
	get busy() {
		return this.#submission.busy;
	}
	get draftErrors() {
		return this.#submission.fields;
	}
	get domainError() {
		return this.#submission.fields.domain ?? '';
	}
	readonly #workspace: MailContext;

	constructor(workspace: MailContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
		this.resource = new Resource(workspace.changes, ['mailDomains', 'mailSenders', 'mailFilingAddresses'], async () => {
			const [settings, team] = await Promise.all([
				workspace.mailSettings.settings(),
				workspace.account.members().catch(() => ({ members: [] as Member[] })),
			]);
			return { settings, members: team.members };
		});
	}

	get demo() {
		return this.#workspace.demo !== null;
	}

	async addDomain() {
		const { domain, purpose } = this;
		const current = () => this.domain === domain && this.purpose === purpose;
		const result = await this.#run(
			() => this.#workspace.mailSettings.addDomain({ domain, purpose }),
			undefined,
			current,
		);
		if (result && current()) this.domain = '';
	}

	checkDomain(id: string) {
		return this.#run(() => this.#workspace.mailSettings.checkDomain(id), 'ui.ws.mail_settings.checked');
	}

	removeDomain(id: string) {
		return this.#run(() => this.#workspace.mailSettings.removeDomain(id), 'ui.ws.mail_settings.domain_removed');
	}

	newSender(kind: SenderKind) {
		const tenant = this.#workspace.session.tenant;
		this.#submission.clear();
		this.draft = {
			id: null,
			kind,
			address: '',
			displayName: tenant?.name ?? '',
			replyTo: null,
			userId: kind === 'personal' ? (this.#workspace.session.user?.id ?? null) : null,
			signature: '',
			isDefault: kind !== 'personal',
		};
	}

	editSender(sender: MailSenderView) {
		const { active: _active, domainId: _domain, ...fields } = sender;
		this.#submission.clear();
		this.draft = { ...fields };
	}

	async saveSender() {
		const draft = this.draft;
		if (!draft || this.busy) return;
		const submitted = { ...draft };
		const { id, ...input } = submitted;
		const unchanged = () => this.draft === draft && JSON.stringify(draft) === JSON.stringify(submitted);
		const saved = await this.#run(
			() => this.#workspace.mailSettings.saveSender(id, { ...input, replyTo: input.replyTo || null }),
			undefined,
			unchanged,
		);
		if (!saved || this.draft !== draft) return;
		if (unchanged()) this.draft = null;
		else draft.id = saved.id;
	}

	removeSender(id: string) {
		return this.#run(() => this.#workspace.mailSettings.removeSender(id), 'ui.ws.mail_settings.sender_removed');
	}

	rotateFilingAddress() {
		return this.#run(() => this.#workspace.mailSettings.rotateFilingAddress(), 'ui.ws.mail_settings.filing_rotated');
	}

	copy(text: string) {
		return this.#workspace.run(() => this.#workspace.platform.files.copyText(text), {
			success: 'ui.ws.mail_settings.copied',
		});
	}

	async #run<T>(action: () => Promise<T>, success?: string, current = () => true) {
		if (this.busy) return null;
		const scope = sessionScope(this.#workspace);
		const saved = await this.#submission.record(
			async () => {
				const value = await action();
				if (!scope.active()) return null;
				await this.resource.reload(true);
				return { value };
			},
			(outcome) => scope.active() && (outcome === 'success' || current()),
		);
		if (!saved || !scope.active()) return null;
		if (success) this.#workspace.notify.success(this.#workspace.t(success));
		return saved.value;
	}
}
