import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { calendarAccess } from '../src/lib/features/calendar/calendar-views.ts';
import { landingPath } from '../src/lib/features/auth/landing.ts';
import { spitexFocusedFlag } from '../src/lib/features/shell/focused-spitex.ts';
import { canNavigate, navigationGroups, navigationLabel } from '../src/lib/features/shell/navigation-items.ts';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import type { TenantId } from '@clinks/domain/ids';

function makeSession(options: {
	modules: ModuleKey[];
	permissions: Permission[];
	featureFlags?: string[];
	admin?: boolean;
}) {
	const moduleSet = new Set(options.modules);
	const permSet = new Set(options.permissions);
	return {
		status: 'authenticated' as const,
		isSuperAdministrator: false,
		tenantId: '01950000-0000-7000-8000-000000000001' as TenantId,
		tenant: { featureFlags: options.featureFlags ?? [] },
		can: (permission: Permission) => Boolean(options.admin) || permSet.has(permission),
		hasModule: (module: ModuleKey) => moduleSet.has(module),
	};
}

function visibleItems(session: ReturnType<typeof makeSession>) {
	return navigationGroups.flatMap((group) => group.items).filter((item) => canNavigate(item, session));
}

describe('focused Spitex workspace navigation', () => {
	it('keeps all standard items and dashboard landing when the flag is off', () => {
		const session = makeSession({
			modules: ['contacts', 'calendar', 'documents', 'spitex', 'mail', 'finance', 'planner'],
			permissions: [],
			admin: true,
		});
		const paths = visibleItems(session).map((item) => item.path);
		assert.ok(paths.includes('/dashboard'));
		assert.ok(paths.includes('/contacts'));
		assert.ok(paths.includes('/mail'));
		assert.ok(paths.includes('/finance'));
		assert.ok(!paths.includes('/settings/team'));
		assert.equal(landingPath(session), '/dashboard');
	});

	it('shows only calendar, team, time, clients, and settings for a focused administrator', () => {
		const session = makeSession({
			modules: ['contacts', 'calendar', 'documents', 'spitex', 'mail', 'finance', 'planner'],
			permissions: [],
			featureFlags: [spitexFocusedFlag],
			admin: true,
		});
		const items = visibleItems(session);
		assert.deepEqual(
			items.map((item) => item.path),
			['/calendar', '/settings/team', '/time', '/spitex/clients', '/settings'],
		);
		const clients = items.find((item) => item.path === '/spitex/clients')!;
		assert.equal(navigationLabel(clients, session), 'ui.ws.spitex.clients');
		assert.equal(landingPath(session), '/calendar?view=team');
	});

	it('shows own released appointments, time tracking when permitted, and settings for focused care staff', () => {
		const withTime = makeSession({
			modules: ['contacts', 'calendar', 'documents', 'spitex'],
			permissions: ['spitex.own.read', 'time.track'],
			featureFlags: [spitexFocusedFlag],
		});
		assert.deepEqual(
			visibleItems(withTime).map((item) => item.path),
			['/calendar', '/time', '/settings'],
		);
		assert.equal(calendarAccess(withTime).ownOnly, true);
		assert.equal(landingPath(withTime), '/calendar');

		const visitsOnly = makeSession({
			modules: ['contacts', 'calendar', 'documents', 'spitex'],
			permissions: ['spitex.own.read'],
			featureFlags: [spitexFocusedFlag],
		});
		assert.deepEqual(
			visibleItems(visitsOnly).map((item) => item.path),
			['/calendar', '/settings'],
		);
	});
});
