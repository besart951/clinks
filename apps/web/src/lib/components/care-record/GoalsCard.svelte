<script lang="ts">
	import { careGoalStatuses, isCareGoalStatus, type CareGoal } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Target from '@lucide/svelte/icons/target';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { careGoalStatusLabels, careGoalStatusTone } from '#lib/features/care/record-fields';
	import { type CareRecord } from '#lib/features/care/care-record.svelte';
	import { type GoalInput } from '#lib/features/care/record-actions';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The care plan's goals with their measures and how each stands; planners add and evaluate them. */
	let { model }: { model: CareRecord } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let editing = $state<CareGoal | 'new' | null>(null),
		draft = $state<GoalInput>({ title: '', measures: '', status: 'on_track', note: '' }),
		error = $state(''),
		busy = $state(false);

	function edit(goal: CareGoal | 'new') {
		draft =
			goal === 'new'
				? { title: '', measures: '', status: 'on_track', note: '' }
				: { title: goal.title, measures: goal.measures, status: goal.status, note: goal.note };
		error = '';
		editing = goal;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		if (!draft.title.trim() || !editing) return void (error = workspace.t('error.validation'));
		busy = true;
		try {
			await model.actions.saveGoal(editing === 'new' ? null : editing, { ...draft, title: draft.title.trim() });
			editing = null;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<AccordionSection
	section={{
		id: 'care.goals',
		icon: Target,
		title: workspace.t('ui.ws.record.goals'),
		count: model.goals.length,
		add: model.canWrite ? { label: workspace.t('ui.ws.record.goal_new'), onadd: () => edit('new') } : undefined,
	}}
>
	<ul class="divide-y">
		{#each model.goals as goal (goal.id)}
			<li class="grid min-w-0 gap-1 py-2 [overflow-wrap:anywhere] text-[13px]">
				<div class="flex items-start justify-between gap-2">
					{#if model.canWrite}
						<button type="button" class="text-left font-medium hover:underline" onclick={() => edit(goal)}>
							{goal.title}
						</button>
					{:else}
						<span class="font-medium">{goal.title}</span>
					{/if}
					{#if goal.status !== 'on_track'}
						<StatusBadge
							tone={careGoalStatusTone[goal.status]}
							label={workspace.t(careGoalStatusLabels[goal.status])}
						/>
					{/if}
				</div>
				{#if goal.measures}<p class="text-muted-foreground">{goal.measures}</p>{/if}
				{#if goal.note}<p class="text-muted-foreground italic">{goal.note}</p>{/if}
			</li>
		{:else}
			<li class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.record.goals_none')}</li>
		{/each}
	</ul>
</AccordionSection>

<Dialog.Root open={editing !== null} onOpenChange={(value) => !value && (editing = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<form class="grid gap-4" onsubmit={submit}>
			<Dialog.Header>
				<Dialog.Title>
					{workspace.t(editing === 'new' ? 'ui.ws.record.goal_new' : 'ui.ws.record.goal_edit')}
				</Dialog.Title>
			</Dialog.Header>
			<FormField id="{uid}-title" label={workspace.t('ui.ws.record.goal')}>
				<Input id="{uid}-title" bind:value={draft.title} required />
			</FormField>
			<FormField id="{uid}-measures" label={workspace.t('ui.ws.record.measures')}>
				<Textarea id="{uid}-measures" rows={2} bind:value={draft.measures} />
			</FormField>
			<ToggleChoice
				choice={{
					id: `${uid}-status`,
					label: workspace.t('ui.ws.record.goal_status'),
					look: 'pills',
					options: careGoalStatuses.map((value) => ({ value, label: workspace.t(careGoalStatusLabels[value]) })),
				}}
				value={draft.status}
				onchange={(value) => isCareGoalStatus(value) && (draft.status = value)}
			/>
			<FormField id="{uid}-note" label={workspace.t('ui.ws.record.goal_note')}>
				<Textarea id="{uid}-note" rows={2} bind:value={draft.note} />
			</FormField>
			{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editing = null)}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" disabled={busy}>{workspace.t('ui.save')}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
