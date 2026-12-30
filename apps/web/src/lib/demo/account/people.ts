import { type TableRequest } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import type { Person } from '../../data/workspace-tables.ts';

export function demoPeople(db: TableRequest, context: Pick<RequestContext, 'tenantId'>): Promise<Person[]> {
	return db.request(() => {
		const tenantId = context.tenantId();
		const memberships = db.table('memberships').filter((row) => row.tenantId === tenantId && row.status === 'active');
		return memberships.flatMap((membership) => {
			const user = db.table('users').find((row) => row.id === membership.userId);
			return user
				? [
						{
							id: user.id,
							firstName: user.firstName,
							lastName: user.lastName,
							name: `${user.firstName} ${user.lastName}`,
							email: user.email,
							avatarColor: user.avatarColor,
							avatarDataUrl: user.avatarDataUrl,
							jobTitle: membership.jobTitle,
						},
					]
				: [];
		});
	});
}
