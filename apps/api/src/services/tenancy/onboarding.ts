import type { CreateTenantRequest } from '@clinks/contracts/account/tenant';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import type { Industry, ModuleKey } from '@clinks/domain/modules';
import { labelSuggestionsFor } from '@clinks/domain/contact-labels';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { translate } from '../../i18n.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import { addRoleTemplates } from './role-templates.ts';
import type { Caller, Services } from '../context.ts';
import { bootstrapEmployeeParty } from '../parties/employee.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;

const trialDays = 14;

export class Onboarding {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	/** Onboarding: a new tenant with the two built-in roles, and the caller as its administrator. */
	async create(claims: AccessClaims, input: CreateTenantRequest, caller: Caller): Promise<{ tenantId: string }> {
		const tenantId = uuid();
		const now = this.#services.now();
		await inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await tx
				.insertInto('tenants')
				.values({
					id: tenantId,
					name: input.name,
					industry: input.industry,
					plan: 'business',
					enabledModules: [...new Set(input.modules)],
					trialEndsAt: new Date(now.getTime() + trialDays * 86_400_000),
					onboardingCompleted: true,
				})
				.execute();
			const administrator = uuid();
			await tx
				.insertInto('roles')
				.values([
					{
						id: administrator,
						tenantId,
						name: translate(caller.locale, 'ui.ws.roles.default_administrator'),
						kind: 'administrator',
						permissions: [...administratorPermissions],
					},
					{
						id: uuid(),
						tenantId,
						name: translate(caller.locale, 'ui.ws.roles.default_user'),
						kind: 'user',
						permissions: [...userPermissions],
					},
				])
				.execute();
			await tx
				.insertInto('memberships')
				.values({ id: uuid(), tenantId, userId: claims.sub, roleId: administrator })
				.execute();
			const creator = await tx
				.selectFrom('users')
				.select(['email', 'firstName', 'lastName'])
				.where('id', '=', claims.sub)
				.executeTakeFirstOrThrow();
			await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
				bootstrapEmployeeParty(tx, tenantId, { id: claims.sub, ...creator }),
			);
			await addRoleTemplates(tx, tenantId);
			await addLabelSuggestions(tx, tenantId, input.industry, input.modules);
			await audit(tx, { action: 'tenant.created', actorId: claims.sub, tenantId }, caller);
		});
		return { tenantId };
	}
}

/** A new workspace starts with the label groups of its industry (`labelSuggestionsFor`), all of them its own data. */
export async function addLabelSuggestions(tx: Tx, tenantId: string, industry: Industry, modules: readonly ModuleKey[]) {
	for (const [position, suggestion] of labelSuggestionsFor(industry, modules).entries()) {
		const groupId = uuid();
		await tx
			.insertInto('contact_label_groups')
			.values({
				id: groupId,
				tenantId,
				name: suggestion.name,
				multiple: suggestion.multiple,
				role: suggestion.role,
				position,
			})
			.execute();
		if (suggestion.options.length)
			await tx
				.insertInto('contact_labels')
				.values(
					suggestion.options.map((option, index) => ({
						id: uuid(),
						tenantId,
						groupId,
						name: option.name,
						color: option.color,
						position: index,
					})),
				)
				.execute();
	}
}
