import type { TenantId } from './ids.ts';

// What every stored record has: its id, revision and timestamps, and the tenant it belongs to.

/** An ISO-8601 timestamp such as 2026-11-21T08:30:00.000Z. */
export type Timestamp = string;

/** A calendar date such as 2026-11-21. */
export type CalendarDate = string;

/** Money in Swiss Rappen, so 1 CHF = 100. */
export type Rappen = number;

export type RecordMeta<Key extends string = string> = {
	id: Key;
	revision: number;
	createdAt: Timestamp;
	updatedAt: Timestamp;
};

export type TenantOwned<Key extends string = string> = RecordMeta<Key> & {
	tenantId: TenantId;
};
