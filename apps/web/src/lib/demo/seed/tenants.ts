import { type FacetId, type RoleId } from '@clinks/domain/ids';
import { defaultInvoiceSettings } from '@clinks/domain/invoicing';
import type { Industry, Permission } from '@clinks/domain/modules';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import { templatesFor } from '@clinks/domain/products';
import type { Tenant, User } from '@clinks/domain/tenancy';
import { add, demoPassword, id, pick, type SeedContext } from './context.ts';
import { createPersonParty } from './parties.ts';

const avatarColors = ['#0f766e', '#7c3aed', '#c2410c', '#1d4ed8', '#be123c', '#4d7c0f', '#a16207', '#0e7490'];

export function user(
	context: SeedContext,
	input: { first: string; last: string; email: string; superAdmin?: boolean },
): User {
	return add(context, 'users', {
		email: input.email,
		firstName: input.first,
		lastName: input.last,
		avatarColor: pick(context, avatarColors),
		avatarDataUrl: null,
		password: demoPassword,
		emailVerified: true,
		twoFactorEnabled: false,
		locale: 'de-CH',
		globalRole: input.superAdmin ? 'super_administrator' : null,
		notificationPreferences: { inApp: true, email: true, push: false, digest: 'daily' },
		mailSignature: '',
	});
}

interface TenantSeed {
	name: string;
	industry: Industry;
	brandColor: string;
	city: [string, string];
	staff: { user: User; role: 'administrator' | 'user' | 'reception' | 'accounting'; title: string }[];
}

export function tenant(context: SeedContext, seed: TenantSeed): { tenant: Tenant; roles: { [kind: string]: RoleId } } {
	const created = add(context, 'tenants', {
		name: seed.name,
		industry: seed.industry,
		brandColor: seed.brandColor,
		logoDataUrl: null,
		address: { street: 'Zentralplatz', houseNumber: '1', zip: seed.city[0], city: seed.city[1] },
		vatNumber: 'CHE-123.456.789 MWST',
		iban: 'CH93 0076 2011 6238 5295 7',
		// The physio practice has a QR-IBAN (QR reference), the Spitex pays to its IBAN (creditor reference).
		qrIban: seed.industry === 'physio' ? 'CH44 3199 9123 0008 8901 2' : '',
		invoiceSettings: defaultInvoiceSettings,
		locale: 'de-CH',
		timeZone: 'Europe/Zurich',
		plan: 'business',
		billingCycle: 'monthly',
		trialEndsAt: new Date(context.now.getTime() + 9 * 86_400_000).toISOString(),
		cancelledAt: null,
		enabledModules:
			seed.industry === 'physio' ? ['mail', 'finance', 'planner', 'physio'] : ['mail', 'finance', 'planner', 'spitex'],
		paymentMethod: { brand: 'Visa', last4: '4417', expires: '08/28' },
		featureFlags: ['command_palette'],
		onboardingCompleted: true,
	});
	const tenantId = created.id;
	const role = (name: string, kind: 'administrator' | 'user' | 'custom', permissions: readonly Permission[]) =>
		add(context, 'roles', { tenantId, name, kind, permissions: [...permissions], template: null }).id;
	const roles = {
		administrator: role('Administrator', 'administrator', administratorPermissions),
		user: role('Benutzer', 'user', [
			...userPermissions,
			'contacts.write',
			'calendar.write',
			'documents.write',
			'planner.write',
			'physio.write',
			'spitex.write',
			'mail.write',
		]),
		reception: role('Empfang', 'custom', [
			'contacts.read',
			'contacts.write',
			'calendar.read',
			'calendar.write',
			'mail.read',
			'mail.write',
			'mail.business',
			'documents.read',
			'planner.read',
			'physio.read',
			'spitex.read',
		]),
		accounting: role('Buchhaltung', 'custom', [
			'contacts.read',
			'finance.read',
			'finance.write',
			'documents.read',
			'documents.write',
			'audit.read',
		]),
	};
	for (const member of seed.staff) {
		add(context, 'memberships', {
			tenantId,
			userId: member.user.id,
			roleId: roles[member.role],
			status: 'active',
			jobTitle: member.title,
		});
		const empParty = createPersonParty(context, tenantId, ['employee'], {
			firstName: member.user.firstName,
			lastName: member.user.lastName,
			email: member.user.email,
			withAddress: false,
		});
		add(context, 'employeeFacets', {
			id: id<FacetId>(context),
			tenantId,
			partyId: empParty.id,
			userId: member.user.id,
			employeeNumber: '',
			jobTitle: member.title,
			department: '',
			weeklyTargetMinutes: 2520,
			active: true,
		});
	}
	return { tenant: created, roles };
}

export function staffSeed(
	context: SeedContext,
	people: [string, string, string, TenantSeed['staff'][number]['role'], string][],
) {
	return people.map(([first, last, email, role, title]) => ({
		user: user(context, { first, last, email }),
		role,
		title,
	}));
}

/** The role templates of a seeded workspace's products, by template key. */
export function templateRoles(context: SeedContext, tenant: Tenant): Record<string, RoleId> {
	return Object.fromEntries(
		templatesFor(tenant.enabledModules).map((template) => [
			template.key,
			add(context, 'roles', {
				tenantId: tenant.id,
				name: template.name['de-CH'],
				kind: 'custom',
				permissions: [...template.permissions],
				template: template.key,
			}).id,
		]),
	);
}
