import { insightAccess } from '../insights/access.ts';
import type { Component } from 'svelte';
import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import Users from '@lucide/svelte/icons/users';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import Clock from '@lucide/svelte/icons/clock';
import ChartColumn from '@lucide/svelte/icons/chart-column';
import Mail from '@lucide/svelte/icons/mail';
import FolderOpen from '@lucide/svelte/icons/folder-open';
import Wallet from '@lucide/svelte/icons/wallet';
import HeartPulse from '@lucide/svelte/icons/heart-pulse';
import House from '@lucide/svelte/icons/house';
import History from '@lucide/svelte/icons/history';
import Settings from '@lucide/svelte/icons/settings';
import type { ModuleKey, Permission } from '@clinks/domain/modules';

import FileSignature from '@lucide/svelte/icons/file-signature';
import Clapperboard from '@lucide/svelte/icons/clapperboard';
import { contractAreas } from '../contracts/access';
import { mediaAreas } from '../media/access';
import SquareKanban from '@lucide/svelte/icons/square-kanban';
import { calendarAccess, taskBoardPath } from '../calendar/calendar-views';
import { focusedNavPaths, isSpitexFocused } from './focused-spitex.ts';
export interface NavigationItem {
	path: string;
	/** The section the item stands for, when it opens on one of its pages (Spitex › Klient:innen). */
	section?: string;
	label: string;
	/** Alternative label when the tenant uses the focused Spitex view. */
	focusedLabel?: string;
	icon: Component<{ class?: string }>;
	module?: ModuleKey;
	permission?: Permission;
	contracts?: boolean;
	/** Shown when the person may edit, publish or sell the media of an area. */
	media?: boolean;
	/** Shown when the person gets a view of the calendar: the whole calendar or their own visits. */
	calendar?: boolean;
	insights?: boolean;
	/** Shown only when the tenant uses the focused Spitex view. */
	focusedOnly?: boolean;
	shortcut?: string;
}

export interface NavigationGroup {
	label: string;
	items: NavigationItem[];
}

export const navigationGroups: NavigationGroup[] = [
	{
		label: 'ui.ws.nav.overview',
		items: [{ path: '/dashboard', label: 'ui.ws.nav.dashboard', icon: LayoutDashboard, shortcut: 'd' }],
	},
	{
		label: 'ui.ws.nav.work',
		items: [
			{
				path: '/contacts',
				label: 'ui.ws.module.contacts',
				icon: Users,
				module: 'contacts',
				permission: 'contacts.read',
				shortcut: 'c',
			},
			{
				path: '/calendar',
				label: 'ui.ws.module.calendar',
				icon: CalendarDays,
				module: 'calendar',
				calendar: true,
				shortcut: 'k',
			},
			{
				path: '/settings/team',
				label: 'ui.ws.settings.team',
				icon: Users,
				permission: 'team.manage',
				focusedOnly: true,
				shortcut: 'u',
			},
			{ path: '/mail', label: 'ui.ws.module.mail', icon: Mail, module: 'mail', permission: 'mail.read', shortcut: 'm' },
			{ path: '/time', label: 'ui.ws.time.title', icon: Clock, permission: 'time.track', shortcut: 'z' },
			{
				path: '/contracts',
				label: 'ui.ws.contract.title',
				icon: FileSignature,
				contracts: true,
			},
			{
				path: '/documents',
				label: 'ui.ws.module.documents',
				icon: FolderOpen,
				module: 'documents',
				permission: 'documents.read',
				shortcut: 'o',
			},
		],
	},
	{
		label: 'ui.ws.nav.industry',
		items: [
			{
				path: '/physio',
				label: 'ui.ws.module.physio',
				icon: HeartPulse,
				module: 'physio',
				permission: 'physio.read',
				shortcut: 'p',
			},
			{
				path: '/spitex/clients',
				section: '/spitex',
				label: 'ui.ws.module.spitex',
				focusedLabel: 'ui.ws.spitex.clients',
				icon: House,
				module: 'spitex',
				permission: 'spitex.read',
				shortcut: 's',
			},
			{ path: '/media', label: 'ui.ws.nav.media', icon: Clapperboard, media: true },
		],
	},
	{
		label: 'ui.ws.nav.administration',
		items: [
			{
				path: '/finance',
				label: 'ui.ws.module.finance',
				icon: Wallet,
				module: 'finance',
				permission: 'finance.read',
				shortcut: 'f',
			},
			{
				path: '/insights',
				label: 'ui.ws.insights.title',
				icon: ChartColumn,
				insights: true,
				shortcut: 'i',
			},
			{ path: '/activity', label: 'ui.ws.nav.activity', icon: History, permission: 'audit.read', shortcut: 'a' },
			{ path: '/settings', label: 'ui.ws.nav.settings', icon: Settings, shortcut: 'e' },
		],
	},
];

/**
 * Destinations that are a view of another entry rather than an entry of their own: they have no place in the
 * navigation, but the search and the `g` shortcuts reach them (`g t`: the tasks' board in the calendar).
 */
export const viewDestinations: NavigationItem[] = [
	{
		path: taskBoardPath,
		label: 'ui.ws.module.planner',
		icon: SquareKanban,
		module: 'planner',
		permission: 'planner.read',
		shortcut: 't',
	},
];

export const allNavigationItems = [...navigationGroups.flatMap((group) => group.items), ...viewDestinations];

/** Whether the page at `path` belongs to the item: its own page, a page below it, or its section. */
export function isNavigationActive(item: Pick<NavigationItem, 'path' | 'section'>, path: string): boolean {
	const root = item.section ?? item.path;
	return path === item.path || path === root || path.startsWith(`${root}/`) || path.startsWith(`${item.path}/`);
}

/** The display label for an item, narrowed in the focused Spitex view. */
export function navigationLabel(
	item: Pick<NavigationItem, 'label' | 'focusedLabel'>,
	session: Parameters<typeof isSpitexFocused>[0],
): string {
	return isSpitexFocused(session) && item.focusedLabel ? item.focusedLabel : item.label;
}

/** A destination is available when the workspace includes its module and the role grants its permission. */
export function canNavigate(
	item: Pick<NavigationItem, 'module' | 'permission' | 'contracts' | 'media' | 'calendar' | 'insights'> & {
		path?: string;
		focusedOnly?: boolean;
	},
	session: {
		can(permission: Permission): boolean;
		hasModule(module: ModuleKey): boolean;
		tenant?: { featureFlags: readonly string[] } | null;
	},
): boolean {
	const focused = isSpitexFocused(session);
	if (item.focusedOnly && !focused) return false;
	if (focused && item.path && !focusedNavPaths.has(item.path)) return false;
	return (
		(!item.insights || insightAccess(session).available) &&
		(!item.contracts || contractAreas(session).length > 0) &&
		(!item.media || mediaAreas(session).length > 0) &&
		(!item.calendar || calendarAccess(session).displays.length > 0) &&
		(!item.module || session.hasModule(item.module)) &&
		(!item.permission || session.can(item.permission))
	);
}
