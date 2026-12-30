import type { AuditEntryId, NotificationId, UserId } from '../shared/ids.ts';
import type { TenantOwned } from '../shared/records.ts';

// Notifications and the audit log.

export type NotificationKind = 'mention' | 'assignment' | 'invoice' | 'appointment' | 'plan' | 'system';

export type AppNotification = TenantOwned<NotificationId> & {
	userId: UserId;
	kind: NotificationKind;
	/** Translation key and parameters so the text follows the reader's language. */
	message: { key: string; params: { [name: string]: string } };
	href: string;
	read: boolean;
};

export type AuditTargetKind =
	| 'party'
	| 'party_role'
	| 'party_link'
	| 'party_facet'
	| 'appointment'
	| 'invoice'
	| 'expense'
	| 'task'
	| 'document'
	| 'mail'
	| 'campaign'
	| 'membership'
	| 'invitation'
	| 'role'
	| 'tenant'
	| 'note'
	| 'prescription'
	| 'plan'
	| 'work_week'
	| 'vacation_request'
	| 'work_account'
	| 'target_time'
	| 'care_order'
	| 'care_month'
	| 'tariff_settings'
	| 'care_goal'
	| 'medication'
	| 'vital_limits'
	| 'wound'
	| 'session';

export type AuditEntry = TenantOwned<AuditEntryId> & {
	actorId: UserId;
	action: string;
	target: { kind: AuditTargetKind; id: string; label: string };
};
