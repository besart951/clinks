import type { Generated } from 'kysely';
import type { Timestamp } from './columns.ts';

export interface MessagingTables {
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
}
