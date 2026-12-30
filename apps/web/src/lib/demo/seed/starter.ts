import { addDays, atTime } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import { starterTableNames, type StarterRows } from '../../data/starter-data.ts';
import { appointment } from './calendar.ts';
import { seedContext } from './context.ts';
import { createPersonParty } from './parties.ts';
import { seedTasks } from './tasks.ts';

/** A small starter set for a tenant created in onboarding with "add demo data". */
export function demoRowsFor(tenantId: TenantId, now: Date = new Date()): StarterRows {
	const context = seedContext(now, 7);
	const parties = Array.from({ length: 8 }, () => createPersonParty(context, tenantId, [], { withEmail: true }));
	seedTasks(context, tenantId, [], parties);
	for (let index = 0; index < 5; index++) {
		const date = addDays(context.today, index + 1);
		appointment(context, {
			tenantId,
			title: `Erstgespräch ${parties[index].displayName}`,
			kind: 'meeting',
			status: 'planned',
			partyId: parties[index].id,
			assigneeId: null,
			start: atTime(date, '09:00'),
			end: atTime(date, '10:00'),
			location: '',
			notes: '',
			seriesId: null,
			service: null,
			arrivalWindow: null,
			billedInvoiceId: null,
		});
	}
	return Object.fromEntries(starterTableNames.map((name) => [name, context.snapshot[name]])) as StarterRows;
}
