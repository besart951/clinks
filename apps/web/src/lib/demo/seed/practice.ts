import type { User } from '@clinks/domain/tenancy';
import { seedActivity } from './activity.ts';
import { seedCalendar } from './calendar.ts';
import { type SeedContext, add } from './context.ts';
import { seedDocuments } from './documents.ts';
import { seedFinance } from './finance.ts';
import { seedMail } from './mail.ts';
import { seedCampaigns, seedConsents } from './newsletter.ts';
import { createOrganizationParty, createPersonParty } from './parties.ts';
import { seedPhysio } from './physio.ts';
import { seedTasks } from './tasks.ts';
import { staffSeed, tenant } from './tenants.ts';

export function seedPractice(context: SeedContext, besi: User) {
	const { now } = context;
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
	seedConsents(context, physioId, patients, besi);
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
	seedMail(context, physioId, besi, patients);
	seedCampaigns(context, physioId, 'Stille Physio', besi);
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

	return { physioStaff, physio, physioId };
}
