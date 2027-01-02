<script lang="ts">
	import DevPanel from './DevPanel.svelte';
	import Count from '@clinks/ui/kit/Count.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
	import { Sidebar, SidebarContent, getSidebarContext } from '@clinks/ui/components/ui/sidebar';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import TenantSwitcher from './TenantSwitcher.svelte';
	import NotificationBell from './NotificationBell.svelte';
	import SyncStatus from './SyncStatus.svelte';
	import UserMenu from './UserMenu.svelte';
	import {
		canNavigate,
		isNavigationActive,
		navigationGroups,
		navigationLabel,
		type NavigationItem,
	} from '#lib/features/shell/navigation-items';
	import { isSpitexFocused } from '#lib/features/shell/focused-spitex';
	import { NavBadges, type NavBadge } from '#lib/features/shell/nav-badges.svelte';
	import LocalePicker from '../common/LocalePicker.svelte';
	import TrialNote from './TrialNote.svelte';
	import { href, routePath } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { actions }: { actions: { search: () => void; shortcuts: () => void } } = $props();

	const workspace = useWorkspace();
	const sidebar = getSidebarContext();
	const session = workspace.session;
	const badges = new NavBadges(workspace);
	const sidebarKey = 'clinks.workspace.sidebar.open';
	const widthKey = 'clinks.workspace.sidebar.width';
	const sidebarId = $props.id();
	let dark = $state(false);
	/** Collapsed on a wide screen: an icon rail with tooltips instead of the full menu. */
	const rail = $derived(!sidebar.mobile && !sidebar.open);

	onMount(() => {
		dark = document.documentElement.classList.contains('dark');
		const storedWidth = workspace.platform.preferences.read<unknown>(widthKey, sidebar.preferredWidth);
		if (typeof storedWidth === 'number' && Number.isFinite(storedWidth)) sidebar.preferredWidth = storedWidth;
		if (!sidebar.mobile) sidebar.open = workspace.platform.preferences.read(sidebarKey, true);
		return badges.resource.connect();
	});

	const groups = $derived(
		navigationGroups
			.map((group) => ({
				...group,
				items: group.items.filter((item) => item.path !== '/settings' && canNavigate(item, session)),
			}))
			.filter((group) => group.items.length > 0),
	);
	const settingsActive = $derived(
		routePath(page.url).startsWith('/settings') &&
			!(isSpitexFocused(session) && routePath(page.url).startsWith('/settings/team')),
	);

	function active(item: NavigationItem) {
		return isNavigationActive(item, routePath(page.url));
	}

	function closeOnMobile() {
		if (sidebar.mobile) sidebar.close();
	}

	// Also dismiss after navigation from portalled menus, such as the account menu or notifications.
	afterNavigate(closeOnMobile);

	/** Cmd/Ctrl + B, like most editors; ignored while typing so rich text keeps its bold shortcut. */
	function onKeydown(event: KeyboardEvent) {
		if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'b' || sidebar.mobile) return;
		const target = event.target as HTMLElement | null;
		if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;
		event.preventDefault();
		toggleSidebar();
	}

	function toggleSidebar() {
		sidebar.toggle();
		workspace.platform.preferences.write(sidebarKey, sidebar.open);
	}

	function toggleTheme() {
		workspace.theme.toggle();
		dark = document.documentElement.classList.contains('dark');
	}

	/**
	 * One look for every entry: 13px on the sunken sidebar; the current page is a raised pill with a border, a
	 * heavier weight and its icon in the action colour, so it does not rest on the pill's faint contrast alone.
	 */
	const entry =
		'group/entry text-foreground/80 hover:bg-sidebar-accent hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-card aria-[current=page]:ring-border relative flex h-8 items-center pointer-coarse:min-h-11 gap-2.5 rounded-md px-2 text-[13px] transition-colors aria-[current=page]:font-semibold aria-[current=page]:ring-1';
	const entryIcon =
		'size-4 shrink-0 opacity-75 group-aria-[current=page]/entry:text-primary group-aria-[current=page]/entry:opacity-100';
	/** Badges are tinted counts: attention in the warning tone, information in the primary one. */
	const badgeTone = { attention: 'warning', info: 'primary' } as const satisfies Record<NavBadge['tone'], string>;
</script>

<svelte:window onkeydown={onKeydown} />

