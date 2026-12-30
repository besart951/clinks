import { mailDomainView } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { workspaceMailDomain, type DomainPurpose } from '@clinks/domain/mail-domains';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import type { CreateDomainKey } from '../ports/mail.ts';
import { keyContext, probeDomainRecords, recordDomainCheck, spfInclude } from './domains.ts';
import { recordChange, type ManageSettings } from './settings-access.ts';

type Dependencies = Pick<Services, 'now' | 'limiter' | 'resolveTxt'> & WithConfig<'MAIL_SPF_INCLUDE'>;
export function domainSettings(
	services: Dependencies,
	access: { read: ManageSettings; change: ManageSettings },
	issueKey: CreateDomainKey,
) {
	async function view(tx: Tx, id: string) {
		const stored = await tx.selectFrom('mailDomains').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
		return mailDomainView(stored, spfInclude(services));
	}
	return {
		async addDomain(claims: AccessClaims, input: { domain: string; purpose: DomainPurpose }, caller: Caller) {
			const domain = workspaceMailDomain(input.domain);
			if (!domain) throw new ApiError(400, 'error.validation', { domain: 'error.ws.mail_domain_invalid' });
			await access.read(claims, async (tx, scope) => {
				await enforceRateLimit(services.limiter, `domain-create:${scope.tenantId}`, 15);
				const taken = await tx.selectFrom('mailDomains').select('id').where('domain', '=', domain).executeTakeFirst();
				if (taken) throw new ApiError(409, 'error.ws.mail_domain_taken');
			});
			// Never hold a connection during independent key generation. Recheck access before committing.
			const id = uuid();
			const key = await issueKey(keyContext(id));
			return access.change(claims, async (tx, scope) => {
				await tx
					.insertInto('mailDomains')
					.values({
						id,
						tenantId: scope.tenantId,
						domain,
						purpose: input.purpose,
						selector: key.selector,
						dkimPublicKey: key.publicKey,
					})
					.execute()
					.catch((error: { code?: string }) => {
						if (error.code === '23505') throw new ApiError(409, 'error.ws.mail_domain_taken');
						throw error;
					});
				await tx
					.insertInto('auth.mailDomainKeys')
					.values({
						domainId: id,
						tenantId: scope.tenantId,
						privateKeyCiphertext: key.privateKeyCiphertext,
					})
					.execute();
				await recordChange(tx, scope, caller, 'mail_domain.created', id, { domain });
				return view(tx, id);
			});
		},

		async checkDomain(claims: AccessClaims, id: string) {
			const domain = await access.read(claims, async (tx, scope) => {
				await enforceRateLimit(services.limiter, `domain-check:${scope.tenantId}`, 30);
				const row = await tx.selectFrom('mailDomains').selectAll().where('id', '=', id).executeTakeFirst();
				if (!row) throw new ApiError(404, 'error.ws.not_found');
				return row;
			});
			const probed = await probeDomainRecords(services, domain);
			return access.read(claims, async (tx) => {
				const updated = await recordDomainCheck(tx, services, domain.id, probed);
				if (updated.numUpdatedRows === 0n) throw new ApiError(404, 'error.ws.not_found');
				return view(tx, domain.id);
			});
		},

		removeDomain(claims: AccessClaims, id: string, caller: Caller) {
			return access.change(claims, async (tx, scope) => {
				const used = await tx.selectFrom('mailSenders').select('id').where('domainId', '=', id).executeTakeFirst();
				if (used) throw new ApiError(409, 'error.ws.mail_domain_in_use');
				const removed = await tx.deleteFrom('mailDomains').where('id', '=', id).executeTakeFirst();
				if (removed.numDeletedRows === 0n) throw new ApiError(404, 'error.ws.not_found');
				await recordChange(tx, scope, caller, 'mail_domain.deleted', id);
			});
		},
	};
}
