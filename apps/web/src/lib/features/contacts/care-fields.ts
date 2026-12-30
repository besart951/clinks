import type { ContactablePurpose } from '@clinks/domain/party-contactable';
import { billingModes, isBillingMode, type PatientFacet } from '@clinks/domain/party-facets';
import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
import type { PartyView } from '../../data/parties/directory.ts';
import { writeClientFacet, writePatientFacet } from '../../data/parties/facets.ts';
import type { Workspace } from '../../workspace-context.ts';
import { contactFields, type FieldText } from './contact-fields.ts';
import type { ContactFieldsContext } from './contact-writes.ts';
import { savePartyField, type FieldEdit } from './contact-writes.ts';

export type PatientFieldsContext = ContactFieldsContext & {
	readonly api: Pick<Workspace['api'], 'patientFacets' | 'clientFacets' | 'partyRoles'>;
};

/** The role whose record holds the AHV number and the insurance details: a physio patient or a Spitex client. */
export type CareFacet = 'patient' | 'client';

type InsurancePatch = Partial<Pick<PatientFacet, 'ahvNumber' | 'insuranceNumber' | 'billingMode'>>;

/** A client's file shows and edits where the staff go and whom they call; a patient's the general entries. */
function purposeOf(facet: CareFacet): ContactablePurpose {
	return facet === 'client' ? 'care' : 'general';
}

/** Master data of a patient or Spitex client: the party's rows plus the AHV number after the birthday. */
export function patientMasterFields(view: PartyView, facet: CareFacet, text: FieldText): InlineFieldSpec[] {
	const base = contactFields(view, text, purposeOf(facet));
	const birthIndex = base.findIndex((field) => field.key === 'birthday');
	const ahv = ahvField(view, facet, text);
	return [...base.slice(0, birthIndex + 1), ahv, ...base.slice(birthIndex + 1)];
}

export function ahvField(view: PartyView, facet: CareFacet, text: FieldText): InlineFieldSpec {
	return {
		key: 'ahvNumber',
		label: text.t('ui.ws.field.ahv'),
		value: view.aggregate.facets[facet]?.ahvNumber ?? '',
		kind: 'ahv',
		removable: true,
	};
}

/** The insurance section (the insurer itself is a relationship, `ContactLinks`). */
export function insuranceFields(view: PartyView, facet: CareFacet, text: FieldText): InlineFieldSpec[] {
	const details = view.aggregate.facets[facet];
	return [
		{
			key: 'insuranceNumber',
			label: text.t('ui.ws.field.insurance_number'),
			value: details?.insuranceNumber.trim() ?? '',
			copyValue: () => details?.insuranceNumber.trim(),
			mono: true,
		},
		{
			key: 'billingMode',
			label: text.t('ui.ws.field.billing_mode'),
			value: details?.billingMode ?? '',
			kind: 'select',
			options: billingModes.map((mode) => ({ value: mode, label: text.t(`ui.ws.billing_mode.${mode}`) })),
		},
	];
}

/** What an edited row changes on the role's record; `null` for a row of the party itself. */
function insurancePatch(key: string, value: string): InsurancePatch | null {
	if (key === 'ahvNumber') return { ahvNumber: value };
	if (key === 'insuranceNumber') return { insuranceNumber: value };
	if (key === 'billingMode') return { billingMode: isBillingMode(value) ? value : null };
	return null;
}

/**
 * Saves one row of `patientMasterFields` or `insuranceFields`: the AHV number and the insurance details on the
 * role's record (created with the first value), every other row on the party.
 */
export function savePatientField(
	workspace: PatientFieldsContext,
	view: PartyView,
	facet: CareFacet,
	edit: FieldEdit,
): Promise<unknown> {
	const patch = insurancePatch(edit.key, edit.value);
	if (!patch) return savePartyField(workspace, view, edit, purposeOf(facet));
	const { api } = workspace;
	const { patient, client } = view.aggregate.facets;
	if (facet === 'patient' && patient) return workspace.patch(api.patientFacets, patient, patch, edit.label);
	if (facet === 'client' && client) return workspace.patch(api.clientFacets, client, patch, edit.label);
	return workspace.run(
		(): Promise<unknown> =>
			facet === 'patient' ? writePatientFacet(api, view.id, patch) : writeClientFacet(api, view.id, patch),
		{ success: 'ui.ws.inline.saved', successParams: { field: edit.label } },
	);
}
