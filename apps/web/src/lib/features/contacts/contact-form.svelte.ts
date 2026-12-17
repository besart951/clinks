import { toast } from 'svelte-sonner';
import type { LabelId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { PartyView } from '../../data/parties.ts';
import { createParty, emptyPartyForm, partyFormOf, updateParty, type PartyFormValue } from '../../data/party-writes.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { loadLabelCatalog, type LabelCatalog } from './contact-labels.ts';
import { rolesOf, saveRoles, visibleRoles } from './contact-roles.ts';

/** Create or edit one contact; field errors come back localized. */
export class ContactFormModel {
	/** The list that started creation determines the role needed to find the record there. */
	careRole = $state<'patient' | 'client' | null>(null);
	value = $state<PartyFormValue>(emptyPartyForm());
	/** The contact's roles the caller sees; saving changes only those they may set. */
	roles = $state<PartyRole[]>([]);
	/** The workspace's label catalog, for the label fields. */
	catalog = $state<LabelCatalog | null>(null);
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#original: PartyView | null = null;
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
	get offeredRoles(): PartyRole[] {
		return visibleRoles(this.#workspace).filter((role) => role !== this.careRole);
	}

	start(contact: PartyView | null, preset: Partial<PartyFormValue> = {}, careRole: 'patient' | 'client' | null = null) {
		this.#original = contact;
		this.value = contact ? partyFormOf(contact) : { ...emptyPartyForm(), ...preset };
		this.careRole = contact ? null : careRole;
		this.roles = contact ? rolesOf(contact) : careRole ? [careRole] : [];
		this.#initial = JSON.stringify([this.value, this.roles]);
		this.fields = {};
		void loadLabelCatalog(this.#workspace).then((catalog) => (this.catalog = catalog));
	}

	/** Leaves out labels of groups whose role the contact does not have saved yet. */
	#withoutPendingRoles(labels: LabelId[]): LabelId[] {
		const catalog = this.catalog;
		if (!catalog) return labels;
		const saved = this.#original ? rolesOf(this.#original) : [];
		return labels.filter((id) => {
			const option = catalog.byId.get(id);
			return !option?.role || saved.includes(option.role);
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

	toggleRole(role: PartyRole, on: boolean) {
		this.roles = on ? [...new Set([...this.roles, role])] : this.roles.filter((candidate) => candidate !== role);
		this.#dropOrphanLabels();
	}

	async save(): Promise<Party | null> {
		this.busy = true;
		this.fields = {};
		try {
			const { api } = this.#workspace;
			const localize = (key: string) => this.#workspace.t(key);
			const wanted = $state.snapshot(this.value);
			// A label of a group bound to a role is saved once the contact has the role (the API checks it).
			const draft = { ...wanted, labels: this.#withoutPendingRoles(wanted.labels) };
			let saved = this.#original
				? await updateParty(api, this.#original, draft, localize)
				: await createParty(api, draft, localize);
			await saveRoles(this.#workspace, saved.id, this.roles);
			if (wanted.labels.length !== draft.labels.length)
				saved = await api.parties.update(saved.id, saved.revision, { labels: wanted.labels });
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
