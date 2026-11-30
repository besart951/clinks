import { splitStreet } from '@clinks/domain/address';
import { toast } from 'svelte-sonner';
import type { Contact } from '@clinks/domain/types';
import type { ContactRole } from '@clinks/domain/contact-roles';
import { saveRoles, visibleRoles } from './contact-roles.ts';
import { loadLabelCatalog, type LabelCatalog } from './contact-labels.ts';
import type { LabelId } from '@clinks/domain/ids';
import { emptyContact } from './empty-contact.ts';
import type { Draft } from '@clinks/contracts/repository';
import type { Workspace } from '../../workspace.svelte.ts';

/** Create or edit one contact; field errors come back localized from the mock API. */
export class ContactFormModel {
	value = $state<Draft<Contact>>(emptyContact());
	/** The contact's roles the caller sees; saving changes only those they may set. */
	roles = $state<ContactRole[]>([]);
	/** The workspace's label catalog, for the label fields. */
	catalog = $state<LabelCatalog | null>(null);
	/** The roles the contact has saved, so role-bound labels wait until the role exists. */
	#savedRoles: ContactRole[] = [];
	tagInput = $state('');
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#original: Contact | null = null;
	#initial = $state('');
	#workspace: Workspace;

	dirty = $derived(JSON.stringify([this.value, this.roles]) !== this.#initial);

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	get editing() {
		return this.#original !== null;
	}

	/** The roles the form offers: the ones the caller sees. */
	get offeredRoles(): ContactRole[] {
		return visibleRoles(this.#workspace);
	}

	start(contact: Contact | null, preset: Partial<Draft<Contact>> = {}, roles: readonly ContactRole[] = []) {
		this.#original = contact;
		this.value = contact ? structuredClone($state.snapshot(contact)) : { ...emptyContact(), ...preset };
		this.roles = [...roles];
		this.#initial = JSON.stringify([this.value, this.roles]);
		this.fields = {};
		this.tagInput = '';
		this.#savedRoles = [];
		if (contact) void this.#loadRoles(contact);
		void loadLabelCatalog(this.#workspace).then((catalog) => (this.catalog = catalog));
	}

	async #loadRoles(contact: Contact) {
		const entries = await this.#workspace.api.contactRoles.list((entry) => entry.contactId === contact.id);
		if (this.#original?.id !== contact.id) return;
		this.roles = entries.map((entry) => entry.role);
		this.#savedRoles = [...this.roles];
		this.#initial = JSON.stringify([this.value, this.roles]);
	}

	/** Leaves out labels of groups whose role the contact does not have saved yet. */
	#withoutPendingRoles(labels: LabelId[]): LabelId[] {
		const catalog = this.catalog;
		if (!catalog) return labels;
		return labels.filter((id) => {
			const option = catalog.byId.get(id);
			return !option?.role || this.#savedRoles.includes(option.role);
		});
	}

	/** Drops labels of groups for roles the contact no longer gets. */
	#dropOrphanLabels() {
		const catalog = this.catalog;
		if (!catalog) return;
		this.value.labels = this.value.labels.filter((id) => {
			const option = catalog.byId.get(id);
			return !option?.role || this.roles.includes(option.role) || !this.offeredRoles.includes(option.role);
		});
	}

	toggleRole(role: ContactRole, on: boolean) {
		this.roles = on ? [...new Set([...this.roles, role])] : this.roles.filter((candidate) => candidate !== role);
		this.#dropOrphanLabels();
	}

	addTag() {
		const tag = this.tagInput.trim();
		if (tag && !this.value.tags.includes(tag)) this.value.tags = [...this.value.tags, tag];
		this.tagInput = '';
	}

	removeTag(tag: string) {
		this.value.tags = this.value.tags.filter((candidate) => candidate !== tag);
	}

	async save(): Promise<Contact | null> {
		this.busy = true;
		this.fields = {};
		try {
			const api = this.#workspace.api.contacts;
			const draft = $state.snapshot(this.value) as Draft<Contact>;
			// «Bahnhofstrasse 57» typed or autofilled into the street gets its number moved over.
			if (!draft.address.houseNumber) draft.address = { ...draft.address, ...splitStreet(draft.address.street) };
			// A label of a group bound to a role is saved once the contact has the role (the API checks it).
			const wanted = draft.labels;
			draft.labels = this.#withoutPendingRoles(wanted);
			let saved = this.#original
				? await api.update(this.#original.id, this.#original.revision, draft)
				: await api.create(draft);
			await saveRoles(this.#workspace, saved.id, this.roles);
			if (wanted.length !== draft.labels.length) saved = await api.update(saved.id, saved.revision, { labels: wanted });
			this.#initial = JSON.stringify([this.value, this.roles]);
			return saved;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			if (Object.keys(this.fields).length === 0) toast.error(this.#workspace.message(error));
			return null;
		} finally {
			this.busy = false;
		}
	}
}
