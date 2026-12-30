import type { profileUpdate } from '@clinks/contracts/account/profile';
import type { companyUpdate } from '@clinks/contracts/account/tenant';
import { inScope } from '@clinks/db/scope';
import { isQrIban, isValidSwissIban } from '@clinks/domain/qr-bill';
import type { z } from 'zod';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import { hasTwoFactor } from '../auth/two-factor-policy.ts';
import type { Caller, Services } from '../context.ts';
import { withSettingsAccess } from './access.ts';
type Dependencies = Pick<Services, 'db' | 'now'>;

export class AccountSettings {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}
	profile(claims: AccessClaims, input: z.infer<typeof profileUpdate>, caller: Caller | null = null) {
		return inScope(this.#services.db, { tenantId: claims.tenant_id, userId: claims.sub }, async (tx) => {
			await tx
				.updateTable('users')
				.set((tx) => ({ ...input, revision: tx('revision', '+', 1), updatedAt: this.#services.now() }))
				.where('id', '=', claims.sub)
				.execute();
			await audit(
				tx,
				{ tenantId: claims.tenant_id, actorId: claims.sub, action: 'user.updated', target: claims.sub },
				caller,
			);
		});
	}
	company(claims: AccessClaims, input: z.infer<typeof companyUpdate>, caller: Caller | null = null) {
		if (input.iban && (!isValidSwissIban(input.iban) || isQrIban(input.iban)))
			throw new ApiError(400, 'error.validation', { iban: 'ui.ws.settings.iban_invalid' });
		if (input.qrIban && !isQrIban(input.qrIban))
			throw new ApiError(400, 'error.validation', { qrIban: 'ui.ws.settings.qr_iban_invalid' });
		return withSettingsAccess(this.#services.db, claims, 'settings.manage', async (tx, tenantId) => {
			// Who requires a second factor of everyone has one: otherwise the switch would lock its own author out.
			if (input.requireTwoFactor && !(await hasTwoFactor(tx, claims.sub)))
				throw new ApiError(409, 'error.two_factor_needed_first');
			await tx
				.updateTable('tenants')
				.set((tx) => ({ ...input, revision: tx('revision', '+', 1), updatedAt: this.#services.now() }))
				.where('id', '=', tenantId)
				.execute();
			await audit(tx, { tenantId, actorId: claims.sub, action: 'tenant.updated', target: tenantId }, caller);
			if (input.requireTwoFactor !== undefined)
				await audit(
					tx,
					{
						tenantId,
						actorId: claims.sub,
						action: input.requireTwoFactor ? 'tenant.two_factor_required' : 'tenant.two_factor_optional',
						target: tenantId,
					},
					caller,
				);
		});
	}
}
