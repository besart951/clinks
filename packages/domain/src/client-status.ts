/**
 * Where a Spitex client stands. Stored in `client_facets.status` and mirrored on the client role (`party_roles.status`); each status
 * says what may be planned, so a new status does not compile until it does.
 */
export const clientStatuses = ['inquiry', 'active', 'paused', 'hospital', 'ended'] as const;
export type ClientStatus = (typeof clientStatuses)[number];

export interface ClientStatusRule {
	/** New visits may be planned (a first visit for an inquiry, the care for an active client). */
	visits: boolean;
	/** A recurring need may be set up: only for clients in care. */
	needs: boolean;
	/** Offered when choosing a client; ended clients leave the pickers but keep their file. */
	offered: boolean;
}

export const clientStatusRules = {
	inquiry: { visits: true, needs: false, offered: true },
	active: { visits: true, needs: true, offered: true },
	paused: { visits: false, needs: false, offered: true },
	hospital: { visits: false, needs: false, offered: true },
	ended: { visits: false, needs: false, offered: false },
} as const satisfies Record<ClientStatus, ClientStatusRule>;

/** A client without a status (data from before statuses) counts as active. */
export const defaultClientStatus: ClientStatus = 'active';

export function isClientStatus(value: unknown): value is ClientStatus {
	return typeof value === 'string' && (clientStatuses as readonly string[]).includes(value);
}

export function canPlanVisit(status: ClientStatus | null | undefined): boolean {
	return clientStatusRules[status ?? defaultClientStatus].visits;
}

export function canPlanNeed(status: ClientStatus | null | undefined): boolean {
	return clientStatusRules[status ?? defaultClientStatus].needs;
}

export function isOffered(status: ClientStatus | null | undefined): boolean {
	return clientStatusRules[status ?? defaultClientStatus].offered;
}
