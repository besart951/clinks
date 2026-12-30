import type { CampaignId, LabelId, MailId, PartyId, TemplateId, UserId } from '../shared/ids.ts';
import type { TenantOwned, Timestamp } from '../shared/records.ts';

// Mail messages, templates and newsletter campaigns.

export const mailKinds = ['invoice', 'reminder', 'appointment', 'personal', 'campaign', 'optin', 'system'] as const;
export type MailKind = (typeof mailKinds)[number];

/** Delivery state, shared by outbox, sent messages and invoice links. */
export const mailDeliveryStatuses = ['queued', 'sent', 'bounced', 'failed', 'suppressed'] as const;
export type MailDelivery = (typeof mailDeliveryStatuses)[number];

export const mailFolders = ['inbox', 'sent', 'drafts', 'archive'] as const;

export type MailFolder = (typeof mailFolders)[number];

export type MailMessage = TenantOwned<MailId> & {
	folder: MailFolder;
	from: string;
	fromName: string;
	to: string[];
	subject: string;
	body: string;
	sentAt: Timestamp;
	read: boolean;
	starred: boolean;
	/** «Später erinnern»: out of its folder until then; null or absent: not snoozed. */
	snoozedUntil?: Timestamp | null;
	partyId: PartyId | null;
	/** Set by the server: the Message-ID of mail sent through the outbox or filed from outside. */
	messageId: string | null;
	/** Set by the server for mail it sends: where the delivery stands; null for drafts and filed mail. */
	delivery: MailDelivery | null;
};

export type MailTemplate = TenantOwned<TemplateId> & {
	name: string;
	subject: string;
	body: string;
};

export const campaignStatuses = ['draft', 'review', 'approved', 'scheduled', 'sent'] as const;

export type CampaignStatus = (typeof campaignStatuses)[number];

export type Campaign = TenantOwned<CampaignId> & {
	name: string;
	subject: string;
	previewText: string;
	body: string;
	/** Who it reaches: subscribed contacts with these labels (any within a group, all groups). */
	audienceLabels: LabelId[];
	status: CampaignStatus;
	scheduledAt: Timestamp | null;
	sentAt: Timestamp | null;
	approvedBy: UserId | null;
	/** Who sent it to review; with more than one person writing mail, someone else approves. */
	submittedBy: UserId | null;
	/** Set by the server: audience at sending, handed over, bounced and unsubscribed through this campaign. */
	stats: CampaignStats;
};

export interface CampaignStats {
	recipients: number;
	sent: number;
	bounced: number;
	unsubscribes: number;
}
