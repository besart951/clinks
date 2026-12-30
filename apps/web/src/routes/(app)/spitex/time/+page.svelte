<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Clock from '@lucide/svelte/icons/clock';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as Card from '@clinks/ui/components/ui/card';
	import ResponsiveTable from '#lib/components/common/ResponsiveTable.svelte';
	import type { TimeEntry } from '@clinks/domain/care';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import SpitexNav from '#lib/components/spitex/SpitexNav.svelte';
	import { TimeTrackingModel } from '#lib/features/spitex/time-entries.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { minutesToTime } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	type TimeRow = { entry: TimeEntry; planned: number };
	let expanded = $state(false);
	const workspace = useWorkspace();
	const model = new TimeTrackingModel(workspace);
	const people = new PeopleDirectory(workspace);
	const canWrite = $derived(workspace.session.can('spitex.write'));
	onMount(() => {
		return model.resource.connect();
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void model.add();
	}
	function canDelete(entry: TimeEntry) {
		return canWrite && entry.userId === workspace.session.user?.id;
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.spitex.time_tracking')} · CLinks</title></svelte:head>

{#snippet date({ entry }: TimeRow)}
	<time datetime={entry.date} class="whitespace-nowrap">{workspace.i18n.date(entry.date)}</time>
{/snippet}

{#snippet person(row: TimeRow)}
	<span class="flex flex-wrap items-baseline justify-between gap-x-2">
		<span class="font-medium wrap-anywhere">{people.get(row.entry.userId)?.name ?? '—'}</span>
		<span class="text-muted-foreground text-xs @[40rem]:hidden">{@render date(row)}</span>
	</span>
{/snippet}

{#snippet planned(row: TimeRow)}
	<span class="text-muted-foreground tabular-nums">{row.planned ? minutesToTime(Math.round(row.planned)) : '–'}</span>
{/snippet}

{#snippet worked(row: TimeRow)}
	<span class="tabular-nums">{minutesToTime(row.entry.minutes)}</span>
	{#if row.planned}
		<span class="ms-3 inline-flex items-baseline gap-1 @[40rem]:hidden">
			<span class="text-muted-foreground">{workspace.t('ui.ws.spitex.planned')}</span>
			{@render planned(row)}
		</span>
	{/if}
{/snippet}

{#snippet description({ entry }: TimeRow)}<span class="text-muted-foreground wrap-anywhere">
		{entry.description}
	</span>{/snippet}

{#snippet actionHeader()}<span class="sr-only">{workspace.t('ui.action')}</span>{/snippet}
{#snippet action({ entry }: TimeRow)}
	{#if canDelete(entry)}
		<Button
			variant="ghost"
			size="icon-sm"
			class="touch-target"
			onclick={() => model.remove(entry)}
			aria-label={workspace.t('ui.ws.delete')}
		>
			<Trash2 class="size-3.5" />
		</Button>
	{/if}
{/snippet}

<ModuleGate module="spitex" permission="spitex.read">
	<PageHeader title={workspace.t('ui.ws.module.spitex')} />
	<SpitexNav />
	<div class="grid grid-cols-1 gap-3 lg:gap-5 {canWrite ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : ''}">
		{#if canWrite}
			<Button
				class="w-full lg:hidden"
				aria-expanded={expanded}
				aria-controls="time-entry"
				onclick={() => (expanded = !expanded)}
			>
				<Plus aria-hidden="true" class={expanded ? 'rotate-45' : ''} />{workspace.t('ui.ws.spitex.record_time')}
			</Button>
			<Card.Root id="time-entry" class={['h-fit min-w-0 lg:col-start-2 lg:row-start-1 lg:flex', !expanded && 'hidden']}>
				<Card.Header class="hidden lg:grid">
					<Card.Title class="flex items-center gap-2">
						<Clock class="size-4" aria-hidden="true" />{workspace.t('ui.ws.spitex.record_time')}
					</Card.Title>
				</Card.Header>
				<Card.Content>
					<form aria-label={workspace.t('ui.ws.spitex.record_time')} class="space-y-3" onsubmit={submit}>
						<FormField id="te-date" label={workspace.t('ui.ws.calendar.date')}>
							<Input id="te-date" type="date" bind:value={model.date} />
						</FormField>
						<FormField id="te-minutes" label={workspace.t('ui.ws.spitex.minutes')}>
							<Input id="te-minutes" type="number" min="0" step="15" bind:value={model.minutes} />
						</FormField>
						<FormField id="te-description" label={workspace.t('ui.ws.planner.description')}>
							<Input id="te-description" bind:value={model.description} />
						</FormField>
						<Button type="submit" class="w-full">{workspace.t('ui.save')}</Button>
					</form>
				</Card.Content>
			</Card.Root>
		{/if}
		<AsyncView resource={model.resource}>
			{#snippet children({ entries })}
				<div class="bg-card min-w-0 rounded-xl lg:col-start-1 lg:row-start-1">
					<ResponsiveTable
						rows={entries.map((entry) => ({ entry, planned: model.plannedMinutes(entry.userId, entry.date) }))}
						definition={{
							key: (row) => row.entry.id,
							label: workspace.t('ui.ws.spitex.time_tracking'),
							columns: [
								{ id: 'person', label: workspace.t('ui.ws.calendar.people'), cell: person, kind: 'primary' },
								{ id: 'date', label: workspace.t('ui.ws.calendar.date'), cell: date, card: false },
								{ id: 'worked', label: workspace.t('ui.ws.spitex.worked'), cell: worked, align: 'end' },
								{
									id: 'planned',
									label: workspace.t('ui.ws.spitex.planned'),
									cell: planned,
									card: false,
									align: 'end',
								},
								{
									id: 'description',
									label: workspace.t('ui.ws.planner.description'),
									cell: description,
									empty: (row) => !row.entry.description,
								},
								{
									id: 'action',
									label: workspace.t('ui.action'),
									cell: action,
									kind: 'warning',
									header: actionHeader,
									empty: (row) => !canDelete(row.entry),
								},
							],
						}}
					/>
				</div>
			{/snippet}
		</AsyncView>
	</div>
</ModuleGate>
