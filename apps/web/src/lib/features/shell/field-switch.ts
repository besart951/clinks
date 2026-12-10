import type { TenantId } from '@clinks/domain/ids';
import type { Tenant } from '@clinks/domain/tenancy';

/**
 * The field switch beside the calendar's title (Physio | Spitex), as in the design. A workspace usually serves one
 * field, so the switch goes to the person's workspace of the other field and keeps the view; a workspace with both
 * modules filters its appointments instead. With a single field there is nothing to switch.
 */
export const fields = ['physio', 'spitex'] as const;
export type Field = (typeof fields)[number];

export interface FieldChoice {
	field: Field;
	/** The workspace to switch to; null for the current one (shown, or filtered within it). */
	tenantId: TenantId | null;
}

export interface FieldSwitch {
	choices: FieldChoice[];
	/** The current workspace's field when it serves one; null when it filters both. */
	current: Field | null;
	/** True when the current workspace has both modules and the switch filters its appointments. */
	filters: boolean;
}

/** The fields a workspace serves: its booked modules, else its industry. */
export function fieldsOf(tenant: Pick<Tenant, 'enabledModules' | 'industry'>): Field[] {
	const booked = fields.filter((field) => tenant.enabledModules.includes(field));
	if (booked.length > 0) return booked;
	return fields.filter((field) => field === tenant.industry);
}

export function fieldSwitch(
	current: Pick<Tenant, 'id' | 'enabledModules' | 'industry'> | null,
	tenants: readonly Pick<Tenant, 'id' | 'enabledModules' | 'industry'>[],
): FieldSwitch | null {
	if (!current) return null;
	const here = fieldsOf(current);
	if (here.length === fields.length) {
		return { choices: fields.map((field) => ({ field, tenantId: null })), current: null, filters: true };
	}
	const choices = fields.flatMap((field): FieldChoice[] => {
		if (here.includes(field)) return [{ field, tenantId: null }];
		const other = tenants.find((tenant) => tenant.id !== current.id && fieldsOf(tenant).includes(field));
		return other ? [{ field, tenantId: other.id }] : [];
	});
	return choices.length > 1 ? { choices, current: here[0] ?? null, filters: false } : null;
}
