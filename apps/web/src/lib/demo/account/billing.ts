import { toCalendarDate } from '@clinks/domain/dates';
import type { TenantId } from '@clinks/domain/ids';
import { planFor, priceFor } from '@clinks/domain/plans';
import type { PlanCode } from '@clinks/domain/modules';
import type { Tenant } from '@clinks/domain/tenancy';
import type { TableRequest } from '../../data/database.ts';
import { ApiError } from '../../data/api-error.ts';
import type { Billing, Caller, PlatformInvoice } from '../../data/account.ts';

export function demoBilling({
	db,
	localize,
	authorize,
	mutateTenant,
}: {
	db: TableRequest;
	localize: Caller['localize'];
	authorize(): TenantId;
	mutateTenant(action: string, changes: Partial<Tenant>): Tenant;
}): Extract<Billing, { kind: 'in_app' }> {
	return {
		kind: 'in_app',
		changePlan(plan: PlanCode, cycle: 'monthly' | 'yearly'): Promise<Tenant> {
			return db.request(() => {
				const tenant = mutateTenant('tenant.plan_changed', {
					plan,
					billingCycle: cycle,
					cancelledAt: null,
				});
				const allowed = planFor(plan).modules;
				return mutateTenant('tenant.updated', {
					enabledModules: tenant.enabledModules.filter((module) => allowed.includes(module)),
				});
			}, ['tenants', 'audit', 'roles']);
		},

		cancelSubscription(): Promise<Tenant> {
			return db.request(
				() => mutateTenant('tenant.cancelled', { cancelledAt: new Date().toISOString() }),
				['tenants', 'audit'],
			);
		},

		resumeSubscription(): Promise<Tenant> {
			return db.request(() => mutateTenant('tenant.resumed', { cancelledAt: null }), ['tenants', 'audit']);
		},

		updatePaymentMethod(card: { number: string; expires: string }): Promise<Tenant> {
			return db.request(() => {
				const digits = card.number.replace(/\D/g, '');
				const fields: { [field: string]: string } = {};
				if (digits.length < 13 || digits.length > 19) fields.number = localize('error.ws.invalid_card');
				if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expires)) fields.expires = localize('error.ws.invalid_expiry');
				if (Object.keys(fields).length > 0) throw new ApiError('validation', localize('error.validation'), fields);
				const brand = digits.startsWith('4') ? 'Visa' : digits.startsWith('5') ? 'Mastercard' : 'Karte';
				return mutateTenant('tenant.payment_method_changed', {
					paymentMethod: { brand, last4: digits.slice(-4), expires: card.expires },
				});
			}, ['tenants', 'audit']);
		},

		history(): Promise<PlatformInvoice[]> {
			return db.request(() => {
				const tenantId = authorize();
				const tenant = db.table('tenants').find((row) => row.id === tenantId)!;
				const seats = db
					.table('memberships')
					.filter((row) => row.tenantId === tenantId && row.status === 'active').length;
				const amount = priceFor(planFor(tenant.plan), seats, 'monthly');
				return Array.from({ length: 6 }, (_, index) => {
					const date = new Date();
					date.setDate(1);
					date.setMonth(date.getMonth() - index);
					return {
						number: `CL-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}-${tenantId.slice(-4)}`,
						date: toCalendarDate(date),
						amount,
						status: index === 0 ? 'open' : 'paid',
					} as PlatformInvoice;
				});
			});
		},
	};
}
