import { expenseCategories, invoiceStatuses } from '@clinks/domain/invoices';
import { swissCantons } from '@clinks/domain/swiss-holidays';
import { z } from 'zod';
import { expenseSchema, invoiceSchema } from '../forms/finance.ts';
import { count, date, id, ids, text } from './fields.ts';

export const financeSchemas = {
	invoices: invoiceSchema.extend({
		number: text,
		kind: z.enum(['invoice', 'credit_note']),
		partyId: id,
		issueDate: date,
		dueDate: date,
		status: z.enum(invoiceStatuses),
		payments: z.array(z.object({ date, amount: z.int().positive(), entryId: id.optional() })),
		// Set by the server when it sends a reminder; clients do not send them (sync ignores them on upload).
		reminderLevel: count.optional(),
		reminders: z
			.array(z.object({ level: count, date, dueDate: date, fee: count, documentId: id.nullable() }))
			.optional(),
		notes: text,
		appointmentIds: ids,
	}),
	physio_tariff_settings: z.object({
		canton: z.enum(swissCantons).nullable(),
		gln: z.string().regex(/^(\d{13})?$/, { error: 'error.ws.physio.gln_invalid' }),
		zsr: z.string().max(20),
		pointValues: z
			.array(z.object({ canton: z.enum(swissCantons), value: z.int().min(100).max(10_000), validFrom: date }))
			.max(100),
	}),
	expenses: expenseSchema.extend({
		date,
		supplier: text,
		category: z.enum(expenseCategories),
		receiptId: id.nullable(),
		status: z.enum(['open', 'booked']),
	}),
};
