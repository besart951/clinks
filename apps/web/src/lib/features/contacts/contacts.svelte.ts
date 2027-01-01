import { uniqueReferrers } from './referrer-import.ts';
import { normalizeZsr } from '@clinks/domain/formats';
import { matchesLabels } from '@clinks/domain/contact-labels';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import type { PartyKind } from '@clinks/domain/party';
import { isPartyRole, type PartyRole } from '@clinks/domain/party-roles';
import type { PartyReader } from '../../data/parties/directory.ts';
import {
	byPartyName,
	loadPartyViews,
	partyTableNames,
	sessionRoleCheck,
	type PartyView,
} from '../../data/parties/directory.ts';
import { createParty, writeDecidedIdentity } from '../../data/parties/edit.ts';
import { checkPartyForm, emptyPartyForm, type PartyFormValue } from '../../data/parties/form.ts';
import type { PartyRestoration } from '../../data/parties/remove.ts';
import { removeParty } from '../../data/parties/remove.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type LabelCatalog } from './contact-labels.ts';
import { rolesOf, visibleRoles } from './contact-roles.ts';
import { duplicateKey, type ImportedContact } from './csv.ts';
import { labelCatalog } from './label-catalog.ts';

type ContactsContext = PartyReader &
	Pick<Workspace, 'changes' | 'partyMerge' | 'patch' | 'run' | 't'> & {
		readonly api: PartyRestoration & Pick<Workspace['api'], 'labelGroups' | 'labels' | 'saveContact'>;
	};

export type ContactSort = 'name' | 'city' | 'created';

/** The contact list with search, filters, selection and bulk actions. */
export class ContactsModel {
	readonly resource: Resource<PartyView[]>;
	search = $state('');
	/** Only contacts with this role; `''` for all. */
	role = $state<PartyRole | ''>('');
	/** Only contacts with these labels (any within a group, every group). */
	labels = $state<LabelId[]>([]);
	/** The label catalog the caller sees. */
	readonly catalog: Resource<LabelCatalog>;
	kind = $state<'all' | PartyKind>('all');
	showArchived = $state(false);
	sort = $state<ContactSort>('name');
	selected = $state<PartyId[]>([]);
	#workspace: ContactsContext;

