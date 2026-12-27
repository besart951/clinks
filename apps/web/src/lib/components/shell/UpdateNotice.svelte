<script lang="ts">
	import { onMount } from 'svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { ReadyUpdate } from '#lib/platform/types';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	let apply = $state<ReadyUpdate>();
	let failed = $state(false);
	let busy = $state(false);

	async function advance() {
		if (busy) return;
		busy = true;
		try {
			if (apply) await apply();
			else apply = await workspace.platform.updater.prepare();
			failed = false;
		} catch {
			apply = undefined;
			failed = true;
		} finally {
			busy = false;
		}
	}

	onMount(() => void advance());
</script>

{#if apply || failed}
	<div
		class="notice bg-primary text-primary-foreground flex items-center justify-center gap-3 max-md:gap-2.5 px-4 py-1.5 text-sm"
		aria-busy={busy}
	>
		<RefreshCw class="size-4 shrink-0 max-md:size-5" aria-hidden="true" />
		<div>
			<span class="max-md:font-semibold max-md:text-[0.9375rem]">
				{workspace.t(failed ? 'ui.ws.update.failed' : 'ui.ws.update.available')}
			</span>
			{#if failed}<span class="mt-0.5 block text-sm md:hidden">{workspace.t('ui.ws.update.continue')}</span>{/if}
		</div>
		<Button
			size="sm"
			variant="secondary"
			class="max-md:bg-primary max-md:text-sm max-md:text-primary-foreground max-md:min-h-11 max-md:rounded-[0.625rem] max-md:font-semibold max-md:hover:bg-primary/90"
			aria-disabled={busy}
			onclick={advance}
		>
			{workspace.t(busy ? 'ui.loading' : failed ? 'ui.try_again' : 'ui.ws.update.reload')}
		</Button>
	</div>
{/if}

<style>
	@media (width < 48rem) {
		.notice {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding: 0.875rem var(--mobile-gutter);
			background: var(--primary-soft);
			color: var(--foreground);
			border-block-end: 1px solid var(--border);
			line-height: 1.35;
		}
		.notice > :global(svg),
		.notice > div > span:first-child {
			color: var(--primary);
		}
	}
	@media (width < 24rem) {
		.notice {
			grid-template-columns: auto minmax(0, 1fr);
			gap: 0.625rem;
		}
		.notice :global(button) {
			grid-column: 1 / -1;
		}
	}
</style>
