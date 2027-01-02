import type { PartyReader } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';
import { taskBoardPath } from '../calendar/calendar-views.ts';
import type { CommandEntry } from './command-search.svelte.ts';
import { isSpitexFocused } from './focused-spitex.ts';
import { allNavigationItems, canNavigate, navigationLabel } from './navigation-items.ts';

type NavigationContext = Pick<Workspace, 't'> & {
	readonly session: PartyReader['session'] & { tenant?: { featureFlags: readonly string[] } | null };
};

export function navigationCommands({ session, t }: NavigationContext): CommandEntry[] {
	const focused = isSpitexFocused(session);
	const actions = (
		[
			['new-contact', 'ui.ws.command.new_contact', '/contacts?new=1', 'contacts', 'contacts.write', undefined],
			[
				'new-appointment',
				'ui.ws.command.new_appointment',
				'/calendar?new=1',
				'calendar',
				'calendar.write',
				'appointment',
			],
			['new-task', 'ui.ws.command.new_task', `${taskBoardPath}&new=1`, 'planner', 'planner.write', 'task'],
			['new-mail', 'ui.ws.command.new_mail', '/mail?compose=1', 'mail', 'mail.write', 'mail'],
			['new-invoice', 'ui.ws.command.new_invoice', '/finance/invoices/new', 'finance', 'finance.write', undefined],
		] as const
	)
		.filter(
			([id, , , module, permission]) =>
				(!focused || id === 'new-appointment') && canNavigate({ module, permission }, session),
		)
		.map(([id, label, path, , , create]) => ({
			id,
			group: 'actions' as const,
			label: t(label),
			detail: '',
			path,
			create,
		}));
	const pages = allNavigationItems
		.filter((item) => canNavigate(item, session))
		.map((item) => ({
			id: `page-${item.path}`,
			group: 'pages' as const,
			label: t(navigationLabel(item, session)),
			detail: '',
			path: item.path,
		}));
	return [...actions, ...pages];
}