	constructor(workspace: ContactsContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, partyTableNames, () => loadPartyViews(workspace));
		this.catalog = labelCatalog(workspace);
	}

	/** The roles to filter by: those the caller sees. */
	get roleOptions(): PartyRole[] {
		return visibleRoles(this.#workspace);
	}

	/** Sets the role filter from text, e.g. `?role=client`; an unknown or hidden role means all. */
	filterRole(value: string | null) {
		this.role = isPartyRole(value) && this.roleOptions.includes(value) ? value : '';
	}

	/** How many filters differ from showing everyone: the number on the «Filter» button. */
	get activeFilters(): number {
		return [this.kind !== 'all', this.role !== '', this.labels.length > 0, this.showArchived].filter(Boolean).length;
	}

	resetFilters() {
		this.kind = 'all';
		this.role = '';
		this.labels = [];
		this.showArchived = false;
	}

	/** Starts both loads; returns the stop for both. */
	connect() {
		const stops = [this.resource.connect(), this.catalog.connect()];
		return () => stops.forEach((stop) => stop());
	}

	get visible(): PartyView[] {
		const query = this.search.trim().toLowerCase();
		const byId = this.catalog.data?.byId;
		const groupOf = (id: LabelId) => byId?.get(id)?.groupId;
		const city = (view: PartyView) => view.contactable.address?.city ?? '';
		const rows = (this.resource.data ?? []).filter(
			(view) =>
				view.party.archived === this.showArchived &&
				(this.kind === 'all' || view.party.kind === this.kind) &&
				(!this.role || rolesOf(view).includes(this.role)) &&
				(this.labels.length === 0 || matchesLabels(view.party.labels, this.labels, groupOf)) &&
				(!query ||
					[view.name, view.contactable.email, view.contactable.phone, view.contactable.mobile, city(view)]
						.join(' ')
						.toLowerCase()
						.includes(query)),
		);
		if (this.sort === 'created')
			return rows.sort((left, right) => right.party.createdAt.localeCompare(left.party.createdAt));
		if (this.sort === 'city') return rows.sort((left, right) => city(left).localeCompare(city(right), 'de'));
		return rows.sort(byPartyName);
	}

	/** Groups of two or more contacts that look like the same one. */
	get duplicates(): PartyView[][] {
		const groups = new Map<string, PartyView[]>();
		for (const view of (this.resource.data ?? []).filter((row) => !row.party.archived)) {
			const key = `${view.party.kind} ${duplicateKey(view)}`;
			groups.set(key, [...(groups.get(key) ?? []), view]);
		}
		return [...groups.values()].filter((group) => group.length > 1);
	}

	toggle(id: PartyId) {
		this.selected = this.selected.includes(id)
			? this.selected.filter((candidate) => candidate !== id)
			: [...this.selected, id];
	}

	toggleAll() {
		const ids = this.visible.map((view) => view.id);
		this.selected = ids.every((id) => this.selected.includes(id)) ? [] : ids;
	}

	async archive(contacts: PartyView[], archived: boolean) {
		const api = this.#workspace.api.parties;
		await this.#workspace.run(
			() => Promise.all(contacts.map(({ party }) => api.update(party.id, party.revision, { archived }))),
			{
				success: archived ? 'ui.ws.contacts.archived' : 'ui.ws.contacts.unarchived',
				successParams: { count: contacts.length },
			},
		);
		this.selected = [];
	}

	async remove(contacts: PartyView[]) {
		const { api } = this.#workspace;
		const check = sessionRoleCheck(this.#workspace);
		const ids = new Set<string>(contacts.map((view) => view.id));
		const restores: (() => Promise<void>)[] = [];
		this.selected = [];
		const removed = await this.#workspace.run(
			async () => {
				for (const view of contacts) restores.push(await removeParty(api, view, check));
			},
			{
				success: contacts.length === 1 ? 'ui.ws.contacts.deleted_one' : 'ui.ws.contacts.deleted',
				successParams: contacts.length === 1 ? { name: contacts[0].name } : { count: contacts.length },
				undo: () => Promise.all(restores.map((restore) => restore())),
			},
		);
		if (removed !== null) this.resource.patch((rows) => rows.filter((row) => !ids.has(row.id)));
	}

	/** Creates the organisations the rows name as employer (unless one of that name exists), then the contacts. */
	async importContacts(drafts: ImportedContact[], asReferrers = false) {
		const { api } = this.#workspace;
		const localize = (key: string) => this.#workspace.t(key);
		const selected = asReferrers ? uniqueReferrers(drafts, this.resource.data ?? []) : drafts;
		const key = (name: string) => name.trim().toLocaleLowerCase('de');
		const result = await this.#workspace.run(
			async () => {
				if (asReferrers) {
					for (const draft of selected) {
						const facet = {
							glnNumber: (draft.referrer?.glnNumber ?? '').replace(/\s/gu, ''),
							zsrNumber: normalizeZsr(draft.referrer?.zsrNumber ?? ''),
							institution: draft.referrer?.institution || draft.employer,
							specialty: draft.referrer?.specialty ?? '',
						};
						await createParty(api, draft, localize, { add: ['referrer'], remove: [] }, { mode: 'none' }, facet);
					}
					return;
				}
				const organizations = new Map(
					(this.resource.data ?? [])
						.filter((view) => view.party.kind === 'organization')
						.map((view) => [key(view.name), view.id]),
				);
				const create = async (draft: PartyFormValue) => (await createParty(api, draft, localize)).id;
				for (const draft of drafts.filter((row) => row.kind === 'organization'))
					if (!organizations.has(key(draft.organizationName)))
						organizations.set(key(draft.organizationName), await create(draft));
				for (const { employer } of drafts)
					if (employer.trim() && !organizations.has(key(employer)))
						organizations.set(
							key(employer),
							await create({ ...emptyPartyForm('organization'), organizationName: employer.trim() }),
						);
				await Promise.all(
					drafts
						.filter((row) => row.kind === 'person')
						.map(async (row) => {
							const personPartyId = await create(row);
							const organizationPartyId = organizations.get(key(row.employer));
							if (organizationPartyId)
								await api.partyEmployments.create({
									personPartyId,
									organizationPartyId,
									roleTitle: '',
									department: '',
									startDate: null,
									endDate: null,
									isPrimary: true,
								});
						}),
				);
			},
			{ success: 'ui.ws.contacts.imported', successParams: { count: selected.length } },
		);
		return result !== null;
	}

	/**
	 * Merges the others into `kept`: the server moves appointments, invoices, mail and everything else over and
	 * unites contact points, addresses, roles and labels. What was decided for name, birthday and language is
	 * saved last, as the merge fills the blanks of the kept party from the others.
	 */
	async merge(kept: PartyView, others: PartyView[], decided: PartyFormValue) {
		const { api, partyMerge } = this.#workspace;
		const done = await this.#workspace.run(
			async () => {
				checkPartyForm(decided, (key) => this.#workspace.t(key));
				for (const other of others) await partyMerge(kept.id, other.id);
				await writeDecidedIdentity(api, kept.party, decided);
			},
			{ success: 'ui.ws.contacts.merged', successParams: { count: others.length + 1 } },
		);
		this.selected = [];
		return done !== null;
	}
}
