import type { MediaScope } from '@clinks/domain/media';
import type { Generated } from 'kysely';

interface ViewerRow {
	id: Generated<string>;
	tenantId: string;
	scope: MediaScope;
	createdAt: Generated<Date>;
}

export interface MediaViewerTables {
	'auth.mediaPlans': Omit<ViewerRow, 'id'> & {
		id: string;
		viewerId: string;
		instruction: string;
		startsOn: string;
		through: string;
		revoked: Generated<boolean>;
		revision: Generated<number>;
		positionIndex: number | null;
		positionSeconds: number | null;
	};
	'auth.mediaPlanItems': Omit<ViewerRow, 'createdAt' | 'id'> & {
		id: string;
		planId: string;
		position: number;
		grantId: string;
	};
	'auth.mediaPlanOperations': Omit<ViewerRow, 'id'> & {
		id: string;
		planId: string;
		actorId: string;
		digest: Uint8Array;
	};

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
