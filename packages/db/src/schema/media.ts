import type { ColumnType, Generated } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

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

export interface MediaTables {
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
}
