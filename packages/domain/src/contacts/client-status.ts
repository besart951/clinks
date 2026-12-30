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

type VisitTarget = { kind?: unknown; partyId?: unknown };
type NeedTarget = { partyId?: unknown; startsOn?: unknown; endsOn?: unknown };

/** Existing visits stay editable after a pause. Changing kind or client plans a new visit. */
export function newVisitClient(before: VisitTarget | null, after: VisitTarget) {
	if (after.kind !== 'spitex' || typeof after.partyId !== 'string') return;
	return before?.kind === 'spitex' && before.partyId === after.partyId ? undefined : after.partyId;
}

/** Recurring care is checked again whenever the client or period changes. */
export function changedNeedClient(before: NeedTarget | null, after: NeedTarget) {
	if (typeof after.partyId !== 'string') return;
	if (before?.partyId === after.partyId && before.startsOn === after.startsOn && before.endsOn === after.endsOn) return;
	return after.partyId;
}
