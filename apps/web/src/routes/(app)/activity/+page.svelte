<script lang="ts">
	import { onMount } from 'svelte';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ActivityFeed from '#lib/components/common/ActivityFeed.svelte';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { ActivityModel, activityPeriods, type ActivityPeriod } from '#lib/features/activity/activity.svelte';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { AuditTargetKind } from '@clinks/domain/types';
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
	onMount(() => {
		return model.resource.connect();
	});
</script>

<svelte:head><title>{workspace.t('ui.ws.nav.activity')} · CLinks</title></svelte:head>

<ModuleGate permission="audit.read">
	<PageHeader title={workspace.t('ui.ws.nav.activity')} description={workspace.t('ui.audit_immutable')} />
	<FilterBar
		bind:search={model.search}
		searchLabel={workspace.t('ui.ws.activity.search')}
		active={[model.actor, model.kind, model.period !== 'all'].filter(Boolean).length}
		onreset={() => {
			model.actor = '';
			model.kind = '';
			model.choosePeriod('all');
		}}
	>
		{#snippet filters()}
			<FilterField label={workspace.t('ui.ws.activity.who')}>
				<Choice
					searchable
					bind:value={model.actor}
					label={workspace.t('ui.ws.activity.who')}
					options={[
						{ value: '', label: workspace.t('ui.ws.activity.everyone') },
						...people.people.map((person) => ({ value: person.id, label: person.name })),
					]}
				/>
			</FilterField>
			<FilterField label={workspace.t('ui.ws.activity.what')}>
				<Choice
					value={model.kind}
					label={workspace.t('ui.ws.activity.what')}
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
			{#if model.period === 'custom'}<div class="grid grid-cols-2 gap-2">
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
		<Card.Root>
			<Card.Content>
				{#if model.visible.length === 0}<p class="text-muted-foreground py-6 text-center text-sm">
						{workspace.t('ui.ws.activity.empty')}
					</p>{:else}<ActivityFeed entries={model.visible} actors={people.byId} />{/if}
				{#if model.filtered.length > model.visible.length}<Button
						variant="outline"
						class="mt-4 w-full"
						onclick={() => (model.limit += 50)}
					>
						{workspace.t('ui.load_more')}
					</Button>{/if}
			</Card.Content>
		</Card.Root>
	</AsyncView>
</ModuleGate>
