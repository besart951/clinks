import { type LabelIndex, type LabelProblem } from '../contacts/contact-labels.ts';
import { partyRoleAccess } from '../contacts/party-roles.ts';
import type { LabelGroupId } from '../shared/ids.ts';

/** A new subscriber has no contact role. Signup may supply one choice per single-choice group. */
export function formLabelProblem(ids: readonly string[], options: LabelIndex): LabelProblem | null {
	const taken = new Set<LabelGroupId>();
	for (const id of new Set(ids)) {
		const option = options.get(id);
		if (!option || option.archived || option.group.archived) return 'unknown';
		const { group } = option;
		if (group.role !== null) return 'role';
		if (!group.multiple && taken.has(group.id)) return 'single';
		taken.add(group.id);
	}
	return null;
}

/** A campaign filters by labels. Multiple alternatives in a group may match, health roles never may. */
export function campaignLabelProblem(
	ids: readonly string[],
	options: LabelIndex,
	before: readonly string[] = [],
): LabelProblem | null {
	const kept = new Set(before);
	for (const id of new Set(ids)) {
		const option = options.get(id);
		if (!option) {
			if (kept.has(id)) continue;
			return 'unknown';
		}
		if (!kept.has(id) && (option.archived || option.group.archived)) return 'archived';
		if (option.group.role && partyRoleAccess[option.group.role].health) return 'role';
	}
	return null;
}

/** Match the stored audience only if every selected option is still visible and allowed. */
export function availableAudience(ids: readonly string[], options: LabelIndex) {
	return ids.length > 0 && ids.every((id) => options.has(id)) && !campaignLabelProblem(ids, options, ids);
}
