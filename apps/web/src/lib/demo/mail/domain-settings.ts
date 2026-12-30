import { mailDomainView } from '@clinks/contracts/mail';
import { newId } from '@clinks/domain/ids';
import { workspaceMailDomain, expectedRecords } from '@clinks/domain/mail-domains';
import type { MockMailDomain } from '../../data/database.ts';
import type { MailDomainSettings } from '../../data/mail/settings.ts';
import { demoSpfInclude, type Administration } from './administration.ts';

export function demoDomains(admin: Administration, issuePublicKey: () => Promise<string>): MailDomainSettings {
	const { db, scope, run, invalid, missing, error, domains, senders } = admin;
	return {
		async addDomain(input) {
			const original = scope();
			const domain = workspaceMailDomain(input.domain);
			if (!domain) throw invalid('domain', 'error.ws.mail_domain_invalid');
			const purpose = input.purpose;
			const publicKey = await issuePublicKey();
			return run(
				(tenantId) => {
					if (domains(tenantId).some((row) => row.domain === domain))
						throw error('conflict', 'error.ws.mail_domain_taken');
					const row: MockMailDomain = {
						id: newId(),
						tenantId,
						domain,
						purpose,
						selector:
							'clinks-' +
							publicKey
								.slice(-8, -2)
								.toLowerCase()
								.replace(/[^a-z0-9]/g, 'x'),
						dkimPublicKey: publicKey,
						status: 'pending',
						checks: [],
						checkedAt: null,
					};
					db.table('mailDomains').push(row);
					return mailDomainView(row, demoSpfInclude);
				},
				['mailDomains'],
				original,
			);
		},
		// The demo treats the expected records as published. It never sends a DNS request.
		checkDomain(id) {
			return run(
				(tenantId) => {
					const row = domains(tenantId).find((candidate) => candidate.id === id);
					if (!row) throw missing();
					const expected = expectedRecords(
						row.domain,
						{ selector: row.selector, publicKey: row.dkimPublicKey },
						demoSpfInclude,
					);
					row.checks = expected.map((record) => ({ record: record.record, ok: true, found: record.value }));
					row.status = 'verified';
					row.checkedAt = new Date().toISOString();
					return mailDomainView(row, demoSpfInclude);
				},
				['mailDomains'],
			);
		},
		removeDomain(id) {
			return run(
				(tenantId) => {
					const row = domains(tenantId).find((domain) => domain.id === id);
					if (!row) throw missing();
					if (senders(tenantId).some((sender) => sender.domainId === id))
						throw error('conflict', 'error.ws.mail_domain_in_use');
					db.replace(
						'mailDomains',
						db.table('mailDomains').filter((candidate) => candidate !== row),
					);
				},
				['mailDomains'],
			);
		},
	};
}
