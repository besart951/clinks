import type { ColumnType } from 'kysely';
import type { Defaulted, Timestamp } from './columns.ts';

export interface CredentialTable {
	userId: string;
	passwordHash: string;
	totpSecret: Uint8Array | null;
	totpEnabledAt: Date | null;
	totpLastStep: ColumnType<string | null, number | string | null | undefined, number | string | null>;
	failedAttempts: Defaulted<number>;
	lockedUntil: Date | null;
	passwordChangedAt: Timestamp;
}

/** One fixed window of a rate limit; `key` is a hash of the limit's name and subject. */
export interface RateLimitTable {
	key: Uint8Array;
	count: number;
	resetAt: Date;
}

export interface RecoveryCodeTable {
	id: string;
	userId: string;
	codeHash: Uint8Array;
	usedAt: Date | null;
}

export type OneTimePurpose =
	| 'verify_email'
	| 'reset_password'
	| 'invitation'
	| 'two_factor'
	| 'invoice_link'
	| 'newsletter_optin'
	| 'document_share'
	| 'contract_sign'
	| 'booking_manage';

export interface OneTimeTokenTable {
	id: string;
	purpose: OneTimePurpose;
	userId: string | null;
	invitationId: string | null;
	appointmentId: Defaulted<string | null>;
	seriesId: Defaulted<string | null>;
	tenantId: string | null;
	invoiceSendId: ColumnType<string | null, string | null | undefined, string | null>;
	newsletterRequestId: ColumnType<string | null, string | null | undefined, string | null>;
	contractSignerId: ColumnType<string | null, string | null | undefined, string | null>;
	contractSignatureHash: ColumnType<Uint8Array | null, Uint8Array | null | undefined, Uint8Array | null>;
	documentShareId: ColumnType<string | null, string | null | undefined, string | null>;
	tokenHash: Uint8Array;
	attempts: Defaulted<number>;
	expiresAt: Date;
	usedAt: Date | null;
	createdAt: Timestamp;
}

export interface RefreshTokenTable {
	id: string;
	familyId: string;
	userId: string;
	tenantId: string | null;
	tokenHash: Uint8Array;
	device: Defaulted<string>;
	ip: string | null;
	expiresAt: Date;
	replacedAt: Date | null;
	revokedAt: Date | null;
	createdAt: Timestamp;
}

export interface AccessTables {
	'auth.credentials': CredentialTable;
	'auth.rateLimits': RateLimitTable;
	'auth.phoneLinks': {
		id: string;
		userId: string;
		tokenHash: Uint8Array;
		expiresAt: Date;
		pendingFamily: string | null;
		pendingKey: string | null;
		pendingLabel: string | null;
		codeHashes: string[] | null;
	};
	'auth.phoneDevices': {
		id: string;
		userId: string;
		familyId: string;
		publicKey: string;
		label: string;
		revokedAt: Date | null;
	};
	'auth.phoneRequests': {
		id: string;
		userId: string;
		nonce: string;
		numberHash: Uint8Array;
		browserHash: Uint8Array;
		label: string;
		attempts: number;
		state: 'pending' | 'approved' | 'denied';
		expiresAt: Date;
	};
	'auth.recoveryCodes': RecoveryCodeTable;
	'auth.oneTimeTokens': OneTimeTokenTable;
	'auth.refreshTokens': RefreshTokenTable;
}
