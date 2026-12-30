<script lang="ts">
	import { onMount } from 'svelte';
	import History from '@lucide/svelte/icons/history';

	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ActivityFeed from '#lib/components/common/ActivityFeed.svelte';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { ActivityModel, activityPeriods, type ActivityPeriod } from '#lib/features/activity/activity.svelte';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { AuditTargetKind } from '@clinks/domain/activity';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new ActivityModel(workspace);
	const periodLabels = {
		all: 'ui.ws.activity.period_all',
		today: 'ui.ws.activity.period_today',
		week: 'ui.ws.activity.period_week',
		month: 'ui.ws.activity.period_month',
		custom: 'ui.ws.activity.period_custom',
	} satisfies Record<ActivityPeriod, ProductTranslationKey>;
	const people = new PeopleDirectory(workspace);
	const hasFilter = $derived(Boolean(model.search.trim() || model.actor || model.kind || model.period !== 'all'));
	function resetFilters() {
		model.actor = '';
		model.kind = '';
		model.choosePeriod('all');
	}
	onMount(() => {
		return model.resource.connect();
	});
</script>

<svelte:head><title>{workspace.t('ui.ws.nav.activity')} · CLinks</title></svelte:head>

<ModuleGate permission="audit.read">
	<PageHeader title={workspace.t('ui.ws.nav.activity')} about={workspace.t('ui.audit_immutable')} />
	<FilterBar
		bind:search={model.search}
		searchLabel={workspace.t('ui.ws.activity.search')}
		reset={{ active: [model.actor, model.kind, model.period !== 'all'].filter(Boolean).length, onreset: resetFilters }}
	>
		{#snippet filters()}
			<FilterField label={workspace.t('ui.ws.activity.who')}>
				<Choice
					field={{ searchable: true, label: workspace.t('ui.ws.activity.who') }}
					bind:value={model.actor}
					options={[
						{ value: '', label: workspace.t('ui.ws.activity.everyone') },
						...people.people.map((person) => ({ value: person.id, label: person.name })),
					]}
				/>
			</FilterField>
			<FilterField label={workspace.t('ui.ws.activity.what')}>
				<Choice
					value={model.kind}
					field={{ label: workspace.t('ui.ws.activity.what') }}
					options={[
						{ value: '', label: workspace.t('ui.ws.activity.everything') },
						...model.kinds.map((kind) => ({ value: kind, label: workspace.t(`ui.ws.activity.kind_${kind}`) })),
					]}
					onchange={(value) => (model.kind = value as AuditTargetKind | '')}
				/>
			</FilterField>
			<ToggleChoice
				choice={{
					id: 'activity-period',
					label: workspace.t('ui.ws.activity.period'),
					look: 'pills',
					options: activityPeriods.map((period) => ({
						value: period,
						label: workspace.t(periodLabels[period]),
					})),
				}}
				value={model.period}
				onchange={(period) => model.choosePeriod(period as ActivityPeriod)}
			/>
			{#if model.period === 'custom'}<div class="grid grid-cols-2 date-pair gap-2">
					<FilterField label={workspace.t('ui.from')}>
						<Input type="date" class="min-w-0" bind:value={model.from} aria-label={workspace.t('ui.from')} />
					</FilterField>
					<FilterField label={workspace.t('ui.to')}>
						<Input type="date" class="min-w-0" bind:value={model.to} aria-label={workspace.t('ui.to')} />
					</FilterField>
				</div>{/if}
		{/snippet}
	</FilterBar>
	<AsyncView resource={model.resource}>
		<section class="bg-card rounded-[var(--detail-radius)] border" aria-labelledby="activity-log">
			<h2 id="activity-log" class="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
				<History class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t('ui.ws.record.history')}
				<span class="text-muted-foreground text-xs font-normal tabular-nums">
					{workspace.i18n.number(model.filtered.length)}
				</span>
			</h2>
			<div class="p-3">
				{#if model.visible.length === 0}<div class="grid justify-items-center gap-3 py-6 text-center">
						<p role="status" class="text-muted-foreground text-sm">
							{workspace.t(hasFilter ? 'ui.ws.activity.no_matches' : 'ui.ws.activity.empty')}
						</p>
						{#if hasFilter}<Button
								variant="outline"
								size="sm"
								onclick={() => {
									model.search = '';
									resetFilters();
								}}
							>
								{workspace.t('ui.ws.filter.reset')}
							</Button>{/if}
					</div>{:else}<ActivityFeed entries={model.visible} actors={people.byId} />{/if}
				{#if model.filtered.length > model.visible.length}<Button
						variant="outline"
						class="mt-4 w-full"
						onclick={() => (model.limit += 50)}
					>
						{workspace.t('ui.load_more')}
					</Button>{/if}
			</div>
		</section>
	</AsyncView>
</ModuleGate>
