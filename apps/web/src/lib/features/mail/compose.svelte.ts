import type { OwnSenderView } from '@clinks/contracts/mail';
import { placeholders } from '@clinks/domain/placeholders';
import type { StoredDocument } from '@clinks/domain/documents';
import type { MailMessage, MailTemplate } from '@clinks/domain/mail';
import { partyEmails, type PartyView } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';

type ComposeContext = Pick<Workspace, 'fieldErrors' | 'mailOutgoing' | 'message' | 'run' | 't'> & {
	readonly notify: Pick<Workspace['notify'], 'error' | 'success' | 'warning'>;
	readonly api: Pick<Workspace['api'], 'mails'>;
	readonly i18n: Pick<Workspace['i18n'], 'dateTime'>;
	readonly session: Pick<Workspace['session'], 'user'>;
};

/** What was sent, to open the form with it again after «undo send». */
interface SentMail {
	to: string[];
	subject: string;
	body: string;
	attachments: StoredDocument[];
	replyTo: MailMessage | null;
	senderId: string | null;
}

const placeholderPattern = new RegExp(`\\{(${placeholders.join('|')})\\}`);

/** Writing a new message, a reply or continuing a draft. */
export class ComposeModel {
	to = $state<string[]>([]);
	recipientInput = $state('');
	subject = $state('');
	body = $state('');
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	draft = $state.raw<MailMessage | null>(null);
	replyTo = $state.raw<MailMessage | null>(null);
	/** The senders the caller may use; empty: the platform address in their name. */
	senders = $state.raw<OwnSenderView[]>([]);
	senderId = $state<string | null>(null);
	attachments = $state.raw<StoredDocument[]>([]);
	#initial = $state('');
	#workspace: ComposeContext;
	readonly #reopen: () => void;

	dirty = $derived(
		this.attachments.length > 0 ||
			!!this.recipientInput.trim() ||
			JSON.stringify([this.to, this.subject, this.body]) !== this.#initial,
	);
	/** Placeholders are filled per recipient when sending; the form says so while the text has any. */
	usesPlaceholders = $derived(placeholderPattern.test(`${this.subject}\n${this.body}`));

	/** `reopen` shows the form again after «undo send», with what was sent. */
	constructor(workspace: ComposeContext, reopen: () => void = () => undefined) {
		this.#workspace = workspace;
		this.#reopen = reopen;
	}

	start(
		options: {
			to?: string[];
			subject?: string;
			body?: string;
			draft?: MailMessage | null;
			replyTo?: MailMessage | null;
		} = {},
	) {
		const reply = options.replyTo ?? null;
		this.draft = options.draft ?? null;
		this.replyTo = reply;
		this.to = options.draft?.to ?? options.to ?? (reply ? [reply.from] : []);
		this.subject = options.draft?.subject ?? options.subject ?? (reply ? `Re: ${reply.subject}` : '');
		this.body =
			options.draft?.body ??
			options.body ??
			(reply
				? `\n\n${this.#workspace.t('ui.ws.mail.quote_header', { name: reply.fromName, date: this.#workspace.i18n.dateTime(reply.sentAt) })}\n> ${reply.body.split('\n').join('\n> ')}`
				: '');
		this.recipientInput = '';
		this.fields = {};
		this.attachments = [];
		this.#initial = JSON.stringify([this.to, this.subject, this.body]);
		void this.#loadSenders();
	}

