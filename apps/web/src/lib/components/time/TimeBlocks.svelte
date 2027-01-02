<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { timeOfDay } from '@clinks/domain/dates';
	import type { WorkBlock } from '@clinks/domain/work-time';
	import { Button } from '@clinks/ui/components/ui/button';
	import StampLocationBadges from './StampLocationBadges.svelte';
	import TimeBlockForm from './TimeBlockForm.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { timeDots, workBlockKindLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The blocks of the chosen day: edit or remove one in its row, or add one that was not stamped. */
	let { model, locked }: { model: TimeTracking; locked: boolean } = $props();
	const workspace = useWorkspace();
	let editing = $state<string | null>(null),
		adding = $state(false),
		error = $state('');
	const blocks = $derived(model.blocksOf(model.selected));
	const range = (b: WorkBlock) =>
		`${timeOfDay(b.startsAt)} – ${b.endsAt ? timeOfDay(b.endsAt) : workspace.t('ui.ws.time.running')}`;
	const minutes = (b: WorkBlock) =>
		Math.round(((b.endsAt ? Date.parse(b.endsAt) : model.now) - Date.parse(b.startsAt)) / 60000);

	async function remove(block: WorkBlock) {
		error = '';
		try {
			await model.blocks.removeBlock(block);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}
</script>

<section class="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="time-blocks">
	<div class="flex items-center justify-between">
		<h3 id="time-blocks" class="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
			{workspace.t('ui.ws.time.blocks')}
		</h3>
		<span class="text-muted-foreground text-xs">
			{blocks.length === 1
				? workspace.t('ui.ws.time.blocks_one')
				: workspace.t('ui.ws.time.blocks_many', { count: blocks.length })}
		</span>
	</div>
	{#if blocks.length}
		<ul class="divide-y border-y">
			{#each blocks as block (block.id)}
				<li class="reveal-scope">
					{#if editing === block.id}
						<div class="py-2">
							<TimeBlockForm
								initial={{
									from: timeOfDay(block.startsAt),
									to: block.endsAt ? timeOfDay(block.endsAt) : null,
									kind: block.kind,
									note: block.note,
								}}
								submitLabel={workspace.t('ui.ws.time.apply')}
								onsubmit={async (input) => {
									await model.blocks.updateBlock(block, input);
									editing = null;
								}}
								oncancel={() => (editing = null)}
							/>
						</div>
					{:else}
						<div
							class="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 {block.kind === 'break'
								? 'bg-amber-500/5'
								: block.endsAt === null
									? 'bg-emerald-500/5'
									: ''}"
						>
							<span
								class="size-1.5 shrink-0 rounded-full {block.kind === 'break'
									? timeDots.break
									: block.endsAt === null
										? `${timeDots.running} animate-pulse motion-reduce:animate-none`
										: timeDots.work}"
								aria-hidden="true"
							></span>
							<span class="shrink-0 text-sm font-medium tabular-nums sm:w-28">{range(block)}</span>
							<span
								class="text-sm {block.kind === 'break'
									? 'font-medium text-amber-800 dark:text-amber-300'
									: 'text-muted-foreground'}"
							>
								{workspace.t(workBlockKindLabels[block.kind])}
							</span>
							{#if block.note}<span
									class="bg-muted text-muted-foreground truncate rounded-md px-2 py-0.5 text-[11px] font-medium"
								>
									{block.note}
								</span>{/if}
							<StampLocationBadges {block} />
							<span class="ms-auto flex items-center gap-1">
								{#if !locked}<span class="reveal flex gap-0.5">
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={workspace.t('ui.ws.time.edit_block', { range: range(block) })}
											onclick={() => (editing = block.id)}
										>
											<Pencil />
										</Button>
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={workspace.t('ui.ws.time.remove_block', { range: range(block) })}
											onclick={() => remove(block)}
										>
											<Trash />
										</Button>
									</span>{/if}
								<span class="w-12 text-end text-sm font-medium tabular-nums">{formatMinutes(minutes(block))}</span>
							</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}<p class="text-muted-foreground border-y py-6 text-center text-sm">
			{workspace.t('ui.ws.time.blocks_empty')}
		</p>{/if}
	{#if error}<p class="text-destructive text-xs" role="alert">{error}</p>{/if}
	{#if !locked}
		{#if adding}<TimeBlockForm
				initial={{ from: '13:00', to: '14:30', kind: 'work', note: '' }}
				submitLabel={workspace.t('ui.ws.time.add')}
				onsubmit={async (input) => {
					await model.blocks.addBlock({ ...input, to: input.to ?? input.from });
					adding = false;
				}}
				oncancel={() => (adding = false)}
			/>
		{:else}<Button
				variant="ghost"
				size="sm"
				class="text-muted-foreground -ms-2 justify-self-start"
				onclick={() => (adding = true)}
			>
				<Plus />{workspace.t('ui.ws.time.add_block')}
			</Button>{/if}
	{/if}
</section>
