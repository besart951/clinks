<script lang="ts">
	import { Skeleton } from '@clinks/ui/components/ui/skeleton';
	import { placeholderDelay } from '#lib/state/loading';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		loading = true,
		rows = 6,
		variant = 'list',
	}: { loading?: boolean; rows?: number; variant?: 'list' | 'cards' | 'detail' } = $props();
	const workspace = useWorkspace();
	let announcement = $state('');
	let lastMessage = '';
	$effect(() => {
		announcement = '';
		if (!loading) return;
		const message = workspace.t('ui.loading');
		const timer = setTimeout(() => {
			// Some screen readers skip an identical announcement on retry.
			lastMessage = message === lastMessage ? message + '\u00a0' : message;
			announcement = lastMessage;
		}, placeholderDelay);
		return () => clearTimeout(timer);
	});
</script>

<span role="status" class="sr-only" hidden={!loading}>{announcement}</span>

<!-- Shown late on purpose (`loading-defer`): a quick answer never flashes a skeleton. -->
{#if loading}
	<div aria-busy="true" inert aria-hidden="true" class="loading-defer space-y-3">
		{#if variant === 'cards'}
			<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{#each { length: rows } as _, index (index)}<Skeleton class="h-28 rounded-xl" />{/each}
			</div>
		{:else if variant === 'detail'}
			<Skeleton class="h-8 w-1/3" />
			<Skeleton class="h-4 w-1/2" />
			<Skeleton class="h-64 rounded-xl" />
		{:else}
			{#each { length: rows } as _, index (index)}
				<div class="flex items-center gap-3">
					<Skeleton class="size-9 rounded-full" />
					<div class="flex-1 space-y-2"><Skeleton class="h-4 w-2/5" /><Skeleton class="h-3 w-1/4" /></div>
					<Skeleton class="h-6 w-20" />
				</div>
			{/each}
		{/if}
	</div>
{/if}

<style>
	@media (forced-colors: active) {
		[aria-busy='true'] :global([data-slot='skeleton']) {
			forced-color-adjust: none;
			background: GrayText;
		}
	}
</style>
