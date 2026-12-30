import { clientStatuses } from '@clinks/domain/client-status';
import { billingModes, validFacetIdentifier } from '@clinks/domain/party-facets';
import { z } from 'zod';
import { uuid } from './fields.ts';

export const clientFacetSchema = z
	.object({
		partyId: uuid,
		status: z.enum(clientStatuses),
		ahvNumber: z.string(),
		insuranceNumber: z.string(),
		billingMode: z.enum(billingModes).nullable(),
		careLevel: z.string(),
		klvNote: z.string(),
		region: z.string(),
	})
	.loose();

export const patientFacetSchema = z
	.object({
		partyId: uuid,
		ahvNumber: z.string(),
		insuranceNumber: z.string(),
		billingMode: z.enum(billingModes).nullable(),
		referralNote: z.string(),
	})
	.loose();

export const employeeFacetSchema = z
	.object({
		partyId: uuid,
		userId: uuid.nullable(),
		employeeNumber: z.string(),
		jobTitle: z.string(),
		department: z.string(),
		weeklyTargetMinutes: z.int().nonnegative().nullable(),
		active: z.boolean(),
		gln: z
			.string()
			.regex(/^(\d{13})?$/, { error: 'error.ws.physio.gln_invalid' })
			.optional(),
		zsr: z.string().max(20).optional(),
	})
	.loose();

export const financeFacetSchema = z
	.object({
		partyId: uuid,
		debtorNumber: z.string(),
		creditorNumber: z.string(),
		iban: z.string().refine(validFacetIdentifier.iban, { error: 'error.ws.facet.iban' }),
		paymentTermDays: z.int().nonnegative().nullable(),
		vatNumber: z.string().refine(validFacetIdentifier.vatNumber, { error: 'error.ws.facet.vat_number' }),
		billingMode: z.enum(billingModes).nullable(),
	})
	.loose();

export const referrerFacetSchema = z
	.object({
		partyId: uuid,
		glnNumber: z.string().refine(validFacetIdentifier.glnNumber, { error: 'error.ws.facet.gln_number' }),
		zsrNumber: z.string().refine(validFacetIdentifier.zsrNumber, { error: 'error.ws.facet.zsr_number' }),
		specialty: z.string(),
		institution: z.string(),
	})
	.loose();
