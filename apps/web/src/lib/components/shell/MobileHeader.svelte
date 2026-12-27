<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import { Button } from '@clinks/ui/components/ui/button';
	import { getSidebarContext, SidebarTrigger } from '@clinks/ui/components/ui/sidebar';
	import { useMobileHeading } from '#lib/features/shell/mobile-heading.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { search }: { search: () => void } = $props();
	const workspace = useWorkspace();
	const sidebar = getSidebarContext();
	const heading = useMobileHeading();
</script>

<header class="workspace-header sticky top-0 z-10 flex min-w-0 items-center border-b md:hidden">
	{#if heading.record}
		<a
			class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-lg leading-tight font-semibold"
			href={href(heading.record.back.path)}
		>
			<ChevronLeft class="size-5 shrink-0" aria-hidden="true" />{heading.record.back.label}
		</a>
	{:else}
		<SidebarTrigger label={workspace.t('ui.ws.shell.toggle_sidebar')} />
		<span class="ms-1 min-w-0 flex-1 truncate text-base font-semibold">{workspace.session.tenant?.name}</span>
	{/if}
	<Button variant="ghost" size="icon" class="size-11" onclick={search} aria-label={workspace.t('ui.ws.shell.search')}>
		<Search class="size-[1.375rem]" aria-hidden="true" />
	</Button>
	{#if sidebar.mobile && heading.record?.menu}
		{@render heading.record.menu()}
	{:else if heading.record}
		<Button
			variant="ghost"
			size="icon"
			class="size-11"
			aria-haspopup="dialog"
			aria-expanded={sidebar.open}
			aria-label={workspace.t('ui.ws.shell.toggle_sidebar')}
			onclick={(event) => sidebar.toggle(event.currentTarget)}
		>
			<Ellipsis class="size-[1.375rem]" aria-hidden="true" />
		</Button>
	{/if}
</header>

<style>
	.workspace-header {
		background: var(--canvas);
		min-block-size: calc(var(--mobile-header-height) + env(safe-area-inset-top, 0px));
		padding-block-start: env(safe-area-inset-top, 0px);
		padding-inline: max(0.625rem, env(safe-area-inset-left, 0px)) max(0.5rem, env(safe-area-inset-right, 0px));
	}
</style>
