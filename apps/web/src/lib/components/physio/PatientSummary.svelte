<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import RecordSummary from '#lib/components/common/RecordSummary.svelte';
	import { nextAppointmentSummary } from '#lib/features/calendar/appointment-summary';
	import { prescriptionAlertLabel, type prescriptionProgress } from '#lib/features/physio/prescriptions';
	import { type PatientRecord } from '#lib/features/physio/patient-record.svelte';
	import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
	import { today } from '@clinks/domain/dates';
	let {
		upcoming,
		prescription,
		billing,
	}: {
		upcoming: PatientRecord['appointments'];
		prescription: {
			active: PatientRecord['prescriptions'][number] | null | undefined;
			progress: ReturnType<typeof prescriptionProgress> | null;
			create?: () => void;
		};
		billing: { invoices: PatientRecord['invoices']; unbilled: number; path?: string };
	} = $props();
	const workspace = useWorkspace();
	const canRead = $derived(workspace.session.hasModule('finance') && workspace.session.can('finance.read'));
	const { active, progress } = $derived(prescription);
	const { unbilled } = $derived(billing);
	const balance = $derived(
		canRead
			? billing.invoices
					.filter((invoice) =>
						['open', 'partially_paid', 'overdue', 'reminded'].includes(effectiveStatus(invoice, today())),
					)
					.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0)
			: 0,
	);
</script>

<RecordSummary
	label={workspace.t('ui.ws.record.summary')}
	compact
	items={[
		nextAppointmentSummary(workspace, upcoming) ?? {
			label: workspace.t('ui.ws.record.next_appointment'),
			value: workspace.t('ui.ws.record.none_planned'),
		},
		active && progress
			? {
					label: workspace.t('ui.ws.physio.prescriptions'),
					value: workspace.t('ui.ws.record.sessions_used', {
						used: progress.used,
						total: active.sessionsPrescribed,
					}),
					detail: progress.alert
						? prescriptionAlertLabel(workspace, progress)
						: workspace.t('ui.ws.record.valid_until', { date: workspace.i18n.date(active.validUntil) }),
					tone: progress.alert ? 'warning' : 'default',
				}
			: {
					label: workspace.t('ui.ws.physio.prescriptions'),
					value: workspace.t('ui.ws.physio.alert_none'),
					detail: prescription.create ? workspace.t('ui.ws.physio.new_prescription') : undefined,
					tone: 'warning',
					onclick: prescription.create,
				},
		...(balance > 0 ? [{ label: workspace.t('ui.ws.finance.balance'), value: workspace.i18n.money(balance) }] : []),
		...(unbilled > 0 && canRead
			? [
					{
						label: workspace.t('ui.ws.record.unbilled'),
						value: workspace.t('ui.ws.record.appointments_count', { count: unbilled }),
						tone: 'warning' as const,
						href: billing.path,
					},
				]
			: []),
	]}
/>
