import type { ContactId } from '@clinks/domain/ids';
import type { Appointment, Contact, Invoice, MailMessage, Task } from '@clinks/domain/types';
import type { ContactRole } from '@clinks/domain/contact-roles';
import { loadLabelCatalog, type LabelCatalog } from './contact-labels.ts';
import type { LabelId } from '@clinks/domain/ids';
import { contactPatch } from './contact-fields.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export interface ContactDetail {
	contact: Contact;
	appointments: Appointment[];
	invoices: Invoice[];
	mails: MailMessage[];
	tasks: Task[];
	/** The contact's roles the caller sees. */
	roles: ContactRole[];
	/** The label catalog the caller sees. */
	catalog: LabelCatalog;
	/** Every tag used on a contact of the tenant, for suggestions while tagging. */
	knownTags: string[];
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
	#workspace: Workspace;

	constructor(workspace: Workspace, id: ContactId) {
		this.#workspace = workspace;
		const { api, session } = workspace;
		this.resource = new Resource(
			workspace.db,
			['contacts', 'contactRoles', 'labelGroups', 'labels', 'appointments', 'invoices', 'mails', 'tasks'],
			async () => {
				const contact = await api.contacts.get(id);
				const [appointments, invoices, mails, tasks, everyone, roles, catalog] = await Promise.all([
					optional(session.can('calendar.read'), () => api.appointments.list((row) => row.contactId === id)),
					optional(session.can('finance.read') && session.hasModule('finance'), () =>
						api.invoices.list((row) => row.contactId === id),
					),
					optional(session.can('mail.read') && session.hasModule('mail'), () =>
						api.mails.list(
							(row) =>
								row.contactId === id ||
								(!!contact.email && (row.from === contact.email || row.to.includes(contact.email))),
						),
					),
					optional(session.can('planner.read') && session.hasModule('planner'), () =>
						api.tasks.list((row) => row.contactId === id),
					),
					api.contacts.list(),
					api.contactRoles.list((row) => row.contactId === id),
					loadLabelCatalog(workspace),
				]);
				return {
					contact,
					appointments: appointments.sort((left, right) => right.start.localeCompare(left.start)),
					invoices: invoices.sort((left, right) => right.issueDate.localeCompare(left.issueDate)),
					mails: mails.sort((left, right) => right.sentAt.localeCompare(left.sentAt)),
					tasks,
					roles: roles.map((row) => row.role),
					catalog,
					knownTags: [...new Set(everyone.flatMap((row) => row.tags))].sort((left, right) =>
						left.localeCompare(right, 'de'),
					),
				};
			},
		);
	}

	/** In-place edit of one master-data row. */
	saveField(contact: Contact, key: string, value: string, label: string) {
		return this.#workspace.patch(this.#workspace.api.contacts, contact, contactPatch(key, value), label);
	}

	saveLabels(contact: Contact, labels: LabelId[]) {
		return this.#workspace.patch(
			this.#workspace.api.contacts,
			contact,
			{ labels },
			this.#workspace.t('ui.ws.labels.title'),
		);
	}

	saveTags(contact: Contact, tags: string[]) {
		return this.#workspace.patch(
			this.#workspace.api.contacts,
			contact,
			{ tags },
			this.#workspace.t('ui.ws.field.tags'),
		);
	}

	async setArchived(contact: Contact, archived: boolean) {
		await this.#workspace.run(() => this.#workspace.api.contacts.update(contact.id, contact.revision, { archived }), {
			success: archived ? 'ui.ws.contacts.archived' : 'ui.ws.contacts.unarchived',
			successParams: { count: 1 },
		});
	}

	async remove(contact: Contact) {
		const api = this.#workspace.api.contacts;
		return this.#workspace.run(() => api.remove(contact.id), {
			success: 'ui.ws.contacts.deleted',
			successParams: { count: 1 },
			undo: () => api.restore(contact),
		});
	}
}
