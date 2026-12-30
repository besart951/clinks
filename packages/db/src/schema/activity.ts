import type { AppNotification } from '@clinks/domain/activity';
import type { Comment } from '@clinks/domain/tasks';
import type { Generated } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

export interface AuditTable {
	id: string;
	tenantId: string | null;
	actorId: string | null;
	action: string;
	target: Defaulted<string>;
	meta: Defaulted<Record<string, unknown>>;
	ip: string | null;
	createdAt: Timestamp;
}

/** An unhandled error of the web app, grouped by fault and app version. */
export interface ClientErrorTable {
	id: Generated<string>;
	fingerprint: Uint8Array;
	appVersion: string;
	message: string;
	stack: Defaulted<string>;
	path: Defaulted<string>;
	userAgent: Defaulted<string>;
	count: Defaulted<number>;
	firstSeenAt: Timestamp;
	lastSeenAt: Timestamp;
}

type SyncedComment = SyncedRow & {
	target: Json<Comment['target']>;
	authorId: string;
	body: string;
	mentions: Json<Comment['mentions']>;
};

export interface ActivityTables {
	contact_comments: SyncedComment;
	task_comments: SyncedComment;
	invoice_comments: SyncedComment;
	notifications: SyncedRow & {
		userId: string;
		kind: string;
		message: Json<AppNotification['message']>;
		href: string;
		isRead: boolean;
	};
	audit: AuditTable;
	'auth.clientErrors': ClientErrorTable;
}
