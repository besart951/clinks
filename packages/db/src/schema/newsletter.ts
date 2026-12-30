import type { Campaign } from '@clinks/domain/mail';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';
export type ConsentSource = 'form' | 'manual' | 'import' | 'unsubscribe_link' | 'bounce';

export interface NewsletterTables {
	newsletterForms: {
		id: string;
		tenantId: string;
		token: string;
		title: string;
		intro: string;
		labels: Json<string[], undefined>;
		consentText: string;
		active: Defaulted<boolean>;
		createdAt: Timestamp;
		updatedAt: Timestamp;
	};
	newsletterRequests: {
		id: string;
		tenantId: string;
		formId: string;
		consentText: string | null;
		firstName: string;
		lastName: string;
		email: string;
		ipHash: string | null;
		createdAt: Timestamp;
	};
	newsletterConsents: {
		email: Defaulted<string>;
		id: string;
		tenantId: string;
		partyId: string;
		status: 'subscribed' | 'unsubscribed';
		source: ConsentSource;
		consentText: Defaulted<string>;
		note: Defaulted<string>;
		ipHash: string | null;
		actorId: string | null;
		campaignId: string | null;
		createdAt: Timestamp;
	};
	'auth.campaignQueue': {
		campaignId: string;
		tenantId: string;
		dueAt: Date;
		lockedUntil: Date | null;
	};
	campaigns: SyncedRow & {
		name: string;
		subject: string;
		previewText: string;
		body: string;
		audienceLabels: Json<Campaign['audienceLabels'], undefined>;
		status: Defaulted<string>;
		scheduledAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
		sentAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
		approvedBy: string | null;
		stats: Json<Campaign['stats'], undefined>;
		submittedBy: string | null;
	};
}
