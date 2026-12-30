import { validPostcode } from '@clinks/domain/address';
import { contactLanguages, newsletterStatuses } from '@clinks/domain/contacts';
import { isCountryCode } from '@clinks/domain/countries';
import { partyKinds } from '@clinks/domain/party';
import { addressContexts } from '@clinks/domain/party-addresses';
import { contactPointChannels, contactPointContexts } from '@clinks/domain/party-contact-points';
import { z } from 'zod';
import { calendarDate, required, uuid } from './fields.ts';

export const partySchema = z
	.object({
		kind: z.enum(partyKinds),
		displayName: z.string(),
		language: z.enum(contactLanguages).nullish(),
		notes: z.string().optional(),
		labels: z.array(uuid).optional(),
		newsletter: z.enum(newsletterStatuses).nullish(),
		newsletterEmail: z.string().nullish(),
		newsletterConsentAt: z.iso.datetime({ offset: true }).nullish(),
		reminders: z.boolean().optional(),
		archived: z.boolean().optional(),
	})
	.loose();

export const personProfileSchema = z
	.object({
		partyId: uuid,
		firstName: z.string(),
		lastName: required,
		salutation: z.string(),
		title: z.string(),
		birthday: z.iso.date().nullish(),
		gender: z.string(),
	})
	.loose();

export const organizationProfileSchema = z
	.object({
		partyId: uuid,
		name: required,
		legalForm: z.string(),
		uidNumber: z.string(),
		vatNumber: z.string(),
		industry: z.string(),
	})
	.loose();

export const partyEmploymentSchema = z
	.object({
		personPartyId: uuid,
		organizationPartyId: uuid,
		roleTitle: z.string(),
		department: z.string(),
		startDate: calendarDate.nullable(),
		endDate: calendarDate.nullable(),
		isPrimary: z.boolean(),
	})
	.loose()
	.superRefine((value, context) => {
		if (value.personPartyId === value.organizationPartyId) {
			context.addIssue({ code: 'custom', path: ['organizationPartyId'], message: 'error.validation' });
		}
		if (value.startDate && value.endDate && value.endDate < value.startDate) {
			context.addIssue({ code: 'custom', path: ['endDate'], message: 'error.ws.end_before_start' });
		}
	});

export const partyContactPointSchema = z
	.object({
		partyId: uuid,
		channel: z.enum(contactPointChannels),
		context: z.enum(contactPointContexts),
		employmentId: uuid.nullable(),
		value: z.string(),
		label: z.string(),
		isPrimary: z.boolean(),
	})
	.loose()
	.superRefine((value, context) => {
		const trimmed = value.value.trim();
		if (!trimmed) return;
		if (value.channel === 'email' && !z.email().safeParse(trimmed).success) {
			context.addIssue({ code: 'custom', path: ['value'], message: 'error.ws.invalid_email' });
		}
		if (
			(value.channel === 'phone' || value.channel === 'mobile' || value.channel === 'fax') &&
			!/^[+\d\s()/-]*$/.test(trimmed)
		) {
			context.addIssue({ code: 'custom', path: ['value'], message: 'error.ws.invalid_phone' });
		}
	});

export const partyAddressSchema = z
	.object({
		partyId: uuid,
		context: z.enum(addressContexts),
		employmentId: uuid.nullable(),
		street: z.string(),
		houseNumber: z.string(),
		zip: z.string(),
		city: z.string(),
		country: z.string(),
		extra: z.string(),
		isPrimary: z.boolean(),
	})
	.loose()
	.superRefine((value, context) => {
		const country = value.country.trim().toUpperCase();
		if (country && !isCountryCode(country))
			context.addIssue({ code: 'custom', path: ['country'], message: 'error.ws.invalid_country' });
		if (!validPostcode(value.zip, country)) {
			context.addIssue({ code: 'custom', path: ['zip'], message: 'error.ws.invalid_zip' });
		}
	});
