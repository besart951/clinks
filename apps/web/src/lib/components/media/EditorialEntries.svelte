<script lang="ts">
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialDetails, EditorialPublished } from '@clinks/contracts/media-editorial';
	let { entries = $bindable(), videos }: { entries: EditorialDetails['entries']; videos: EditorialPublished[] } =
		$props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let activeIndex = $state<number | null>(null),
		adding = $state(false);
	let list = $state<HTMLOListElement>();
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
		list?.querySelector<HTMLLIElement>('[data-index="' + to + '"]')?.focus();
	}
</script>

<section class="grid min-w-0 gap-2" aria-labelledby="{uid}-heading">
	<h3 id="{uid}-heading" class="text-muted-foreground text-xs font-medium">
		{workspace.t('ui.ws.editorial.entries')}
	</h3>
	{#if entries.length}<ol bind:this={list} class="grid min-w-0 divide-y rounded-xl border">
			{#each entries as entry, i (i)}
				{@const title =
					videos.find((v) => v.id === entry.mediaVersionId)?.draft.title ?? workspace.t('ui.ws.editorial.unavailable')}
				<li
					data-index={i}
					tabindex="-1"
					class="reveal-scope hover:bg-muted/40 grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-3 py-2 focus:outline-none sm:grid-cols-[1.5rem_minmax(0,1fr)_auto]"
				>
					<span
						class="bg-muted text-muted-foreground grid size-6 place-items-center rounded-full text-xs tabular-nums"
						aria-hidden="true"
					>
						{i + 1}
					</span>
					<p class="min-w-0 truncate text-sm font-medium" {title}>{title}</p>
					<div class="col-start-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-start-auto">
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
						<div class="reveal ms-auto flex gap-0.5">
							<Button
								type="button"
								size="icon-sm"
								variant="ghost"
								aria-label={workspace.t('ui.ws.editorial.up')}
								disabled={i === 0}
								onclick={() => move(i, -1)}
							>
								<ArrowUp />
							</Button>
							<Button
								type="button"
								size="icon-sm"
								variant="ghost"
								aria-label={workspace.t('ui.ws.editorial.down')}
								disabled={i === entries.length - 1}
								onclick={() => move(i, 1)}
							>
								<ArrowDown />
							</Button>
							<Button
								type="button"
								size="icon-sm"
								variant="ghost"
								aria-label={workspace.t('ui.ws.editorial.remove')}
								onclick={() => {
									entries = entries.filter((_, at) => at !== i);
									activeIndex = null;
								}}
							>
								<X />
							</Button>
						</div>
					</div>
				</li>{/each}
		</ol>{/if}
	{#if activeIndex !== null}<span class="sr-only" role="status">
			{workspace.t('ui.ws.editorial.moved', { position: activeIndex + 1 })}
		</span>{/if}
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
