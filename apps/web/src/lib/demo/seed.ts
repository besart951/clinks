import { starterTableNames, type StarterRows } from '../data/starter-data.ts';
import { searchableText } from '@clinks/domain/search-text';
import { labelColors, labelSuggestionsFor } from '@clinks/domain/contact-labels';
import { streetLine } from '@clinks/domain/address';
import {
	addDays,
	addMonths,
	atTime,
	isoWeekday,
	startOfMonth,
	startOfWeek,
	toCalendarDate,
} from '@clinks/domain/dates';
import { klvCategoryOf, type CareOrderItem, type KlvCategory } from '@clinks/domain/care-services';
import {
	newId,
	type ContactPointId,
	type FacetId,
	type FolderId,
	type LabelGroupId,
	type LabelId,
	type PartyAddressId,
	type PartyId,
	type PartyLinkId,
	type PartyRoleId,
	type RoleId,
	type TenantId,
} from '@clinks/domain/ids';
import { canPlanVisit } from '@clinks/domain/client-status';
import { invoiceTotals } from '@clinks/domain/money';
import type { Party } from '@clinks/domain/party';
import type { PartyRole } from '@clinks/domain/party-roles';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import { templatesFor } from '@clinks/domain/products';
import { defaultInvoiceSettings } from '@clinks/domain/invoicing';
import type { AuditEntry } from '@clinks/domain/activity';
import type { Appointment, PhysioService, SpitexService } from '@clinks/domain/appointments';
import type { Invoice, InvoiceLine } from '@clinks/domain/invoices';
import type { Industry, Permission } from '@clinks/domain/modules';
import type { RecordMeta } from '@clinks/domain/records';
import type { Task, TaskPriority, TaskStatus } from '@clinks/domain/tasks';
import type { Tenant, User } from '@clinks/domain/tenancy';
import type { Address } from '@clinks/domain/address';
import { emptySnapshot, type Snapshot, type TableName, type Tables } from '../data/database.ts';

/** Same demo data on every reset, shifted so that "today" is always the current day. */
export function mulberry32(seed: number) {
	let state = seed;
	return function next() {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
	};
}

export const demoPassword = 'demo1234';

const firstNames = [
	'Anna',
	'Hans',
	'Elisabeth',
	'Peter',
	'Margrit',
	'Walter',
	'Rosa',
	'Kurt',
	'Heidi',
	'Bruno',
	'Verena',
	'Giuseppe',
	'Ursula',
	'Fritz',
	'Lea',
	'Noah',
	'Mia',
	'Luca',
	'Sophie',
	'Leon',
	'Elena',
	'David',
	'Laura',
	'Simon',
	'Nina',
];
const lastNames = [
	'Meier',
	'Brunner',
	'Zaugg',
	'Kunz',
	'Häfliger',
	'Imhof',
	'Bühler',
	'Lüthi',
	'Marti',
	'Steiner',
	'Jost',
	'Rossi',
	'Schär',
	'Fischer',
	'Huber',
	'Baumann',
	'Frei',
	'Gerber',
	'Widmer',
	'Graf',
	'Wyss',
	'Hofer',
	'Egli',
	'Suter',
	'Kaufmann',
];
const streets = [
	'Bahnhofstrasse',
	'Hauptstrasse',
	'Kirchenfeldstrasse',
	'Beundenweg',
	'Zentralstrasse',
	'Seevorstadt',
	'Mettlenweg',
	'Dufourstrasse',
	'Bözingenstrasse',
	'Schlossstrasse',
	'Dorfstrasse',
	'Bielstrasse',
	'Schulweg',
	'Bernstrasse',
	'Schützenweg',
];
const places: [string, string][] = [
	['2502', 'Biel/Bienne'],
	['3250', 'Lyss'],
	['2560', 'Nidau'],
	['3270', 'Aarberg'],
	['3252', 'Worben'],
	['2555', 'Brügg'],
	['3255', 'Rapperswil BE'],
	['3267', 'Seedorf BE'],
];
const insurers = ['Helsana', 'Visana', 'Concordia', 'Sanitas', 'CSS', 'SWICA'];

interface SeedContext {
	random: () => number;
	now: Date;
	today: string;
	snapshot: Snapshot;
	/** Free-form label names (e.g. «Newsletter», «Demo») to ensure under «Etiketten». */
	extraLabels: Map<PartyId, string[]>;
	/** Insurer company name by partyId, linked to organization parties at the end (`seedInsurers`). */
	insurers: Map<PartyId, string>;
	/** Primary address by partyId for location formatting in seed helpers. */
	addresses: Map<PartyId, Address>;
	/** Primary email by partyId for mail seeding. */
	emails: Map<PartyId, string>;
}

function pick<T>(context: SeedContext, values: readonly T[]): T {
	return values[Math.floor(context.random() * values.length)];
}

function between(context: SeedContext, min: number, max: number): number {
	return min + Math.floor(context.random() * (max - min + 1));
}

function id<T extends string>(context: SeedContext): T {
	return newId<T>(
		context.now.getTime() - 86_400_000 * 30 + Math.floor(context.random() * 86_400_000 * 30),
		context.random,
	);
}

function add<Name extends TableName>(
	context: SeedContext,
	table: Name,
	row: Omit<Tables[Name], keyof RecordMeta> & { id?: Tables[Name]['id'] },
): Tables[Name] {
	const created = new Date(context.now.getTime() - between(context, 1, 60) * 86_400_000).toISOString();
	const record = { id: id(context), ...row, revision: 1, createdAt: created, updatedAt: created } as Tables[Name];
	(context.snapshot[table] as Tables[Name][]).push(record);
	return record;
}

/** The insurer becomes a `party_links` row pointing to an organization party of that name. */
function seedInsurers(context: SeedContext) {
	const { snapshot } = context;
	for (const [partyId, name] of context.insurers) {
		const party = snapshot.parties.find((row) => row.id === partyId);
		if (!party) continue;
		const existingOrg = snapshot.partyOrganizations.find(
			(org) => org.tenantId === party.tenantId && org.name.toLowerCase() === name.toLowerCase(),
		);
		const companyParty = existingOrg
			? snapshot.parties.find((row) => row.id === existingOrg.partyId)!
			: createOrganizationParty(context, party.tenantId, name, ['payer'], {
					email: `info@${name.toLowerCase().replace(/[^a-z]+/g, '')}.ch`,
				});
		const role =
			snapshot.partyRoles.find(
				(entry) => entry.partyId === partyId && (entry.role === 'patient' || entry.role === 'client'),
			)?.role ?? null;
		add(context, 'partyLinks', {
			id: id<PartyLinkId>(context),
			tenantId: party.tenantId,
			partyId: party.id,
			linkedPartyId: companyParty.id,
			kind: 'insurer',
			role,
			note: '',
		});
	}
}

/**
 * Spitex clients get their GP (three practices of the region) and the first ones an emergency contact, so staff see
 * whom to call on their visits.
 */
function seedCareLinks(context: SeedContext) {
	const { snapshot } = context;
	const clientIds = new Set(
		snapshot.partyRoles.filter((entry) => entry.role === 'client').map((entry) => entry.partyId),
	);
	const clients = snapshot.parties.filter((party) => clientIds.has(party.id));
	const tenantId = clients[0]?.tenantId;
	if (!tenantId) return;
	const doctorParty = (firstName: string, lastName: string, phone: string) =>
		createPersonParty(context, tenantId, ['referrer'], { firstName, lastName, phone, withAddress: false });
	const doctors = [
		doctorParty('Dr. med. Anna', 'Rüegg', '+41 32 384 11 20'),
		doctorParty('Dr. med. Peter', 'Hofstetter', '+41 32 391 44 50'),
		doctorParty('Dr. med. Lena', 'Brunner', '+41 32 355 60 70'),
	];
	const link = (partyId: PartyId, linkedPartyId: PartyId, kind: 'gp' | 'emergency', note = '') =>
		add(context, 'partyLinks', {
			id: id<PartyLinkId>(context),
			tenantId,
			partyId,
			linkedPartyId,
			kind,
			role: 'client',
			note,
		});
	for (const [index, client] of clients.entries()) {
		link(client.id, doctors[index % doctors.length].id, 'gp');
		if (index < 8) {
			const person = snapshot.partyPeople.find((row) => row.partyId === client.id);
			const relative = createPersonParty(context, tenantId, [], {
				firstName: pick(context, firstNames),
				lastName: person?.lastName ?? client.displayName,
				phone: `+41 79 ${between(context, 100, 999)} ${between(context, 10, 99)} ${between(context, 10, 99)}`,
				withAddress: false,
			});
			link(client.id, relative.id, 'emergency', index % 2 ? 'Sohn' : 'Tochter');
		}
	}
}

