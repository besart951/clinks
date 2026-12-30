import type { PrintInvoice } from '../../services/ports/invoice-pdf.ts';
import { nodeAssets } from '@clinks/invoice-pdf/node-assets';
import { renderInvoicePdf, type InvoicePdfInput } from '@clinks/invoice-pdf/render';
import { physioReclaim } from '@clinks/invoice-pdf/reclaim';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { translate } from '../../i18n.ts';

/** The original, reimbursement form and reminders share the PDF/A renderer. */
export const printInvoice: PrintInvoice = async ({ physio, ...input }) => {
	const { locale, invoice, reminder } = input;
	const t = (key: string, params?: Record<string, string | number>) =>
		translate(locale, key as ProductTranslationKey, params);

	const reclaim = physio ? physioReclaim(physio, t, calendarDate(locale)) : undefined;
	const label = reminder
		? t('ui.ws.pdf.reminder', { level: reminder.level })
		: (reclaim?.title ?? t('ui.ws.invoice.invoice'));
	const bytes = await renderInvoicePdf({ ...input, t, reclaim }, await nodeAssets());
	return { name: `${label} ${invoice.number}.pdf`, bytes };
};

function calendarDate(locale: InvoicePdfInput['locale']) {
	const date = new Intl.DateTimeFormat(locale, {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC',
	});

	return (value: string) => date.format(new Date(`${value}T00:00:00Z`));
}
