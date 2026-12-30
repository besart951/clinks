import type { Appointment } from '@clinks/domain/appointments';
import type { LabelId, PartyId, UserId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { MailMessage } from '@clinks/domain/mail';
import { canSetFacet } from '@clinks/domain/party-facets';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { Task } from '@clinks/domain/tasks';
import type { PartyReader } from '../../data/parties/directory.ts';
import {
	loadPartyView,
	partyEmails,
	partyTableNames,
	sessionRoleCheck,
	type PartyView,
} from '../../data/parties/directory.ts';
import type { PartyRestoration } from '../../data/parties/remove.ts';
import { removeParty } from '../../data/parties/remove.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { loadLabelCatalog, type LabelCatalog } from './contact-labels.ts';
import { rolesOf } from './contact-roles.ts';
import { savePartyField } from './contact-writes.ts';

type ContactDetailContext = PartyReader &
	Pick<Workspace, 'changes' | 'patch' | 'run' | 't'> & {
		readonly api: PartyRestoration &
			Pick<Workspace['api'], 'appointments' | 'invoices' | 'labelGroups' | 'labels' | 'mails' | 'tasks'>;
	};

export interface ContactDetail {
	contact: PartyView;
	linkedAccounts: Set<UserId>;
	appointments: Appointment[];
	invoices: Invoice[];
	mails: MailMessage[];
	tasks: Task[];
	/** The contact's roles the caller sees. */
	roles: PartyRole[];
	/** The label catalog the caller sees. */
	catalog: LabelCatalog;
}

async function optional<T>(enabled: boolean, load: () => Promise<T[]>): Promise<T[]> {
	if (!enabled) return [];
	try {
		return await load();
	} catch {
		return [];
	}
}

/** One contact with everything the other modules hold about them. */
export class ContactDetailModel {
	readonly resource: Resource<ContactDetail>;
	#workspace: ContactDetailContext;

	constructor(workspace: ContactDetailContext, id: PartyId) {
		this.#workspace = workspace;
		const { api, session } = workspace;
		this.resource = new Resource(
			workspace.changes,
			[...partyTableNames, 'labelGroups', 'labels', 'appointments', 'invoices', 'mails', 'tasks'],
			async () => {
				const contact = await loadPartyView(workspace, id);
				const emails = partyEmails(contact);
				const roles = rolesOf(contact);
				const [appointments, invoices, mails, tasks, catalog, linked] = await Promise.all([
					optional(session.can('calendar.read'), () => api.appointments.list((row) => row.partyId === id)),
					optional(session.can('finance.read') && session.hasModule('finance'), () =>
						api.invoices.list((row) => row.partyId === id),
					),
					optional(session.can('mail.read') && session.hasModule('mail'), () =>
						api.mails.list(
							(row) =>
								row.partyId === id ||
								emails.includes(row.from.toLowerCase()) ||
								row.to.some((address) => emails.includes(address.toLowerCase())),
						),
					),
					optional(session.can('planner.read') && session.hasModule('planner'), () =>
						api.tasks.list((row) => row.partyId === id),
					),
					loadLabelCatalog(workspace),
					roles.includes('employee') && canSetFacet('employee', sessionRoleCheck(workspace))
						? api.employeeFacets.list((row) => row.partyId !== id && row.userId !== null)
						: [],
				]);
				return {
					contact,
					appointments: appointments.sort((left, right) => right.start.localeCompare(left.start)),
					invoices: invoices.sort((left, right) => right.issueDate.localeCompare(left.issueDate)),
					mails: mails.sort((left, right) => right.sentAt.localeCompare(left.sentAt)),
					tasks,
					roles,
					linkedAccounts: new Set(linked.flatMap((facet) => (facet.userId ? [facet.userId] : []))),
					catalog,
				};
			},
		);
	}

	/** In-place edit of one master-data row. */
	saveField(contact: PartyView, key: string, value: string, label: string) {
		return savePartyField(this.#workspace, contact, { key, value, label });
	}

	saveLabels(contact: PartyView, labels: LabelId[]) {
		return this.#workspace.patch(
			this.#workspace.api.parties,
			contact.party,
			{ labels },
			this.#workspace.t('ui.ws.labels.title'),
		);
	}

	async setArchived(contact: PartyView, archived: boolean) {
		const { party } = contact;
		await this.#workspace.run(() => this.#workspace.api.parties.update(party.id, party.revision, { archived }), {
			success: archived ? 'ui.ws.contacts.archived' : 'ui.ws.contacts.unarchived',
			successParams: { count: 1 },
		});
	}

	async remove(contact: PartyView) {
		let restore: (() => Promise<void>) | undefined;
		return this.#workspace.run(
			async () => {
				restore = await removeParty(this.#workspace.api, contact, sessionRoleCheck(this.#workspace));
				return true;
			},
			{
				success: 'ui.ws.contacts.deleted_one',
				successParams: { name: contact.name },
				undo: () => restore?.() ?? Promise.resolve(),
			},
		);
	}
}