<Sidebar id={sidebarId} label={workspace.t('ui.ws.shell.main_navigation')} class="border-r">
	{#if !sidebar.mobile && sidebar.open}
		<ResizeHandle
			panel={{ label: workspace.t('ui.ws.shell.resize_sidebar'), controls: sidebarId }}
			range={{ value: sidebar.width, min: sidebar.minWidth, max: sidebar.maxWidth }}
			events={{
				onresize: (width) => (sidebar.preferredWidth = width),
				oncommit: (width) => workspace.platform.preferences.write(widthKey, width),
			}}
		/>
	{/if}
	<div class="flex shrink-0 items-center gap-1 pt-3 pb-2 {rail ? 'justify-center px-2' : 'px-3'}">
		{#if !rail}
			<TenantSwitcher />
			<NotificationBell />
		{/if}
		{#if sidebar.mobile}
			<button
				type="button"
				class="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground grid size-11 shrink-0 place-items-center rounded-md"
				aria-label={workspace.t('ui.ws.shell.close_menu')}
				onclick={closeOnMobile}
			>
				<X class="size-4" />
			</button>
		{:else}
			<button
				type="button"
				class="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground grid size-8 shrink-0 place-items-center rounded-md"
				aria-expanded={sidebar.open}
				aria-keyshortcuts="Meta+B Control+B"
				title={workspace.t(rail ? 'ui.ws.shell.expand_sidebar' : 'ui.ws.shell.collapse_sidebar')}
				aria-label={workspace.t(rail ? 'ui.ws.shell.expand_sidebar' : 'ui.ws.shell.collapse_sidebar')}
				onclick={toggleSidebar}
			>
				{#if rail}<PanelLeftOpen class="size-4" />{:else}<PanelLeftClose class="size-4" />{/if}
			</button>
		{/if}
	</div>
	<div class="pb-2 {rail ? 'px-2' : 'px-3'}">
		<button
			type="button"
			class="text-muted-foreground bg-card hover:text-foreground flex h-8 w-full items-center pointer-coarse:min-h-11 gap-2 rounded-md border text-[13px] {rail
				? 'justify-center'
				: 'px-2.5'}"
			onclick={actions.search}
			aria-keyshortcuts="Control+K Meta+K"
			title={rail ? workspace.t('ui.ws.shell.search_actions') : undefined}
		>
			<Search class="size-3.5" />
			<span class="flex-1 text-left {rail ? 'sr-only' : ''}">{workspace.t('ui.ws.shell.search_actions')}</span>
			{#if !rail && !sidebar.mobile}<kbd class="bg-muted rounded border px-1 font-sans text-[10px]">
					Ctrl / ⌘ K
				</kbd>{/if}
		</button>
	</div>
	<SidebarContent
		class="{rail ? 'px-2' : 'px-3'} {sidebar.mobile
			? '[@media(max-height:30rem)]:flex-none [@media(max-height:30rem)]:overflow-visible'
			: ''}"
	>
		<nav aria-label={workspace.t('ui.ws.shell.main_navigation')} class="grid gap-3 py-2">
			{#each groups as group, index (group.label)}
				<div class="grid gap-0.5">
					{#if index > 0 && !rail}
						<p class="text-muted-foreground px-2 pb-1 text-xs font-semibold">
							{workspace.t(group.label)}
						</p>
					{:else if index > 0}
						<hr class="mx-1 mb-1" />
					{/if}
					{#each group.items as item (item.path)}
						{@const badge = badges.get(item.path)}
						<a
							href={href(item.path)}
							onclick={closeOnMobile}
							aria-current={active(item) ? 'page' : undefined}
							title={rail ? workspace.t(navigationLabel(item, session)) : undefined}
							class="{entry} {rail ? 'justify-center' : ''}"
						>
							<item.icon class={entryIcon} />
							<span class="flex-1 truncate {rail ? 'sr-only' : ''}">{workspace.t(navigationLabel(item, session))}</span>
							{#if badge && rail}
								<span
									class="absolute top-1 right-1 size-2 rounded-full {badge.tone === 'attention'
										? 'bg-[var(--warning)]'
										: 'bg-[var(--label-blue)]'}"
								></span>
								<span class="sr-only">{workspace.t('ui.ws.shell.badge', { count: badge.count })}</span>
							{:else if badge}
								<Count
									value={badge.count}
									tone={badgeTone[badge.tone]}
									label={workspace.t('ui.ws.shell.badge', { count: badge.count })}
								/>
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</nav>
	</SidebarContent>
	<div class="grid shrink-0 grid-cols-[minmax(0,1fr)] gap-1 pt-2 pb-3 {rail ? 'px-2' : 'px-3'}">
		{#if !rail}
			{#if workspace.demo}
				<p class="bg-card text-muted-foreground mb-1 rounded-lg border px-2.5 py-2 text-[11px] leading-snug">
					<span class="mr-1 inline-block size-1.5 rounded-full bg-[var(--warning)] align-middle"
					></span>{workspace.persistent
						? workspace.t('ui.ws.shell.demo_note')
						: workspace.t('ui.ws.shell.demo_note_volatile')}
				</p>
			{/if}
			<TrialNote />
		{/if}
		<a
			href={href('/settings')}
			onclick={closeOnMobile}
			aria-current={settingsActive ? 'page' : undefined}
			title={rail ? workspace.t('ui.ws.nav.settings') : undefined}
			class="{entry} {rail ? 'justify-center' : ''}"
		>
			<SlidersHorizontal class={entryIcon} /><span class={rail ? 'sr-only' : ''}>
				{workspace.t('ui.ws.nav.settings')}
			</span>
		</a>
		<!-- Theme and language side by side, as in the design: both are quick switches, not destinations. -->
		<div class="flex items-center gap-1 {rail ? 'flex-col' : ''}">
			<button
				type="button"
				class="{entry} min-w-0 flex-1 {rail ? 'justify-center' : ''}"
				title={workspace.t(dark ? 'ui.ws.shell.light_theme' : 'ui.ws.shell.dark_theme')}
				onclick={toggleTheme}
			>
				{#if dark}<Sun class={entryIcon} />{:else}<Moon class={entryIcon} />{/if}
				<span class="truncate {rail ? 'sr-only' : ''}">
					{workspace.t(dark ? 'ui.ws.shell.light_short' : 'ui.ws.shell.dark_short')}
				</span>
			</button>
			{#if workspace.demo}<DevPanel />{/if}
			<LocalePicker look={rail ? 'flag' : 'code'} />
		</div>
		<div class="mt-1 flex items-center gap-1 border-t pt-2" class:hidden={rail}>
			<UserMenu onShortcuts={actions.shortcuts} />
			<SyncStatus />
		</div>
	</div>
</Sidebar>