/** Most clients are active in care; four of them show the other statuses, and what follows from them. */
function seedClientStatuses(context: SeedContext) {
	const clients = context.snapshot.partyRoles.filter((entry) => entry.role === 'client');
	const others = ['inquiry', 'paused', 'hospital', 'ended'] as const;
	for (const [index, status] of others.entries()) {
		const entry = clients[clients.length - others.length + index];
		if (!entry) continue;
		entry.status = status;
		const facet = context.snapshot.clientFacets.find((f) => f.partyId === entry.partyId);
		if (facet) facet.status = status;
		// Nobody visits a client who is paused, in hospital or no longer in care: the plan from today on is theirs no more.
		if (!canPlanVisit(status))
			context.snapshot.appointments = context.snapshot.appointments.filter(
				(visit) =>
					visit.partyId !== entry.partyId || visit.kind !== 'spitex' || visit.start.slice(0, 10) < context.today,
			);
	}
}

function ensureTagLabel(context: SeedContext, tenantId: TenantId, name: string): LabelId {
	const { snapshot } = context;
	let group = snapshot.labelGroups.find(
		(row) => row.tenantId === tenantId && row.role === null && row.name === 'Etiketten',
	);
	if (!group) {
		group = add(context, 'labelGroups', {
			id: id<LabelGroupId>(context),
			tenantId,
			name: 'Etiketten',
			multiple: true,
			role: null,
			position: snapshot.labelGroups.filter((row) => row.tenantId === tenantId).length,
			archived: false,
		});
	}
	const options = snapshot.labels.filter((row) => row.groupId === group.id);
	const found = options.find((row) => row.name.toLowerCase() === name.trim().toLowerCase());
	if (found) return found.id;
	return add(context, 'labels', {
		id: id<LabelId>(context),
		tenantId,
		groupId: group.id,
		name: name.trim(),
		color: labelColors[(options.length + 1) % labelColors.length],
		role: null,
		position: options.length,
		archived: false,
	}).id;
}

/** Each demo workspace gets its industry's label groups; clients and patients get a few labels to filter by. */
function seedLabels(context: SeedContext) {
	const { snapshot } = context;
	for (const tenant of snapshot.tenants) {
		const groups = labelSuggestionsFor(tenant.industry, tenant.enabledModules).map((suggestion, position) => {
			const group = add(context, 'labelGroups', {
				id: id<LabelGroupId>(context),
				tenantId: tenant.id,
				name: suggestion.name,
				multiple: suggestion.multiple,
				role: suggestion.role,
				position,
				archived: false,
			});
			const options = suggestion.options.map((option, index) =>
				add(context, 'labels', {
					id: id<LabelId>(context),
					tenantId: tenant.id,
					groupId: group.id,
					name: option.name,
					color: option.color,
					role: suggestion.role,
					position: index,
					archived: false,
				}),
			);
			return { name: suggestion.name, options };
		});
		const options = (name: string) => groups.find((group) => group.name === name)?.options ?? [];
		const rolesOf = (partyId: string) =>
			snapshot.partyRoles.filter((entry) => entry.partyId === partyId).map((entry) => entry.role);
		for (const party of snapshot.parties.filter((row) => row.tenantId === tenant.id)) {
			const roles = rolesOf(party.id);
			const chosen: LabelId[] = [];
			if (roles.includes('client')) {
				const region = options('Region');
				if (region.length) chosen.push(pick(context, region).id);
				const klv = options('KLV-Leistungsgruppen');
				if (klv.length) chosen.push(klv[2].id, ...(context.random() < 0.4 ? [klv[1].id] : []));
			}
			if (roles.includes('patient')) {
				const referral = options('Zuweisung durch');
				if (referral.length && context.random() < 0.7) chosen.push(pick(context, referral).id);
			}
			for (const extra of context.extraLabels.get(party.id) ?? []) {
				chosen.push(ensureTagLabel(context, tenant.id, extra));
			}
			party.labels = [...new Set([...party.labels, ...chosen])];
		}
	}
}

const avatarColors = ['#0f766e', '#7c3aed', '#c2410c', '#1d4ed8', '#be123c', '#4d7c0f', '#a16207', '#0e7490'];

function user(context: SeedContext, input: { first: string; last: string; email: string; superAdmin?: boolean }): User {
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

function tenant(context: SeedContext, seed: TenantSeed): { tenant: Tenant; roles: { [kind: string]: RoleId } } {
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

function createPersonParty(
	context: SeedContext,
	tenantId: TenantId,
	roles: readonly PartyRole[],
	options: {
		firstName?: string;
		lastName?: string;
		email?: string;
		phone?: string;
		birthday?: string | null;
		/** An address made from the name, unless `email` gives one. */
		withEmail?: boolean;
		withAddress?: boolean;
		withInsurer?: boolean;
		notes?: string;
	} = {},
): Party {
	const partyId = id<PartyId>(context);
	const firstName = options.firstName ?? pick(context, firstNames);
	const lastName = options.lastName ?? pick(context, lastNames);
	const email =
		options.email ??
		(options.withEmail
			? `${firstName}.${lastName}`
					.toLowerCase()
					.replace(/[äöü]/g, (letter) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[letter] ?? letter) + '@example.ch'
			: '');
	const phone =
		options.phone ?? `+41 32 ${between(context, 300, 399)} ${between(context, 10, 99)} ${between(context, 10, 99)}`;
	const [zip, city] = pick(context, places);
	const year = between(context, 1932, 1998);
	const birthday =
		options.birthday !== undefined
			? options.birthday
			: `${year}-${String(between(context, 1, 12)).padStart(2, '0')}-${String(between(context, 1, 28)).padStart(2, '0')}`;
	const address: Address = {
		street: pick(context, streets),
		houseNumber: String(between(context, 1, 80)),
		zip,
		city,
	};
	const party = add(context, 'parties', {
		id: partyId,
		tenantId,
		kind: 'person',
		displayName: `${firstName} ${lastName}`.trim(),
		language: 'de',
		labels: [],
		notes: options.notes ?? '',
		newsletter: 'none',
		newsletterEmail: null,
		newsletterConsentAt: null,
		reminders: true,
		archived: false,
	});
	add(context, 'partyPeople', {
		id: partyId,
		tenantId,
		partyId,
		firstName,
		lastName,
		salutation: '',
		title: '',
		birthday,
		gender: '',
	});
	if (email) {
		add(context, 'partyContactPoints', {
			id: id<ContactPointId>(context),
			tenantId,
			partyId,
			channel: 'email',
			context: roles.includes('employee') ? 'business' : 'private',
			employmentId: null,
			value: email,
			label: '',
			isPrimary: true,
		});
		context.emails.set(partyId, email);
	}
	if (phone) {
		add(context, 'partyContactPoints', {
			id: id<ContactPointId>(context),
			tenantId,
			partyId,
			channel: 'phone',
			context: 'private',
			employmentId: null,
			value: phone,
			label: '',
			isPrimary: true,
		});
	}
	if (options.withAddress !== false) {
		add(context, 'partyAddresses', {
			id: id<PartyAddressId>(context),
			tenantId,
			partyId,
			context: roles.includes('client') ? 'care' : 'private',
			employmentId: null,
			...address,
			country: 'CH',
			extra: '',
			isPrimary: true,
		});
		context.addresses.set(partyId, address);
	}
	for (const role of roles) {
		add(context, 'partyRoles', {
			id: id<PartyRoleId>(context),
			tenantId,
			partyId,
			role,
			status: role === 'client' ? 'active' : null,
		});
		if (role === 'client') {
			add(context, 'clientFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				status: 'active',
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: 'tiers_payant',
				careLevel: '',
				klvNote: '',
				region: city,
			});
		} else if (role === 'patient') {
			add(context, 'patientFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: 'tiers_garant',
				referralNote: '',
			});
		}
	}
	if (options.withInsurer) {
		context.insurers.set(partyId, pick(context, insurers));
	}
	return party;
}

