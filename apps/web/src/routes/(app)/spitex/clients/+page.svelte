<script lang="ts">
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { clientStatuses } from '@clinks/domain/client-status';
	import Choice from '#lib/components/common/Choice.svelte';
	import ClientStatusBadge from '#lib/components/spitex/ClientStatusBadge.svelte';
	import LabelChip from '#lib/components/contacts/LabelChip.svelte';
	import LabelChecklist from '#lib/components/contacts/LabelChecklist.svelte';
	import { hasLabels, namedLabels } from '#lib/features/contacts/contact-labels';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import ResponsiveTable from '#lib/components/common/ResponsiveTable.svelte';
	import { visitCount } from '#lib/features/spitex/load';
	import { streetLine } from '@clinks/domain/address';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Count from '@clinks/ui/kit/Count.svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import ViewToggle, { type ListView } from '#lib/components/common/ViewToggle.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import SpitexNav from '#lib/components/spitex/SpitexNav.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import { ClientsModel, type ClientRow } from '#lib/features/spitex/clients.svelte';
	import Initials from '@clinks/ui/kit/Initials.svelte';
	import { href, navigate, routeQuery, setQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new ClientsModel(workspace);
	const canWrite = $derived(workspace.session.can('contacts.write') && canSetRole(workspace, 'client'));
	let sheet: ContactFormSheet;
	onMount(() => model.resource.connect());
	const planReady = $derived(model.resource.status === 'ready' && (!workspace.sync || !!workspace.sync.lastSyncedAt));

	let view = $state<ListView>(routeQuery(page.url).get('view') === 'cards' ? 'cards' : 'table');

	function changeView(next: ListView) {
		view = next;
		void setQuery(page.url, { view: next === 'cards' ? next : null });
	}
</script>

{#snippet note(row: ClientRow)}
	{#if row.client.party.notes}<Toggletip label={workspace.t('ui.ws.clients.note_of', { name: row.client.name })}>
			{#snippet trigger()}<span class="text-muted-foreground block min-h-6 max-w-64 truncate text-xs leading-6">
					{row.client.party.notes}
				</span>{/snippet}
			<p class="whitespace-pre-wrap">{row.client.party.notes}</p>
		</Toggletip>{/if}
{/snippet}
{#snippet nameCell(row: ClientRow)}
	<span class="flex items-center gap-2.5">
		<Initials name={row.client.name} /><span class="grid min-w-0">
			<a
				class="min-h-6 content-center font-semibold [overflow-wrap:anywhere] hover:underline"
				href={href(`/spitex/clients/${row.client.id}`)}
				onclick={(event) => event.stopPropagation()}
			>
				{row.client.name}
			</a>{@render note(row)}
		</span>
	</span>
{/snippet}
{#snippet labels(row: ClientRow)}
	{@const values = model.catalog ? namedLabels(model.catalog, row.client.party.labels) : []}
	{#if values.length}
		<div class="mt-1 flex flex-wrap items-start gap-1 text-xs">
			<LabelChip label={values[0]!} />
			{#if values.length > 1}
				<details class="group min-w-0 open:basis-full">
					<summary
						class="text-muted-foreground hover:text-foreground cursor-pointer rounded px-1 leading-6"
						onclick={(event) => event.stopPropagation()}
					>
						{workspace.t('ui.ws.labels.title')} (+{values.length - 1})
					</summary>
					<div class="mt-1 flex flex-wrap gap-1">
						{#each values.slice(1) as label (label.id)}<LabelChip {label} />{/each}
					</div>
				</details>
			{/if}
		</div>
	{/if}
{/snippet}
{#snippet addressCell(row: ClientRow)}
	{@const address = row.client.care.address}
	{#if address}<span class="text-muted-foreground [overflow-wrap:anywhere]">
			{streetLine(address)}, {address.city}
		</span>{/if}
	{@render labels(row)}
{/snippet}
{#snippet statusCell(row: ClientRow)}<ClientStatusBadge status={row.status} />{/snippet}
{#snippet nextCell(row: ClientRow)}
	{#if row.next}<time class="font-medium tabular-nums" datetime={row.next.start}>
			{workspace.i18n.dateTime(row.next.start)}
		</time>{:else}—{/if}
{/snippet}
{#snippet weekCell(row: ClientRow)}
	<span class="flex items-center gap-3">
		<span class="flex gap-[3px]" aria-hidden="true">
			{#each row.weekdays as visited, day (day)}<span
					class="size-[5px] rounded-full {visited ? 'bg-foreground' : 'bg-border'}"
				></span>{/each}
		</span>{visitCount(workspace, row.perWeek)}
	</span>
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.spitex.clients')} · CLinks</title></svelte:head>

<ModuleGate module="spitex" permission="spitex.read">
	<PageHeader title={workspace.t('ui.ws.module.spitex')}>
		{#snippet actions()}{#if canWrite}<Button onclick={() => sheet.show(null, {}, 'client')}>
					<Plus class="size-4" />{workspace.t('ui.ws.spitex.new_client')}
				</Button>{/if}{/snippet}
	</PageHeader>
	<SpitexNav />
	<FilterBar
		bind:search={model.search}
		searchLabel={workspace.t('ui.ws.contacts.search')}
		active={(model.status === 'current' ? 0 : 1) + (model.labels.length > 0 ? 1 : 0) + Number(model.withoutNextVisit)}
		onreset={() => {
			model.status = 'current';
			model.labels = [];
			model.withoutNextVisit = false;
		}}
	>
		{#snippet filters()}
			<FilterField label={workspace.t('ui.ws.client_status.title')}>
				<Choice
					bind:value={model.status}
					label={workspace.t('ui.ws.client_status.title')}
					options={[
						{ value: 'current', label: workspace.t('ui.ws.client_status.all') },
						...clientStatuses.map((status) => ({ value: status, label: workspace.t(`ui.ws.client_status.${status}`) })),
					]}
				/>
			</FilterField>
			{#if model.catalog && hasLabels(model.catalog)}
				<FilterField label={workspace.t('ui.ws.labels.title')}>
					<LabelChecklist catalog={model.catalog} bind:value={model.labels} />
				</FilterField>
			{/if}
		{/snippet}
		{#if planReady}
			<Button
				variant="outline"
				class="gap-1 px-2 text-xs aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
				aria-pressed={model.withoutNextVisit}
				onclick={() => (model.withoutNextVisit = !model.withoutNextVisit)}
			>
				{workspace.t('ui.ws.spitex.without_next_visit')}
				<Count value={model.unplanned.length} />
			</Button>
		{/if}
		<div class="ms-auto"><ViewToggle {view} onchange={changeView} /></div>
	</FilterBar>
	<AsyncView resource={model.resource} skeleton={view === 'cards' ? 'cards' : 'list'}>
		{#if model.withoutNextVisit && !model.rows.length}
			<p role="status" class="text-muted-foreground py-6 text-center text-sm">
				{workspace.t('ui.ws.spitex.no_unplanned_clients')}
			</p>
		{:else if view === 'cards'}
			<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
				{#each model.rows as row (row.client.id)}
					{@const address = row.client.care.address}
					<li class="bg-card hover:border-foreground/30 flex min-w-0 flex-col gap-2 rounded-xl border p-3">
						<a class="flex flex-1 flex-col gap-2 rounded-md" href={href(`/spitex/clients/${row.client.id}`)}>
							<span class="flex flex-wrap items-center gap-2">
								<Initials name={row.client.name} />
								<span class="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{row.client.name}</span>
								<ClientStatusBadge status={row.status} />
							</span>
							<span class="flex items-center gap-2 text-sm">
								<CalendarClock class="size-4 shrink-0" />
								<span class="sr-only">{workspace.t('ui.ws.spitex.next_visit')}</span>
								{@render nextCell(row)}
							</span>
							{#if address}<span class="text-muted-foreground flex items-center gap-2 text-xs [overflow-wrap:anywhere]">
									<MapPin class="size-4 shrink-0" />{streetLine(address)}, {address.city}
								</span>{/if}
							<span class="mt-auto flex items-center gap-3 border-t pt-3 text-xs">
								<span class="text-muted-foreground">{workspace.t('ui.ws.spitex.last_week')}</span>
								<span class="ms-auto flex gap-[3px]" aria-hidden="true">
									{#each row.weekdays as visited, day (day)}<span
											class="size-[6px] rounded-full {visited ? 'bg-foreground' : 'bg-border'}"
										></span>{/each}
								</span>
								<span class="tabular-nums">{visitCount(workspace, row.perWeek)}</span>
							</span>
						</a>
						{@render labels(row)}
					</li>
				{/each}
			</ul>
		{:else}
			<ResponsiveTable
				rows={model.rows}
				key={(row) => row.client.id}
				label={workspace.t('ui.ws.spitex.clients')}
				onrowclick={(row) => navigate(`/spitex/clients/${row.client.id}`)}
				columns={[
					{ id: 'name', label: workspace.t('ui.ws.contacts.name'), kind: 'primary', cell: nameCell },
					{ id: 'next', label: workspace.t('ui.ws.spitex.next_visit'), cell: nextCell },
					{ id: 'address', label: workspace.t('ui.ws.contacts.address'), from: 'md', cell: addressCell },
					{
						id: 'status',
						label: workspace.t('ui.ws.client_status.title'),
						kind: 'warning',
						cell: statusCell,
						empty: (row) => row.status === 'active',
					},

					{ id: 'week', label: workspace.t('ui.ws.spitex.last_week'), from: 'lg', cell: weekCell },
				]}
			/>
		{/if}
	</AsyncView>
</ModuleGate>
<ContactFormSheet bind:this={sheet} onSaved={(party) => navigate(`/spitex/clients/${party.id}`)} />
