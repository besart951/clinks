import type { MediaViewerTables } from './media-viewers.ts';
import type { MediaTables } from './schema/media.ts';
import type { BookingTables } from './schema/booking.ts';
import type { ContractsTables } from './schema/contracts.ts';
import type { TenancyTables } from './schema/tenancy.ts';
import type { PlannerTables } from './schema/planner.ts';
import type { FinanceTables } from './schema/finance.ts';
import type { MailTables } from './schema/mail.ts';
import type { NewsletterTables } from './schema/newsletter.ts';
import type { DocumentsTables } from './schema/documents.ts';
import type { SpitexTables } from './schema/spitex.ts';
import type { CalendarTables } from './schema/calendar.ts';
import type { ActivityTables } from './schema/activity.ts';
import type { ClinicalTables } from './schema/clinical.ts';
import type { TimeTables } from './schema/time.ts';
import type { PartiesTables } from './schema/parties.ts';
import type { AccessTables } from './schema/access.ts';
import type { MessagingTables } from './schema/messaging.ts';

export type {
	TenantTable,
	UserTable,
	RoleTable,
	MembershipTable,
	InvitationTable,
	TenantRow,
	UserRow,
	RoleRow,
	MembershipRow,
	InvitationRow,
	NewTenant,
	NewUser,
	UserUpdate,
} from './schema/tenancy.ts';
export type { MailKind, MailStatus, DomainCheck, OutboxAttachment } from './schema/mail.ts';
export type { ConsentSource } from './schema/newsletter.ts';
export type { StorageConfigTable } from './schema/documents.ts';
export type { AuditTable, ClientErrorTable } from './schema/activity.ts';
export type {
	CredentialTable,
	RateLimitTable,
	RecoveryCodeTable,
	OneTimePurpose,
	OneTimeTokenTable,
	RefreshTokenTable,
} from './schema/access.ts';

/** Composition of the SQL tables. Each module owns the types of its tables, including private auth rows. */
export interface Database
	extends
		MediaViewerTables,
		MediaTables,
		BookingTables,
		ContractsTables,
		TenancyTables,
		PlannerTables,
		FinanceTables,
		MailTables,
		NewsletterTables,
		DocumentsTables,
		SpitexTables,
		CalendarTables,
		ActivityTables,
		ClinicalTables,
		TimeTables,
		PartiesTables,
		AccessTables,
		MessagingTables {}
