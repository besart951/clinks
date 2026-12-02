import type { MediaScope } from '@clinks/domain/media';
import type { Generated } from 'kysely';

interface ViewerRow {
	id: Generated<string>;
	tenantId: string;
	scope: MediaScope;
	createdAt: Generated<Date>;
}

export interface MediaViewerTables {
	'auth.mediaViewers': ViewerRow & {
		email: string | null;
		userId: string | null;
		partyId: string | null;
		verifiedAt: Date | null;
		revision: Generated<number>;
		updatedAt: Generated<Date>;
	};
	'auth.mediaViewerTickets': ViewerRow & {
		email: string;
		partyId: string | null;
		purpose: 'invite' | 'code';
		parentId: string | null;
		digest: Uint8Array;
		attempts: Generated<number>;
		expiresAt: Date;
		usedAt: Date | null;
	};
	'auth.mediaViewerSessions': ViewerRow & {
		viewerId: string;
		digest: Uint8Array;
		expiresAt: Date;
		accountFamilyId: string | null;
		accountUserId: string | null;
	};
}
