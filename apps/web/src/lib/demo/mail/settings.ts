import { mailDomainView, mailSenderView, type MailSettingsView } from '@clinks/contracts/mail';
import { newId, type TenantId } from '@clinks/domain/ids';
import type { TableTransaction } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import type { MailSettingsService } from '../../data/mail/settings.ts';
import { administration, demoSpfInclude } from './administration.ts';
import { demoAppointmentSettings } from './appointment-settings.ts';
import { demoDomains } from './domain-settings.ts';
import { demoSenders } from './sender-settings.ts';

export function demoMailSettings(
	db: TableTransaction,
	context: RequestContext,
	issuePublicKey: () => Promise<string>,
): MailSettingsService {
	const admin = administration(db, context);
	function view(tenantId: TenantId): MailSettingsView {
		const domains = admin.domains(tenantId);
		const verified = new Set(domains.filter((row) => row.status === 'verified').map((row) => row.id));
		return {
			relay: true,
			filingAddress: db.table('mailFilingAddresses').find((row) => row.tenantId === tenantId)?.address ?? null,
			domains: domains.map((row) => mailDomainView(row, demoSpfInclude)),
			senders: admin.senders(tenantId).map((sender) => mailSenderView(sender, verified.has(sender.domainId))),
		};
	}
	return {
		...demoDomains(admin, issuePublicKey),
		...demoSenders(admin),
		...demoAppointmentSettings(admin),
		settings: () => admin.run(view),
		rotateFilingAddress: () =>
			admin.run(
				(tenantId) => {
					const local = Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) =>
						'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(byte % 36),
					).join('');
					const others = db.table('mailFilingAddresses').filter((row) => row.tenantId !== tenantId);
					db.replace('mailFilingAddresses', [
						...others,
						{ id: newId(), tenantId, address: `ablage-${local}@in.clinks.ch` },
					]);
					return view(tenantId);
				},
				['mailFilingAddresses'],
			),
	};
}
