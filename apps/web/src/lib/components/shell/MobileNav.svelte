<script lang="ts">
	import { page } from '$app/state';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import Menu from '@lucide/svelte/icons/menu';
	import Bell from '@lucide/svelte/icons/bell';
	import { onMount } from 'svelte';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { NotificationsModel } from '#lib/features/notifications/notifications.svelte';
	import { getSidebarContext } from '@clinks/ui/components/ui/sidebar';
	import { allNavigationItems, canNavigate, isNavigationActive } from '#lib/features/shell/navigation-items';
	import { href, routePath } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const sidebar = getSidebarContext();
	// Notifications with their count stay one tap away on a phone instead of behind «Mehr».
	const notifications = new NotificationsModel(workspace, { announce: false });
	onMount(() => notifications.resource.connect());
	/** The places most used on a phone, in this order; a role only gets the ones it may open. */
	const preferred = ['/calendar', '/contacts', '/spitex/clients', '/physio', '/mail', '/documents'];
	const items = $derived([
		{ path: '/dashboard', label: 'ui.ws.nav.dashboard', icon: LayoutDashboard },
		...preferred
			.flatMap((path) => allNavigationItems.filter((item) => item.path === path))
			.filter((item) => canNavigate(item, session))
			.slice(0, 3),
	]);
</script>

<nav
	class="bg-background/95 fixed inset-x-0 bottom-0 z-20 grid min-h-(--mobile-nav-height) auto-cols-fr grid-flow-col border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
	aria-label={workspace.t('ui.ws.shell.mobile_navigation')}
	{@attach actionBar}
>
	{#each items as item (item.path)}
		<a
			href={href(item.path)}
			class="text-muted-foreground aria-[current=page]:text-foreground aria-[current=page]:font-semibold aria-[current=page]:bg-muted/60 min-w-0 flex flex-col items-center gap-0.5 py-2 text-[11px] max-[22rem]:text-[10px]"
			aria-current={isNavigationActive(item, routePath(page.url)) ? 'page' : undefined}
		>
			<item.icon class="size-5" />
			{workspace.t(item.label)}
		</a>
	{/each}
	<a
		href={href('/notifications')}
		class="text-muted-foreground aria-[current=page]:text-foreground aria-[current=page]:font-semibold aria-[current=page]:bg-muted/60 min-w-0 flex flex-col items-center gap-0.5 py-2 text-[11px] max-[22rem]:text-[10px]"
		aria-current={routePath(page.url).startsWith('/notifications') ? 'page' : undefined}
		aria-label={notifications.unread > 0
			? workspace.t('ui.ws.notifications.button', { count: notifications.unread })
			: undefined}
	>
		<span class="relative">
			<Bell class="size-5" />
			{#if notifications.unread > 0}<span
					class="bg-destructive absolute -top-1 -right-2 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold text-white"
					aria-hidden="true"
				>
					{notifications.unread}
				</span>{/if}
		</span>
		{workspace.t('ui.ws.shell.notifications_short')}
	</a>
	<button
		class="text-muted-foreground flex flex-col items-center gap-0.5 py-2 text-[11px] max-[22rem]:text-[10px]"
		aria-expanded={sidebar.open}
		aria-haspopup="dialog"
		onclick={(event) => sidebar.toggle(event.currentTarget)}
	>
		<Menu class="size-5" />
		{workspace.t('ui.ws.shell.more')}
	</button>
</nav>
