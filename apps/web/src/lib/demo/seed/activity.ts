import type { AuditEntry } from '@clinks/domain/activity';
import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { Task } from '@clinks/domain/tasks';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add } from './context.ts';

export function seedActivity(context: SeedContext, tenantId: TenantId, staff: User[], parties: Party[], tasks: Task[]) {
	const own = <Row extends { tenantId: TenantId }>(rows: Row[]) => rows.filter((row) => row.tenantId === tenantId);
	const visit = own(context.snapshot.appointments).find((row) => row.partyId === parties[2].id);
	const [invoice] = own(context.snapshot.invoices);
	// Every entry names a record that exists, so «Öffnen» in the activity leads somewhere.
	const entries: { action: string; target: AuditEntry['target'] }[] = [
		{ action: 'party.created', target: { kind: 'party', id: parties[0].id, label: parties[0].displayName } },
		{ action: 'task.updated', target: { kind: 'task', id: tasks[1].id, label: tasks[1].title } },
		...(visit
			? [
					{
						action: 'appointment.updated',
						target: { kind: 'appointment' as const, id: visit.id, label: parties[2].displayName },
					},
				]
			: []),
		...(invoice
			? [{ action: 'invoice.created', target: { kind: 'invoice' as const, id: invoice.id, label: invoice.number } }]
			: []),
		{ action: 'party.updated', target: { kind: 'party', id: parties[3].id, label: parties[3].displayName } },
		{ action: 'task.created', target: { kind: 'task', id: tasks[3].id, label: tasks[3].title } },
	];
	entries.forEach(({ action, target }, index) => {
		const row = add(context, 'audit', { tenantId, actorId: staff[index % staff.length].id, action, target });
		row.createdAt = new Date(context.now.getTime() - (index + 1) * 2.5 * 3_600_000).toISOString();
	});
	const me = staff[0];
	const notify = (
		message: string,
		params: { [name: string]: string },
		href: string,
		kind: 'mention' | 'assignment' | 'invoice' | 'appointment' | 'system',
		read: boolean,
	) => add(context, 'notifications', { tenantId, userId: me.id, kind, message: { key: message, params }, href, read });
	notify(
		'ui.ws.notification.mentioned',
		{ name: `${staff[1].firstName} ${staff[1].lastName}`, target: tasks[1].title },
		`/planner/${tasks[1].id}`,
		'mention',
		false,
	);
	notify('ui.ws.notification.assigned', { target: tasks[3].title }, `/planner/${tasks[3].id}`, 'assignment', false);
	notify(
		'ui.ws.notification.invoice_overdue',
		{ number: `${context.now.getFullYear()}-0003` },
		'/finance',
		'invoice',
		false,
	);
	notify('ui.ws.notification.trial_ending', { days: '9' }, '/settings/billing', 'system', true);
}

export function seedSessions(context: SeedContext, besi: User, spitexStaff: readonly { user: User }[]) {
	const { now } = context;
	add(context, 'sessions', {
		userId: besi.id,
		device: 'Chrome auf macOS',
		location: 'Biel/Bienne',
		lastActiveAt: now.toISOString(),
	});
	add(context, 'sessions', {
		userId: besi.id,
		device: 'Safari auf iPhone',
		location: 'Lyss',
		lastActiveAt: new Date(now.getTime() - 26 * 3_600_000).toISOString(),
	});
	// The staff's phones, for the team page; Ruth has not signed in for a month.
	for (const [index, member] of spitexStaff.slice(1).entries())
		add(context, 'sessions', {
			userId: member.user.id,
			device: 'CLinks auf iPhone',
			location: 'Lyss',
			lastActiveAt: new Date(now.getTime() - (index === 2 ? 34 * 24 : index * 5 + 1) * 3_600_000).toISOString(),
		});
}
