import { vatRates } from '@clinks/domain/invoices';
import { maxStoredRappen } from '@clinks/domain/money';
import { billingModes } from '@clinks/domain/party-facets';
import { physioLaws, treatmentReasons } from '@clinks/domain/physio-tariff';
import { z } from 'zod';
import { calendarDate, required, uuid } from './fields.ts';

const vatRate = z.union(vatRates.map((rate) => z.literal(rate)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]]);
export const invoiceSchema = z
	.object({
		partyId: required,
		issueDate: calendarDate,
		dueDate: calendarDate,
		lines: z
			.array(
				z.object({
					description: required,
					quantity: z.number().positive({ error: 'error.ws.positive_number' }),
					unitPrice: z.number().int().nonnegative({ error: 'error.ws.positive_number' }),
					vatRate,
					// A tariff line; the server checks code, points and amount against the tariff.
					tariff: z
						.string()
						.regex(/^[0-9A-Z]{3}$/)
						.optional(),
					code: z.string().max(30).optional(),
					points: z.number().nonnegative().optional(),
					pointValue: z.int().positive().max(100_000).optional(),
					date: calendarDate.optional(),
					providerId: uuid.nullish(),
				}),
			)
			.min(1, { error: 'error.ws.invoice_lines_required' }),
		physioCase: z
			.object({
				law: z.enum(physioLaws),
				reason: z.enum(treatmentReasons),
				prescriptionId: uuid.nullable(),
				referrerGln: z.string().regex(/^(\d{13})?$/, { error: 'error.validation' }),
				diagnosis: z.string().max(350),
				billingMode: z.enum(billingModes),
				sex: z.enum(['female', 'male']).nullable(),
			})
			.nullish(),
	})
	.loose();

export const expenseSchema = z
	.object({
		date: calendarDate,
		description: required,
		amount: z
			.number()
			.int()
			.positive({ error: 'error.ws.positive_number' })
			.max(maxStoredRappen, { error: 'error.ws.expense.amount_limit' }),
		vatRate,
	})
	.loose();
