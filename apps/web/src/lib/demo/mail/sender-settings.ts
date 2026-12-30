import { mailSenderInput, mailSenderView } from '@clinks/contracts/mail';
import { newId } from '@clinks/domain/ids';
import { senderFits, validSenderOwner } from '@clinks/domain/mail-domains';
import type { MockMailSender } from '../../data/database.ts';
import type { MailSenderSettings } from '../../data/mail/settings.ts';
import { validationError } from '../../data/repository.ts';
import { activeMembers } from '../account/active-members.ts';
import type { Administration } from './administration.ts';

export function demoSenders(admin: Administration): MailSenderSettings {
	const { db, run, invalid, error, missing, domains, senders } = admin;
	return {
		saveSender(id, values) {
			const input = { ...values };
			return run(
				(tenantId) => {
					const issue = validationError(mailSenderInput, input, admin.localize);
					if (issue) throw issue;
					if (!validSenderOwner(input.kind, input.userId)) throw invalid('userId', 'error.ws.mail_sender_owner');
					if (input.userId && !activeMembers(db, tenantId, null).some((member) => member.userId === input.userId))
						throw invalid('userId', 'error.ws.not_found');
					const address = input.address.toLowerCase();
					const domain = domains(tenantId).find((row) => row.domain === address.split('@')[1]);
					if (!domain || !senderFits(input.kind, domain.purpose))
						throw invalid('address', 'error.ws.mail_sender_domain');
					const existing = senders(tenantId);
					const previous = existing.find((sender) => sender.id === id);
					if (id !== null && !previous) throw missing();
					if (existing.some((sender) => sender.address === address && sender.id !== id))
						throw error('conflict', 'error.ws.mail_sender_taken');
					if (input.isDefault && input.kind !== 'personal')
						for (const sender of existing) if (sender.kind === input.kind) sender.isDefault = false;
					const row: MockMailSender = {
						...input,
						displayName: input.displayName.trim(),
						address,
						id: id ?? newId(),
						tenantId,
						domainId: domain.id,
					};
					if (previous) Object.assign(previous, row);
					else db.table('mailSenders').push(row);
					return mailSenderView(row, domain.status === 'verified');
				},
				['mailSenders'],
			);
		},
		removeSender(id) {
			return run(
				(tenantId) => {
					const row = senders(tenantId).find((sender) => sender.id === id);
					if (!row) throw missing();
					db.replace(
						'mailSenders',
						db.table('mailSenders').filter((candidate) => candidate !== row),
					);
				},
				['mailSenders'],
			);
		},
	};
}
