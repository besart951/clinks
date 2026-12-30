import { labelColors, labelSuggestionsFor } from '@clinks/domain/contact-labels';
import { type LabelGroupId, type LabelId, type TenantId } from '@clinks/domain/ids';
import { type SeedContext, add, id, pick } from './context.ts';

export function ensureTagLabel(context: SeedContext, tenantId: TenantId, name: string): LabelId {
	const { snapshot } = context;
	let group = snapshot.labelGroups.find(
		(row) => row.tenantId === tenantId && row.role === null && row.name === 'Etiketten',
	);
	if (!group) {
		group = add(context, 'labelGroups', {
			id: id<LabelGroupId>(context),
			tenantId,
			name: 'Etiketten',
			multiple: true,
			role: null,
			position: snapshot.labelGroups.filter((row) => row.tenantId === tenantId).length,
			archived: false,
		});
	}
	const options = snapshot.labels.filter((row) => row.groupId === group.id);
	const found = options.find((row) => row.name.toLowerCase() === name.trim().toLowerCase());
	if (found) return found.id;
	return add(context, 'labels', {
		id: id<LabelId>(context),
		tenantId,
		groupId: group.id,
		name: name.trim(),
		color: labelColors[(options.length + 1) % labelColors.length],
		role: null,
		position: options.length,
		archived: false,
	}).id;
}

/** Each demo workspace gets its industry's label groups; clients and patients get a few labels to filter by. */
export function seedLabels(context: SeedContext) {
	const { snapshot } = context;
	for (const tenant of snapshot.tenants) {
		const groups = labelSuggestionsFor(tenant.industry, tenant.enabledModules).map((suggestion, position) => {
			const group = add(context, 'labelGroups', {
				id: id<LabelGroupId>(context),
				tenantId: tenant.id,
				name: suggestion.name,
				multiple: suggestion.multiple,
				role: suggestion.role,
				position,
				archived: false,
			});
			const options = suggestion.options.map((option, index) =>
				add(context, 'labels', {
					id: id<LabelId>(context),
					tenantId: tenant.id,
					groupId: group.id,
					name: option.name,
					color: option.color,
					role: suggestion.role,
					position: index,
					archived: false,
				}),
			);
			return { name: suggestion.name, options };
		});
		const options = (name: string) => groups.find((group) => group.name === name)?.options ?? [];
		const rolesOf = (partyId: string) =>
			snapshot.partyRoles.filter((entry) => entry.partyId === partyId).map((entry) => entry.role);
		for (const party of snapshot.parties.filter((row) => row.tenantId === tenant.id)) {
			const roles = rolesOf(party.id);
			const chosen: LabelId[] = [];
			if (roles.includes('client')) {
				const region = options('Region');
				if (region.length) chosen.push(pick(context, region).id);
				const klv = options('KLV-Leistungsgruppen');
				if (klv.length) chosen.push(klv[2].id, ...(context.random() < 0.4 ? [klv[1].id] : []));
			}
			if (roles.includes('patient')) {
				const referral = options('Zuweisung durch');
				if (referral.length && context.random() < 0.7) chosen.push(pick(context, referral).id);
			}
			for (const extra of context.extraLabels.get(party.id) ?? []) {
				chosen.push(ensureTagLabel(context, tenant.id, extra));
			}
			party.labels = [...new Set([...party.labels, ...chosen])];
		}
	}
}
