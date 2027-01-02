<script lang="ts">
	import { page } from '$app/state';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';

	import Bell from '@lucide/svelte/icons/bell';
	import { onMount } from 'svelte';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { NotificationsModel } from '#lib/features/notifications/notifications.svelte';

	import { isSpitexFocused } from '#lib/features/shell/focused-spitex';
	import {
		allNavigationItems,
		canNavigate,
		isNavigationActive,
		navigationLabel,
	} from '#lib/features/shell/navigation-items';
	import { href, routePath } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;

	// Notifications with their count stay one tap away on a phone instead of behind «Mehr».
	const notifications = new NotificationsModel(workspace, { announce: false });
	onMount(() => notifications.resource.connect());
	/** The places most used on a phone, in this order; a role only gets the ones it may open. */
	const preferred = ['/calendar', '/contacts', '/spitex/clients', '/physio', '/mail', '/documents'];
	const focusedPreferred = ['/calendar', '/spitex/clients', '/settings/team'];
	const items = $derived(
		isSpitexFocused(session)
			? focusedPreferred
					.flatMap((path) => allNavigationItems.filter((item) => item.path === path))
					.filter((item) => canNavigate(item, session))
			: [
					{ path: '/dashboard', label: 'ui.ws.nav.dashboard', icon: LayoutDashboard },
					...preferred
						.flatMap((path) => allNavigationItems.filter((item) => item.path === path))
						.filter((item) => canNavigate(item, session))
						.slice(0, 3),
				],
	);
</script>

<nav
	class="bg-card fixed inset-x-0 bottom-0 z-20 grid min-h-(--mobile-nav-min) auto-cols-[1fr] grid-flow-col border-t md:hidden"
	aria-label={workspace.t('ui.ws.shell.mobile_navigation')}
	data-mobile-nav
	{@attach actionBar}
>
	{#each items as item (item.path)}
		<a href={href(item.path)} aria-current={isNavigationActive(item, routePath(page.url)) ? 'page' : undefined}>
			<span class="mark"><item.icon class="size-5" aria-hidden="true" /></span>
			{workspace.t(navigationLabel(item, session))}
		</a>
	{/each}
	<a
		href={href('/notifications')}
		aria-current={routePath(page.url).startsWith('/notifications') ? 'page' : undefined}
		aria-label={notifications.unread > 0
			? workspace.t('ui.ws.notifications.button', { count: notifications.unread })
			: undefined}
	>
		<span class="mark relative">
			<Bell class="size-5" aria-hidden="true" />
			{#if notifications.unread > 0}<span
					class="bg-destructive absolute -top-0.5 right-0 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold text-destructive-foreground"
					aria-hidden="true"
				>
					{notifications.unread}
				</span>{/if}
		</span>
		{workspace.t('ui.ws.shell.notifications_short')}
	</a>
</nav>

<style>
	nav {
		container: quick-nav / inline-size;
		padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
		padding-block-end: env(safe-area-inset-bottom, 0px);
	}
	a {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-inline-size: 0;
		gap: 0.125rem;
		padding-block: 0.35rem;
		color: var(--muted-foreground);
		font-size: clamp(0.625rem, 0.4rem + 1.3vw, 0.75rem);
		line-height: 1.3;
		text-align: center;
		overflow-wrap: anywhere;
	}
	/* Share spare width evenly, giving a longer label its intrinsic minimum while there is room. */
	@container quick-nav (width >= 15rem) {
		a {
			min-inline-size: auto;
			padding-inline: 0.25rem;
			overflow-wrap: break-word;
		}
	}
	.mark {
		display: grid;
		place-items: center;
		inline-size: min(3.5rem, 92%);
		block-size: 1.875rem;
		border-radius: 999px;
	}
	[aria-current='page'] {
		color: var(--primary);
		font-weight: 600;
	}
	[aria-current='page'] .mark {
		background: var(--primary-soft);
	}
	[aria-current='page'] :global(svg) {
		stroke-width: 2.5;
	}
	@media (forced-colors: active) {
		[aria-current='page'] .mark {
			outline: 2px solid LinkText;
		}
	}
</style>
