<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import X from '@lucide/svelte/icons/x';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { UploadList, UploadState } from '#lib/features/documents/upload-list.svelte';
	let { uploads }: { uploads: UploadList } = $props();
	const workspace = useWorkspace();
	const finished = $derived(uploads.saved + uploads.issues === uploads.items.length);
	function label(state: UploadState) {
		if (state.stage === 'error') return state.message || workspace.t('error.ws.document_failed');
		if (state.stage === 'queued' && workspace.sync?.connected) return workspace.t('ui.ws.documents.transfer_local');
		return workspace.t(`ui.ws.documents.transfer_${state.stage}`);
	}
</script>

{#if uploads.items.length}
	<section class="bg-card mb-4 rounded-xl border p-3 text-sm" aria-label={workspace.t('ui.ws.documents.transfer_open')}>
		<div class="flex items-center justify-between gap-2">
			<p role="status" class="font-medium">
				{workspace.t('ui.ws.documents.transfer_summary', { saved: uploads.saved, total: uploads.items.length })}
				{#if uploads.issues}
					· {workspace.t('ui.ws.documents.transfer_problems', { count: uploads.issues })}{/if}
			</p>
			{#if finished}<Button
					variant="ghost"
					size="icon"
					aria-label={workspace.t('ui.ws.close')}
					onclick={() => uploads.clear()}
				>
					<X />
				</Button>{/if}
		</div>
		<ul class="max-h-48 divide-y overflow-y-auto">
			{#each uploads.items as item (item.id)}
				{@const state = uploads.state(item)}
				<li class="grid gap-1 py-1.5">
					<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
						<span class="min-w-0 wrap-anywhere">{item.name} <span class="sr-only">· {label(state)}</span></span>
						<span aria-hidden="true" class={state.stage === 'error' ? 'text-destructive' : 'text-muted-foreground'}>
							{label(state)}
						</span>
					</div>
					{#if state.stage === 'direct' || state.stage === 'relay' || state.stage === 'confirm'}
						<progress class="h-1.5 w-full accent-primary" aria-label={item.name} max="100" value={state.percent}
						></progress>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
