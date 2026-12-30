import type { MailDelivery, MailKind, MailMessage } from '@clinks/domain/mail';
import type { MediaScope } from '@clinks/domain/media';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

export type { MailKind } from '@clinks/domain/mail';
export type MailStatus = MailDelivery;
/** One DNS record of a sender domain as last checked: what CLinks expects, whether it is there, what was found. */
export interface DomainCheck {
	record: 'spf' | 'dkim' | 'dmarc';
	ok: boolean;
	found: string | null;
}
export type OutboxAttachment =
	| { inlineBase64: string; filename: string; contentType: string }
	| {
			documentId: string;
			filename: string;
			contentType: string;
			/** Checked before sending when given: archived invoices and reminders. */
			sha256?: string;
	  };

export interface MailTables {
	'auth.mailInboundAddresses': {
		localPart: string;
		tenantId: string;
		createdBy: string;
		active: Defaulted<boolean>;
		createdAt: Timestamp;
	};
	mailSuppressions: {
		tenantId: string;
		address: string;
		scope: 'all' | 'newsletter';
		reason: 'bounced' | 'unsubscribed' | 'complaint' | 'manual';
		createdAt: Timestamp;
	};
	mailDomains: {
		id: string;
		tenantId: string;
		domain: string;
		purpose: 'business' | 'newsletter';
		selector: string;
		dkimPublicKey: string;
		status: Defaulted<'pending' | 'verified' | 'failing'>;
		checks: Json<DomainCheck[], undefined>;
		checkedAt: Date | null;
		createdAt: Timestamp;
	};
	'auth.mailDomainKeys': { domainId: string; tenantId: string; privateKeyCiphertext: string };
	mailSenders: {
		id: string;
		tenantId: string;
		domainId: string;
		kind: 'business' | 'personal' | 'newsletter';
		address: string;
		displayName: string;
		replyTo: string | null;
		userId: string | null;
		signature: Defaulted<string>;
		isDefault: Defaulted<boolean>;
		createdAt: Timestamp;
	};
	mailOutbox: {
		id: string;
		tenantId: string;
		senderId: ColumnType<string | null, string | null | undefined, string | null>;
		kind: MailKind;
		mediaScope: Defaulted<MediaScope | null>;
		fromName: string;
		replyTo: string | null;
		recipient: string;
		subject: string;
		textBody: string;
		htmlBody: string;
		attachments: Json<OutboxAttachment[], undefined>;
		headers: Json<Record<string, string>, undefined>;
		partyId: string | null;
		campaignId: ColumnType<string | null, string | null | undefined, string | null>;
		status: Defaulted<MailStatus>;
		attempts: Defaulted<number>;
		error: string | null;
		messageId: string | null;
		createdAt: Timestamp;
		sentAt: Date | null;
	};
	'auth.mailRetention': {
		tenantId: string;
		checkedAt: Defaulted<Date>;
	};
	'auth.mailQueue': {
		outboxId: string;
		tenantId: string;
		dueAt: Defaulted<Date>;
		lockedUntil: Date | null;
	};
	mails: SyncedRow & {
		folder: string;
		sender: string;
		fromName: string;
		recipients: Json<MailMessage['to']>;
		subject: string;
		body: string;
		sentAt: ColumnType<Date, Date | string, Date | string>;
		isRead: boolean;
		starred: boolean;
		partyId: string | null;
		messageId: string | null;
		delivery: string | null;
		snoozedUntil: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	templates: SyncedRow & {
		name: string;
		subject: string;
		body: string;
	};
}
