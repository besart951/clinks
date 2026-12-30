import { setup, localize } from './demo.ts';
import type { DashboardSource } from '../../src/lib/features/dashboard/queries.ts';
import type { InsightSource } from '../../src/lib/features/insights/queries.ts';
export function reportSource() {
	const env = setup();
	const { context, db, as, api, account } = env;
	const user = as('besi@stille.ch', 'Stille Spitex Seeland');
	const source: DashboardSource & InsightSource = {
		api,
		account,
		t: localize,
		session: {
			can: context.can,
			hasModule: context.booked,
			get user() {
				return db.table('users').find((u) => u.id === context.actorId()) ?? null;
			},
			get tenantId() {
				return context.tenantId();
			},
			get tenant() {
				return db.table('tenants').find((t) => t.id === context.tenantId()) ?? null;
			},
		},
	};

	return { env, source, user };
}
