<script lang="ts">
	import { newId } from '@clinks/domain/ids';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import SortableList from '#lib/components/common/SortableList.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialDetails, EditorialPublished } from '@clinks/contracts/media-editorial';
	type Entry = EditorialDetails['entries'][number];
	let {
		entries = $bindable(),
		videos,
		jump,
	}: { jump: (i: number) => void; entries: Entry[]; videos: EditorialPublished[] } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let adding = $state(false);
	const options = $derived(
		videos.map((v) => ({ value: v.id, label: v.draft.title, detail: v.draft.language + ' · ' + v.id.slice(-8) })),
	);
	const title = (entry: Entry) =>
		videos.find((v) => v.id === entry.mediaVersionId)?.draft.title ?? workspace.t('ui.ws.editorial.unavailable');
</script>

<section class="grid min-w-0 gap-3" aria-labelledby="{uid}-heading">
	<div class="flex min-w-0 items-center justify-between gap-2">
		<h3 id="{uid}-heading" class="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
			{workspace.t('ui.ws.editorial.entries')}
		</h3>
		<span class="text-muted-foreground text-xs">
			{entries.length === 1
				? workspace.t('ui.ws.editorial.entries_one')
				: workspace.t('ui.ws.editorial.entries_many', { count: entries.length })}
		</span>
	</div>
	{#if entries.length}<SortableList
			bind:items={entries}
			label={title}
			itemClass="bg-background hover:border-foreground/25 rounded-lg border ps-1.5 transition-colors"
		>
			{#snippet row(entry, i)}
				{@const art = videos.find((v) => v.id === entry.mediaVersionId)?.draft.cover}
				<div class="grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-2 pe-2">
					<button
						type="button"
						class="flex min-w-0 items-center gap-2 text-left text-sm font-medium hover:text-primary"
						onclick={() => jump(i)}
						title={title(entry)}
					>
						{#if art}<img src={art} alt="" class="aspect-video w-16 rounded-md object-cover" />{/if}
						<span
							class="bg-muted text-muted-foreground me-2 inline-grid size-5 place-items-center rounded text-[11px] font-medium tabular-nums"
						>
							{i + 1}
						</span><span class="min-w-0 wrap-anywhere">{title(entry)}</span>
					</button>
					<div class="flex min-w-0 flex-wrap items-center gap-2">
						<label class="sr-only" for="{uid}-pause-{i}">{workspace.t('ui.ws.editorial.pause')}</label>
						<InputGroup.Root class="h-8 w-28">
							<InputGroup.Addon class="text-xs">{workspace.t('ui.ws.editorial.pause_short')}</InputGroup.Addon>
							<InputGroup.Input
								id="{uid}-pause-{i}"
								type="number"
								min={0}
								max={3600}
								required
								class="tabular-nums"
								bind:value={entry.pauseSeconds}
							/>
							<InputGroup.Addon align="inline-end" class="text-xs">s</InputGroup.Addon>
						</InputGroup.Root>
						<label class="sr-only" for="{uid}-reps-{i}">{workspace.t('ui.ws.editorial.repetitions')}</label>
						<InputGroup.Root class="h-8 w-20">
							<InputGroup.Addon class="text-xs" aria-hidden="true">×</InputGroup.Addon>
							<InputGroup.Input
								id="{uid}-reps-{i}"
								type="number"
								min={1}
								max={100}
								required
								class="tabular-nums"
								bind:value={entry.repetitions}
							/>
						</InputGroup.Root>
						<Button
							type="button"
							size="icon-sm"
							variant="ghost"
							class="reveal ms-auto"
							aria-label={workspace.t('ui.ws.editorial.remove_entry', { title: title(entry) })}
							onclick={() => (entries = entries.filter((e) => e !== entry))}
						>
							<X />
						</Button>
					</div>
				</div>
			{/snippet}
		</SortableList>{:else}<p
			class="text-muted-foreground rounded-lg border border-dashed px-4 py-4 text-center text-xs"
		>
			{workspace.t('ui.ws.studio.queue_empty')}
		</p>{/if}
	{#if adding}<div
			class="bg-muted/30 flex min-w-0 animate-[rise_var(--dur-2)_var(--ease-out)] items-center gap-2 rounded-xl border p-2"
		>
			<div class="min-w-0 flex-1">
				<SearchPicker
					value=""
					source={{ options }}
					field={{
						size: 'sm',
						label: workspace.t('ui.ws.editorial.add_entry'),
						placeholder: workspace.t('ui.ws.editorial.add_entry'),
						focusOnMount: true,
					}}
					onchange={(mediaVersionId) => {
						entries = [...entries, { entryId: newId<string>(), mediaVersionId, pauseSeconds: 0, repetitions: 1 }];
					}}
				/>
			</div>
			<Button
				type="button"
				size="icon-sm"
				variant="ghost"
				aria-label={workspace.t('ui.ws.editorial.add_done')}
				onclick={() => (adding = false)}
			>
				<X />
			</Button>
		</div>{:else}<Button
			type="button"
			variant="ghost"
			size="sm"
			class="text-muted-foreground -ms-2.5 justify-self-start"
			disabled={!options.length}
			onclick={() => (adding = true)}
		>
			<Plus />{workspace.t('ui.ws.editorial.add_entry')}
		</Button>{/if}
</section>
