<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import ResponsiveTable from '#lib/components/common/ResponsiveTable.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import { PatientsModel, type PatientRow } from '#lib/features/physio/patients.svelte';
	import { prescriptionAlertLabel, birthdayOf } from '#lib/features/physio/prescriptions';
	import Initials from '@clinks/ui/kit/Initials.svelte';
	import ProgressRing from '@clinks/ui/kit/ProgressRing.svelte';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new PatientsModel(workspace);
	const canWrite = $derived(canSetRole(workspace, 'patient') && workspace.session.can('contacts.write'));
	let sheet: ContactFormSheet;
	onMount(() => {
		const stop = model.resource.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => canWrite && sheet.show(null, {}, 'patient'));
		return () => {
			stop();
			stopShortcut();
		};
	});
</script>

{#snippet patientCell(row: PatientRow)}
	{@const birthday = birthdayOf(row.patient)}
	<span class="flex items-center gap-2.5 max-md:relative max-md:min-h-11">
		<Initials name={row.patient.name} /><span class="grid min-w-0">
			<a
				class="font-medium hover:underline max-md:after:absolute max-md:after:inset-0"
				href={href(`/physio/${row.patient.id}`)}
				onclick={(event) => event.stopPropagation()}
			>
				{row.patient.name}
			</a>{#if birthday}<span class="text-muted-foreground block text-xs">
					{workspace.i18n.date(birthday)}
				</span>{/if}
		</span>
	</span>
{/snippet}
{#snippet insurerCell(row: PatientRow)}{row.insurer || '—'}{/snippet}
{#snippet nextCell(row: PatientRow)}
	{#if row.next}<time class="font-semibold tabular-nums" datetime={row.next.start}>
			{workspace.i18n.dateTime(row.next.start)}
		</time>{:else if model.filter === 'remaining'}<span class="text-muted-foreground">
			{workspace.t('ui.ws.record.none_planned')}
		</span>{:else}—{/if}
{/snippet}
{#snippet prescriptionCell(row: PatientRow)}
	{#if row.progress}
		{@const progress = row.progress}
		<!-- The ring alone says little: its toggletip names the sessions and how long the prescription runs. -->
		<Toggletip label={workspace.t('ui.ws.physio.prescription_of', { name: row.patient.name })}>
			{#snippet trigger()}<span class="inline-flex items-center gap-2 max-md:min-h-11">
					<ProgressRing value={progress.used} max={progress.prescription.sessionsPrescribed} size={30} /><span
						class="text-muted-foreground text-xs tabular-nums"
					>
						{progress.used}/{progress.prescription.sessionsPrescribed}
					</span>
				</span>{/snippet}
			{workspace.t('ui.ws.record.sessions_used', {
				used: progress.used,
				total: progress.prescription.sessionsPrescribed,
			})} · {workspace.t('ui.ws.record.valid_until', { date: workspace.i18n.date(progress.prescription.validUntil) })}
		</Toggletip>
	{:else}—{/if}
{/snippet}
{#snippet alertCell(row: PatientRow)}
	{#if row.alert === 'almost_used' && row.progress}
		{@const count = prescriptionAlertLabel(workspace, row.progress)}
		<a
			class="touch-target text-primary inline-flex min-h-8 items-center font-medium underline-offset-4 hover:underline focus-visible:underline"
			href={href(`/physio/${row.patient.id}?section=prescriptions`)}
			aria-label={workspace.t('ui.ws.physio.prescription_of', { name: row.patient.name }) + ' · ' + count}
			onclick={(event) => event.stopPropagation()}
		>
			{count}
		</a>
	{:else if row.alert}<StatusBadge
			tone={row.alert === 'expiring' ? 'warning' : 'danger'}
			label={workspace.t(`ui.ws.physio.alert_${row.alert}`)}
		/>{/if}
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.physio')} · CLinks</title></svelte:head>

<ModuleGate module="physio" permission="physio.read">
	<PageHeader title={workspace.t('ui.ws.physio.patients')} about={workspace.t('ui.ws.physio.patients_text')}>
		{#snippet actions()}
			<Button variant="outline" href={href('/calendar?view=resources')}>{workspace.t('ui.ws.physio.agenda')}</Button>
			{#if canWrite}<Button onclick={() => sheet.show(null, {}, 'patient')} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.physio.new_patient')}
				</Button>{/if}
		{/snippet}
	</PageHeader>
	<!-- What needs doing first: a click shows exactly these patients. -->
	{@const alerts = model.scheduledAlerts.length}
	{#if alerts > 0 && model.filter === 'all'}<button
			type="button"
			class="mb-3 flex w-full items-center gap-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2 text-start text-sm"
			onclick={() => (model.filter = 'scheduledAlerts')}
		>
			<TriangleAlert class="size-4 shrink-0 text-[var(--warning)]" />{alerts === 1
				? workspace.t('ui.ws.physio.single_hint')
				: workspace.t('ui.ws.physio.alerts_hint', {
						count: alerts,
					})}
			<span class="ms-auto shrink-0 text-xs font-medium underline">{workspace.t('ui.ws.physio.show_alerts')}</span>
		</button>{/if}
	<FilterBar
		bind:search={model.search}
		searchLabel={workspace.t('ui.ws.physio.search')}
		reset={{ active: model.filter === 'all' ? 0 : 1, onreset: () => (model.filter = 'all') }}
	>
		{#snippet filters()}
			<FilterField label={workspace.t('ui.ws.physio.show')}>
				<Choice
					value={model.filter}
					field={{ label: workspace.t('ui.ws.physio.show') }}
					options={[
						{ value: 'all', label: workspace.t('ui.ws.contacts.kind_all') },
						{ value: 'scheduledAlerts', label: workspace.t('ui.ws.physio.scheduled_alerts') },
						{ value: 'alerts', label: workspace.t('ui.ws.physio.with_alerts') },
						{ value: 'remaining', label: workspace.t('ui.ws.physio.few_sessions') },
						{ value: 'week', label: workspace.t('ui.ws.physio.this_week') },
					]}
					onchange={(value) => {
						if (
							value === 'remaining' ||
							value === 'scheduledAlerts' ||
							value === 'all' ||
							value === 'alerts' ||
							value === 'week'
						)
							model.filter = value;
					}}
				/>
			</FilterField>
		{/snippet}
		{#if model.filter === 'remaining' && model.resource.status === 'ready'}<span
				class="text-muted-foreground text-sm tabular-nums"
				role="status"
			>
				{workspace.t('ui.ws.physio.few_count', { count: model.rows.length })}
			</span>{/if}
	</FilterBar>
	<AsyncView resource={model.resource} isEmpty={() => model.rows.length === 0}>
		{#snippet empty()}<EmptyState icon={HeartPulse} title={workspace.t('ui.ws.physio.no_patients')} />{/snippet}
		<ResponsiveTable
			rows={model.rows}
			definition={{
				key: (row) => row.patient.id,
				label: workspace.t('ui.ws.physio.patients'),
				columns: [
					{ id: 'patient', label: workspace.t('ui.ws.physio.patient'), kind: 'primary', cell: patientCell },
					{ id: 'next', label: workspace.t('ui.ws.physio.next_appointment'), cell: nextCell },
					{ id: 'insurer', label: workspace.t('ui.ws.field.insurer'), from: 'md', cell: insurerCell },
					{ id: 'prescription', label: workspace.t('ui.ws.physio.prescription'), from: 'lg', cell: prescriptionCell },
					{
						id: 'alerts',
						label: workspace.t('ui.ws.physio.alerts'),
						kind: 'warning',
						cell: alertCell,
						empty: (row) => !row.alert,
					},
				],
			}}
			onrowclick={(row) => navigate(`/physio/${row.patient.id}`)}
		/>
	</AsyncView>
</ModuleGate>

<ContactFormSheet bind:this={sheet} onSaved={(party) => navigate(`/physio/${party.id}`)} />
