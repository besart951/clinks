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
		class="bg-primary text-primary-foreground flex items-center justify-center gap-3 px-4 py-1.5 text-sm"
		aria-busy={busy}
	>
		<RefreshCw class="size-4 shrink-0" aria-hidden="true" />
		<span>{workspace.t(failed ? 'ui.ws.update.failed' : 'ui.ws.update.available')}</span>
		<Button size="sm" variant="secondary" aria-disabled={busy} onclick={advance}>
			{workspace.t(busy ? 'ui.loading' : failed ? 'ui.try_again' : 'ui.ws.update.reload')}
		</Button>
	</div>
{/if}
