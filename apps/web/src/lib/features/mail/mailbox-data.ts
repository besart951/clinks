import type { MailMessage, MailTemplate } from '@clinks/domain/mail';
import { loadPartyViews, partyTableNames, type PartyReader, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

export type MailboxQueries = PartyReader &
	Pick<Workspace, 'changes'> & {
		readonly api: {
			mails: Pick<Workspace['api']['mails'], 'list'>;
			templates: Pick<Workspace['api']['templates'], 'list'>;
		};
	};

export interface MailboxData {
	mails: MailMessage[];
	contacts: PartyView[];
	templates: MailTemplate[];
}

export function mailboxData(workspace: MailboxQueries) {
	return new Resource(workspace.changes, ['mails', ...partyTableNames, 'templates'], async () => {
		const [mails, contacts, templates] = await Promise.all([
			workspace.api.mails.list(),
			workspace.session.can('contacts.read') ? loadPartyViews(workspace) : Promise.resolve([]),
			workspace.api.templates.list(),
		]);
		return { mails, contacts, templates };
	});
}
