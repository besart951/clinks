import type { ReportDocument } from '@clinks/invoice-pdf/report';
import { doseTimes, vitalFields } from '@clinks/domain/care-record';
import {
	careGoalStatusLabels,
	medicationHandlingLabels,
	vitalLabels,
	vitalText,
	vitalUnit,
	type CareRecord,
} from './care-record.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** The care report of a client as tables for the PDF renderer: goals, medication, vital signs, wounds, notes. */
export function careReport(workspace: Workspace, record: CareRecord, client: string): ReportDocument {
	const t = workspace.t.bind(workspace);
	const { i18n } = workspace;
	const vitals = record.vitals.slice(0, 15);
	return {
		organisation: workspace.session.tenant?.name ?? '',
		title: t('ui.ws.record.report_title'),
		subtitle: client,
		landscape: false,
		tables: [
			{
				heading: t('ui.ws.record.goals'),
				columns: [
					{ label: t('ui.ws.record.goal'), width: 3 },
					{ label: t('ui.ws.record.measures'), width: 4 },
					{ label: t('ui.ws.record.goal_status'), width: 2 },
				],
				rows: record.goals.map((goal) => [goal.title, goal.measures, t(careGoalStatusLabels[goal.status])]),
			},
			{
				heading: t('ui.ws.record.medications'),
				columns: [
					{ label: t('ui.ws.record.medication'), width: 4 },
					...doseTimes.map((time) => ({ label: t(doseLabelKeys[time]), width: 1 })),
					{ label: t('ui.ws.record.handling'), width: 2.5 },
				],
				rows: record.medications.map((m) => [
					[m.name, m.form, m.asNeeded].filter(Boolean).join('\n'),
					...doseTimes.map((time) => m[time] || '–'),
					t(medicationHandlingLabels[m.handling]),
				]),
			},
			{
				heading: t('ui.ws.record.vitals'),
				columns: [
					{ label: t('ui.ws.record.measured_at'), width: 2.5 },
					...vitalFields.map((field) => ({
						label: `${t(vitalLabels[field])} (${vitalUnit(field)})`,
						width: 1.5,
						align: 'right' as const,
					})),
				],
				rows: vitals.map((v) => [
					i18n.dateTime(v.measuredAt),
					...vitalFields.map((field) => vitalText(field, v[field]) || '–'),
				]),
			},
			{
				heading: t('ui.ws.record.wounds'),
				columns: [
					{ label: t('ui.ws.record.wound_location'), width: 3 },
					{ label: t('ui.ws.record.wound_size'), width: 2 },
					{ label: t('ui.ws.record.wound_condition'), width: 3 },
					{ label: t('ui.ws.record.wound_material'), width: 3 },
				],
				rows: record.wounds.map(({ wound, entries }) => {
					const latest = entries[0];
					return [
						[wound.location, wound.kind].filter(Boolean).join('\n'),
						latest?.lengthMm != null && latest.widthMm != null ? `${latest.lengthMm} × ${latest.widthMm} mm` : '–',
						latest?.condition ?? '',
						latest?.material ?? '',
					];
				}),
			},
		],
		empty: t('ui.ws.record.report_empty'),
		printed: t('ui.ws.spitex.report.printed', { date: i18n.dateTime(new Date().toISOString()) }),
		page: (page, pages) => t('ui.ws.spitex.report.page', { page, pages }),
	};
}

const doseLabelKeys = {
	doseMorning: 'ui.ws.record.dose_morning',
	doseNoon: 'ui.ws.record.dose_noon',
	doseEvening: 'ui.ws.record.dose_evening',
	doseNight: 'ui.ws.record.dose_night',
} as const satisfies Record<(typeof doseTimes)[number], string>;

/** Renders the report and hands it to the platform's file saving. */
export async function downloadCareReport(workspace: Workspace, record: CareRecord, client: string) {
	const [{ renderReport }, { browserPdfAssets }] = await Promise.all([
		import('@clinks/invoice-pdf/report'),
		import('../../data/invoice-pdf-assets.ts'),
	]);
	const bytes = await renderReport(careReport(workspace, record, client), await browserPdfAssets());
	const name = `${workspace.t('ui.ws.record.report_title')} ${client}`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
	workspace.platform.files.save(
		new File([new Uint8Array(bytes)], `${name}.pdf`, { type: 'application/pdf' }),
		`${name}.pdf`,
	);
}
