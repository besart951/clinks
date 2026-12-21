import { z } from 'zod';
import { appointmentKinds, spitexServices, physioServices } from '@clinks/domain/appointments';
import { contactLanguages, newsletterStatuses } from '@clinks/domain/contacts';
import { vatRates } from '@clinks/domain/invoices';
import { clientStatuses } from '@clinks/domain/client-status';
import { partyKinds } from '@clinks/domain/party';
import { validPostcode } from '@clinks/domain/address';
import { isCountryCode } from '@clinks/domain/countries';
import { addressContexts } from '@clinks/domain/party-addresses';
import { contactPointChannels, contactPointContexts } from '@clinks/domain/party-contact-points';
import { billingModes, validFacetIdentifier } from '@clinks/domain/party-facets';
import { physioLaws, treatmentReasons } from '@clinks/domain/physio-tariff';
import { parseR2Endpoint, storageProviders } from '@clinks/domain/storage';

const required = z.string().trim().min(1, { error: 'error.ws.required' });
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'error.ws.invalid_date' });
const vatRate = z.union(vatRates.map((rate) => z.literal(rate)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]]);
const uuid = z.uuid();

/** Shared by the mock server and the forms, so the real API can adopt the same rules. */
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

/**
 * Old records can contain two free-text identifiers. Permit correcting them independently while
 * validating every new or changed value. The original stored values are never rewritten here.
 */
export function writeValidationIssues(schema: z.ZodType, next: unknown, before?: object) {
	const result = schema.safeParse(next);
	if (result.success) return [];
	if (!before || !next || typeof next !== 'object' || (schema !== financeFacetSchema && schema !== referrerFacetSchema))
		return result.error.issues;
	return result.error.issues.filter((issue) => {
		const key = issue.path[0];
		return !(
			issue.code === 'custom' &&
			issue.path.length === 1 &&
			typeof key === 'string' &&
			Object.hasOwn(validFacetIdentifier, key) &&
			Object.hasOwn(before, key) &&
			Reflect.get(next, key) === Reflect.get(before, key)
		);
	});
}

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);

export const appointmentSchema = z
	.object({
		title: required,
		start: z.iso.datetime(),
		end: z.iso.datetime(),
		kind: z.enum(appointmentKinds).optional(),
		status: z.enum(['planned', 'confirmed', 'done', 'cancelled']).optional(),
		partyId: uuid.nullish(),
		assigneeId: uuid.nullish(),
		durationOnly: z.boolean().optional(),
		preferredTimes: z.object({ start: z.iso.datetime(), end: z.iso.datetime() }).nullish(),
		seriesId: uuid.nullish(),
		service: z.enum([...spitexServices, ...physioServices]).nullish(),
		location: z.string().optional(),
		notes: z.string().optional(),
		billedInvoiceId: uuid.nullish(),
		remindedAt: z.iso.datetime().nullish(),
		arrivalWindow: z
			.object({ from: clockTime, to: clockTime })
			.refine((window) => window.from <= window.to)
			.nullish(),
	})
	.loose()
	.refine((value) => new Date(value.end) > new Date(value.start), {
		path: ['end'],
		message: 'error.ws.end_before_start',
	});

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
		amount: z.number().int().positive({ error: 'error.ws.positive_number' }),
		vatRate,
	})
	.loose();

export const taskSchema = z.object({ title: required }).loose();
export const templateSchema = z.object({ name: required, subject: required }).loose();
export const folderSchema = z.object({ name: required }).loose();
export const roleSchema = z.object({ name: required }).loose();

export const mailSchema = z
	.object({ to: z.array(z.email({ error: 'error.ws.invalid_email' })), subject: z.string() })
	.loose()
	.superRefine((value, context) => {
		const draft = (value as { folder?: string }).folder === 'drafts';
		if (!draft && value.to.length === 0)
			context.addIssue({ code: 'custom', path: ['to'], message: 'error.ws.recipient_required' });
		if (!draft && !value.subject.trim())
			context.addIssue({ code: 'custom', path: ['subject'], message: 'error.ws.required' });
	});

export const campaignSchema = z.object({ name: required }).loose();

export const prescriptionSchema = z
	.object({
		doctor: required,
		diagnosis: required,
		sessionsPrescribed: z
			.number()
			.int()
			.min(1, { error: 'error.ws.positive_number' })
			.max(36, { error: 'error.ws.too_many_sessions' }),
		issuedOn: calendarDate,
		validUntil: calendarDate,
	})
	.loose();

export const noteSchema = z.object({ date: calendarDate }).loose();

export const invitationSchema = z.object({ email: z.email({ error: 'error.ws.invalid_email' }) }).loose();

export const commentSchema = z.object({ body: required }).loose();

const bucketName = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

/**
 * The tenant's own S3 bucket. CLinks storage needs no fields; every other provider needs a bucket, an HTTPS
 * endpoint, a region and an access key. An empty secret keeps the stored one (`requireSecret` is false then).
 */
export function storageSettingsSchema(options: {
	requireSecret: boolean;
	requireAcknowledgement: boolean;
	/** Development only: lets a local http:// endpoint (RustFS) through. */
	allowHttp?: boolean;
}) {
	return z
		.object({
			provider: z.enum(storageProviders),
			endpoint: z.string().trim(),
			region: z.string().trim(),
			bucket: z.string().trim(),
			accessKeyId: z.string().trim(),
			secretAccessKey: z.string(),
			pathStyle: z.boolean(),
			acknowledgeLocation: z.boolean(),
		})
		.superRefine((value, context) => {
			if (value.provider === 'clinks') return;
			const issue = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message });
			if (value.provider === 'cloudflare' && !parseR2Endpoint(value.endpoint))
				issue('endpoint', 'error.ws.storage_cloudflare_account');
			else if (
				!(options.allowHttp ? /^https?:\/\/[^\s/]+(\/\S*)?$/ : /^https:\/\/[^\s/]+(\/\S*)?$/).test(value.endpoint)
			)
				issue('endpoint', 'error.ws.storage_endpoint');
			if (!value.region) issue('region', 'error.ws.required');
			if (!bucketName.test(value.bucket)) issue('bucket', 'error.ws.storage_bucket');
			if (!value.accessKeyId) issue('accessKeyId', 'error.ws.required');
			if (options.requireSecret && !value.secretAccessKey) issue('secretAccessKey', 'error.ws.required');
			if (options.requireAcknowledgement && !value.acknowledgeLocation)
				issue('acknowledgeLocation', 'error.ws.storage_location_consent');
		});
}
