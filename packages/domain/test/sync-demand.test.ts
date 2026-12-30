import { newId, type TenantId } from '../src/shared/ids.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { moduleKeys, type Permission } from '../src/access/modules.ts';
import { administratorPermissions } from '../src/tenancy/permissions.ts';
import { templateFor } from '../src/tenancy/products.ts';
import {
	mobileDirectoryStreams,
	workspaceStreams,
	syncGroups,
	syncWorkflows,
	type SyncScope,
} from '../src/tenancy/sync-demand.ts';

const tenantId = newId<TenantId>();
const scope = (...permissions: Permission[]): SyncScope => ({
	tenant: { id: tenantId, plan: 'business', enabledModules: [...moduleKeys] },
	role: { tenantId, permissions },
});
const admin = scope(...administratorPermissions);

describe('offline data needs', () => {
	it('does not plan any data before the active membership is known or after revocation', () => {
		assert.deepEqual(workspaceStreams(null, syncWorkflows), []);
		assert.deepEqual(mobileDirectoryStreams(null), []);
		const stale = scope('contacts.read');
		stale.role.tenantId = newId<TenantId>();
		assert.deepEqual(workspaceStreams(stale, ['contacts']), []);
		assert.deepEqual(mobileDirectoryStreams(stale), []);
		assert.deepEqual(workspaceStreams(scope(), syncWorkflows), ['system', 'directory', 'notifications']);
	});

	it('covers every stream exactly once for all administrator workflows', () => {
		const all = workspaceStreams(admin, syncWorkflows);
		assert.deepEqual(
			all.toSorted(),
			Object.values(syncGroups)
				.flatMap((group) => [...group.streams])
				.sort(),
		);
		assert.equal(all.length, new Set(all).size);
		assert.deepEqual(workspaceStreams(admin, ['planner', 'planner']), workspaceStreams(admin, ['planner']));
	});

	it('does not load support data for a dormant module, including an unavailable plan', () => {
		const disabled = scope(...administratorPermissions);
		disabled.tenant.enabledModules = ['physio'];
		assert.deepEqual(workspaceStreams(disabled, ['finance', 'visits']), [...syncGroups.base.streams]);
		const basic = scope(...administratorPermissions);
		basic.tenant.plan = 'starter';
		const streams = workspaceStreams(basic, syncWorkflows);
		for (const name of [
			'invoices',
			'finance_facets',
			'booking_configuration',
			'physio_notes',
			'my_visits',
			'spitex_planning',
		] as const)
			assert(!streams.includes(name), name);
		assert(streams.includes('appointments'));
	});

	it('honours read-only roles and task-only roles independently of write grants', () => {
		const planner = scope('planner.read');
		assert.deepEqual(workspaceStreams(planner, ['planner']), [
			'system',
			'directory',
			'notifications',
			'tasks',
			'task_comments',
		]);
		assert.deepEqual(
			workspaceStreams(planner, ['planner']),
			workspaceStreams(scope('planner.read', 'planner.write'), ['planner']),
		);
		assert(!workspaceStreams(scope('planner.write'), ['planner']).includes('tasks'));
	});

	it('includes appointment contacts only with a separate read grant', () => {
		const agenda = workspaceStreams(scope('calendar.read', 'contacts.read'), ['calendar']);
		for (const name of ['appointments', 'parties', 'party_people', 'party_addresses', 'party_contact_points'] as const)
			assert(agenda.includes(name), name);
		assert(!workspaceStreams(scope('calendar.read'), ['calendar']).includes('parties'));
		assert.deepEqual(mobileDirectoryStreams(admin), ['parties']);
		assert.deepEqual(mobileDirectoryStreams(scope('calendar.read')), []);
	});

	it('keeps released visits and care records separate from planning and the full directory', () => {
		const staff = scope(...templateFor('spitex.care')!.permissions);
		const own = workspaceStreams(staff, ['visits']);
		for (const name of [...syncGroups.visits.streams, ...syncGroups.care.streams, 'spitex_week_releases'] as const)
			assert(own.includes(name), name);
		for (const name of [
			'parties',
			'client_facets',
			'spitex_planning',
			'spitex_notes',
			'appointments',
			'time_entries',
		] as const)
			assert(!own.includes(name), name);
		const full = workspaceStreams(scope('spitex.read'), ['visits']);
		assert(full.includes('spitex_planning'));
		assert(!full.includes('my_visits'));
	});

	it('retains billing data without assuming rights to appointments, documents or clinical records', () => {
		const billing = workspaceStreams(scope('finance.read'), ['finance']);
		for (const name of [
			'invoices',
			'expenses',
			'invoice_comments',
			'physio_tariff_settings',
			'finance_facets',
			'party_roles',
		] as const)
			assert(billing.includes(name), name);
		for (const name of ['appointments', 'documents', 'parties', 'prescriptions'] as const)
			assert(!billing.includes(name), name);
		const full = workspaceStreams(admin, ['finance']);
		assert(full.includes('appointments'));
		assert(full.includes('prescriptions'));
		assert(!full.includes('physio_notes'));
	});

	it('resolves cross-module reads and limits team reports to approvers', () => {
		for (const workflow of ['dashboard', 'search'] as const) {
			const data = workspaceStreams(admin, [workflow]);
			for (const name of ['appointments', 'parties', 'invoices', 'tasks', 'mails'] as const)
				assert(data.includes(name), name);
		}
		assert(!workspaceStreams(scope('finance.read', 'time.track'), ['reports']).includes('work_time_blocks'));
		assert(workspaceStreams(scope('finance.read', 'time.approve'), ['reports']).includes('work_time_blocks'));
		assert(!workspaceStreams(scope('team.manage'), ['team']).includes('employee_target_times'));
		assert(workspaceStreams(scope('booking.manage'), ['booking']).includes('booking_configuration'));
	});
});
