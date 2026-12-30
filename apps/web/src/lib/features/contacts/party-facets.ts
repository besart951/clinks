import {
	billingModes,
	canSeeFacet,
	canSetFacet,
	type BillingMode,
	type PartyFacets,
} from '@clinks/domain/party-facets';
import type { PartyRole, RoleCheck } from '@clinks/domain/party-roles';
import type { UserId } from '@clinks/domain/ids';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { employeeFacetSchema, financeFacetSchema, referrerFacetSchema } from '@clinks/contracts/forms/facets';
import type { FieldMode, InlineFieldKind, InlineFieldSpec, InlineOption } from '@clinks/ui/kit/inline-edit';
import type { PartyView } from '../../data/parties/directory.ts';
import { writeEmployeeFacet, writeFinanceFacet, writeReferrerFacet } from '../../data/parties/facets.ts';
import type { WorkspaceApi } from '../../data/workspace-api.ts';

const billingLabels = {
	tiers_garant: 'ui.ws.billing_mode.tiers_garant',
	tiers_payant: 'ui.ws.billing_mode.tiers_payant',
} satisfies Record<BillingMode, ProductTranslationKey>;

const activeLabels = {
	true: 'ui.ws.team.status_active',
	false: 'ui.ws.team.status_inactive',
} satisfies Record<`${boolean}`, ProductTranslationKey>;

const schemas = { employee: employeeFacetSchema, finance: financeFacetSchema, referrer: referrerFacetSchema };
const codecs = { ...schemas.employee.shape, ...schemas.finance.shape, ...schemas.referrer.shape };
type Facet = keyof typeof schemas;
type FieldKey<F extends Facet> = Exclude<keyof (typeof schemas)[F]['shape'], 'partyId'>;
const fields = {
	// The target time is not here: it changes from a date on, in the team and time pages (`TargetTimeValue`).
	employee: ['employeeNumber', 'jobTitle', 'department', 'active', 'userId', 'gln', 'zsr'],
	finance: ['debtorNumber', 'creditorNumber', 'iban', 'paymentTermDays', 'vatNumber', 'billingMode'],
	referrer: ['glnNumber', 'zsrNumber', 'specialty', 'institution'],
} as const satisfies { [F in Facet]: readonly FieldKey<F>[] };
type Field = (typeof fields)[Facet][number];
const labels = {
	employeeNumber: 'ui.ws.facet.employee_number',
	jobTitle: 'ui.ws.team.job_title',
	department: 'ui.ws.facet.department',
	active: 'ui.ws.facet.active',
	userId: 'ui.ws.facet.user_id',
	gln: 'ui.ws.facet.gln_number',
	zsr: 'ui.ws.facet.zsr_number',
	debtorNumber: 'ui.ws.facet.debtor_number',
	creditorNumber: 'ui.ws.facet.creditor_number',
	iban: 'ui.ws.facet.iban',
	paymentTermDays: 'ui.ws.facet.payment_term_days',
	vatNumber: 'ui.ws.facet.vat_number',
	billingMode: 'ui.ws.field.billing_mode',
	glnNumber: 'ui.ws.facet.gln_number',
	zsrNumber: 'ui.ws.facet.zsr_number',
	specialty: 'ui.ws.facet.specialty',
	institution: 'ui.ws.facet.institution',
} satisfies Record<Field, ProductTranslationKey>;
const sections = {
	employee: 'ui.ws.contact_role.employee',
	finance: 'ui.ws.module.finance',
	referrer: 'ui.ws.contact_role.referrer',
} satisfies Record<Facet, ProductTranslationKey>;
const rolesFor = { employee: ['employee'], finance: ['payer', 'supplier'], referrer: ['referrer'] } satisfies Record<
	Facet,
	PartyRole[]
>;
/** Identifiers that edit like their form inputs: grouped while typing, stored in their canonical form. */
const formattedKinds: Partial<Record<Field, InlineFieldKind>> = {
	iban: 'iban',
	gln: 'gln',
	glnNumber: 'gln',
	zsr: 'zsr',
	zsrNumber: 'zsr',
};
type Translate = (key: string) => string;
type Member = { id: UserId; name: string; email: string };
const accountName = (member: Member) => member.name || member.email;

function choices(key: Field, members: readonly Member[], t: Translate): InlineOption[] | undefined {
	const blank = { value: '', label: t('ui.ws.inline.empty') };
	switch (key) {
		case 'userId':
			return [
				blank,
				...members.map((m) => ({ value: m.id, label: accountName(m), detail: m.name ? m.email : undefined })),
			];
		case 'billingMode':
			return [blank, ...billingModes.map((mode) => ({ value: mode, label: t(billingLabels[mode]) }))];
		case 'active':
			return Object.entries(activeLabels).map(([value, label]) => ({ value, label: t(label) }));
	}
}

function inputValue(key: Field, draft: string) {
	const value = draft.trim();
	if (key === 'paymentTermDays') return value === '' ? null : /^\d+$/u.test(value) ? Number(value) : NaN;
	if (key === 'active') return value === 'true' ? true : value === 'false' ? false : undefined;
	if (key === 'userId' || key === 'billingMode') return value || null;
	return value;
}

export function contactFacetSections(
	roles: readonly PartyRole[],
	facets: PartyFacets,
	check: RoleCheck,
	members: readonly Member[],
	t: Translate,
) {
	return (Object.keys(sections) as Facet[])
		.filter((f) => rolesFor[f].some((role: PartyRole) => roles.includes(role)) && canSeeFacet(f, check))
		.map((facet) => {
			const writable = canSetFacet(facet, check);
			const fieldSpecs = fields[facet]
				.filter((key) => key !== 'userId' || writable)
				.map((key): InlineFieldSpec => {
					const options = choices(key, members, t);
					const row: Partial<Record<Field, string | number | boolean | null>> = facets[facet] ?? {};
					const value = row[key] ?? (key === 'active' ? true : null);
					if (key === 'userId' && value && options && !options.some((o) => o.value === value))
						options.push({ value: String(value), label: t('ui.ws.facet.unavailable_account') });
					return {
						key,
						label: t(labels[key]),
						value: value == null ? '' : String(value),
						kind: options ? 'select' : (formattedKinds[key] ?? 'text'),
						copyValue:
							key === 'iban' ? () => (canSeeFacet('finance', check) ? facets.finance?.iban : undefined) : undefined,
						searchable: key === 'userId',
						options,
						removable: key !== 'active',
						validate: (draft) => {
							const result = codecs[key].safeParse(inputValue(key, draft));
							return result.success
								? null
								: t(
										result.error.issues[0].message.startsWith('error.')
											? result.error.issues[0].message
											: 'error.ws.facet.invalid',
									);
						},
					};
				});
			const mode: FieldMode = writable ? 'edit' : 'readonly';
			return { facet, title: t(sections[facet]), mode, fields: fieldSpecs };
		});
}

const writers = {
	employee: writeEmployeeFacet,
	finance: writeFinanceFacet,
	referrer: writeReferrerFacet,
} satisfies Record<Facet, unknown>;

export async function saveContactFacet(
	api: Pick<WorkspaceApi, 'employeeFacets' | 'financeFacets' | 'referrerFacets'>,
	party: Pick<PartyView, 'id'>,
	facet: Facet,
	key: string,
	draft: string,
) {
	const field = fields[facet].find((candidate) => candidate === key);
	if (!field) throw new RangeError('Unknown contact facet field');
	const value = codecs[field].parse(inputValue(field, draft));
	return writers[facet](api, party.id, { [field]: value });
}