function createOrganizationParty(
	context: SeedContext,
	tenantId: TenantId,
	name: string,
	roles: readonly PartyRole[],
	options: { email?: string; phone?: string } = {},
): Party {
	const partyId = id<PartyId>(context);
	const [zip, city] = pick(context, places);
	const email = options.email ?? `info@${name.toLowerCase().replace(/[^a-z]+/g, '')}.ch`;
	const phone = options.phone ?? `+41 32 ${between(context, 300, 399)} ${between(context, 10, 99)} 00`;
	const address: Address = {
		street: pick(context, streets),
		houseNumber: String(between(context, 1, 80)),
		zip,
		city,
	};
	const party = add(context, 'parties', {
		id: partyId,
		tenantId,
		kind: 'organization',
		displayName: name,
		language: 'de',
		labels: [],
		notes: '',
		newsletter: 'none',
		newsletterEmail: null,
		newsletterConsentAt: null,
		reminders: true,
		archived: false,
	});
	add(context, 'partyOrganizations', {
		id: partyId,
		tenantId,
		partyId,
		name,
		legalForm: '',
		uidNumber: '',
		vatNumber: '',
		industry: '',
	});
	if (email) {
		add(context, 'partyContactPoints', {
			id: id<ContactPointId>(context),
			tenantId,
			partyId,
			channel: 'email',
			context: 'business',
			employmentId: null,
			value: email,
			label: '',
			isPrimary: true,
		});
		context.emails.set(partyId, email);
	}
	if (phone) {
		add(context, 'partyContactPoints', {
			id: id<ContactPointId>(context),
			tenantId,
			partyId,
			channel: 'phone',
			context: 'business',
			employmentId: null,
			value: phone,
			label: '',
			isPrimary: true,
		});
	}
	add(context, 'partyAddresses', {
		id: id<PartyAddressId>(context),
		tenantId,
		partyId,
		context: 'business',
		employmentId: null,
		...address,
		country: 'CH',
		extra: '',
		isPrimary: true,
	});
	context.addresses.set(partyId, address);
	for (const role of roles) {
		add(context, 'partyRoles', {
			id: id<PartyRoleId>(context),
			tenantId,
			partyId,
			role,
			status: null,
		});
		if (role === 'payer') {
			add(context, 'financeFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				debtorNumber: '',
				creditorNumber: '',
				iban: '',
				paymentTermDays: 30,
				vatNumber: '',
				billingMode: null,
			});
		}
	}
	return party;
}

function appointment(context: SeedContext, input: Omit<Appointment, keyof RecordMeta>) {
	return add(context, 'appointments', input);
}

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

const physioServicesByWeight: PhysioService[] = ['general', 'general', 'general', 'complex', 'home', 'initial'];
const spitexServicesByWeight: SpitexService[] = [
	'basic_care',
	'basic_care',
	'treatment_care',
	'treatment_care',
	'housekeeping',
	'assessment',
	'support',
];
const spitexDurations: { [service in SpitexService]: number } = {
	assessment: 60,
	treatment_care: 30,
	basic_care: 45,
	housekeeping: 90,
	support: 60,
};

/** What a demo visit or treatment is about, as the activity suggestions of the appointment sheet name it. */
const demoActivities: Record<SpitexService | PhysioService, readonly string[]> = {
	treatment_care: ['Medikamente richten', 'Verbandswechsel', 'Blutdruck messen'],
	basic_care: ['Morgenpflege', 'Kompressionsstrümpfe anziehen', 'Mobilisation'],
	assessment: ['Bedarfsabklärung', 'Erstgespräch'],
	housekeeping: ['Wocheneinkauf', 'Wohnungsreinigung', 'Wäsche'],
	support: ['Arztbegleitung', 'Spaziergang'],
	general: ['Behandlung', 'Verlaufskontrolle'],
	complex: ['Behandlung', 'Verlaufskontrolle'],
	home: ['Behandlung', 'Verlaufskontrolle'],
	initial: ['Befundaufnahme'],
};

// Chosen by position, not at random, so the rest of the demo data stays the same.
function demoActivity(service: SpitexService | PhysioService, index: number): string {
	const activities = demoActivities[service];
	return activities[index % activities.length]!;
}

function seedCalendar(context: SeedContext, tenantId: TenantId, industry: Industry, staff: User[], clients: Party[]) {
	const workers = staff.slice(1);
	for (let offset = -14; offset <= 21; offset++) {
		const date = addDays(context.today, offset);
		const weekday = new Date(`${date}T12:00:00`).getDay();
		if (weekday === 0 || weekday === 6) continue;
		for (const worker of workers) {
			let minutes = 7 * 60 + 30 + between(context, 0, 3) * 15;
			const count = between(context, 3, 6);
			for (let index = 0; index < count; index++) {
				const client = pick(context, clients);
				const addr = context.addresses.get(client.id);
				const service =
					industry === 'physio' ? pick(context, physioServicesByWeight) : pick(context, spitexServicesByWeight);
				const duration =
					industry === 'physio' ? (service === 'initial' ? 45 : 30) : spitexDurations[service as SpitexService];
				const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
				const start = atTime(date, time);
				const end = new Date(new Date(start).getTime() + duration * 60_000).toISOString();
				const past = offset < 0 || (offset === 0 && minutes < context.now.getHours() * 60);
				const open = industry === 'spitex' && offset >= 0 && context.random() < 0.08;
				appointment(context, {
					tenantId,
					title: demoActivity(service, index),
					kind: industry === 'physio' ? 'physio' : 'spitex',
					status: past
						? context.random() < 0.05
							? 'cancelled'
							: 'done'
						: context.random() < 0.5
							? 'confirmed'
							: 'planned',
					partyId: client.id,
					assigneeId: open ? null : worker.id,
					start,
					end,
					location: industry === 'spitex' && addr ? `${streetLine(addr)}, ${addr.city}` : 'Behandlungsraum 1',
					notes: '',
					seriesId: null,
					service,
					arrivalWindow:
						industry === 'spitex'
							? {
									from: time,
									to: `${String(Math.floor((minutes + 30) / 60)).padStart(2, '0')}:${String((minutes + 30) % 60).padStart(2, '0')}`,
								}
							: null,
					billedInvoiceId: null,
				});
				minutes += duration + between(context, 1, 4) * 15;
				if (minutes > 17 * 60) break;
			}
		}
		if (offset % 7 === 1) {
			appointment(context, {
				tenantId,
				title: 'Teamsitzung',
				kind: 'meeting',
				status: 'confirmed',
				partyId: null,
				assigneeId: staff[0].id,
				start: atTime(date, '12:15'),
				end: atTime(date, '13:00'),
				location: 'Sitzungszimmer',
				notes: 'Fallbesprechung und Wochenplanung',
				seriesId: null,
				service: null,
				arrivalWindow: null,
				billedInvoiceId: null,
			});
		}
	}
}

