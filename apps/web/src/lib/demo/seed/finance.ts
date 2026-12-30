import type { PhysioService } from '@clinks/domain/appointments';
import { addDays } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { Invoice, InvoiceLine } from '@clinks/domain/invoices';
import type { Industry } from '@clinks/domain/modules';
import { invoiceTotals } from '@clinks/domain/money';
import type { Party } from '@clinks/domain/party';
import { physioServicesByWeight } from './care-services.ts';
import { type SeedContext, add, between, pick } from './context.ts';

function invoiceFor(
	context: SeedContext,
	tenantId: TenantId,
	party: Party,
	lines: InvoiceLine[],
	index: number,
	ageDays: number,
): Invoice {
	const issueDate = addDays(context.today, -ageDays);
	const dueDate = addDays(issueDate, 30);
	const gross = invoiceTotals({ lines, payments: [] }).gross;
	const roll = context.random();
	const status = ageDays < 3 && roll < 0.5 ? 'draft' : 'open';
	const paid = status === 'open' && (ageDays > 40 ? roll < 0.75 : roll < 0.4);
	const partially = status === 'open' && !paid && roll > 0.85;
	return add(context, 'invoices', {
		tenantId,
		number: `${context.now.getFullYear()}-${String(index).padStart(4, '0')}`,
		kind: 'invoice',
		partyId: party.id,
		issueDate,
		dueDate,
		status,
		lines,
		payments: paid
			? [{ date: addDays(issueDate, between(context, 5, 28)), amount: gross }]
			: partially
				? [{ date: addDays(issueDate, 10), amount: Math.round(gross / 2 / 5) * 5 }]
				: [],
		reminderLevel: !paid && ageDays > 50 ? 1 : 0,
		reminders: [],
		notes: '',
		appointmentIds: [],
		serviceFrom: issueDate,
		serviceTo: issueDate,
		documentId: null,
		pdfSha256: null,
	});
}

const physioLines: { [service in PhysioService]: InvoiceLine } = {
	general: { description: 'Tarifposition 7301 · Allgemeine Physiotherapie', quantity: 1, unitPrice: 5328, vatRate: 0 },
	complex: { description: 'Tarifposition 7311 · Aufwändige Physiotherapie', quantity: 1, unitPrice: 8436, vatRate: 0 },
	home: { description: 'Tarifposition 7350 · Domizilbehandlung', quantity: 1, unitPrice: 3774, vatRate: 0 },
	initial: { description: 'Tarifposition 7301 · Erstbefund', quantity: 1, unitPrice: 5328, vatRate: 0 },
};

export function seedFinance(context: SeedContext, tenantId: TenantId, industry: Industry, payers: Party[]) {
	for (let index = 1; index <= 40; index++) {
		const payer = payers[index % payers.length];
		const lines: InvoiceLine[] =
			industry === 'physio'
				? [{ ...physioLines[pick(context, physioServicesByWeight)], quantity: between(context, 3, 9) }]
				: [
						{
							description: 'Pflegeleistungen KLV Art. 7 lit. b',
							quantity: between(context, 4, 20),
							unitPrice: 7680,
							vatRate: 0,
						},
						{ description: 'Hauswirtschaft', quantity: between(context, 2, 8), unitPrice: 4500, vatRate: 810 },
					];
		invoiceFor(context, tenantId, payer, lines, index, (40 - index) * 8 + between(context, 0, 3));
	}
	const expenses: [
		string,
		string,
		'material' | 'rent' | 'vehicle' | 'insurance' | 'it' | 'advertising' | 'travel' | 'other',
		number,
	][] = [
		['Miete Praxisräume', 'Immobilien Seeland AG', 'rent', 280000],
		['Therapiematerial', 'Medshop AG', 'material', 34850],
		['Softwareabo', 'CLinks', 'it', 11700],
		['Betriebshaftpflicht', 'Mobiliar', 'insurance', 98000],
		['Benzin', 'Coop Pronto', 'vehicle', 8640],
		['Inserat Bieler Tagblatt', 'Gassmann Media', 'advertising', 45000],
		['Zugbillett Fortbildung', 'SBB', 'travel', 6800],
		['Kaffee Wartezimmer', 'Migros', 'other', 2390],
	];
	for (let index = 0; index < 14; index++) {
		const [description, supplier, category, amount] = expenses[index % expenses.length];
		add(context, 'expenses', {
			tenantId,
			date: addDays(context.today, -index * 22 - between(context, 0, 3)),
			description,
			supplier,
			category,
			amount: amount + between(context, -10, 10) * 100,
			vatRate: category === 'insurance' ? 0 : 810,
			receiptId: null,
			status: index > 3 ? 'booked' : 'open',
		});
	}
}
