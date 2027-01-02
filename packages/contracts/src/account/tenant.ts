import { industries, moduleKeys } from '@clinks/domain/modules';
import { z } from 'zod';
import { image, uuid } from './fields.ts';

export const createTenantRequest = z.object({
	name: z.string().trim().min(1).max(200),
	industry: z.enum(industries),
	modules: z.array(z.enum(moduleKeys)).max(moduleKeys.length),
});
const address = z.object({
	street: z.string().max(256),
	houseNumber: z.string().max(16).default(''),
	zip: z.string().max(24),
	city: z.string().max(128),
});
export const invoiceSettings = z.strictObject({
	paymentTermDays: z.number().int().min(0).max(120),
	footer: z.string().max(500),
	delivery: z.enum(['auto', 'attachment', 'link']),
	reminders: z
		.array(
			z.strictObject({
				days: z.number().int().min(1).max(90),
				fee: z.number().int().min(0).max(10_000),
				text: z.string().max(1000),
			}),
		)
		.max(3),
	defaultInterest: z.boolean(),
	/** Hundredths of a percent (500 = 5 %); up to 20 %. */
	interestRate: z.number().int().min(0).max(2000).optional(),
	replyTo: z.union([z.literal(''), z.email().max(254)]).optional(),
});
export const companyUpdate = z
	.strictObject({
		name: z.string().trim().min(1).max(200),
		logoDataUrl: image,
		address,
		vatNumber: z.string().max(50),
		iban: z.string().max(36),
		qrIban: z.string().max(36),
		invoiceSettings,
		brandColor: z.string().regex(/^#[a-f0-9]{6}$/iu),
		locale: z.enum(['de-CH', 'en-US']),
		timeZone: z.enum(['Europe/Zurich', 'Europe/Berlin', 'Europe/Vienna']),
		/** Everyone in the tenant needs two-factor sign-in; the API refuses to turn it on for a caller without it. */
		requireTwoFactor: z.boolean(),
	})
	.partial();
export const tenantDto = z.object({
	id: uuid,
	name: z.string(),
	industry: z.enum(industries),
	brandColor: z.string(),
	locale: z.string(),
	timeZone: z.string(),
	plan: z.string(),
	billingCycle: z.enum(['monthly', 'yearly']),
	billingExempt: z.boolean(),
	billingNote: z.string(),
	logoDataUrl: image,
	address,
	vatNumber: z.string(),
	iban: z.string(),
	qrIban: z.string(),
	invoiceSettings,
	trialEndsAt: z.iso.datetime().nullable(),
	enabledModules: z.array(z.enum(moduleKeys)),
	featureFlags: z.array(z.string()),
	onboardingCompleted: z.boolean(),
	requireTwoFactor: z.boolean(),
});

export const platformTenantOverview = z.object({
	tenant: tenantDto,
	members: z.number().int().nonnegative(),
	contacts: z.number().int().nonnegative(),
	invoices: z.number().int().nonnegative(),
});

export const platformTenantEntitlementsUpdate = z
	.strictObject({
		billingExempt: z.boolean(),
		billingNote: z.string().trim().max(500),
		plan: z.enum(['starter', 'team', 'business']),
		enabledModules: z.array(z.enum(moduleKeys)).max(moduleKeys.length),
		trialEndsAt: z.iso.datetime().nullable(),
		featureFlags: z.array(z.string().trim().min(1).max(64)).max(32),
	})
	.partial();

export const platformInitialAdmin = z.strictObject({
	email: z.email().trim().toLowerCase().max(254),
	firstName: z.string().trim().max(100).default(''),
});

export const platformCreateTenantRequest = z.strictObject({
	name: z.string().trim().min(1).max(200),
	industry: z.enum(industries),
	plan: z.enum(['starter', 'team', 'business']).default('business'),
	enabledModules: z.array(z.enum(moduleKeys)).max(moduleKeys.length),
	billingExempt: z.boolean().default(false),
	billingNote: z.string().trim().max(500).default(''),
	trialEndsAt: z.iso.datetime().nullable().default(null),
	featureFlags: z.array(z.string().trim().min(1).max(64)).max(32).default([]),
	brandColor: z
		.string()
		.regex(/^#[a-f0-9]{6}$/iu)
		.default('#0f766e'),
	locale: z.enum(['de-CH', 'en-US']).default('de-CH'),
	timeZone: z.enum(['Europe/Zurich', 'Europe/Berlin', 'Europe/Vienna']).default('Europe/Zurich'),
	address: address.optional(),
	vatNumber: z.string().trim().max(50).default(''),
	administrators: z.array(platformInitialAdmin).max(10).default([]),
	sendInvitations: z.boolean().default(true),
	welcomeMessage: z.string().trim().max(500).default(''),
});

export const platformProvisionedInvitation = z.object({
	id: uuid,
	email: z.string(),
	firstName: z.string(),
	roleName: z.string(),
	expiresAt: z.iso.datetime(),
	link: z.string(),
	sent: z.boolean(),
});

export const platformCreatedTenant = z.object({
	tenant: tenantDto,
	invitations: z.array(platformProvisionedInvitation),
});

export type TenantDto = z.infer<typeof tenantDto>;
export type CreateTenantRequest = z.input<typeof createTenantRequest>;
export type PlatformTenantOverview = z.infer<typeof platformTenantOverview>;
export type PlatformTenantEntitlementsUpdate = z.input<typeof platformTenantEntitlementsUpdate>;
export type PlatformInitialAdmin = z.input<typeof platformInitialAdmin>;
export type PlatformCreateTenantRequest = z.input<typeof platformCreateTenantRequest>;
export type PlatformProvisionedInvitation = z.infer<typeof platformProvisionedInvitation>;
export type PlatformCreatedTenant = z.infer<typeof platformCreatedTenant>;
