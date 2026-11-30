import {
	companyOnlyKinds,
	insurerOf,
	linkRoleFor,
	linksOf,
	type ContactLinkKind,
	type LinkView,
} from '@clinks/domain/contact-links';
import type { ContactRole } from '@clinks/domain/contact-roles';
import type { ContactId } from '@clinks/domain/ids';
import type { Contact, ContactLink } from '@clinks/domain/types';
import { contactName } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { canSetRole } from './contact-roles.ts';

/** The label of each kind, and the reverse one («Hausärzt:in von …»); a new kind does not compile without both. */
export const linkKindLabels = {
	relative: { to: 'ui.ws.link.relative', of: 'ui.ws.link.relative_of' },
	emergency: { to: 'ui.ws.link.emergency', of: 'ui.ws.link.emergency_of' },
	gp: { to: 'ui.ws.link.gp', of: 'ui.ws.link.gp_of' },
	insurer: { to: 'ui.ws.link.insurer', of: 'ui.ws.link.insurer_of' },
	payer: { to: 'ui.ws.link.payer', of: 'ui.ws.link.payer_of' },
	guardian: { to: 'ui.ws.link.guardian', of: 'ui.ws.link.guardian_of' },
} as const satisfies Record<ContactLinkKind, { to: string; of: string }>;

export interface LinkRow extends LinkView {
	contact: Contact | undefined;
}

/** A contact's relationships both ways, with the contacts at the other end; adding and removing links. */
export class ContactLinksModel {
	readonly resource: Resource<{ links: ContactLink[]; contacts: Contact[] }>;
	#workspace: Workspace;
	#contactId: ContactId;
	#roles: () => readonly ContactRole[];

	constructor(
		workspace: Workspace,
		contactId: ContactId,
		/** The contact's roles, which decide the role a new link goes with. */
		roles: () => readonly ContactRole[],
	) {
		this.#workspace = workspace;
		this.#contactId = contactId;
		this.#roles = roles;
		this.resource = new Resource(workspace.db, ['contactLinks', 'contacts'], async () => {
			const [links, contacts] = await Promise.all([
				workspace.api.contactLinks.list((link) => link.contactId === contactId || link.linkedId === contactId),
				workspace.api.contacts.list(),
			]);
			return { links, contacts };
		});
	}

	connect() {
		return this.resource.connect();
	}

	get rows(): LinkRow[] {
		const data = this.resource.data;
		if (!data) return [];
		return linksOf(this.#contactId, data.links).map((view) => ({
			...view,
			contact: data.contacts.find((contact) => contact.id === view.other),
		}));
	}

	/** The contacts a new link can point at: everyone else, only organisations for an insurer. */
	candidates(kind: ContactLinkKind): Contact[] {
		const company = (companyOnlyKinds as readonly ContactLinkKind[]).includes(kind);
		return (this.resource.data?.contacts ?? []).filter(
			(contact) => contact.id !== this.#contactId && !contact.archived && (!company || contact.kind === 'company'),
		);
	}

	/** The insurer's name, for badges and the insurance section. */
	get insurer(): string {
		const data = this.resource.data;
		const id = data ? insurerOf(this.#contactId, data.links) : null;
		const contact = id && data?.contacts.find((row) => row.id === id);
		return contact ? contactName(contact) : '';
	}

	add(kind: ContactLinkKind, linkedId: ContactId, note: string) {
		const role = linkRoleFor(this.#roles(), (candidate) => canSetRole(this.#workspace, candidate));
		return this.#workspace.run(
			() =>
				this.#workspace.api.contactLinks.create({
					contactId: this.#contactId,
					linkedId,
					kind,
					role,
					note: note.trim(),
				}),
			{ success: 'ui.ws.link.added' },
		);
	}

	remove(link: ContactLink) {
		return this.#workspace.run(() => this.#workspace.api.contactLinks.remove(link.id), {
			success: 'ui.ws.link.removed',
			undo: () => this.#workspace.api.contactLinks.restore(link),
		});
	}
}