const taskTitles: [string, TaskStatus, TaskPriority, string[]][] = [
	['Jahresabschluss vorbereiten', 'todo', 'high', ['Finanzen']],
	['Neue Mitarbeiterin einarbeiten', 'in_progress', 'medium', ['Team']],
	['Hygienekonzept überarbeiten', 'backlog', 'medium', ['Qualität']],
	['Offene Verordnungen prüfen', 'todo', 'urgent', ['Administration']],
	['Website-Texte aktualisieren', 'backlog', 'low', ['Marketing']],
	['Ferienplanung Dezember', 'review', 'high', ['Team']],
	['Material bestellen', 'done', 'medium', ['Einkauf']],
	['Newsletter Winterprogramm', 'in_progress', 'medium', ['Marketing']],
	['Datenschutzerklärung prüfen lassen', 'todo', 'high', ['Administration']],
	['Kassensturz November', 'done', 'low', ['Finanzen']],
	['Fortbildung anmelden', 'backlog', 'low', ['Team']],
	['Rückrufe Krankenkassen', 'in_progress', 'urgent', ['Administration']],
	['Fahrzeug zum Service', 'todo', 'medium', ['Einkauf']],
	['Qualitätsbericht schreiben', 'review', 'medium', ['Qualität']],
];

function seedTasks(context: SeedContext, tenantId: TenantId, staff: User[], parties: Party[]): Task[] {
	return taskTitles.map(([title, status, priority, labels], index) =>
		add(context, 'tasks', {
			tenantId,
			title,
			description: 'Bitte bis zum Fälligkeitsdatum erledigen und im Team kurz rückmelden.',
			status,
			priority,
			assigneeIds: staff.length > 0 ? [pick(context, staff).id] : [],
			dueDate: addDays(context.today, between(context, -3, 20)),
			labels,
			order: index,
			partyId: index % 4 === 0 ? pick(context, parties).id : null,
			checklist: [
				{ text: 'Unterlagen zusammenstellen', done: status === 'done' || context.random() < 0.5 },
				{ text: 'Mit Leitung abstimmen', done: status === 'done' },
			],
		}),
	);
}

function seedMail(context: SeedContext, tenantId: TenantId, tenantName: string, me: User, parties: Party[]) {
	// Each topic as a patient writes it and as the practice answers it.
	const topics = [
		{
			subject: 'Terminanfrage',
			asks: 'Haben Sie nächste Woche am Nachmittag noch einen Termin frei?',
			answers: 'Am Dienstag um 14:00 Uhr ist noch ein Termin frei. Passt Ihnen das?',
		},
		{
			subject: 'Frage zur Rechnung',
			asks: 'Auf der letzten Rechnung verstehe ich eine Position nicht. Können Sie mir kurz erklären, wofür sie steht?',
			answers: 'Die Position betrifft die zweite Sitzung im Oktober. Bei weiteren Fragen melden Sie sich gern.',
		},
		{
			subject: 'Verschiebung nächste Woche',
			asks: 'Ich schaffe es nächste Woche leider nicht zum vereinbarten Termin. Lässt er sich verschieben?',
			answers: 'Wir haben Ihren Termin auf die Woche darauf verschoben.',
		},
		{
			subject: 'Kostengutsprache',
			asks: 'Meine Krankenkasse verlangt eine Kostengutsprache. Können Sie mir sagen, wie ich dazu komme?',
			answers: 'Die Kostengutsprache haben wir Ihrer Krankenkasse zugestellt.',
		},
		{
			subject: 'Danke für die Behandlung',
			asks: 'Vielen Dank für die Behandlung. Es geht mir schon deutlich besser.',
			answers: 'Vielen Dank für Ihre Rückmeldung. Wir freuen uns, dass es Ihnen besser geht.',
		},
		{
			subject: 'Neue Adresse',
			asks: 'Ich bin umgezogen. Bitte senden Sie Rechnungen künftig an meine neue Adresse.',
			answers: 'Wir haben Ihre neue Adresse erfasst.',
		},
		{
			subject: 'Rückruf erbeten',
			asks: 'Können Sie mich bitte heute oder morgen zurückrufen?',
			answers: 'Wir haben Sie leider nicht erreicht. Wann passt es Ihnen am besten?',
		},
		{
			subject: 'Unterlagen Versicherung',
			asks: 'Die Versicherung braucht noch einen Bericht von Ihnen. Können Sie ihn dorthin senden?',
			answers: 'Den Bericht haben wir direkt an Ihre Versicherung gesendet.',
		},
	];
	for (let index = 0; index < 16; index++) {
		const party = parties[index % parties.length];
		const partyEmail = context.emails.get(party.id) ?? '';
		const topic = topics[index % topics.length];
		const incoming = index < 12;
		const sentAt = new Date(
			context.now.getTime() - index * 5 * 3_600_000 - between(context, 0, 120) * 60_000,
		).toISOString();
		add(context, 'mails', {
			tenantId,
			folder: index < 12 ? 'inbox' : index < 14 ? 'sent' : 'archive',
			from: incoming ? partyEmail : me.email,
			fromName: incoming ? party.displayName : `${me.firstName} ${me.lastName}`,
			to: incoming ? [me.email] : [partyEmail],
			subject: topic.subject,
			body: `Guten Tag\n\n${incoming ? topic.asks : topic.answers}\n\nFreundliche Grüsse\n${incoming ? party.displayName : `${me.firstName} ${me.lastName}`}`,
			sentAt,
			read: index > 3,
			starred: index === 2,
			partyId: party.id,
			messageId: null,
			delivery: null,
		});
	}
	add(context, 'mails', {
		tenantId,
		folder: 'drafts',
		from: me.email,
		fromName: `${me.firstName} ${me.lastName}`,
		to: [],
		subject: 'Infoabend Januar',
		body: 'Liebe Kundinnen und Kunden\n\n',
		sentAt: context.now.toISOString(),
		read: true,
		starred: false,
		partyId: null,
		messageId: null,
		delivery: null,
	});
	add(context, 'templates', {
		tenantId,
		name: 'Terminbestätigung',
		subject: 'Ihr Termin bei {firma}',
		body: 'Guten Tag {vorname} {nachname}\n\nWir bestätigen Ihren Termin. Bitte melden Sie sich bei Verhinderung 24 Stunden vorher.\n\nFreundliche Grüsse\n{firma}',
	});
	add(context, 'templates', {
		tenantId,
		name: 'Zahlungserinnerung',
		subject: 'Erinnerung: offene Rechnung',
		body: 'Guten Tag {vorname} {nachname}\n\nIn unserer Buchhaltung ist eine Rechnung noch offen. Falls Sie bereits bezahlt haben, betrachten Sie diese Nachricht als gegenstandslos.\n\nFreundliche Grüsse\n{firma}',
	});
	const campaigns: [string, 'draft' | 'review' | 'scheduled' | 'sent'][] = [
		['Winterprogramm', 'sent'],
		['Infoabend Januar', 'review'],
		['Neue Öffnungszeiten', 'scheduled'],
		['Rückenkurs Frühling', 'draft'],
	];
	for (const [name, status] of campaigns) {
		const recipients = status === 'sent' ? between(context, 180, 420) : 0;
		add(context, 'campaigns', {
			tenantId,
			name,
			subject: `${name} bei ${tenantName}`,
			previewText: 'Alles Wichtige auf einen Blick',
			body: `Guten Tag {vorname}\n\n${name}: Hier finden Sie alle Informationen.\n\nFreundliche Grüsse\n${tenantName}`,
			// The option «Newsletter» comes with the labels at the end (`seedTagLabels`).
			audienceLabels: [],
			status,
			scheduledAt: status === 'scheduled' ? new Date(context.now.getTime() + 3 * 86_400_000).toISOString() : null,
			sentAt: status === 'sent' ? new Date(context.now.getTime() - 12 * 86_400_000).toISOString() : null,
			approvedBy: status === 'scheduled' || status === 'sent' ? me.id : null,
			submittedBy: status === 'draft' ? null : me.id,
			stats: {
				recipients,
				sent: recipients,
				bounced: Math.round(recipients * 0.02),
				unsubscribes: Math.round(recipients * 0.01),
			},
		});
	}
}

