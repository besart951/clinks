import type { ShiftWindow } from '@clinks/domain/spitex-capacity';
import type { MediaScope } from '@clinks/domain/media';
import type { MediaViewerTables } from './media-viewers.ts';
import type * as contracts from '@clinks/domain/contracts';
import type {
	BookingSettings,
	BookingType,
	BookingTypeAssignee,
	AvailabilityRule,
	AvailabilityOverride,
} from '@clinks/domain/booking';
import type { AppNotification } from '@clinks/domain/activity';
import type { ArrivalWindow } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { ContactLanguage, NewsletterStatus } from '@clinks/domain/contacts';
import type { StoredDocument } from '@clinks/domain/documents';
import type { Invoice, PhysioCase } from '@clinks/domain/invoices';
import type { Campaign, MailMessage } from '@clinks/domain/mail';
import type { Comment, Task } from '@clinks/domain/tasks';
import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import type { ClientStatus } from '@clinks/domain/client-status';
import type { LabelColor } from '@clinks/domain/contact-labels';
import type { InvoiceSettings } from '@clinks/domain/invoicing';
import type { WorkExtra } from '@clinks/domain/work-time';
import type { CareOrderItem } from '@clinks/domain/care-services';
import type { PointValue } from '@clinks/domain/physio-tariff';
import type { VitalLimitSet } from '@clinks/domain/care-record';
import type { PartyKind } from '@clinks/domain/party';
import type { AddressContext } from '@clinks/domain/party-addresses';
import type { ContactPointChannel, ContactPointContext } from '@clinks/domain/party-contact-points';
import type { BillingMode } from '@clinks/domain/party-facets';
import type { PartyLinkKind } from '@clinks/domain/party-links';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { MailDelivery } from '@clinks/domain/invoices';
import type { ColumnType, Generated, Insertable, Selectable, Updateable } from 'kysely';

