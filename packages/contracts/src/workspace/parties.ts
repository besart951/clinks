import { clientStatuses } from '@clinks/domain/client-status';
import { labelColors } from '@clinks/domain/contact-labels';
import { partyLinkKinds } from '@clinks/domain/party-links';
import { partyRoles } from '@clinks/domain/party-roles';
import { z } from 'zod';
import {
	clientFacetSchema,
	employeeFacetSchema,
	financeFacetSchema,
	patientFacetSchema,
	referrerFacetSchema,
} from '../forms/facets.ts';
import {
	organizationProfileSchema,
	partyAddressSchema,
	partyContactPointSchema,
	partyEmploymentSchema,
	partySchema,
	personProfileSchema,
} from '../forms/parties.ts';
import { count, id, text } from './fields.ts';

export const partySchemas = {
	parties: partySchema,
	party_people: personProfileSchema,
	party_organizations: organizationProfileSchema,
	party_employments: partyEmploymentSchema,
	party_contact_points: partyContactPointSchema,
	party_addresses: partyAddressSchema,
	party_roles: z
		.object({ partyId: id, role: z.enum(partyRoles), status: z.enum(clientStatuses).nullable().optional() })
		.refine((entry) => !entry.status || entry.role === 'client', { error: 'error.validation', path: ['status'] }),
	client_facets: clientFacetSchema,
	patient_facets: patientFacetSchema,
	employee_facets: employeeFacetSchema,
	finance_facets: financeFacetSchema,
	referrer_facets: referrerFacetSchema,
	party_links: z
		.object({
			partyId: id,
			linkedPartyId: id,
			kind: z.enum(partyLinkKinds),
			role: z.enum(partyRoles).nullable(),
			note: text.max(200),
		})
		.refine((link) => link.partyId !== link.linkedPartyId, { error: 'error.validation', path: ['linkedPartyId'] }),
};
export const labelSchemas = {
	contact_label_groups: z.object({
		name: text.trim().min(1).max(60),
		multiple: z.boolean(),
		role: z.enum(partyRoles).nullable(),
		position: count,
		archived: z.boolean(),
	}),
	contact_labels: z.object({
		groupId: id,
		name: text.trim().min(1).max(60),
		color: z.enum(labelColors),
		role: z.enum(partyRoles).nullable().optional(),
		position: count,
		archived: z.boolean(),
	}),
};
