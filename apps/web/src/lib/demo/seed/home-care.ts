import type { User } from '@clinks/domain/tenancy';
import { seedActivity } from './activity.ts';
import { seedCalendar } from './calendar.ts';
import { type SeedContext, between } from './context.ts';
import { seedDocuments } from './documents.ts';
import { seedFinance } from './finance.ts';
import { seedMail } from './mail.ts';
import { seedCampaigns } from './newsletter.ts';
import { createPersonParty } from './parties.ts';
import { seedSpitex } from './spitex.ts';
import { seedTasks } from './tasks.ts';
import { staffSeed, tenant } from './tenants.ts';

export function seedHomeCare(context: SeedContext, besi: User) {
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
	seedMail(context, spitexId, besi, clients);
	seedCampaigns(context, spitexId, 'Stille Spitex Seeland', besi);
	seedDocuments(context, spitexId, besi, clients);
	seedActivity(
		context,
		spitexId,
		spitexStaff.map((member) => member.user),
		clients,
		spitexTasks,
	);

	return { spitexStaff, spitex, spitexId, spitexWorkers, clients };
}
