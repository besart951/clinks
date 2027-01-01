import type { Party } from '@clinks/domain/party';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { PartyReader, PartyView } from '../../data/parties/directory.ts';
import { createParty, updateParty } from '../../data/parties/edit.ts';
import { emptyPartyForm, partyFormErrors, partyFormOf, type PartyFormValue } from '../../data/parties/form.ts';
import { type ScopedSource, sessionScope } from '../../data/session-scope.ts';
import { FormSubmission, type FormFeedback } from '../../state/form-submission.svelte.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import type { SaveContact } from '../../data/contact-write.ts';
import { labelCatalog } from './label-catalog.ts';
import type { TableChanges } from '../../data/table-changes.ts';
import { normalizeReferrer, referrerErrors, type ReferrerSelection } from '../../data/parties/referrer-selection.ts';
import { rolesOf, roleChanges, visibleRoles } from './contact-roles.ts';

type ContactFormContext = Pick<PartyReader, 'session'> &
	FormFeedback &
	ScopedSource & {
		readonly changes: TableChanges;
		readonly api: ListQueries<'labelGroups' | 'labels'> & { saveContact: SaveContact };
	};

/** Create or edit one contact; field errors come back localized. */
export class ContactFormModel {
	/** The list that started creation determines the role needed to find the record there. */
	careRole = $state<'patient' | 'client' | null>(null);
	referrer = $state<ReferrerSelection>({ mode: 'none' });
	value = $state<PartyFormValue>(emptyPartyForm());
	/** The contact's roles the caller sees; saving changes only those they may set. */
	roles = $state<PartyRole[]>([]);
	/** The workspace's label catalog, for the label fields. */
	#catalog = $state.raw<ReturnType<typeof labelCatalog>>();
	#disconnect?: () => void;

	get catalog() {
		return this.#catalog && this.#scope?.active() ? this.#catalog.data : null;
	}
	get catalogError() {
		const resource = this.#catalog;
		if (!resource || !this.#scope?.active() || (resource.status !== 'error' && resource.status !== 'forbidden'))
			return '';
		return resource.error || this.#workspace.t('error.internal');
	}
	#submission = $state.raw<FormSubmission>();
	#scope: ReturnType<typeof sessionScope> | null = null;
	#original = $state.raw<PartyView | null>(null);
	get busy() {
		return this.#submission?.busy ?? false;
	}
	get fields(): Record<string, string> {
		return this.#submission?.fields ?? {};
	}
	#initial = $state('');
	#workspace: ContactFormContext;

	dirty = $derived(JSON.stringify([this.value, this.roles, this.referrer]) !== this.#initial);

	constructor(workspace: ContactFormContext) {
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
		const scope = sessionScope(this.#workspace, contact?.party.tenantId);
		this.close();
		this.#scope = scope;
		this.#submission = new FormSubmission(this.#workspace);
		this.#original = contact;
		this.value = contact ? partyFormOf(contact) : { ...emptyPartyForm(), ...preset };
		this.careRole = contact ? null : careRole;
		this.referrer = { mode: 'none' };
		this.roles = contact ? rolesOf(contact) : careRole ? [careRole] : [];
		this.#initial = JSON.stringify([this.value, this.roles, this.referrer]);
		this.#catalog = labelCatalog(this.#workspace);
		this.#disconnect = this.#catalog.connect();
	}

	close() {
		this.#disconnect?.();
		this.#disconnect = undefined;
		this.#scope = null;
		this.#catalog = undefined;
	}

	/** Drops labels of groups for roles the contact no longer gets. */
	#dropOrphanLabels() {
		const catalog = this.catalog;
		if (!catalog) return;
		this.setLabels(
			this.value.labels.filter((id) => {
				const option = catalog.byId.get(id);
				return !option?.role || this.roles.includes(option.role) || !this.offeredRoles.includes(option.role);
			}),
		);
	}

	toggleRole(role: PartyRole, on: boolean) {
		this.roles = on ? [...new Set([...this.roles, role])] : this.roles.filter((candidate) => candidate !== role);
		this.#dropOrphanLabels();
	}

	/** Re-check only messages from the last submit. Once cleared they stay quiet until the next submit. */
	clearResolvedErrors() {
		const fields = this.fields;
		const keys = Object.keys(fields).filter((key) => key !== 'labels');
		if (!keys.length) return;
		const invalid = partyFormErrors(this.value, this.#workspace.t);
		for (const key of keys) if (!(key in invalid)) delete fields[key];
	}

	setKind(kind: PartyFormValue['kind']) {
		this.value.kind = kind;
		this.clearResolvedErrors();
	}

	setLabels(labels: PartyFormValue['labels']) {
		this.value.labels = labels;
		delete this.fields.labels;
	}

	async save(): Promise<Party | null> {
		const scope = this.#scope,
			submission = this.#submission;
		if (!submission || !scope?.active() || submission.busy) return null;
		const { api, t } = this.#workspace;
		const wanted = $state.snapshot(this.value);
		const selected = $state.snapshot(this.roles);
		const original = this.#original;
		const selection = $state.snapshot(this.referrer);
		const referrer = selection.mode === 'new' ? { ...selection, draft: normalizeReferrer(selection.draft) } : selection;
		if (referrer.mode === 'new') {
			const errors = referrerErrors(referrer.draft);
			if (Object.keys(errors).length) {
				submission.fields = Object.fromEntries(
					Object.entries(errors).map(([key, value]) => ['referrer.' + key, t(value)]),
				);
				return null;
			}
		}
		const roles = roleChanges(this.#workspace, original, selected);
		const current = () => scope === this.#scope && scope.active();
		const saved = await submission.record(
			() => (original ? updateParty(api, original, wanted, t, roles) : createParty(api, wanted, t, roles, referrer)),
			current,
		);
		if (!saved || !current()) return null;
		this.#initial = JSON.stringify([wanted, selected, referrer]);
		return saved;
	}
}
