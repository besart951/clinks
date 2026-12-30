<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
	import { Button } from '@clinks/ui/components/ui/button';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		count,
		visits,
		calendar,
		panel,
	}: {
		count: number;
		visits: Snippet<[Snippet]>;
		calendar: Snippet;
		/** Something about one visit, beside the plan; it hears whether there is room there (`docked`). */
		panel?: Snippet<[boolean]>;
	} = $props();
	const workspace = useWorkspace();
	const panelId = $props.id();
	const preferences = workspace.platform.preferences;
	const openKey = 'clinks.spitex.openVisits.open';
	const widthKey = 'clinks.spitex.openVisits.width';
	const minWidth = 224;
	const storedWidth = preferences.read(widthKey, 288);
	let open = $state(preferences.read<boolean>(openKey, true) !== false);
	let width = $state(Number.isFinite(storedWidth) ? storedWidth : 288);
	let boardWidth = $state(0);
	// Reserve at least 320px for the time grid and the gap between panes.
	const maxWidth = $derived(
		boardWidth ? Math.max(minWidth, Math.min(480, Math.floor(boardWidth / 2), boardWidth - 336)) : 480,
	);
	/** Beside the plan as long as both keep a usable width; otherwise the panel is a sheet above it. */
	const docked = $derived(boardWidth >= 880);
	const actualWidth = $derived(Math.max(minWidth, Math.min(width, maxWidth)));
	const toggleLabel = $derived(workspace.t(open ? 'ui.ws.spitex.hide_open_visits' : 'ui.ws.spitex.show_open_visits'));

	let toggleButton = $state<HTMLElement | null>(null);

	async function toggle() {
		open = !open;
		preferences.write(openKey, open);
		await tick();
		toggleButton?.focus({ preventScroll: true });
	}
</script>

<span class="sr-only" id="{panelId}-count">{workspace.t('ui.ws.spitex.open_count', { count })}</span>
{#snippet toggleControl()}
	<Button
		bind:ref={toggleButton}
		variant={open ? 'ghost' : 'outline'}
		size={open ? 'icon-sm' : 'sm'}
		aria-label={toggleLabel}
		aria-expanded={open}
		aria-describedby="{panelId}-count"
		aria-controls={panelId}
		title={toggleLabel}
		class="pointer-coarse:min-h-11 pointer-coarse:min-w-11 {open
			? 'opacity-0 group-focus-within/open:opacity-100 group-hover/open:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(any-pointer:coarse)]:opacity-100'
			: 'max-w-full w-full @xl/board:w-auto @xl/board:max-w-none @xl/board:ms-1 @xl/board:size-8 @xl/board:px-0 @xl/board:[@media(hover:hover)_and_(pointer:fine)_and_(not_(any-pointer:coarse))]:opacity-0 group-hover/edge:opacity-100! focus-visible:opacity-100!'}"
		onclick={toggle}
	>
		{#if open}
			<PanelLeftClose aria-hidden="true" />
		{:else}
			<PanelLeftOpen aria-hidden="true" />
			<span class="truncate @xl/board:hidden">{workspace.t('ui.ws.spitex.open_visits')}</span><span
				class="bg-muted rounded-md px-1.5 text-xs tabular-nums @xl/board:hidden"
			>
				{count}
			</span>
		{/if}
	</Button>
{/snippet}

<div class="md:@container/board" bind:clientWidth={boardWidth}>
	<div
		class="relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 @xl/board:gap-4 {panel && docked
			? open
				? 'grid-cols-[minmax(0,1fr)_22rem] @min-[84rem]/board:grid-cols-[var(--visit-width)_minmax(0,1fr)_22rem]'
				: 'grid-cols-[minmax(0,1fr)_22rem]'
			: open
				? '@xl/board:grid-cols-[var(--visit-width)_minmax(0,1fr)]'
				: ''}"
		style:--visit-width="{actualWidth}px"
	>
		{#if !open}
			<!-- The narrow edge reveals the control from any calendar row, without reserving a column. -->
			<div
				class="group/edge min-w-0 @xl/board:absolute top-0 left-0 z-20 @xl/board:bottom-0 @xl/board:-left-1 @xl/board:w-2 print:hidden"
			>
				{@render toggleControl()}
			</div>
		{/if}
		<!-- The panel is about a visit already chosen: with little room it takes the place of the list until it closes. -->
		<div
			class={panel && docked
				? `hidden ${open ? '@min-[84rem]/board:relative @min-[84rem]/board:grid @min-[84rem]/board:content-start @min-[84rem]/board:gap-4' : '@min-[84rem]/board:contents'}`
				: `contents ${open ? '@xl/board:relative @xl/board:grid @xl/board:content-start @xl/board:gap-4' : ''}`}
		>
			<div id={panelId} hidden={!open} class="min-w-0 print:hidden">
				{#if open}{@render visits(toggleControl)}{/if}
			</div>
			{#if open}
				<ResizeHandle
					panel={{ label: workspace.t('ui.ws.spitex.resize_open_visits'), controls: panelId }}
					range={{ value: actualWidth, min: minWidth, max: maxWidth }}
					events={{ onresize: (next) => (width = next), oncommit: (next) => preferences.write(widthKey, next) }}
					layout={{ class: 'hidden @xl/board:right-[-0.5rem] @xl/board:flex print:hidden' }}
				/>
			{/if}
		</div>
		<div class="order-2 min-w-0">
			{@render calendar()}
		</div>
		{#if panel}
			{#if docked}<div class="order-3 min-w-0">{@render panel(true)}</div>{:else}{@render panel(false)}{/if}
		{/if}
	</div>
</div>
