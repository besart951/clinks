import type { UserId } from '@clinks/domain/ids';
import type { EmployeeFacet } from '@clinks/domain/party-facets';
import { physioContext, type PhysioContext } from '@clinks/domain/physio-context';

type PhysioBillingSources = Omit<PhysioContext, 'providers'> & {
	employees: readonly Pick<EmployeeFacet, 'userId' | 'gln' | 'zsr'>[];
	people: readonly { id: UserId; firstName: string; lastName: string }[];
};

/** Join the local team and employee tables without guessing where a family name starts. */
export function physioBillingFrom({ employees, people, ...sources }: PhysioBillingSources) {
	if (!sources.invoice.physioCase) return null;
	const directory = new Map(people.map((person) => [person.id, person]));
	const providers = employees.flatMap((facet) => {
		const user = facet.userId && directory.get(facet.userId);
		return user
			? [
					{
						userId: user.id,
						firstName: user.firstName,
						lastName: user.lastName,
						gln: facet.gln ?? '',
						zsr: facet.zsr ?? '',
					},
				]
			: [];
	});
	return physioContext({ ...sources, providers });
}
