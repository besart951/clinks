<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialDetails, EditorialPublished } from '@clinks/contracts/media-editorial';
	let { entries = $bindable(), videos }: { entries: EditorialDetails['entries']; videos: EditorialPublished[] } =
		$props();
	const workspace = useWorkspace();
	let activeIndex = $state<number | null>(null);
	let list: HTMLOListElement;
	const options = $derived(
		videos.map((v) => ({ value: v.id, label: v.draft.title, detail: v.draft.language + ' · ' + v.id.slice(-8) })),
	);
	async function move(from: number, by: number) {
		const to = from + by;
		if (to < 0 || to >= entries.length) return;
		const next = entries.slice();
		[next[from], next[to]] = [next[to], next[from]];
		entries = next;
		activeIndex = to;
		await tick();
		list.querySelector<HTMLLIElement>('[data-index="' + to + '"]')?.focus();
	}
	import { tick } from 'svelte';
</script>

<fieldset class="grid min-w-0 gap-3">
	<legend class="mb-2 font-medium">{workspace.t('ui.ws.editorial.entries')}</legend>
	<ol bind:this={list} class="grid min-w-0 gap-2">
		{#each entries as entry, i (i)}
			<li data-index={i} tabindex="-1" class="grid min-w-0 gap-2 rounded-lg border p-3">
				<p class="break-words font-medium">
					{i + 1}. {videos.find((v) => v.id === entry.mediaVersionId)?.draft.title ??
						workspace.t('ui.ws.editorial.unavailable')}
				</p>
				<div class="grid gap-2 sm:grid-cols-2">
					<label class="grid gap-1 text-sm">
						{workspace.t('ui.ws.editorial.pause')}<Input
							type="number"
							min={0}
							max={3600}
							required
							bind:value={entry.pauseSeconds}
						/>
					</label>
					<label class="grid gap-1 text-sm">
						{workspace.t('ui.ws.editorial.repetitions')}<Input
							type="number"
							min={1}
							max={100}
							required
							bind:value={entry.repetitions}
						/>
					</label>
				</div>
				<div class="flex flex-wrap gap-1">
					<Button type="button" variant="outline" disabled={i === 0} onclick={() => move(i, -1)}>
						{workspace.t('ui.ws.editorial.up')}
					</Button>
					<Button type="button" variant="outline" disabled={i === entries.length - 1} onclick={() => move(i, 1)}>
						{workspace.t('ui.ws.editorial.down')}
					</Button>
					<Button
						type="button"
						variant="ghost"
						onclick={() => {
							entries = entries.filter((_, at) => at !== i);
							activeIndex = null;
						}}
					>
						{workspace.t('ui.ws.editorial.remove')}
					</Button>
				</div>
			</li>{/each}
	</ol>
	{#if activeIndex !== null}<span class="sr-only" role="status">
			{workspace.t('ui.ws.editorial.moved', { position: activeIndex + 1 })}
		</span>{/if}
	<SearchPicker
		value=""
		{options}
		label={workspace.t('ui.ws.editorial.add_entry')}
		placeholder={workspace.t('ui.ws.editorial.add_entry')}
		onchange={(mediaVersionId) => {
			entries = [...entries, { mediaVersionId, pauseSeconds: 0, repetitions: 1 }];
		}}
	/>
</fieldset>
