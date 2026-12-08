<script lang="ts">
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '@clinks/ui/components/ui/button';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import UnderlineTabs from '@clinks/ui/kit/UnderlineTabs.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { BookingPractice } from '#lib/features/booking/practice.svelte';
	import { routeQuery } from '#lib/navigation';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import BookingOptions from '#lib/components/booking/BookingOptions.svelte';
	import BookingTypes from '#lib/components/booking/BookingTypes.svelte';
	import BookingWeek from '#lib/components/booking/BookingWeek.svelte';
	import BookingOverrides from '#lib/components/booking/BookingOverrides.svelte';
	import BookingInbox from '#lib/components/booking/BookingInbox.svelte';
	const workspace = useWorkspace();
	const model = new BookingPractice(workspace);
	const can = $derived(
		workspace.session.hasModule('physio') && (model.manage || workspace.session.can('calendar.write')),
	);
	const initial = routeQuery(page.url).get('section');
	const all = ['options', 'types', 'week', 'overrides', 'inbox'] as const;
	const tabLabels = {
		options: 'ui.ws.booking.tab.options',
		types: 'ui.ws.booking.tab.types',
		week: 'ui.ws.booking.tab.week',
		overrides: 'ui.ws.booking.tab.overrides',
		inbox: 'ui.ws.booking.tab.inbox',
	} as const satisfies Record<(typeof all)[number], string>;
	const tabs = $derived(model.manage ? all : all.filter((t) => t === 'week' || t === 'overrides'));
	let tab = $state<(typeof all)[number]>(model.manage ? (initial === 'inbox' ? 'inbox' : 'options') : 'week');
	onMount(() => {
		if (can) void model.load();
	});
</script>

<svelte:head><title>{workspace.t('ui.ws.booking.title')} · CLinks</title></svelte:head>
{#if !can}<Forbidden />{:else}<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
		<h1 class="text-3xl font-semibold">{workspace.t('ui.ws.booking.title')}</h1>
		{#if !model.manage}<AccessLabel access="own" />{/if}
	</div>
	<p class="text-muted-foreground mt-1 mb-4 text-sm">{workspace.t('ui.ws.booking.page_text')}</p>
	<UnderlineTabs
		bind:value={tab}
		label={workspace.t('ui.ws.booking.title')}
		tabs={tabs.map((key) => ({
			value: key,
			label: workspace.t(tabLabels[key]),
			count: key === 'inbox' && model.inbox.length ? model.inbox.length : undefined,
		}))}
	/>
	<div role="tabpanel" aria-label={workspace.t(tabLabels[tab])}>
		{#if model.error}<p role="alert">{model.error}</p>
			<Button class="min-h-11" onclick={() => model.load()}>
				{workspace.t('ui.ws.booking.retry')}
			</Button>{:else if model.loading}<p role="status">
				{workspace.t('ui.ws.booking.loading')}
			</p>{:else if tab === 'options'}{#if model.settings}<BookingOptions
					{model}
				/>{/if}{:else if tab === 'week'}<BookingWeek {model} />{:else}<SettingsCard
				card={{ title: workspace.t(tabLabels[tab]) }}
			>
				{#if tab === 'types'}<BookingTypes {model} />{:else if tab === 'overrides'}<BookingOverrides
						{model}
					/>{:else if tab === 'inbox'}<BookingInbox {model} />{/if}
			</SettingsCard>{/if}
	</div>{/if}
