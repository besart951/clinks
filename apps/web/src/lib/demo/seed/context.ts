import { toCalendarDate } from '@clinks/domain/dates';
import { newId, type PartyId } from '@clinks/domain/ids';
import type { RecordMeta } from '@clinks/domain/records';
import type { Address } from '@clinks/domain/address';
import { emptySnapshot, type Snapshot, type TableName, type Tables } from '../../data/database.ts';

/** Same demo data on every reset, shifted so that "today" is always the current day. */
export function mulberry32(seed: number) {
	let state = seed;
	return function next() {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
	};
}

export const demoPassword = 'demo1234';

export interface SeedContext {
	random: () => number;
	now: Date;
	today: string;
	snapshot: Snapshot;
	/** Free-form label names (e.g. «Newsletter», «Demo») to ensure under «Etiketten». */
	extraLabels: Map<PartyId, string[]>;
	/** Insurer company name by partyId, linked to organization parties at the end (`seedInsurers`). */
	insurers: Map<PartyId, string>;
	/** Primary address by partyId for location formatting in seed helpers. */
	addresses: Map<PartyId, Address>;
	/** Primary email by partyId for mail seeding. */
	emails: Map<PartyId, string>;
}

export function pick<T>(context: SeedContext, values: readonly T[]): T {
	return values[Math.floor(context.random() * values.length)];
}

export function between(context: SeedContext, min: number, max: number): number {
	return min + Math.floor(context.random() * (max - min + 1));
}

export function id<T extends string>(context: SeedContext): T {
	return newId<T>(
		context.now.getTime() - 86_400_000 * 30 + Math.floor(context.random() * 86_400_000 * 30),
		context.random,
	);
}

export function add<Name extends TableName>(
	context: SeedContext,
	table: Name,
	row: Omit<Tables[Name], keyof RecordMeta> & { id?: Tables[Name]['id'] },
): Tables[Name] {
	const created = new Date(context.now.getTime() - between(context, 1, 60) * 86_400_000).toISOString();
	const record = { id: id(context), ...row, revision: 1, createdAt: created, updatedAt: created } as Tables[Name];
	(context.snapshot[table] as Tables[Name][]).push(record);
	return record;
}

export function seedContext(now: Date, seed: number): SeedContext {
	return {
		random: mulberry32(seed),
		now,
		today: toCalendarDate(now),
		snapshot: emptySnapshot(),
		extraLabels: new Map(),
		insurers: new Map(),
		addresses: new Map(),
		emails: new Map(),
	};
}
