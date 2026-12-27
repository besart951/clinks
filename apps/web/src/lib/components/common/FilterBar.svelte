<!--
	One way to filter every list: the search, then a «Filter» button that names how many filters are on and opens
	them together (a popover on wide screens, a sheet from the bottom on phones). Further page actions follow.
-->
<script lang="ts">
	import Count from '@clinks/ui/kit/Count.svelte';
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SearchInput from './SearchInput.svelte';

	let {
		search = $bindable(''),
		searchLabel,
		active = 0,
		onreset,
		filters,
		children,
	}: {
		search?: string;
		searchLabel: string;
		/** How many filters differ from their default: shown on the button, and «Zurücksetzen» appears. */
		active?: number;
		onreset?: () => void;
		/** The filter fields, one per row (`FilterField`). */
		filters?: Snippet;
		/** Actions after the filters, such as «Duplikate». */
		children?: Snippet;
	} = $props();

	const workspace = useWorkspace();
	// The kind of overlay follows the screen, not the bar: a sheet where a popover would cover the list anyway.
	const wide = new MediaQuery('min-width: 40rem');
	let open = $state(false);
	const label = $derived(
		active > 0 ? workspace.t('ui.ws.filter.button_active', { count: active }) : workspace.t('ui.ws.filter.button'),
	);
</script>

{#snippet trigger(props: Record<string, unknown>)}
	<Button {...props} variant="outline" class="gap-1.5 max-md:min-h-11" aria-label={label}>
		<SlidersHorizontal class="size-4" />{workspace.t('ui.ws.filter.title')}
		{#if active > 0}<Count value={active} />{/if}
	</Button>
{/snippet}

{#snippet panel()}
	<div class="grid gap-4">
		{@render filters?.()}
		{#if active > 0 && onreset}
			<Button variant="ghost" size="sm" class="justify-self-start" onclick={onreset}>
				<RotateCcw class="size-4" />{workspace.t('ui.ws.filter.reset')}
			</Button>
		{/if}
	</div>
{/snippet}

<div class="mb-4 flex flex-wrap items-center gap-2">
	<SearchInput
		bind:value={search}
		label={searchLabel}
		class="w-full max-sm:min-w-0 max-sm:flex-[1_1_11.5rem] sm:w-72"
	/>
	{#if filters}
		{#if wide.current}
			<Popover.Root bind:open>
				<Popover.Trigger>
					{#snippet child({ props })}{@render trigger(props)}{/snippet}
				</Popover.Trigger>
				<Popover.Content
					align="start"
					collisionPadding={8}
					class="max-h-[min(75dvh,36rem,var(--bits-popover-content-available-height))] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-4"
				>
					{@render panel()}
				</Popover.Content>
			</Popover.Root>
		{:else}
			<Sheet.Root bind:open>
				<Sheet.Trigger>
					{#snippet child({ props })}{@render trigger(props)}{/snippet}
				</Sheet.Trigger>
				<!-- The filters scroll; «Fertig» stays in reach below them. -->
				<Sheet.Content side="bottom" class="max-h-[85dvh] rounded-t-xl">
					<Sheet.Header>
						<Sheet.Title>{workspace.t('ui.ws.filter.title')}</Sheet.Title>
					</Sheet.Header>
					<div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{@render panel()}</div>
					<Sheet.Footer class="pb-[max(1rem,env(safe-area-inset-bottom))]">
						<Button onclick={() => (open = false)}>{workspace.t('ui.ws.filter.done')}</Button>
					</Sheet.Footer>
				</Sheet.Content>
			</Sheet.Root>
		{/if}
	{/if}
	{@render children?.()}
</div>
