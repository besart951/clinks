import type { BookingAdminRepository } from '../../data/booking/admin.ts';

type Queries = Pick<
	BookingAdminRepository,
	'rules' | 'overrides' | 'settings' | 'types' | 'therapists' | 'contractTemplates' | 'inbox'
>;

async function administration(repo: Queries) {
	const [settings, types, staff, templates, inbox] = await Promise.all([
		repo.settings(),
		repo.types(),
		repo.therapists(),
		repo.contractTemplates(),
		repo.inbox(),
	]);
	return { settings, types, staff, templates, inbox };
}

export type PracticeData = Awaited<ReturnType<typeof practiceData>>;

export async function practiceData(repo: Queries, manager: boolean, user: string) {
	const [rules, overrides, admin] = await Promise.all([
		repo.rules(user),
		repo.overrides(),
		manager ? administration(repo) : null,
	]);
	return { rules, overrides, admin };
}