	async #loadSenders() {
		try {
			this.senders = await this.#workspace.mailOutgoing.senders();
		} catch {
			this.senders = [];
		}
		this.senderId = this.senders.find((sender) => sender.kind === 'personal')?.id ?? null;
	}

	attach(document: StoredDocument) {
		if (!this.attachments.some((candidate) => candidate.id === document.id))
			this.attachments = [...this.attachments, document];
	}

	detach(document: StoredDocument) {
		this.attachments = this.attachments.filter((candidate) => candidate.id !== document.id);
	}

	addRecipient(value = this.recipientInput) {
		const emails = value
			.split(/[,;\s]+/)
			.map((email) => email.trim())
			.filter(Boolean);
		this.to = [...new Set([...this.to, ...emails])];
		this.recipientInput = '';
	}

	removeRecipient(email: string) {
		this.to = this.to.filter((candidate) => candidate !== email);
	}

	/** The template as written: its placeholders stay and are filled for each recipient when sending. */
	applyTemplate(template: MailTemplate) {
		this.subject = template.subject;
		this.body = template.body;
	}

	/** One mail per recipient through the outbox; the draft, if any, is removed by the server. */
	async send(): Promise<boolean> {
		if (this.recipientInput.trim()) this.addRecipient();
		return this.#busy(async () => {
			const result = await this.#workspace.mailOutgoing.send({
				senderId: this.senderId,
				to: [...this.to],
				subject: this.subject,
				body: this.body,
				attachmentIds: this.attachments.map((document) => document.id),
				replyToId: this.replyTo?.id ?? null,
				draftId: this.draft?.id ?? null,
			});
			this.#initial = JSON.stringify([this.to, this.subject, this.body]);
			if (result.queued > 0) {
				const message =
					result.queued === 1
						? this.#workspace.t('ui.ws.mail.sent')
						: this.#workspace.t('ui.ws.mail.queued', { count: result.queued });
				const left = result.undoUntil ? Date.parse(result.undoUntil) - Date.now() : 0;
				const sent = this.#snapshot();
				this.#workspace.notify.success(
					message,
					left > 0
						? {
								duration: left,
								action: {
									label: this.#workspace.t('ui.ws.mail.undo_send'),
									onClick: () => this.#undoSend(result.outboxIds, sent),
								},
							}
						: undefined,
				);
			}
			if (result.suppressed.length > 0)
				this.#workspace.notify.warning(
					this.#workspace.t('ui.ws.mail.sent_suppressed', { addresses: result.suppressed.join(', ') }),
				);
		});
	}

	#snapshot(): SentMail {
		return {
			to: [...this.to],
			subject: this.subject,
			body: this.body,
			attachments: this.attachments,
			replyTo: this.replyTo,
			senderId: this.senderId,
		};
	}

	/** Takes the mails back and opens the form again with what was sent, unsaved, to change and send again. */
	async #undoSend(outboxIds: string[], sent: SentMail) {
		const taken = await this.#workspace.run(() => this.#workspace.mailOutgoing.cancel({ outboxIds }), {
			success: 'ui.ws.mail.send_undone',
		});
		if (!taken) return;
		Object.assign(this, { ...sent, draft: null, recipientInput: '', fields: {} });
		this.#initial = '';
		this.#reopen();
	}

	/** Drafts stay internal: a row under Entwürfe, synced like any other. */
	async saveDraft(contacts: PartyView[]): Promise<boolean> {
		if (this.recipientInput.trim()) this.addRecipient();
		return this.#busy(async () => {
			const user = this.#workspace.session.user!;
			const recipients = new Set(this.to.map((email) => email.toLowerCase()));
			const contact =
				contacts.find((candidate) => partyEmails(candidate).some((email) => recipients.has(email))) ?? null;
			const message = {
				folder: 'drafts' as const,
				from: user.email,
				fromName: `${user.firstName} ${user.lastName}`,
				to: [...this.to],
				subject: this.subject,
				body: this.body,
				sentAt: new Date().toISOString(),
				read: true,
				starred: false,
				partyId: contact?.id ?? this.replyTo?.partyId ?? null,
				messageId: null,
				delivery: null,
			};
			const api = this.#workspace.api.mails;
			if (this.draft) await api.update(this.draft.id, this.draft.revision, message);
			else this.draft = await api.create(message);
			this.draft = await api.get(this.draft.id);
			this.#initial = JSON.stringify([this.to, this.subject, this.body]);
			this.#workspace.notify.success(this.#workspace.t('ui.ws.mail.draft_saved'));
		});
	}

	async #busy(work: () => Promise<void>): Promise<boolean> {
		this.busy = true;
		this.fields = {};
		try {
			await work();
			return true;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			if (Object.keys(this.fields).length === 0) this.#workspace.notify.error(this.#workspace.message(error));
			return false;
		} finally {
			this.busy = false;
		}
	}
}
