<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import SortableList from '#lib/components/common/SortableList.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialDetails, EditorialPublished } from '@clinks/contracts/media-editorial';
	type Entry = EditorialDetails['entries'][number];
	let { entries = $bindable(), videos }: { entries: Entry[]; videos: EditorialPublished[] } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let adding = $state(false);
	const options = $derived(
		videos.map((v) => ({ value: v.id, label: v.draft.title, detail: v.draft.language + ' · ' + v.id.slice(-8) })),
	);
	const title = (entry: Entry) =>
		videos.find((v) => v.id === entry.mediaVersionId)?.draft.title ?? workspace.t('ui.ws.editorial.unavailable');
</script>

<section class="grid min-w-0 gap-2" aria-labelledby="{uid}-heading">
	<h3 id="{uid}-heading" class="text-muted-foreground text-xs font-medium">
		{workspace.t('ui.ws.editorial.entries')}
	</h3>
	{#if entries.length}<SortableList
			bind:items={entries}
			label={title}
			class="divide-y rounded-xl border [&>li:first-child]:rounded-t-xl [&>li:last-child]:rounded-b-xl"
		>
			{#snippet row(entry, i)}
				<div
					class="grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-2 pe-2 sm:grid-cols-[minmax(0,1fr)_auto]"
				>
					<p class="min-w-0 truncate text-sm font-medium" title={title(entry)}>
						<span class="text-muted-foreground me-1 tabular-nums">{i + 1}.</span>{title(entry)}
					</p>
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
		</SortableList>{/if}
	{#if adding}<div class="flex min-w-0 items-start gap-1">
			<div class="min-w-0 flex-1">
				<SearchPicker
					value=""
					{options}
					label={workspace.t('ui.ws.editorial.add_entry')}
					placeholder={workspace.t('ui.ws.editorial.add_entry')}
					focusOnMount
					onchange={(mediaVersionId) => {
						entries = [...entries, { mediaVersionId, pauseSeconds: 0, repetitions: 1 }];
					}}
				/>
			</div>
			<Button
				type="button"
				size="icon"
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
			class="text-muted-foreground justify-self-start"
			disabled={!options.length}
			onclick={() => (adding = true)}
		>
			<Plus />{workspace.t('ui.ws.editorial.add_entry')}
		</Button>{/if}
</section>