const physioLines: { [service in PhysioService]: InvoiceLine } = {
	general: { description: 'Tarifposition 7301 · Allgemeine Physiotherapie', quantity: 1, unitPrice: 5328, vatRate: 0 },
	complex: { description: 'Tarifposition 7311 · Aufwändige Physiotherapie', quantity: 1, unitPrice: 8436, vatRate: 0 },
	home: { description: 'Tarifposition 7350 · Domizilbehandlung', quantity: 1, unitPrice: 3774, vatRate: 0 },
	initial: { description: 'Tarifposition 7301 · Erstbefund', quantity: 1, unitPrice: 5328, vatRate: 0 },
};

function seedFinance(context: SeedContext, tenantId: TenantId, industry: Industry, payers: Party[]) {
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

function seedPhysio(context: SeedContext, tenantId: TenantId, staff: User[], patients: Party[]) {
	const doctors = ['Dr. med. Ruth Keller', 'Dr. med. Thomas Gerber', 'Dr. med. Aylin Demir'];
	const diagnoses = [
		'Lumbalgie',
		'Status nach Knie-TEP rechts',
		'Schulterimpingement links',
		'Zervikalsyndrom',
		'Sprunggelenksdistorsion',
	];
	for (const patient of patients.slice(0, 18)) {
		const issuedOn = addDays(context.today, -between(context, 5, 60));
		add(context, 'prescriptions', {
			tenantId,
			partyId: patient.id,
			doctor: pick(context, doctors),
			diagnosis: pick(context, diagnoses),
			tariff: pick(context, ['7301', '7301', '7311', '7350'] as const),
			sessionsPrescribed: 9,
			issuedOn,
			validUntil: addDays(issuedOn, 70),
		});
		for (let session = 0; session < between(context, 1, 4); session++) {
			add(context, 'notes', {
				tenantId,
				kind: 'physio',
				partyId: patient.id,
				appointmentId: null,
				date: addDays(context.today, -session * 7 - between(context, 1, 4)),
				authorId: pick(context, staff.slice(1)).id,
				subjective: `Schmerz NRS ${between(context, 2, 6)}/10, Alltag ${context.random() < 0.5 ? 'besser' : 'unverändert'}.`,
				objective: `Beweglichkeit verbessert, Kraft M${between(context, 3, 5)}.`,
				assessment: 'Verlauf erfreulich, Belastbarkeit steigt.',
				plan: 'Heimprogramm weiterführen, nächste Sitzung Kräftigung.',
			});
		}
	}
}

function seedSpitex(context: SeedContext, tenantId: TenantId, staff: User[], clients: Party[]) {
	for (const client of clients.slice(0, 14)) {
		add(context, 'notes', {
			tenantId,
			kind: 'spitex',
			partyId: client.id,
			appointmentId: null,
			date: addDays(context.today, -between(context, 0, 6)),
			authorId: pick(context, staff.slice(1)).id,
			subjective: 'Fühlt sich wohl, hat gut geschlafen.',
			objective: `Blutdruck ${between(context, 115, 150)}/${between(context, 70, 95)}, Gewicht stabil.`,
			assessment: 'Allgemeinzustand stabil.',
			plan: 'Einsätze wie geplant weiterführen.',
		});
	}
	for (let offset = -7; offset < 0; offset++) {
		for (const worker of staff.slice(1)) {
			add(context, 'timeEntries', {
				tenantId,
				userId: worker.id,
				appointmentId: null,
				date: addDays(context.today, offset),
				minutes: between(context, 300, 510),
				description: 'Einsätze und Wegzeit',
			});
		}
	}
}

/**
 * Working time of the last two weeks for everyone: a morning, a break and an afternoon per weekday. The signed-in
 * person's Thursday break is too short, and today runs since lunch; colleagues have handed in last week.
 */
const careActivities = {
	a: ['Bedarfsabklärung', 'Beratung Angehörige'],
	b: ['Medikamente richten', 'Blutdruck messen', 'Wundversorgung', 'Kompressionsstrümpfe'],
	c: ['Körperpflege', 'An- und Auskleiden', 'Mobilisation'],
} as const satisfies Record<KlvCategory, readonly string[]>;
const careDoctors = [
	'Dr. med. Anna Brunner',
	'Dr. med. Peter Kaufmann',
	'Dr. med. Sandra Hofer',
	'Dr. med. Urs Zbinden',
];

/**
 * Orders for most clients, sized on their visits of this month, and the services the staff recorded on the visits
 * done so far: a few over the order, so the month needs a reason. Last month is closed for the first clients.
 */
function seedCare(context: SeedContext, tenantId: TenantId, clients: Party[], planner: User['id']) {
	const month = startOfMonth(context.today);
	const visits = context.snapshot.appointments.filter(
		(row) => row.tenantId === tenantId && row.kind === 'spitex' && row.status !== 'cancelled' && row.partyId,
	);
	// The last client has no order yet, so the month shows what that looks like.
	clients.slice(0, -1).forEach((client, index) => {
		const own = visits.filter((visit) => visit.partyId === client.id);
		const planned = new Map<KlvCategory, number>();
		for (const visit of own.filter((visit) => visit.start.slice(0, 7) === month.slice(0, 7))) {
			const category = visit.service && klvCategoryOf(visit.service as SpitexService);
			if (category)
				planned.set(category, (planned.get(category) ?? 0) + spitexDurations[visit.service as SpitexService]);
		}
		// Every fourth client was given more than ordered.
		const factor = index % 4 === 1 ? 0.8 : 1.1;
		const items: CareOrderItem[] = [...planned].map(([category, minutes], position) => ({
			id: `item-${position}`,
			category,
			activity: careActivities[category][index % careActivities[category].length],
			minutesPerMonth: Math.max(30, Math.round((minutes * factor) / 15) * 15),
		}));
		add(context, 'careOrders', {
			tenantId,
			partyId: client.id,
			doctor: careDoctors[index % careDoctors.length],
			referrerPartyId: null,
			diagnoses: ['Herzinsuffizienz', 'Diabetes mellitus Typ 2', 'St. n. Hüft-TEP', 'Demenz leicht'][index % 4],
			validFrom: addMonths(month, -2),
			validUntil: addDays(addMonths(month, index % 5 === 0 ? 1 : 4), -1),
			assessedOn: addMonths(month, -2),
			items,
		});
		for (const visit of own.filter((visit) => visit.status === 'done' && visit.assigneeId)) {
			const category = visit.service && klvCategoryOf(visit.service as SpitexService);
			if (!category) continue;
			const minutes = spitexDurations[visit.service as SpitexService] + (index % 4 === 1 ? 5 : 0);
			// What the order lists for the category, else recorded as outside it.
			const item = items.find((entry) => entry.category === category);
			add(context, 'visitServices', {
				tenantId,
				appointmentId: visit.id,
				partyId: client.id,
				userId: visit.assigneeId!,
				category,
				activity: item?.activity ?? careActivities[category][0],
				minutes,
				outsideOrder: !item,
			});
		}
		if (index < 4)
			add(context, 'careMonths', {
				tenantId,
				partyId: client.id,
				month: addMonths(month, -1),
				reason: '',
				releasedBy: planner,
				releasedAt: atTime(month, '09:00'),
			});
	});
}

/** A Swiss GLN from a running number, with its check digit (EAN-13). */
function demoGln(number: number): string {
	const base = `7601000${String(number).padStart(5, '0')}`;
	const sum = [...base].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
	return `${base}${(10 - (sum % 10)) % 10}`;
}

/**
 * Billing by tariff for the physio practice: the catalog with the Bernese point value, GLN and ZSR of the practice
 * and its therapists, and the patients' insured numbers. Last, so the rows above keep their random values.
 */
function seedPhysioBilling(context: SeedContext, tenantId: TenantId) {
	add(context, 'physioTariffSettings', {
		tenantId,
		canton: 'BE',
		gln: demoGln(1),
		zsr: 'C123456',
		pointValues: [
			{ canton: 'BE', value: 1110, validFrom: '2025-01-01' },
			{ canton: 'BE', value: 1130, validFrom: '2026-01-01' },
		],
	});
	context.snapshot.employeeFacets
		.filter((facet) => facet.tenantId === tenantId)
		.forEach((facet, index) => {
			facet.gln = demoGln(10 + index);
			facet.zsr = `D${String(100001 + index)}`;
		});
	context.snapshot.patientFacets
		.filter((facet) => facet.tenantId === tenantId)
		.forEach((facet, index) => {
			facet.insuranceNumber ||= `80756${String(100000 + index * 37)}`;
		});
}

const demoMedications = [
	{ name: 'Torasemid 10 mg', form: 'Tablette', doses: ['1', '', '', ''], handling: 'spitex_prepares' },
	{ name: 'Metformin 500 mg', form: 'Tablette', doses: ['1', '', '1', ''], handling: 'spitex_prepares' },
	{ name: 'Pantoprazol 20 mg', form: 'Tablette', doses: ['1', '', '', ''], handling: 'self' },
	{ name: 'Insulin Lantus', form: 'Pen', doses: ['', '', '', '18 E'], handling: 'spitex_prepares' },
	{ name: 'Dafalgan 500 mg', form: 'Tablette', doses: ['', '', '', ''], handling: 'reserve' },
	{ name: 'Quetiapin 25 mg', form: 'Tablette', doses: ['', '', '½', ''], handling: 'spitex_prepares' },
] as const;
const demoGoals = [
	['Bleibt sturzfrei in der Wohnung', 'Rollator bei jedem Gang, Stolperfallen entfernt, Nachtlicht'],
	['Blutdruck im Zielbereich', 'Messen bei jedem Einsatz, Medikamente gerichtet'],
	['Selbständige Körperpflege am Lavabo', 'Anleitung statt Übernahme, Hilfsmittel am Lavabo'],
	['Wunde heilt ohne Infekt', 'Verbandwechsel alle 3 Tage, Fotodokumentation wöchentlich'],
] as const;

/**
 * The care record of the first clients: goals, a medication plan (one stopped), vital signs on their past visits
 * with a few outside the limits, and wounds that heal over their entries.
 */
function seedCareRecord(context: SeedContext, tenantId: TenantId, clients: Party[], planner: User['id']) {
	const visits = context.snapshot.appointments.filter(
		(row) => row.tenantId === tenantId && row.kind === 'spitex' && row.status === 'done' && row.assigneeId,
	);
	clients.slice(0, 12).forEach((client, index) => {
		for (const [position, [title, measures]] of demoGoals.entries())
			if ((index + position) % 2 === 0)
				add(context, 'careGoals', {
					tenantId,
					partyId: client.id,
					title,
					measures,
					status: (['on_track', 'attention', 'reached'] as const)[(index + position) % 3],
					note: '',
				});
		demoMedications.forEach((medication, position) => {
			if ((index + position) % 3 === 2) return;
			const [doseMorning, doseNoon, doseEvening, doseNight] = medication.doses;
			add(context, 'medications', {
				tenantId,
				partyId: client.id,
				name: medication.name,
				form: medication.form,
				doseMorning,
				doseNoon,
				doseEvening,
				doseNight,
				asNeeded: medication.handling === 'reserve' ? 'bei Schmerzen, max. 4× täglich' : '',
				handling: medication.handling,
				prescribedBy: careDoctors[index % careDoctors.length],
				validFrom: addMonths(context.today, -4),
				stoppedOn: position === 5 ? addDays(context.today, -10) : null,
			});
		});
		if (index % 2 === 0)
			add(context, 'vitalLimits', {
				tenantId,
				partyId: client.id,
				limits: { systolic: { min: 100, max: 150 }, weightGrams: { min: 52_000 } },
			});
		const own = visits.filter((visit) => visit.partyId === client.id);
		own.forEach((visit, position) => {
			const high = (index + position) % 5 === 0;
			add(context, 'vitalSigns', {
				tenantId,
				partyId: client.id,
				appointmentId: visit.id,
				measuredAt: new Date(new Date(visit.start).getTime() + 10 * 60_000).toISOString(),
				measuredBy: visit.assigneeId!,
				systolic: (high ? 158 : 128) + between(context, 0, 12),
				diastolic: 76 + between(context, 0, 12),
				pulse: 64 + between(context, 0, 18),
				weightGrams: position % 3 === 0 ? 61_000 + between(context, 0, 1200) : null,
				temperatureTenths: null,
				glucoseTenths: index % 4 === 1 ? 62 + between(context, 0, 70) : null,
				spo2: null,
				note: '',
			});
		});
		if (index % 4 === 0) {
			const wound = add(context, 'wounds', {
				tenantId,
				partyId: client.id,
				location: index === 0 ? 'Unterschenkel links, lateral' : 'Ferse rechts',
				kind: index === 0 ? 'Ulcus cruris venosum' : 'Dekubitus Kategorie 2',
				since: addMonths(context.today, -1),
				healedOn: null,
			});
			own.slice(0, 4).forEach((visit, position) =>
				add(context, 'woundEntries', {
					tenantId,
					woundId: wound.id,
					partyId: client.id,
					appointmentId: visit.id,
					recordedAt: new Date(new Date(visit.start).getTime() + 20 * 60_000).toISOString(),
					recordedBy: position === 0 ? planner : visit.assigneeId!,
					lengthMm: 42 - position * 4,
					widthMm: 28 - position * 3,
					condition: [
						'Belegt, leicht exsudierend',
						'Granulation beginnt',
						'Granulation, Rand ruhig',
						'Epithelisierung am Rand',
					][position],
					material: 'Hydrokolloid, Kompression Klasse 2',
					changeEveryDays: 3,
					photoDocumentId: null,
				}),
			);
		}
	});
}

function seedWorkTime(context: SeedContext, tenantId: TenantId, staff: User[]) {
	const monday = startOfWeek(context.today);
	const lastMonday = addDays(monday, -7);
	const block = (
		userId: User['id'],
		date: string,
		from: string,
		to: string | null,
		kind: 'work' | 'break',
		note = '',
	) =>
		add(context, 'workBlocks', {
			tenantId,
			userId,
			date,
			startsAt: atTime(date, from),
			endsAt: to === null ? null : atTime(date, to),
			kind,
			note,
		});
	const tours = ['Tour Nord', 'Tour Süd', 'Tour Zentrum', 'Pflegedokumentation'];
	staff.forEach((person, index) => {
		for (let offset = 0; offset < 12; offset++) {
			const date = addDays(lastMonday, offset);
			const weekday = offset % 7;
			if (weekday > 4 || date >= context.today) continue;
			if (index === 3 && date >= monday) {
				add(context, 'workDays', {
					tenantId,
					userId: person.id,
					date,
					kind: 'sick',
					half: false,
					note: '',
					extras: [],
				});
				continue;
			}
			const start = 7 * 60 + 15 + between(context, 0, 45);
			const lunch = 12 * 60 + between(context, 0, 15);
			const pause = index === 0 && date === addDays(monday, 3) ? 20 : 30 + between(context, 0, 15);
			const end = lunch + pause + 3 * 60 + 50 + between(context, 0, 25);
			const time = (minutes: number) =>
				`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
			const tour = tours[(index + offset) % tours.length];
			block(person.id, date, time(start), time(lunch), 'work', tour);
			block(person.id, date, time(lunch), time(lunch + pause), 'break');
			block(person.id, date, time(lunch + pause), time(end), 'work', tour);
		}
		if (index > 0)
			add(context, 'workWeeks', {
				tenantId,
				userId: person.id,
				weekStart: lastMonday,
				status: index % 3 === 0 ? 'approved' : 'submitted',
				decidedBy: index % 3 === 0 ? staff[0].id : null,
				decidedAt: index % 3 === 0 ? atTime(monday, '08:00') : null,
			});
	});
	// Accounts of the year: counting from last week, with what last year left over, holidays of Zurich.
	const year = Number(context.today.slice(0, 4));
	staff.forEach((person, index) =>
		add(context, 'workAccounts', {
			tenantId,
			userId: person.id,
			year,
			vacationTenths: index === 2 ? 200 : 250,
			employedFrom: index === 1 ? year + '-05-18' : year + '-01-01',
			carryoverVacationTenths: [20, 0, 35, 10, 0][index % 5],
			carryoverMinutes: [750, -90, 320, 1210, 45][index % 5],
			startsOn: lastMonday,
			canton: 'ZH',
		}),
	);
	// Vacation already taken in summer and three days planned between the holidays.
	for (const date of [`${year}-07-13`, `${year}-07-14`, `${year}-07-15`, `${year}-07-16`, `${year}-07-17`])
		add(context, 'workDays', {
			tenantId,
			userId: staff[0].id,
			date,
			kind: 'vacation',
			half: false,
			note: '',
			extras: [],
		});
	for (const date of [`${year}-12-28`, `${year}-12-29`, `${year}-12-30`].filter((date) => date > context.today))
		add(context, 'workDays', {
			tenantId,
			userId: staff[0].id,
			date,
			kind: 'vacation',
			half: false,
			note: '',
			extras: [],
		});
	// Today: a morning and a break; still running during the working day, clocked out in the evening.
	if (isoWeekday(context.today) <= 5 && context.now.getHours() >= 13) {
		const me = staff[0].id;
		block(me, context.today, '07:42', '12:05', 'work', 'Tour Süd');
		block(me, context.today, '12:05', '12:50', 'break');
		block(me, context.today, '12:50', context.now.getHours() < 18 ? null : '16:58', 'work', 'Tour Süd');
	}
	add(context, 'workDays', {
		tenantId,
		userId: staff[0].id,
		date: addDays(monday, 2) < context.today ? addDays(monday, 2) : lastMonday,
		kind: 'work',
		half: false,
		note: '',
		extras: [{ id: 'parking', kind: 'expense', label: 'Parkgebühren Zentrum', amount: 650 }],
	});
}

function seedDocuments(context: SeedContext, tenantId: TenantId, me: User, parties: Party[]) {
	const folder = (name: string, parentId: FolderId | null = null) =>
		add(context, 'folders', { tenantId, name, parentId }).id;
	const contracts = folder('Verträge');
	const forms = folder('Formulare');
	folder('Belege');
	const file = (name: string, folderId: FolderId | null, text: string, partyId?: PartyId) =>
		add(context, 'documents', {
			tenantId,
			name,
			folderId,
			mimeType: 'text/plain',
			size: text.length,
			dataUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
			targets: partyId ? [{ kind: 'party', id: partyId }] : [],
			uploadedBy: me.id,
			locked: false,
			searchText: searchableText(text),
		});
	file(
		'Mietvertrag Praxis.txt',
		contracts,
		'Mietvertrag zwischen Immobilien Seeland AG und der Praxis. Laufzeit bis 2029.',
	);
	file('Anmeldeformular.txt', forms, 'Name, Vorname, Geburtsdatum, Versicherung, Hausarzt');
	file('Kostengutsprache.txt', null, 'Kostengutsprache der Versicherung für 9 Sitzungen.', parties[0].id);
}

function seedActivity(context: SeedContext, tenantId: TenantId, staff: User[], parties: Party[], tasks: Task[]) {
	const own = <Row extends { tenantId: TenantId }>(rows: Row[]) => rows.filter((row) => row.tenantId === tenantId);
	const visit = own(context.snapshot.appointments).find((row) => row.partyId === parties[2].id);
	const [invoice] = own(context.snapshot.invoices);
	// Every entry names a record that exists, so «Öffnen» in the activity leads somewhere.
	const entries: { action: string; target: AuditEntry['target'] }[] = [
		{ action: 'party.created', target: { kind: 'party', id: parties[0].id, label: parties[0].displayName } },
		{ action: 'task.updated', target: { kind: 'task', id: tasks[1].id, label: tasks[1].title } },
		...(visit
			? [
					{
						action: 'appointment.updated',
						target: { kind: 'appointment' as const, id: visit.id, label: parties[2].displayName },
					},
				]
			: []),
		...(invoice
			? [{ action: 'invoice.created', target: { kind: 'invoice' as const, id: invoice.id, label: invoice.number } }]
			: []),
		{ action: 'party.updated', target: { kind: 'party', id: parties[3].id, label: parties[3].displayName } },
		{ action: 'task.created', target: { kind: 'task', id: tasks[3].id, label: tasks[3].title } },
	];
	entries.forEach(({ action, target }, index) => {
		const row = add(context, 'audit', { tenantId, actorId: staff[index % staff.length].id, action, target });
		row.createdAt = new Date(context.now.getTime() - (index + 1) * 2.5 * 3_600_000).toISOString();
	});
	const me = staff[0];
	const notify = (
		message: string,
		params: { [name: string]: string },
		href: string,
		kind: 'mention' | 'assignment' | 'invoice' | 'appointment' | 'system',
		read: boolean,
	) => add(context, 'notifications', { tenantId, userId: me.id, kind, message: { key: message, params }, href, read });
	notify(
		'ui.ws.notification.mentioned',
		{ name: `${staff[1].firstName} ${staff[1].lastName}`, target: tasks[1].title },
		`/planner/${tasks[1].id}`,
		'mention',
		false,
	);
	notify('ui.ws.notification.assigned', { target: tasks[3].title }, `/planner/${tasks[3].id}`, 'assignment', false);
	notify(
		'ui.ws.notification.invoice_overdue',
		{ number: `${context.now.getFullYear()}-0003` },
		'/finance',
		'invoice',
		false,
	);
	notify('ui.ws.notification.trial_ending', { days: '9' }, '/settings/billing', 'system', true);
}

function staffSeed(
	context: SeedContext,
	people: [string, string, string, TenantSeed['staff'][number]['role'], string][],
) {
	return people.map(([first, last, email, role, title]) => ({
		user: user(context, { first, last, email }),
		role,
		title,
	}));
}

/** Builds the full demo data set for two tenants and one platform super administrator. */
export function createSeed(now: Date = new Date(), seed = 20261121): Snapshot {
	const context: SeedContext = {
		random: mulberry32(seed),
		now,
		today: toCalendarDate(now),
		snapshot: emptySnapshot(),
		extraLabels: new Map(),
		insurers: new Map(),
		addresses: new Map(),
		emails: new Map(),
	};
	user(context, { first: 'Plattform', last: 'Admin', email: 'admin@clinks.ch', superAdmin: true });
	const besi = user(context, { first: 'Besi', last: 'Morina', email: 'besi@stille.ch' });

	const physioStaff = [
		{ user: besi, role: 'administrator' as const, title: 'Praxisleitung' },
		...staffSeed(context, [
			['Sandra', 'Roth', 'sandra.roth@stille.ch', 'user', 'Physiotherapeutin'],
			['Marco', 'Bianchi', 'marco.bianchi@stille.ch', 'user', 'Physiotherapeut'],
			['Nicole', 'Weber', 'nicole.weber@stille.ch', 'reception', 'Empfang'],
			['Jonas', 'Keller', 'jonas.keller@stille.ch', 'accounting', 'Buchhaltung'],
		]),
	];
	const physio = tenant(context, {
		name: 'Stille Physio',
		industry: 'physio',
		brandColor: '#0f766e',
		city: ['2502', 'Biel/Bienne'],
		staff: physioStaff,
	});
	const physioId = physio.tenant.id;
	const patients = Array.from({ length: 34 }, () =>
		createPersonParty(context, physioId, ['patient'], { withEmail: true, withInsurer: true }),
	);
	const physioCompanies = ['Helsana', 'Visana', 'Suva', 'Hausarztpraxis Seeland'].map((name) =>
		createOrganizationParty(context, physioId, name, ['payer']),
	);
	for (const patient of patients.slice(0, 20)) context.extraLabels.set(patient.id, ['Newsletter']);
	for (const patient of patients.slice(0, 16)) {
		const point = context.snapshot.partyContactPoints.find(
			(row) => row.partyId === patient.id && row.channel === 'email',
		);
		if (!point) continue;
		const email = point.value.trim().toLowerCase();
		patient.newsletter = 'subscribed';
		patient.newsletterEmail = email;
		patient.newsletterConsentAt = patient.createdAt;
		context.snapshot.newsletterConsents.push({
			id: `${patient.id}-consent`,
			email,
			createdAt: patient.createdAt,
			tenantId: physioId,
			partyId: patient.id,
			campaignId: null,
			status: 'subscribed',
			source: 'import',
			consentText: '',
			note: 'Übernahme aus dem bisherigen Programm',
			actorName: `${besi.firstName} ${besi.lastName}`,
		});
	}
	const physioTherapists = physioStaff.filter((member) => member.role === 'user').map((member) => member.user);
	seedCalendar(context, physioId, 'physio', [besi, ...physioTherapists], patients);
	seedFinance(context, physioId, 'physio', [...patients.slice(0, 14), ...physioCompanies]);
	seedPhysio(context, physioId, [besi, ...physioTherapists], patients);
	const physioTasks = seedTasks(
		context,
		physioId,
		physioStaff.map((member) => member.user),
		patients,
	);
	seedMail(context, physioId, 'Stille Physio', besi, patients);
	seedDocuments(context, physioId, besi, patients);
	seedActivity(
		context,
		physioId,
		physioStaff.map((member) => member.user),
		patients,
		physioTasks,
	);
	add(context, 'invitations', {
		tenantId: physioId,
		email: 'lea.graf@stille.ch',
		roleId: physio.roles.user,
		status: 'pending',
		expiresAt: new Date(now.getTime() + 5 * 86_400_000).toISOString(),
		invitedBy: besi.id,
	});

	const spitexStaff = [
		{ user: besi, role: 'administrator' as const, title: 'Betriebsleitung' },
		...staffSeed(context, [
			['Fatma', 'Yilmaz', 'fatma.yilmaz@spitex-seeland.ch', 'user', 'Pflegefachfrau HF'],
			['Daniel', 'Moser', 'daniel.moser@spitex-seeland.ch', 'user', 'Fachmann Gesundheit EFZ'],
			['Ruth', 'Gerber', 'ruth.gerber@spitex-seeland.ch', 'user', 'Pflegehelferin SRK'],
			['Luca', 'Meier', 'luca.meier@spitex-seeland.ch', 'user', 'Haushelfer'],
		]),
	];
	const spitex = tenant(context, {
		name: 'Stille Spitex Seeland',
		industry: 'spitex',
		brandColor: '#7c3aed',
		city: ['3250', 'Lyss'],
		staff: spitexStaff,
	});
	const spitexId = spitex.tenant.id;
	const clients = Array.from({ length: 26 }, () =>
		createPersonParty(context, spitexId, ['client'], {
			birthday: `19${between(context, 28, 50)}-0${between(context, 1, 9)}-1${between(context, 0, 9)}`,
			withEmail: true,
			withInsurer: true,
		}),
	);
	clients[0].notes = 'Schlüsselbox beim Hauseingang, Code bei der Leitung';
	clients[1].notes = 'Möchte nicht vor 08:15 geweckt werden';
	const spitexWorkers = spitexStaff.slice(1).map((member) => member.user);
	seedCalendar(context, spitexId, 'spitex', [besi, ...spitexWorkers], clients);
	seedFinance(context, spitexId, 'spitex', clients.slice(0, 16));
	seedSpitex(context, spitexId, [besi, ...spitexWorkers], clients);
	const spitexTasks = seedTasks(
		context,
		spitexId,
		spitexStaff.map((member) => member.user),
		clients,
	);
	seedMail(context, spitexId, 'Stille Spitex Seeland', besi, clients);
	seedDocuments(context, spitexId, besi, clients);
	seedActivity(
		context,
		spitexId,
		spitexStaff.map((member) => member.user),
		clients,
		spitexTasks,
	);

	// Added last so the rows above keep their random values. Besi and Fatma plan; the others only see their own
	// visits, and only of released weeks: the past two and the current one. Next week is still a draft.
	const visiting = templateRoles(context, spitex.tenant)['spitex.care'];
	templateRoles(context, physio.tenant);
	const visitors = new Set(spitexStaff.slice(2).map((member) => member.user.id));
	for (const membership of context.snapshot.memberships)
		if (membership.tenantId === spitexId && visitors.has(membership.userId)) membership.roleId = visiting;
	for (const offset of [-14, -7, 0]) {
		const release = add(context, 'weekReleases', {
			tenantId: spitexId,
			weekStart: startOfWeek(addDays(context.today, offset)),
			releasedBy: besi.id,
		});
		// Released after the plan was made, so no seeded visit counts as changed since.
		release.createdAt = release.updatedAt = now.toISOString();
	}
	// Last as well, so the plans above keep their random values.
	seedWorkTime(
		context,
		physioId,
		physioStaff.map((member) => member.user),
	);
	seedWorkTime(context, spitexId, [besi, ...spitexWorkers]);
	seedCare(context, spitexId, clients, besi.id);
	seedPhysioBilling(context, physioId);
	seedCareRecord(context, spitexId, clients, besi.id);

	add(context, 'sessions', {
		userId: besi.id,
		device: 'Chrome auf macOS',
		location: 'Biel/Bienne',
		lastActiveAt: now.toISOString(),
	});
	add(context, 'sessions', {
		userId: besi.id,
		device: 'Safari auf iPhone',
		location: 'Lyss',
		lastActiveAt: new Date(now.getTime() - 26 * 3_600_000).toISOString(),
	});
	// The staff's phones, for the team page; Ruth has not signed in for a month.
	for (const [index, member] of spitexStaff.slice(1).entries())
		add(context, 'sessions', {
			userId: member.user.id,
			device: 'CLinks auf iPhone',
			location: 'Lyss',
			lastActiveAt: new Date(now.getTime() - (index === 2 ? 34 * 24 : index * 5 + 1) * 3_600_000).toISOString(),
		});
	seedLabels(context);
	seedClientStatuses(context);
	seedInsurers(context);
	seedCareLinks(context);
	// Campaigns go to who carries «Newsletter».
	for (const campaign of context.snapshot.campaigns)
		campaign.audienceLabels = [ensureTagLabel(context, campaign.tenantId, 'Newsletter')];
	seedTargetTimes(context);
	return context.snapshot;
}

/**
 * Each employee's target since the start of the year; a change gets its own entry from its date. Seeded last, so
 * the rest of the demo stays the same.
 */
function seedTargetTimes(context: SeedContext) {
	for (const facet of [...context.snapshot.employeeFacets])
		if (facet.userId && facet.weeklyTargetMinutes)
			add(context, 'targetTimes', {
				tenantId: facet.tenantId,
				userId: facet.userId,
				validFrom: `${context.today.slice(0, 4)}-01-01`,
				weeklyTargetMinutes: facet.weeklyTargetMinutes,
			});
}

/** The role templates of a seeded workspace's products, by template key. */
function templateRoles(context: SeedContext, tenant: Tenant): Record<string, RoleId> {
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

/** A small starter set for a tenant created in onboarding with "add demo data". */
export function demoRowsFor(tenantId: TenantId, now: Date = new Date()): StarterRows {
	const context: SeedContext = {
		random: mulberry32(7),
		now,
		today: toCalendarDate(now),
		snapshot: emptySnapshot(),
		extraLabels: new Map(),
		insurers: new Map(),
		addresses: new Map(),
		emails: new Map(),
	};
	const parties = Array.from({ length: 8 }, () => createPersonParty(context, tenantId, [], { withEmail: true }));
	seedTasks(context, tenantId, [], parties);
	for (let index = 0; index < 5; index++) {
		const date = addDays(context.today, index + 1);
		appointment(context, {
			tenantId,
			title: `Erstgespräch ${parties[index].displayName}`,
			kind: 'meeting',
			status: 'planned',
			partyId: parties[index].id,
			assigneeId: null,
			start: atTime(date, '09:00'),
			end: atTime(date, '10:00'),
			location: '',
			notes: '',
			seriesId: null,
			service: null,
			arrivalWindow: null,
			billedInvoiceId: null,
		});
	}
	return Object.fromEntries(starterTableNames.map((name) => [name, context.snapshot[name]])) as StarterRows;
}
