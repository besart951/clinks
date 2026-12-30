import { PhysioInvoiceReview } from '../src/lib/features/finance/physio-review.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { it, expect, vi } from 'vitest';
import { demoPhysioBilling } from '../src/lib/demo/finance/physio-billing.ts';
import { physioBillingFrom } from '../src/lib/data/finance/physio-billing.ts';
import { teamRows } from '../src/lib/sync/workspace-reads.ts';
import { setup } from './support/demo.ts';
import { syncedStore } from './support/synced-store.ts';

function fixture() {
	const { db, api, context, as } = setup();
	const user = as('besi@stille.ch', 'Stille Physio');
	const tenantId = context.tenantId()!;
	const tenant = db.table('tenants').find((row) => row.id === tenantId)!;
	const employee = db.table('employeeFacets').find((row) => row.tenantId === tenantId && row.userId === user.id)!;
	const prescription = db.table('prescriptions').find((row) => row.tenantId === tenantId)!;
	const invoice = {
		...db.table('invoices').find((row) => row.tenantId === tenantId)!,
		partyId: prescription.partyId,
		physioCase: {
			law: 'KVG',
			reason: 'disease',
			prescriptionId: prescription.id,
			referrerGln: '',
			diagnosis: '',
			billingMode: 'tiers_garant',
			sex: null,
		} as const,
	};
	return { user, tenant, employee, prescription, invoice, db, api, context };
}

it('preserves multi-word provider names in SQLite, demo and invoice projections', async () => {
	const { user, tenant, employee, prescription, invoice, db, api } = fixture();
	const firstName = 'Jan Peter',
		lastName = 'van der Meer';
	Object.assign(user, { firstName, lastName });
	const store = await syncedStore(['users', 'memberships']).database();
	await store.writeTransaction(async (tx) => {
		await tx.execute('INSERT INTO users (id,first_name,last_name,email,avatar_color) VALUES (?,?,?,?,?)', [
			user.id,
			firstName,
			lastName,
			user.email,
			user.avatarColor,
		]);
		await tx.execute('INSERT INTO memberships (id,tenant_id,user_id,job_title) VALUES (?,?,?,?)', [
			'member',
			tenant.id,
			user.id,
			'',
		]);
	});
	const people = await store.readTransaction((tx) => teamRows(tx, tenant.id));
	const profile = { id: user.id, name: firstName + ' ' + lastName, firstName, lastName };
	expect(people).toMatchObject([profile]);
	expect((await api.people()).find((p) => p.id === user.id)).toMatchObject(profile);
	const data = physioBillingFrom({
		people,
		employees: [employee],
		invoice,
		tenant,
		settings: undefined,
		patient: null,
		insurer: null,
		prescription,
		invoices: [],
	});
	const demo = demoPhysioBilling(db, invoice);
	expect(data?.providers).toMatchObject([{ userId: user.id, firstName, lastName }]);
	expect(demo?.providers.find((row) => row.userId === user.id)).toEqual(data?.providers[0]);
	expect(demo?.prescription).toEqual(prescription);
});

it('omits the clinical record if it does not belong to the invoice recipient', () => {
	const { tenant, prescription, invoice } = fixture();
	const data = physioBillingFrom({
		people: [],
		employees: [],
		invoice,
		tenant,
		settings: undefined,
		patient: null,
		insurer: null,
		prescription: { ...prescription, partyId: 'other' as typeof prescription.partyId },
		invoices: [],
	});
	expect(data?.prescription).toBeNull();
});

function reviewSetup() {
	const { api, db, invoice, tenant, user, context } = fixture();
	const session = { tenant, tenantId: tenant.id, user, can: context.can, hasModule: context.booked, scopeVersion: 1 };
	const save = vi.fn();
	const model = new PhysioInvoiceReview({
		api,
		changes: db,
		i18n: { date: String },
		platform: { files: { save } },
		session,
		...workspaceActions(String, { success: vi.fn(), error: vi.fn() }),
	});
	return { api, model, invoice, session, save };
}
it('does not report a passed check or export data before a successful tariff read', async () => {
	const { api, model, invoice, save } = reviewSetup();
	const delayed = Promise.withResolvers<Awaited<ReturnType<typeof api.physioTariffSettings.list>>>();
	vi.spyOn(api.physioTariffSettings, 'list').mockReturnValueOnce(delayed.promise);
	const pending = model.resource.reload();
	expect(model.review(invoice)).toBeNull();
	await model.download('xml', invoice);
	expect(save).not.toHaveBeenCalled();
	delayed.reject(new Error('offline'));
	await pending;
	expect(model.resource.status).toBe('error');
	expect(model.review(invoice)).toBeNull();
	await model.resource.reload();
	expect(model.resource.status).toBe('ready');
	const result = model.review({ ...invoice, physioCase: { ...invoice.physioCase, billingMode: 'tiers_payant' } });
	expect(result?.issues.some((issue) => issue.check === 'intermediary_needed')).toBe(true);
});
it('does not expose a review from a previous workspace after reconnecting', async () => {
	const { api, model, invoice, session, save } = reviewSetup();
	const delayed = Promise.withResolvers<Awaited<ReturnType<typeof api.physioTariffSettings.list>>>();
	vi.spyOn(api.physioTariffSettings, 'list').mockReturnValueOnce(delayed.promise);
	const pending = model.resource.reload();
	session.scopeVersion++;
	delayed.resolve([]);
	await pending;
	expect(model.resource.status).toBe('forbidden');
	expect(model.review(invoice)).toBeNull();
	await model.download('reclaim', invoice);
	expect(save).not.toHaveBeenCalled();
});
