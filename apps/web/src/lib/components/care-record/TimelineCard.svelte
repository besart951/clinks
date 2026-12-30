<script lang="ts">
	import Activity from '@lucide/svelte/icons/activity';
	import Bandage from '@lucide/svelte/icons/bandage';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';
	import Pill from '@lucide/svelte/icons/pill';
	import History from '@lucide/svelte/icons/history';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import type { CareRecord } from '#lib/features/care/care-record.svelte';
	import type { TimelineItem } from '#lib/features/care/record-timeline';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Notes, vital signs, medication changes and dressings in one history, newest first. */
	let { model }: { model: CareRecord } = $props();
	const workspace = useWorkspace();
	const people = new PeopleDirectory(workspace);
	const icons = {
		note: NotebookPen,
		vital: Activity,
		medication_started: Pill,
		medication_stopped: Pill,
		wound: Bandage,
	} as const satisfies Record<TimelineItem['kind'], unknown>;

	function when(item: TimelineItem) {
		return item.at.length > 10 ? workspace.i18n.dateTime(item.at) : workspace.i18n.date(item.at);
	}

	function text(item: TimelineItem): { title: string; detail: string } {
		switch (item.kind) {
			case 'note':
				return {
					title: workspace.t('ui.ws.record.history_note'),
					detail: item.note.assessment || item.note.subjective,
				};
			case 'vital': {
				const v = item.vital;
				const parts = [
					v.systolic !== null && v.diastolic !== null ? `${v.systolic}/${v.diastolic} mmHg` : '',
					v.pulse !== null ? `${workspace.t('ui.ws.record.vital_pulse')} ${v.pulse}` : '',
					v.note,
				];
				return {
					title: workspace.t('ui.ws.record.history_vital', { name: people.get(v.measuredBy)?.name ?? '' }),
					detail: parts.filter(Boolean).join(' · '),
				};
			}
			case 'medication_started':
				return { title: workspace.t('ui.ws.record.history_started'), detail: item.medication.name };
			case 'medication_stopped':
				return { title: workspace.t('ui.ws.record.history_stopped'), detail: item.medication.name };
			case 'wound':
				return {
					title: workspace.t('ui.ws.record.history_wound', { location: item.wound?.location ?? '' }),
					detail: [item.entry.condition, item.entry.material].filter(Boolean).join(' · '),
				};
			default:
				return item satisfies never;
		}
	}
</script>

{#snippet row(item: TimelineItem)}
	{@const Icon = icons[item.kind]}
	{@const content = text(item)}
	<li class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2 py-2 text-[13px]">
		<Icon class="text-muted-foreground mt-0.5 size-4" aria-hidden="true" />
		<div class="min-w-0">
			<p class="font-medium">{content.title}</p>
			{#if content.detail}<p class="text-muted-foreground">{content.detail}</p>{/if}
			<p class="text-muted-foreground text-xs">{when(item)}</p>
		</div>
	</li>
{/snippet}

<AccordionSection
	section={{
		id: 'care.history',
		icon: History,
		title: workspace.t('ui.ws.record.history'),
	}}
>
	{#if model.timeline.length}
		<ul class="divide-y">
			{#each model.timeline.slice(0, 8) as item, index (index)}{@render row(item)}{/each}
		</ul>
		{#if model.timeline.length > 8}
			<PastToggle label={workspace.t('ui.ws.record.history_more', { count: model.timeline.length - 8 })}>
				<ul class="divide-y">
					{#each model.timeline.slice(8, 60) as item, index (index)}{@render row(item)}{/each}
				</ul>
			</PastToggle>
		{/if}
	{:else}
		<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.record.history_none')}</p>
	{/if}
</AccordionSection>
