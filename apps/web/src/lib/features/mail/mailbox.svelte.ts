import type { MailId } from '@clinks/domain/ids';
import type { MailFolder, MailMessage } from '@clinks/domain/mail';
import { emptyQuery, matchesMailQuery, parseMailQuery } from '@clinks/domain/mail-query';
import { threadKey, threads, waiting, type MailThread } from '@clinks/domain/mail-threads';
import { partyEmails, type PartyView } from '../../data/parties/directory.ts';
import { MailActions, type MailActionContext } from './mail-actions.ts';
import { mailboxData, type MailboxData, type MailboxQueries } from './mailbox-data.ts';
import type { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { rolesOf } from '../contacts/contact-roles.ts';

/** A folder, or «Zurückgestellt»: the snoozed mails of every folder until their time comes. */
export type MailView = MailFolder | 'snoozed';

type MailboxContext = MailboxQueries &
	MailActionContext & {
		readonly api: { tasks: Pick<Workspace['api']['tasks'], 'create'> };
		readonly i18n: Pick<Workspace['i18n'], 'dateTime'>;
	};

/** Folders, reading pane and the actions on a message. */
export class MailboxModel {
	readonly resource: Resource<MailboxData>;
	folder = $state<MailView>('inbox');
	/** The clock snoozed mails are measured against; `tick` moves it, so they come back while the page is open. */
	now = $state(new Date());
	selectedId = $state<MailId | null>(null);
	search = $state('');
	readonly #workspace: MailboxContext;
	readonly #actions: MailActions;
	constructor(workspace: MailboxContext) {
		this.#workspace = workspace;
		this.#actions = new MailActions(workspace);
		this.resource = mailboxData(workspace);
	}

	/** The folder's conversations, newest first; the search finds a conversation by any of its mails. */
	readonly threads: MailThread[] = $derived.by(() => {
		const query = parseMailQuery(this.search);
		const mails = (this.resource.data?.mails ?? []).filter((mail) => this.#inView(mail));
		return threads(mails).filter(
			(thread) => emptyQuery(query) || thread.mails.some((mail) => matchesMailQuery(mail, query)),
		);
	});
	/** Each conversation by the id of its newest mail, which stands for it in the list. */
	readonly #byLatest = $derived(new Map(this.threads.map((thread) => [thread.latest.id, thread])));

	/**
	 * Each contact outside the team with its e-mail addresses, to find who a mail is from or to. A colleague who
	 * wrote the mail or stands in Cc is not who it is with.
	 */
	readonly #addressed = $derived.by(() =>
		(this.resource.data?.contacts ?? [])
			.filter((contact) => !rolesOf(contact).includes('employee'))
			.map((contact) => ({ contact, emails: partyEmails(contact) })),
	);

	/** One entry per conversation: its newest mail. */
	get messages(): MailMessage[] {
		return this.threads.map((thread) => thread.latest);
	}

	/** The folder's conversation that `mail` stands for in the list. */
	threadFor(mail: MailMessage): MailThread | null {
		return this.#byLatest.get(mail.id) ?? null;
	}

	/** The mails of that conversation; just the mail when it stands alone. */
	threadOf(mail: MailMessage): MailMessage[] {
		return this.threadFor(mail)?.mails ?? [mail];
	}

	/** The whole conversation for the reading pane, across folders (received, sent, archived), oldest first. */
	conversation(mail: MailMessage): MailMessage[] {
		if (mail.folder === 'drafts') return [mail];
		const key = threadKey(mail);
		return (this.resource.data?.mails ?? [])
			.filter((candidate) => candidate.folder !== 'drafts' && threadKey(candidate) === key)
			.sort((left, right) => left.sentAt.localeCompare(right.sentAt));
	}

	get selected(): MailMessage | null {
		return this.resource.data?.mails.find((mail) => mail.id === this.selectedId) ?? null;
	}

	unread(view: MailView) {
		return (this.resource.data?.mails ?? []).filter((mail) => this.#inView(mail, view) && !mail.read).length;
	}

	count(view: MailView) {
		return (this.resource.data?.mails ?? []).filter((mail) => this.#inView(mail, view)).length;
	}

	tick() {
		this.now = new Date();
	}

	/** Snoozed mails wait under «Zurückgestellt», out of their folder; drafts are never snoozed. */
	#inView(mail: MailMessage, view: MailView = this.folder) {
		const snoozed = waiting(mail, this.now);
		return view === 'snoozed' ? snoozed && mail.folder !== 'drafts' : mail.folder === view && !snoozed;
	}

	/** The party the mail is filed under, else the first one with an address the mail came from or went to. */
	contactFor(mail: MailMessage): PartyView | null {
		const addresses = new Set([mail.from, ...mail.to].map((address) => address.toLowerCase()));
		return (
			this.resource.data?.contacts.find((contact) => contact.id === mail.partyId) ??
			this.#addressed.find(({ emails }) => emails.some((email) => addresses.has(email)))?.contact ??
			null
		);
	}

	/** Opens a conversation and marks its unread mails read. */
	async select(mail: MailMessage) {
		this.selectedId = mail.id;
		const unread = this.threadOf(mail).filter((row) => !row.read);
		if (unread.length === 0 || !this.#workspace.session.can('mail.write')) return;
		const ids = new Set(unread.map((row) => row.id));
		this.resource.patch((data) => ({
			...data,
			mails: data.mails.map((row) => (ids.has(row.id) ? { ...row, read: true } : row)),
		}));
		await this.#actions.markOpened(unread, () => this.resource.reload(true));
	}

	async setStar(mails: MailMessage[], starred: boolean) {
		await this.#actions.update(mails, { starred });
	}

	async setRead(mails: MailMessage[], read: boolean) {
		await this.#actions.update(mails, { read });
		if (!read && mails.some((mail) => mail.id === this.selectedId)) this.selectedId = null;
	}

	/** «Später erinnern» until then; null brings them back now. */
	async snooze(mails: MailMessage[], until: Date | null) {
		if (mails.some((mail) => mail.id === this.selectedId)) this.selectedId = null;
		await this.#actions.update(
			mails,
			{ snoozedUntil: until?.toISOString() ?? null },
			until
				? {
						success: 'ui.ws.mail.snoozed',
						successParams: { when: this.#workspace.i18n.dateTime(until.toISOString()) },
						undo: true,
					}
				: { success: 'ui.ws.mail.unsnoozed' },
		);
	}

	async moveTo(mails: MailMessage[], folder: MailFolder) {
		if (mails.some((mail) => mail.id === this.selectedId)) this.selectedId = null;
		await this.#actions.update(
			mails,
			{ folder },
			{
				success: mails.length > 1 ? 'ui.ws.mail.moved_many' : 'ui.ws.mail.moved',
				successParams: { folder: this.#workspace.t(`ui.ws.mail.folder.${folder}`), count: mails.length },
				undo: true,
			},
		);
	}

	async remove(mails: MailMessage[]) {
		if (mails.some((mail) => mail.id === this.selectedId)) this.selectedId = null;
		await this.#actions.remove(mails);
	}

	async toTask(mail: MailMessage) {
		const me = this.#workspace.session.user?.id;
		const task = await this.#workspace.run(
			() =>
				this.#workspace.api.tasks.create({
					title: mail.subject || this.#workspace.t('ui.ws.mail.no_subject'),
					description: `${mail.fromName} <${mail.from}>\n\n${mail.body}`,
					status: 'todo',
					priority: 'medium',
					assigneeIds: me ? [me] : [],
					dueDate: null,
					labels: ['Mail'],
					order: 0,
					partyId: this.contactFor(mail)?.id ?? null,
					checklist: [],
				}),
			{ success: 'ui.ws.mail.task_created' },
		);
		return task;
	}
}