/** Set by the database on insert, so optional when writing. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

export interface TenantTable {
	documentQuotaBytes: Defaulted<string>;
	logoDataUrl: string | null;
	address: Defaulted<{ street: string; houseNumber: string; zip: string; city: string }>;
	vatNumber: Defaulted<string>;
	iban: Defaulted<string>;
	qrIban: Defaulted<string>;
	invoiceSettings: Defaulted<InvoiceSettings>;
	appointmentMail: Defaulted<AppointmentMailSettings>;
	id: string;
	name: string;
	industry: 'physio' | 'spitex' | 'services';
	brandColor: Defaulted<string>;
	locale: Defaulted<string>;
	timeZone: Defaulted<string>;
	plan: Defaulted<string>;
	billingCycle: Defaulted<'monthly' | 'yearly'>;
	trialEndsAt: Date | null;
	enabledModules: Defaulted<string[]>;
	featureFlags: Defaulted<string[]>;
	onboardingCompleted: Defaulted<boolean>;
	requireTwoFactor: Defaulted<boolean>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface UserTable {
	avatarDataUrl: string | null;
	notificationPreferences: Defaulted<{
		inApp: boolean;
		email: boolean;
		push: boolean;
		digest: 'never' | 'daily' | 'weekly';
	}>;
	id: string;
	email: string;
	firstName: Defaulted<string>;
	lastName: Defaulted<string>;
	mailSignature: Defaulted<string>;
	avatarColor: Defaulted<string>;
	locale: Defaulted<string>;
	globalRole: 'super_administrator' | null;
	emailVerifiedAt: Date | null;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface RoleTable {
	id: string;
	tenantId: string;
	name: string;
	kind: 'administrator' | 'user' | 'custom';
	permissions: Defaulted<string[]>;
	/** The product template the role was made from (`spitex.care`), if any. */
	template: Defaulted<string | null>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface MembershipTable {
	platformAccess: Defaulted<boolean>;
	id: string;
	tenantId: string;
	userId: string;
	roleId: string;
	status: Defaulted<'active' | 'inactive'>;
	jobTitle: Defaulted<string>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface InvitationTable {
	id: string;
	tenantId: string;
	email: string;
	roleId: string;
	status: Defaulted<'pending' | 'accepted' | 'revoked'>;
	expiresAt: Date;
	invitedBy: string;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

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

export type MailKind = 'invoice' | 'reminder' | 'appointment' | 'personal' | 'campaign' | 'optin' | 'system';
export type MailStatus = MailDelivery;
export type ConsentSource = 'form' | 'manual' | 'import' | 'unsubscribe_link' | 'bounce';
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

/** A tenant's own bucket (auth schema): the secret is AES-GCM ciphertext, see apps/api `SecretBox`. */
export interface StorageConfigTable {
	id: string;
	tenantId: string;
	provider: 'infomaniak' | 'cloudflare' | 'custom';
	endpoint: string;
	region: string;
	bucket: string;
	accessKeyId: string;
	secretCiphertext: string;
	secretHint: string;
	pathStyle: boolean;
	locationAcknowledgedAt: Date | null;
	active: Defaulted<boolean>;
	lastCheckAt: Date | null;
	lastCheckOk: boolean | null;
	createdBy: string;
	createdAt: Timestamp;
	updatedAt: Timestamp;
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

interface SyncedRow {
	id: string;
	tenantId: string;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

// The pg driver expects JSON arrays as serialized JSON on writes.
type JsonInput<T> = T extends readonly unknown[] ? string : string | T;
type Json<T, Optional = never> = ColumnType<T, JsonInput<T> | Optional, JsonInput<T>>;

type SyncedComment = SyncedRow & {
	target: Json<Comment['target']>;
	authorId: string;
	body: string;
	mentions: Json<Comment['mentions']>;
};

type SyncedNote = SyncedRow & {
	kind: string;
	partyId: string;
	appointmentId: string | null;
	date: string;
	authorId: string;
	subjective: string;
	objective: string;
	assessment: string;
	plan: string;
};

type MediaRow = SyncedRow & { scope: import('@clinks/domain/media').MediaScope };
type MediaTime = ColumnType<Date, Date | string, Date | string>;
type MediaGrantRow = MediaRow & {
	viewerId: string;
	source: import('@clinks/domain/media-access').GrantSource;
	sourceId: string;
	mediaVersionId: string | null;
	playlistVersionId: string | null;
	startsAt: MediaTime;
	endsAt: MediaTime;
	revokedAt: Date | null;
};
type MediaDraftRow = MediaRow & {
	draft: Json<Record<string, unknown>>;
	currentVersionId: Defaulted<string | null>;
	blocked: Defaulted<boolean>;
};
type MediaPublicationRow = MediaRow & {
	details: Json<Record<string, unknown>>;
	publicListing: boolean;
	freePlayback: boolean;
	personalEligible: boolean;
	packageEligible: boolean;
};
export interface Database extends MediaViewerTables {
	'auth.mediaCheckoutRequests': {
		id: Generated<string>;
		tenantId: string;
		scope: MediaRow['scope'];
		requestId: string;
		orderId: string;
	};
	'auth.mediaOrders': MediaRow & {
		offerId: Generated<string>;
		legacyPurchaseSlot: Defaulted<string | null>;
		viewerId: string;
		offerVersionId: string;
		seller: string;
		paymentAccount: string;
		sessionRef: Defaulted<string | null>;
		checkoutUrl: Defaulted<string | null>;
		subscriptionRef: Defaulted<string | null>;
		status: Defaulted<import('@clinks/domain/media-orders').OrderStatus>;
		nextCheckAt: Timestamp;
		fullCheck: Defaulted<boolean>;
	};
	'auth.mediaSettlements': {
		id: string;
		tenantId: string;
		scope: MediaRow['scope'];
		orderId: string;
		paymentRef: string;
		chargeRef: string;
		startsAt: MediaTime;
		endsAt: MediaTime;
		refunded: boolean;
		receiptUrl: string | null;
	};
	'auth.mediaMerchants': {
		id: Generated<string>;
		tenantId: string;
		scope: MediaRow['scope'];
		seller: string;
		approved: Defaulted<boolean>;
		paymentAccount: string | null;
		checkoutApproved: Defaulted<boolean>;
	};
	mediaOffers: MediaRow & {
		practiceSubscription: Defaulted<boolean>;
		paused: Defaulted<boolean>;
		currentVersionId: string;
	};
	mediaOfferVersions: MediaRow & {
		offerId: string;
		merchantId: string;
		title: string;
		terms: string;
		amountRappen: number;
		unit: 'day' | 'month' | 'year';
		units: number;
		startsAt: Date | null;
		endsAt: Date | null;
	};
	mediaOfferItems: MediaRow & {
		offerVersionId: string;
		mediaVersionId: string | null;
		playlistVersionId: string | null;
		title: string;
	};
	'auth.mediaTrainings': MediaRow & {
		viewerId: string;
		programId: string;
		kind: 'personal' | 'subscription';
		snapshot: Json<Record<string, unknown>>;
		positionIndex: number;
		positionSeconds: number;
	};
	'auth.mediaGrants': MediaGrantRow;
	'auth.mediaGrantOperations': MediaRow & {
		actorId: string | null;
		grantId: string;
		command: Json<Record<string, unknown>>;
	};
	'auth.mediaTargets': MediaRow & { storage: 'postgres' | 's3' };
	'auth.mediaBlocks': MediaRow & { objectKey: string; part: number; bytes: Buffer };
	'auth.mediaCopies': MediaRow & {
		status: Defaulted<'queued' | 'running' | 'ready' | 'failed'>;
		completed: Defaulted<number>;
		total: Defaulted<number>;
		lease: Defaulted<string | null>;
		leaseUntil: Defaulted<Date | null>;
	};
	'auth.mediaUploads': MediaRow & {
		storage: Defaulted<'postgres' | 's3'>;
		libraryId: string;
		assetId: string;
		title: string;
		language: string;
		mime: string;
		sizeBytes: number;
		multipartId: string;
		partChecksums: Defaulted<Record<string, string>>;
		status: Defaulted<'uploading' | 'queued' | 'processing' | 'failed' | 'ready' | 'expired'>;
		expiresAt: Timestamp;
		leaseUntil: Defaulted<Date | null>;
		leaseId: Defaulted<string | null>;
		attempts: Defaulted<number>;
		failure: Defaulted<'invalid' | 'processing' | null>;
		originalRemoved: Defaulted<boolean>;
	};
	mediaEditorialAssets: MediaDraftRow;
	mediaPlaylists: MediaDraftRow;
	mediaVersionPublications: MediaPublicationRow & { assetId: string; sourceVersionId: string };
	mediaPlaylistVersions: MediaPublicationRow & { playlistId: string };
	mediaPlaylistEntries: MediaRow & {
		playlistVersionId: string;
		mediaVersionId: string;
		position: number;
		pauseSeconds: number;
		repetitions: number;
	};
	mediaCurrentPlanTargets: {
		tenantId: string;
		scope: import('@clinks/domain/media').MediaScope;
		planId: string;
		mediaVersionId: string | null;
		playlistVersionId: string | null;
	};
	mediaLibraries: MediaRow;
	mediaAssets: MediaRow & { libraryId: string };
	mediaVersions: MediaRow & { assetId: string; title: string; language: string; durationSeconds: number };
	'auth.mediaSources': MediaRow & { provider: string; providerRef: string };
	mediaLibrarySettings: MediaRow & {
		displayName: string;
		internalLibrary: boolean;
		publicCatalog: boolean;
		personalAssignments: boolean;
		sales: boolean;
		minDays: number;
		defaultDays: number;
		maxDays: number;
	};
	mediaCategories: MediaRow & { name: string; position: number; filterable: boolean; archived: boolean };

	bookingSettings: SyncedRow & Omit<BookingSettings, 'notifyEmails'> & { notifyEmails: Json<string[], undefined> };
	bookingTypes: SyncedRow & BookingType;
	bookingTypeAssignees: SyncedRow & BookingTypeAssignee;
	availabilityRules: SyncedRow & AvailabilityRule;
	availabilityOverrides: SyncedRow & AvailabilityOverride;
	'auth.bookingPublicRoutes': {
		tenantId: string;
		slug: string | null;
		enabled: boolean;
		publicToken: string;
		updatedAt: Timestamp;
	};
	'auth.bookingRecipients': { appointmentId: string; tenantId: string; email: string };
	'auth.bookingHolds': {
		id: string;
		tenantId: string;
		bookingTypeId: string;
		slots: Json<{ assigneeId: string; startsAt: string; endsAt: string }[]>;
		emailNormalized: string;
		payloadJson: Json<Record<string, unknown>>;
		confirmationCiphertext: Defaulted<string | null>;
		otpHash: Uint8Array;
		otpAttempts: Defaulted<number>;
		otpResendCount: Defaulted<number>;
		lastSentAt: Timestamp;
		ipHash: Defaulted<string | null>;
		expiresAt: Date;
		consumedAt: Defaulted<Date | null>;
		createdAt: Timestamp;
	};
	'auth.bookingSlotReservations': {
		id: string;
		tenantId: string;
		assigneeId: string;
		holdId: Defaulted<string | null>;
		appointmentId: Defaulted<string | null>;
		effectiveStart: Date;
		effectiveEnd: Date;
		expiresAt: Defaulted<Date | null>;
		releasedAt: Defaulted<Date | null>;
	};

	'auth.contractMail': {
		outboxId: string;
		tenantId: string;
		encryptedContent: string;
		attachmentContractId: string | null;
	};
	'auth.contractRequests': SyncedRow & {
		userId: string;
		operation: 'issue' | 'template' | 'version';
		requestId: string;
		payloadHash: Uint8Array;
	};
	contractTemplates: SyncedRow & {
		starterKey: Defaulted<string | null>;
		scope: contracts.ContractScope;
		kind: contracts.ContractTemplateKind;
		title: string;
		description: Defaulted<string>;
		locale: Defaulted<'de-CH' | 'en-US'>;
		signingOrder: Defaulted<contracts.SigningOrder>;
		requireOtp: Defaulted<boolean>;
		defaultExpiryHours: Defaulted<number>;
		allowRecipientDecline: Defaulted<boolean>;
		currentVersionId: Defaulted<string | null>;
		archived: Defaulted<boolean>;
	};
	contractTemplateVersions: {
		id: string;
		tenantId: string;
		templateId: string;
		versionNumber: number;
		documentJson: Json<contracts.ContractDocument | null, undefined>;
		basePdfObjectVersion: Defaulted<string | null>;
		basePdfObjectKey: Defaulted<string | null>;
		basePdfStorageId: Defaulted<string | null>;
		basePdfSha256: Defaulted<string | null>;
		basePdfPageCount: Defaulted<number | null>;
		basePdfSize: Defaulted<number | null>;
		signerRoles: Json<contracts.ContractSignerRole[]>;
		fields: Json<contracts.ContractFieldDefinition[]>;
		createdBy: Defaulted<string | null>;
		createdAt: Timestamp;
	};
	contracts: SyncedRow & {
		linkDocumentRequested: Defaulted<boolean>;
		practiceLogoDataUrl: Defaulted<string | null>;
		scope: contracts.ContractScope;
		kind: contracts.ContractTemplateKind;
		templateId: Defaulted<string | null>;
		templateVersionId: Defaulted<string | null>;
		partyId: string;
		title: string;
		locale: 'de-CH' | 'en-US';
		signingOrder: Defaulted<contracts.SigningOrder>;
		requireOtp: Defaulted<boolean>;
		allowRecipientDecline: Defaulted<boolean>;
		signingProvider: Defaulted<'ees_internal' | 'qes_external'>;
		providerExternalId: Defaulted<string | null>;
		snapshotJson: Json<contracts.ContractDocument | null, undefined>;
		basePdfObjectVersion: Defaulted<string | null>;
		basePdfObjectKey: Defaulted<string | null>;
		basePdfStorageId: Defaulted<string | null>;
		basePdfSha256: Defaulted<string | null>;
		fieldsSnapshot: Json<contracts.ContractFieldDefinition[]>;
		status: Defaulted<contracts.ContractStatus>;
		expiresAt: Date;
		completedAt: Defaulted<Date | null>;
		revokedAt: Defaulted<Date | null>;
		declinedAt: Defaulted<Date | null>;
		declineReason: Defaulted<string | null>;
		sealedPdfObjectVersion: Defaulted<string | null>;
		sealedPdfObjectKey: Defaulted<string | null>;
		sealedPdfStorageId: Defaulted<string | null>;
		sealedPdfSha256: Defaulted<string | null>;
		archivedPdfBytes: Defaulted<Uint8Array | null>;
		linkedDocumentId: Defaulted<string | null>;
		createdBy: Defaulted<string | null>;
	};
	contractSigners: {
		id: string;
		tenantId: string;
		contractId: string;
		roleKey: string;
		roleLabel: string;
		kind: 'external' | 'practice';
		signingOrder: Defaulted<number>;
		required: Defaulted<boolean>;
		partyId: Defaulted<string | null>;
		userId: Defaulted<string | null>;
		signerName: string;
		signerEmail: Defaulted<string | null>;
		status: Defaulted<contracts.ContractSignerStatus>;
		otpVerifiedAt: Defaulted<Date | null>;
		signedAt: Defaulted<Date | null>;
		declinedAt: Defaulted<Date | null>;
		declineReason: Defaulted<string | null>;
		place: Defaulted<string | null>;
		fieldValues: Json<contracts.ContractFieldValues | null, undefined>;
		ipHash: Defaulted<string | null>;
		userAgentHash: Defaulted<string | null>;
		remindedAt: Defaulted<Date | null>;
		delivery: Defaulted<'email' | 'link' | 'kiosk'>;
		createdAt: Timestamp;
		updatedAt: Timestamp;
	};
	contractAuditEvents: {
		id: string;
		tenantId: string;
		contractId: string;
		signerId: Defaulted<string | null>;
		eventType: contracts.ContractEventType;
		actorUserId: Defaulted<string | null>;
		ipHash: Defaulted<string | null>;
		meta: Json<Record<string, unknown>, undefined>;
		createdAt: Timestamp;
	};
	'auth.userSavedSignatures': {
		tenantId: string;
		userId: string;
		signature: Json<contracts.VectorSignatureStrokes | contracts.TypedSignature>;
		updatedAt: Timestamp;
	};
	'auth.contractOtpChallenges': {
		id: string;
		tenantId: string;
		contractSignerId: string;
		otpHash: Uint8Array;
		attempts: Defaulted<number>;
		resendCount: Defaulted<number>;
		lastSentAt: Date;
		expiresAt: Date;
		verifiedAt: Defaulted<Date | null>;
		createdAt: Timestamp;
	};
	syncAccess: { id: string; tenantId: string; userId: string; readPermissions: string[] };
	billingAccounts: { tenantId: string; customerId: string; status: Defaulted<string> };
	billingEvents: { id: string; tenantId: string; createdAt: Timestamp };
	planningRooms: { tenantId: string; state: Uint8Array; updatedAt: Timestamp };
	bankImports: {
		id: string;
		tenantId: string;
		fileName: string;
		kind: 'camt.053' | 'camt.054';
		sha256: string;
		documentId: string;
		importedAt: Date;
		importedBy: string | null;
		credits: number;
		booked: number;
		duplicates: number;
	};
	bankEntries: {
		id: string;
		tenantId: string;
		importId: string;
		bankRef: string;
		bookedOn: string;
		amount: number;
		currency: string;
		reference: string;
		debtor: string;
		info: string;
		status: 'booked' | 'open' | 'ignored';
		invoiceId: string | null;
	};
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
		checks: Defaulted<DomainCheck[]>;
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
		attachments: Defaulted<OutboxAttachment[]>;
		headers: Defaulted<Record<string, string>>;
		partyId: string | null;
		campaignId: ColumnType<string | null, string | null | undefined, string | null>;
		status: Defaulted<MailStatus>;
		attempts: Defaulted<number>;
		error: string | null;
		messageId: string | null;
		createdAt: Timestamp;
		sentAt: Date | null;
	};
	newsletterForms: {
		id: string;
		tenantId: string;
		token: string;
		title: string;
		intro: string;
		labels: Defaulted<string[]>;
		consentText: string;
		active: Defaulted<boolean>;
		createdAt: Timestamp;
		updatedAt: Timestamp;
	};
	newsletterRequests: {
		id: string;
		tenantId: string;
		formId: string;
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
	'auth.documentTextQueue': {
		documentId: string;
		tenantId: string;
		queuedAt: Defaulted<Date>;
		lockedUntil: Date | null;
	};
	'auth.weeklyPlanQueue': { tenantId: string; checkAfter: Timestamp };
	'auth.orderReviewQueue': { tenantId: string; checkAfter: Timestamp };
	'auth.orderNotices': SyncedRow & {
		userId: string;
		orderId: string;
		validUntil: string;
		threshold: number;
		retiredAt: Date | null;
	};
	'auth.mailRetention': {
		tenantId: string;
		checkedAt: Defaulted<Date>;
	};
	'auth.reportTaskChecks': { appointmentId: string; tenantId: string; dueAt: Date };
	'auth.appointmentReminders': {
		appointmentId: string;
		tenantId: string;
		dueAt: Date;
		lockedUntil: Date | null;
	};
	'auth.campaignQueue': {
		campaignId: string;
		tenantId: string;
		dueAt: Date;
		lockedUntil: Date | null;
	};
	'auth.mailQueue': {
		outboxId: string;
		tenantId: string;
		dueAt: Defaulted<Date>;
		lockedUntil: Date | null;
	};
	documentShares: {
		id: string;
		tenantId: string;
		documentId: string;
		createdBy: string | null;
		expiresAt: Date;
		revokedAt: Date | null;
		openCount: Defaulted<number>;
		openedAt: Date | null;
		createdAt: Timestamp;
	};
	invoiceSends: {
		id: string;
		tenantId: string;
		invoiceId: string;
		kind: 'invoice' | 'reminder';
		level: number | null;
		documentId: string;
		recipient: string;
		method: 'attachment' | 'link';
		sentAt: Date;
		sentBy: string | null;
		linkExpiresAt: Date | null;
		openedAt: Date | null;
		openCount: Defaulted<number>;
		outboxId: ColumnType<string | null, string | null | undefined, string | null>;
	};
	documentTrash: SyncedRow & { name: string; folderId: string | null; versionId: string; uploadedBy: string };
	documentVersions: {
		id: string;
		tenantId: string;
		documentId: string;
		objectKey: string;
		objectVersion: string;
		size: number;
		mimeType: string;
		authorId: string;
		/** The tenant's bucket the bytes live in; null for CLinks storage. */
		storageId: ColumnType<string | null, string | null | undefined, string | null>;
		createdAt: Timestamp;
	};
	folders: SyncedRow & {
		name: string;
		parentId: string | null;
	};
	documents: SyncedRow & {
		name: string;
		folderId: string | null;
		mimeType: string;
		size: number;
		dataUrl: string;
		targets: Json<StoredDocument['targets']>;
		uploadedBy: string;
		locked: Defaulted<boolean>;
		searchText: string | null;
	};
	invoices: SyncedRow & {
		number: string;
		kind: string;
		partyId: string;
		issueDate: string;
		dueDate: string;
		status: string;
		lines: Json<Invoice['lines']>;
		payments: Json<Invoice['payments']>;
		reminderLevel: Defaulted<number>;
		notes: string;
		appointmentIds: Json<Invoice['appointmentIds']>;
		serviceFrom: string | null;
		serviceTo: string | null;
		documentId: string | null;
		pdfSha256: string | null;
		reminders: Json<Invoice['reminders'], undefined>;
		physioCase: Json<PhysioCase | null, undefined>;
	};
	physio_tariff_settings: SyncedRow & {
		canton: string | null;
		gln: Defaulted<string>;
		zsr: Defaulted<string>;
		pointValues: Json<PointValue[]>;
	};
	expenses: SyncedRow & {
		date: string;
		description: string;
		supplier: string;
		category: string;
		amount: number;
		vatRate: number;
		receiptId: string | null;
		status: string;
	};
	tasks: SyncedRow & {
		reportVisitId: Defaulted<string | null>;
		reportRecipientId: Defaulted<string | null>;
		title: string;
		description: string;
		status: string;
		priority: string;
		assigneeIds: Json<Task['assigneeIds']>;
		dueDate: string | null;
		labels: Json<Task['labels']>;
		sortOrder: number;
		partyId: string | null;
		checklist: Json<Task['checklist']>;
	};
	contact_comments: SyncedComment;
	task_comments: SyncedComment;
	invoice_comments: SyncedComment;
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
	prescriptions: SyncedRow & {
		partyId: string;
		doctor: string;
		diagnosis: string;
		tariff: string;
		sessionsPrescribed: number;
		issuedOn: string;
		validUntil: string;
	};
	physio_notes: SyncedNote;
	spitex_notes: SyncedNote;
	time_entries: SyncedRow & {
		userId: string;
		appointmentId: string | null;
		date: string;
		minutes: number;
		description: string;
	};
	work_time_blocks: SyncedRow & {
		userId: string;
		date: string;
		startsAt: ColumnType<Date, Date | string, Date | string>;
		endsAt: ColumnType<Date | null, Date | string | null, Date | string | null>;
		kind: string;
		note: Defaulted<string>;
	};
	work_time_days: SyncedRow & {
		vacationRequestId: string | null;
		userId: string;
		date: string;
		kind: string;
		half: Defaulted<boolean>;
		note: Defaulted<string>;
		extras: Json<WorkExtra[]>;
	};
	work_time_weeks: SyncedRow & {
		userId: string;
		weekStart: string;
		status: string;
		decidedBy: string | null;
		decidedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	employee_target_times: SyncedRow & {
		userId: string;
		validFrom: string;
		weeklyTargetMinutes: number;
	};
	vacation_requests: SyncedRow & {
		userId: string;
		startsOn: string;
		endsOn: string;
		startsPm: boolean;
		endsAm: boolean;
		note: string;
		status: Defaulted<import('@clinks/domain/vacations').VacationStatus>;
		reason: Defaulted<string>;
		decidedBy: string | null;
		decidedAt: Date | null;
	};
	work_time_accounts: SyncedRow & {
		employedFrom: string | null;
		employedUntil: string | null;
		userId: string;
		year: number;
		vacationTenths: Defaulted<number>;
		carryoverVacationTenths: Defaulted<number>;
		carryoverMinutes: Defaulted<number>;
		startsOn: string | null;
		canton: string | null;
	};
	care_orders: SyncedRow & {
		partyId: string;
		doctor: Defaulted<string>;
		referrerPartyId: string | null;
		diagnoses: Defaulted<string>;
		validFrom: string;
		validUntil: string;
		assessedOn: string | null;
		items: Json<CareOrderItem[]>;
	};
	visit_services: SyncedRow & {
		appointmentId: string;
		partyId: string;
		userId: string;
		category: string;
		activity: string;
		minutes: number;
		outsideOrder: Defaulted<boolean>;
	};
	care_months: SyncedRow & {
		partyId: string;
		month: string;
		reason: Defaulted<string>;
		releasedBy: string | null;
		releasedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	care_goals: SyncedRow & {
		partyId: string;
		title: string;
		measures: Defaulted<string>;
		status: Defaulted<string>;
		note: Defaulted<string>;
	};
	medications: SyncedRow & {
		partyId: string;
		name: string;
		form: Defaulted<string>;
		doseMorning: Defaulted<string>;
		doseNoon: Defaulted<string>;
		doseEvening: Defaulted<string>;
		doseNight: Defaulted<string>;
		asNeeded: Defaulted<string>;
		handling: Defaulted<string>;
		prescribedBy: Defaulted<string>;
		validFrom: string;
		stoppedOn: string | null;
	};
	vital_limits: SyncedRow & {
		partyId: string;
		limits: Json<VitalLimitSet>;
	};
	vital_signs: SyncedRow & {
		partyId: string;
		appointmentId: string | null;
		measuredAt: ColumnType<Date, Date | string, Date | string>;
		measuredBy: string;
		systolic: number | null;
		diastolic: number | null;
		pulse: number | null;
		weightGrams: number | null;
		temperatureTenths: number | null;
		glucoseTenths: number | null;
		spo2: number | null;
		note: Defaulted<string>;
	};
	wounds: SyncedRow & {
		partyId: string;
		location: string;
		kind: Defaulted<string>;
		since: string | null;
		healedOn: string | null;
	};
	wound_entries: SyncedRow & {
		woundId: string;
		partyId: string;
		appointmentId: string | null;
		recordedAt: ColumnType<Date, Date | string, Date | string>;
		recordedBy: string;
		lengthMm: number | null;
		widthMm: number | null;
		condition: Defaulted<string>;
		material: Defaulted<string>;
		changeEveryDays: number | null;
		photoDocumentId: string | null;
	};
	spitex_visit_needs: SyncedRow & {
		weeklyPlan: Json<NonNullable<VisitNeed['weeklyPlan']> | null, undefined>;
		service: Defaulted<string | null>;
		durationOnly: Defaulted<boolean>;
		retired: Defaulted<boolean>;
		visitRules: Json<NonNullable<VisitNeed['visitRules']> | null, undefined>;
		partyId: string;
		title: string;
		notes: Defaulted<string>;
		startsOn: string;
		endsOn: string;
		weekdays: Json<VisitNeed['weekdays']>;
		intervalDays: number | null;
		intervalWeeks: number | null;
		startTime: string;
		durationMinutes: number;
		arrivalWindow: Json<ArrivalWindow | null>;
	};
	contact_label_groups: SyncedRow & {
		name: string;
		multiple: Defaulted<boolean>;
		role: PartyRole | null;
		position: Defaulted<number>;
		archived: Defaulted<boolean>;
	};
	contact_labels: SyncedRow & {
		groupId: string;
		name: string;
		color: Defaulted<LabelColor>;
		role: Defaulted<PartyRole | null>;
		position: Defaulted<number>;
		archived: Defaulted<boolean>;
	};
	parties: SyncedRow & {
		kind: PartyKind;
		displayName: Defaulted<string>;
		language: ContactLanguage | null;
		notes: Defaulted<string>;
		labels: Json<string[], undefined>;
		newsletter: Defaulted<NewsletterStatus>;
		newsletterEmail: string | null;
		newsletterConsentAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
		reminders: Defaulted<boolean>;
		archived: Defaulted<boolean>;
	};
	party_people: SyncedRow & {
		partyId: string;
		kind: Defaulted<'person'>;
		firstName: Defaulted<string>;
		lastName: Defaulted<string>;
		salutation: Defaulted<string>;
		title: Defaulted<string>;
		birthday: string | null;
		gender: Defaulted<string>;
	};
	party_organizations: SyncedRow & {
		partyId: string;
		kind: Defaulted<'organization'>;
		name: Defaulted<string>;
		legalForm: Defaulted<string>;
		uidNumber: Defaulted<string>;
		vatNumber: Defaulted<string>;
		industry: Defaulted<string>;
	};
	party_employments: SyncedRow & {
		personPartyId: string;
		organizationPartyId: string;
		roleTitle: Defaulted<string>;
		department: Defaulted<string>;
		startDate: string | null;
		endDate: string | null;
		isPrimary: Defaulted<boolean>;
	};
	party_contact_points: SyncedRow & {
		partyId: string;
		channel: ContactPointChannel;
		context: ContactPointContext;
		employmentId: string | null;
		value: Defaulted<string>;
		label: Defaulted<string>;
		isPrimary: Defaulted<boolean>;
	};
	party_addresses: SyncedRow & {
		partyId: string;
		context: AddressContext;
		employmentId: string | null;
		street: Defaulted<string>;
		houseNumber: Defaulted<string>;
		zip: Defaulted<string>;
		city: Defaulted<string>;
		country: Defaulted<string>;
		extra: Defaulted<string>;
		label: Defaulted<string>;
		isPrimary: Defaulted<boolean>;
	};
	party_roles: SyncedRow & {
		partyId: string;
		role: PartyRole;
		status: Defaulted<ClientStatus | null>;
	};
	client_facets: SyncedRow & {
		partyId: string;
		status: Defaulted<ClientStatus>;
		ahvNumber: Defaulted<string>;
		insuranceNumber: Defaulted<string>;
		billingMode: BillingMode | null;
		careLevel: Defaulted<string>;
		klvNote: Defaulted<string>;
		region: Defaulted<string>;
	};
	patient_facets: SyncedRow & {
		partyId: string;
		ahvNumber: Defaulted<string>;
		insuranceNumber: Defaulted<string>;
		billingMode: BillingMode | null;
		referralNote: Defaulted<string>;
	};
	employee_facets: SyncedRow & {
		partyId: string;
		userId: string | null;
		employeeNumber: Defaulted<string>;
		jobTitle: Defaulted<string>;
		department: Defaulted<string>;
		weeklyTargetMinutes: number | null;
		active: Defaulted<boolean>;
		gln: Defaulted<string>;
		zsr: Defaulted<string>;
	};
	finance_facets: SyncedRow & {
		partyId: string;
		debtorNumber: Defaulted<string>;
		creditorNumber: Defaulted<string>;
		iban: Defaulted<string>;
		paymentTermDays: number | null;
		vatNumber: Defaulted<string>;
		billingMode: BillingMode | null;
	};
	referrer_facets: SyncedRow & {
		partyId: string;
		glnNumber: Defaulted<string>;
		zsrNumber: Defaulted<string>;
		specialty: Defaulted<string>;
		institution: Defaulted<string>;
	};
	party_links: SyncedRow & {
		insurerOrganizationId: ColumnType<string | null, never, never>;
		partyId: string;
		linkedPartyId: string;
		kind: PartyLinkKind;
		role: PartyRole | null;
		note: Defaulted<string>;
	};
	spitex_week_releases: SyncedRow & {
		weekStart: string;
		releasedBy: string;
	};
	notifications: SyncedRow & {
		userId: string;
		kind: string;
		message: Json<AppNotification['message']>;
		href: string;
		isRead: boolean;
	};
	spitexWorkWindows: SyncedRow & { userId: string; weekStart: string; windows: Json<ShiftWindow[]> };
	spitexVisitReserves: SyncedRow & { sourceLabel: string | null };
	spitexReserveCandidates: Omit<SyncedRow, 'id'> & {
		id: Generated<string>;
		appointmentId: string;
		userId: string;
		position: number;
		status: Defaulted<import('@clinks/domain/spitex-reserve').ReserveCandidate['status']>;
	};
	appointments: SyncedRow & {
		preferredTimes: Json<{ start: string; end: string } | null, undefined>;
		durationOnly: Defaulted<boolean>;
		planWithdrawn: Defaulted<boolean>;
		visitOrigin: Json<{ date: string; revision: number; conflict?: boolean } | null, undefined>;
		reserveState: Defaulted<import('@clinks/domain/spitex-reserve').ReserveState | null>;
		bookingTypeId: Defaulted<string | null>;
		bookingSource: Defaulted<'internal' | 'online'>;
		bookingApprovalStatus: Defaulted<'pending' | 'approved' | 'declined' | null>;
		bookingMeta: Json<Record<string, unknown> | null, undefined>;
		title: string;
		kind: string;
		status: string;
		partyId: string | null;
		assigneeId: string | null;
		startsAt: ColumnType<Date, Date | string, Date | string>;
		endsAt: ColumnType<Date, Date | string, Date | string>;
		location: Defaulted<string>;
		notes: Defaulted<string>;
		seriesId: string | null;
		service: string | null;
		arrivalWindow: Json<ArrivalWindow | null>;
		billedInvoiceId: string | null;
		published: Defaulted<boolean>;
		remindedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	tenants: TenantTable;
	users: UserTable;
	roles: RoleTable;
	memberships: MembershipTable;
	invitations: InvitationTable;
	audit: AuditTable;
	'auth.credentials': CredentialTable;
	'auth.clientErrors': ClientErrorTable;
	'auth.rateLimits': RateLimitTable;
	teamMessages: {
		id: string;
		tenantId: string;
		authorId: string;
		recipientId: string | null;
		appointmentId: string | null;
		body: string;
		seen: string[];
		createdAt: Generated<Date>;
		updatedAt: Generated<Date>;
		revision: Generated<number>;
	};
	'auth.pushDevices': {
		familyId: string;
		userId: string;
		sealedToken: string;
		tokenHash: Uint8Array;
		locale: string;
		login: boolean;
		activity: boolean;
	};
	'auth.pushQueue': {
		id: Generated<string>;
		familyId: string;
		requestId: string | null;
		expiresAt: Date;
		nextAt: Timestamp;
	};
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
	'auth.storageConfigs': StorageConfigTable;
}

export type TenantRow = Selectable<TenantTable>;
export type UserRow = Selectable<UserTable>;
export type RoleRow = Selectable<RoleTable>;
export type MembershipRow = Selectable<MembershipTable>;
export type InvitationRow = Selectable<InvitationTable>;
export type NewTenant = Insertable<TenantTable>;
export type NewUser = Insertable<UserTable>;
export type UserUpdate = Updateable<UserTable>;
