import { addDays, today } from '@clinks/domain/dates';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import { loadPartyViews, type PartyReader } from '../../data/parties/directory.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { CommandSource } from './command-search.svelte.ts';
import { navigationCommands } from './navigation-commands.ts';
import { canNavigate } from './navigation-items.ts';

type CommandSearchContext = PartyReader &
	Pick<Workspace, 't'> & {
		readonly api: ListQueries<'appointments' | 'invoices' | 'mails' | 'tasks'>;
		readonly i18n: Pick<Workspace['i18n'], 'date' | 'dateTime'>;
	};

/** Read permissions on each opening, before touching the relevant repository. */
export function workspaceCommands(w: CommandSearchContext): CommandSource[] {
	const allowed =
		(module: ModuleKey, permission: Permission, read: CommandSource): CommandSource =>
		() =>
			canNavigate({ module, permission }, w.session) ? read() : [];
	return [
		() => navigationCommands(w),
		allowed('contacts', 'contacts.read', async () => {
			const contacts = await loadPartyViews(w, (party) => !party.archived);
			return contacts.map((row) => ({
				id: row.id,
				group: 'contacts' as const,
				label: row.name,
				detail: row.contactable.email || row.contactable.address?.city || '',
				path: `/contacts/${row.id}`,
			}));
		}),
		allowed('calendar', 'calendar.read', async () => {
			const from = today();
			const until = addDays(from, 30);
			const appointments = await w.api.appointments.list((row) => {
				const date = row.start.slice(0, 10);
				return date >= from && date <= until;
			});
			return appointments.slice(0, 60).map((row) => ({
				id: row.id,
				group: 'appointments' as const,
				label: row.title,
				detail: w.i18n.dateTime(row.start),
				path: `/calendar?date=${row.start.slice(0, 10)}&appointment=${row.id}`,
			}));
		}),
		allowed('finance', 'finance.read', async () => {
			const invoices = await w.api.invoices.list();
			return invoices.map((row) => ({
				id: row.id,
				group: 'invoices' as const,
				label: row.number,
				detail: w.i18n.date(row.issueDate),
				path: `/finance/invoices/${row.id}`,
			}));
		}),
		allowed('planner', 'planner.read', async () => {
			const tasks = await w.api.tasks.list();
			return tasks.map((row) => ({
				id: row.id,
				group: 'tasks' as const,
				label: row.title,
				detail: '',
				path: `/planner/${row.id}`,
			}));
		}),
		allowed('mail', 'mail.read', async () => {
			const mails = await w.api.mails.list();
			return mails.map((row) => ({
				id: row.id,
				group: 'mails' as const,
				label: row.subject,
				detail: row.fromName,
				path: `/mail?message=${row.id}`,
			}));
		}),
	];
}
