<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '@clinks/ui/components/ui/button';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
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
{#if !can}<Forbidden />{:else}<h1 class="text-3xl font-semibold">{workspace.t('ui.ws.booking.title')}</h1>
	<p class="text-muted-foreground mt-1 mb-4 text-sm">{workspace.t('ui.ws.booking.page_text')}</p>
	<nav class="mb-4 flex flex-wrap gap-1" aria-label={workspace.t('ui.ws.booking.title')}>
		{#each tabs as key (key)}<Button
				variant={key === tab ? 'secondary' : 'ghost'}
				class="min-h-11"
				aria-current={key === tab ? 'page' : undefined}
				onclick={() => (tab = key)}
			>
				{workspace.t(tabLabels[key])}{#if key === 'inbox' && model.inbox.length}<span
						class="bg-primary/10 text-primary rounded-full px-1.5 text-xs font-semibold tabular-nums"
					>
						{model.inbox.length}
					</span>{/if}
			</Button>{/each}
	</nav>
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
		</SettingsCard>{/if}{/if}
