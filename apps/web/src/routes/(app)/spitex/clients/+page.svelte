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

	let view = $state<ListView>(routeQuery(page.url).get('view') === 'cards' ? 'cards' : 'table');

	function changeView(next: ListView) {
		view = next;
		void setQuery(page.url, { view: next === 'cards' ? next : null });
	}
</script>

{#snippet note(row: ClientRow)}
	{#if row.client.party.notes}<Toggletip label={workspace.t('ui.ws.clients.note_of', { name: row.client.name })}>
			{#snippet trigger()}<span class="text-muted-foreground block max-w-64 truncate text-xs">
					{row.client.party.notes}
				</span>{/snippet}
			<p class="whitespace-pre-wrap">{row.client.party.notes}</p>
		</Toggletip>{/if}
{/snippet}
{#snippet nameCell(row: ClientRow)}
	<span class="flex items-center gap-2.5">
		<Initials name={row.client.name} /><span class="grid min-w-0">
			<a
				class="font-medium hover:underline"
				href={href(`/spitex/clients/${row.client.id}`)}
				onclick={(event) => event.stopPropagation()}
			>
				{row.client.name}
			</a>{@render note(row)}
		</span>
	</span>
{/snippet}
{#snippet addressCell(row: ClientRow)}
	{@const address = row.client.care.address}
	{address ? `${streetLine(address)}, ${address.city}` : ''}
	{#if model.catalog && row.client.party.labels.length > 0}
		<span class="mt-1 flex flex-wrap gap-1">
			{#each namedLabels(model.catalog, row.client.party.labels) as label (label.id)}<LabelChip {label} />{/each}
		</span>
	{/if}
{/snippet}
{#snippet statusCell(row: ClientRow)}<ClientStatusBadge status={row.status} />{/snippet}
{#snippet nextCell(row: ClientRow)}{row.next ? workspace.i18n.dateTime(row.next.start) : '—'}{/snippet}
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
		active={(model.status === 'current' ? 0 : 1) + (model.labels.length > 0 ? 1 : 0)}
		onreset={() => {
			model.status = 'current';
			model.labels = [];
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
		<div class="ms-auto"><ViewToggle {view} onchange={changeView} /></div>
	</FilterBar>
	<AsyncView resource={model.resource} skeleton={view === 'cards' ? 'cards' : 'list'}>
		{#if view === 'cards'}
			<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
				{#each model.rows as row (row.client.id)}
					{@const address = row.client.care.address}
					<li>
						<a
							class="bg-card hover:border-foreground/30 focus-visible:ring-ring/50 flex h-full flex-col gap-3 rounded-xl border p-4 shadow-[var(--shadow-sm)] transition-colors outline-none focus-visible:ring-3"
							href={href(`/spitex/clients/${row.client.id}`)}
						>
							<span class="flex items-center gap-2.5">
								<Initials name={row.client.name} />
								<span class="grid min-w-0">
									<span class="flex items-center gap-2">
										<span class="truncate font-medium">{row.client.name}</span>
										<ClientStatusBadge status={row.status} />
									</span>
								</span>
							</span>
							<span class="text-muted-foreground grid gap-1.5 text-xs">
								<span class="flex items-center gap-2">
									<MapPin class="size-3.5 shrink-0" />
									<span class="truncate">{address ? `${streetLine(address)}, ${address.city}` : ''}</span>
								</span>
								<span class="flex items-center gap-2">
									<CalendarClock class="size-3.5 shrink-0" />
									<span class="text-foreground">
										{row.next ? workspace.i18n.dateTime(row.next.start) : '—'}
									</span>
								</span>
							</span>
							{#if model.catalog && row.client.party.labels.length > 0}
								<span class="flex flex-wrap gap-1">
									{#each namedLabels(model.catalog, row.client.party.labels) as label (label.id)}<LabelChip
											{label}
										/>{/each}
								</span>
							{/if}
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
					{ id: 'address', label: workspace.t('ui.ws.contacts.address'), from: 'md', cell: addressCell },
					{
						id: 'status',
						label: workspace.t('ui.ws.client_status.title'),
						kind: 'warning',
						cell: statusCell,
						empty: (row) => row.status === 'active',
					},
					{ id: 'next', label: workspace.t('ui.ws.spitex.next_visit'), cell: nextCell },
					{ id: 'week', label: workspace.t('ui.ws.spitex.last_week'), from: 'lg', cell: weekCell },
				]}
			/>
		{/if}
	</AsyncView>
</ModuleGate>
<ContactFormSheet bind:this={sheet} onSaved={(party) => navigate(`/spitex/clients/${party.id}`)} />
