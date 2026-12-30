import { addDays } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { Task, TaskPriority, TaskStatus } from '@clinks/domain/tasks';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between, pick } from './context.ts';

const taskTitles: [string, TaskStatus, TaskPriority, string[]][] = [
	['Jahresabschluss vorbereiten', 'todo', 'high', ['Finanzen']],
	['Neue Mitarbeiterin einarbeiten', 'in_progress', 'medium', ['Team']],
	['Hygienekonzept überarbeiten', 'backlog', 'medium', ['Qualität']],
	['Offene Verordnungen prüfen', 'todo', 'urgent', ['Administration']],
	['Website-Texte aktualisieren', 'backlog', 'low', ['Marketing']],
	['Ferienplanung Dezember', 'review', 'high', ['Team']],
	['Material bestellen', 'done', 'medium', ['Einkauf']],
	['Newsletter Winterprogramm', 'in_progress', 'medium', ['Marketing']],
	['Datenschutzerklärung prüfen lassen', 'todo', 'high', ['Administration']],
	['Kassensturz November', 'done', 'low', ['Finanzen']],
	['Fortbildung anmelden', 'backlog', 'low', ['Team']],
	['Rückrufe Krankenkassen', 'in_progress', 'urgent', ['Administration']],
	['Fahrzeug zum Service', 'todo', 'medium', ['Einkauf']],
	['Qualitätsbericht schreiben', 'review', 'medium', ['Qualität']],
];

export function seedTasks(context: SeedContext, tenantId: TenantId, staff: User[], parties: Party[]): Task[] {
	return taskTitles.map(([title, status, priority, labels], index) =>
		add(context, 'tasks', {
			tenantId,
			title,
			description: 'Bitte bis zum Fälligkeitsdatum erledigen und im Team kurz rückmelden.',
			status,
			priority,
			assigneeIds: staff.length > 0 ? [pick(context, staff).id] : [],
			dueDate: addDays(context.today, between(context, -3, 20)),
			labels,
			order: index,
			partyId: index % 4 === 0 ? pick(context, parties).id : null,
			checklist: [
				{ text: 'Unterlagen zusammenstellen', done: status === 'done' || context.random() < 0.5 },
				{ text: 'Mit Leitung abstimmen', done: status === 'done' },
			],
		}),
	);
}
