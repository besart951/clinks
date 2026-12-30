import type { Tx } from '@clinks/db/scope';
import type { DomainCheck } from '@clinks/db/schema';
import { checkRecords, domainVerified, expectedRecords } from '@clinks/domain/mail-domains';
import type { Services, WithConfig } from '../context.ts';

type Dependencies = Pick<Services, 'now' | 'resolveTxt'> & WithConfig<'MAIL_SPF_INCLUDE'>;

/** How long a verification holds before the worker looks again before sending. */
export const recheckAfterMs = 24 * 60 * 60_000;

export function spfInclude(services: WithConfig<'MAIL_SPF_INCLUDE'>) {
	return services.config.MAIL_SPF_INCLUDE ?? '_spf.clinks.ch';
}

/** The sealing context binds a DKIM key to its domain row, so a copied ciphertext opens nowhere else. */
export function keyContext(domainId: string) {
	return `dkim:${domainId}`;
}

export interface DomainProbeResult {
	checks: DomainCheck[];
	verified: boolean;
	status: 'verified' | 'pending' | 'failing';
}

/** Looks the domain's DNS records up outside any DB transaction. */
export async function probeDomainRecords(
	services: Dependencies,
	domain: { domain: string; selector: string; dkimPublicKey: string; status: string },
): Promise<DomainProbeResult> {
	const include = spfInclude(services);
	const expected = expectedRecords(
		domain.domain,
		{ selector: domain.selector, publicKey: domain.dkimPublicKey },
		include,
	);
	const lookup = services.resolveTxt;
	const answers = new Map<string, string[]>();
	for (const { host } of expected)
		answers.set(
			host,
			(await lookup(host).catch(() => [] as string[][])).map((parts) => parts.join('')),
		);
	const checks: DomainCheck[] = checkRecords(expected, (host) => answers.get(host) ?? [], include);
	const verified = domainVerified(checks);
	// Once verified, a later failure is «failing» (it used to work) rather than «pending».
	const status = verified ? 'verified' : domain.status === 'pending' ? 'pending' : 'failing';
	return { checks, verified, status };
}

/** Stores a domain's probed DNS check result. */
export async function recordDomainCheck(
	tx: Tx,
	services: Pick<Services, 'now'>,
	domainId: string,
	result: DomainProbeResult,
) {
	return tx
		.updateTable('mailDomains')
		.set({ checks: JSON.stringify(result.checks), status: result.status, checkedAt: services.now() })
		.where('id', '=', domainId)
		.executeTakeFirst();
}
