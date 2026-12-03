<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import Plus from '@lucide/svelte/icons/plus';
	import { newId } from '@clinks/domain/ids';
	import type { LibrarySettings } from '@clinks/contracts/media-settings';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { categories = $bindable() }: { categories: LibrarySettings['categories'] } = $props();
	const workspace = useWorkspace();
	let editing = $state<string | null>(null);
	function add() {
		const id = newId<string>();
		categories = [...categories, { id, name: '', archived: false, filterable: true }];
		editing = id;
	}
	function move(index: number, delta: number) {
		const ordered = categories.slice();
		[ordered[index], ordered[index + delta]] = [ordered[index + delta], ordered[index]];
		categories = ordered;
	}
</script>

{#if categories.length > 0}<ol class="mb-3 grid gap-2">
		{#each categories as entry, i (entry.id)}<li class="grid min-w-0 gap-2 rounded-md border p-2">
				<button
					class="min-h-10 break-words text-start text-sm font-medium"
					type="button"
					aria-expanded={editing === entry.id}
					onclick={() => (editing = editing === entry.id ? null : entry.id)}
				>
					{entry.name || workspace.t('ui.ws.media.category_new')}{entry.archived
						? ' · ' + workspace.t('ui.ws.media.archived')
						: ''}
				</button>
				{#if editing === entry.id}
					<label class="grid min-w-0 gap-1 text-sm">
						{workspace.t('ui.ws.media.category_name')}<Input required maxlength={120} bind:value={entry.name} />
					</label>
					<label class="flex min-h-10 items-center gap-3 text-sm">
						<Switch bind:checked={entry.filterable} />{workspace.t('ui.ws.media.filterable')}
					</label>
					<label class="flex min-h-10 items-center gap-3 text-sm">
						<Switch bind:checked={entry.archived} />{workspace.t('ui.ws.media.archived')}
					</label>
					<div class="flex flex-wrap gap-2">
						<Button type="button" variant="outline" size="sm" disabled={i === 0} onclick={() => move(i, -1)}>
							{workspace.t('ui.ws.media.up')}
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={i === categories.length - 1}
							onclick={() => move(i, 1)}
						>
							{workspace.t('ui.ws.media.down')}
						</Button>
					</div>{/if}
			</li>{/each}
	</ol>{/if}
<Button type="button" variant="outline" size="sm" onclick={add}>
	<Plus class="size-4" />{workspace.t('ui.ws.media.category_add')}
</Button>
