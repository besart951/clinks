import { expect, it, vi } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { authorizedTable } from '../../src/services/sync/policies.ts';
import { rejectWrite } from '../../src/services/sync/errors.ts';

const tenant = uuid();
const row = { id: uuid(), op: 'PATCH' as const, table: 'invoices' };
const allow = { grants: () => true, booked: () => true };

it('checks the write permission and the subscribed module independently for each operation', () => {
	const grants = vi.fn(() => true);
	const booked = vi.fn(() => true);
	expect(authorizedTable(row, tenant, { grants, booked })).toBe('invoices');
	expect(grants).toHaveBeenCalledWith('finance.write');
	expect(booked).toHaveBeenCalledWith('finance');
	for (const policy of [
		{ grants: () => false, booked },
		{ grants, booked: () => false },
	]) {
		expect(() => authorizedTable(row, tenant, policy)).toThrow('error.forbidden');
	}
});

it('rejects a different tenant and unrecognised tables before selecting a table policy', () => {
	expect(authorizedTable({ ...row, data: { tenant_id: tenant } }, tenant, allow)).toBe(row.table);
	expect(() => authorizedTable({ ...row, data: { tenant_id: uuid() } }, tenant, allow)).toThrow('error.forbidden');
	for (const table of ['unknown', 'constructor', '__proto__']) {
		expect(() => authorizedTable({ ...row, table }, tenant, allow)).toThrow('error.validation');
	}
});

it.each([
	['42501', 'error.forbidden'],
	['23505', 'error.conflict'],
	['23001', 'error.conflict'],
	['23P01', 'error.conflict'],
	['22P02', 'error.validation'],
])('translates PostgreSQL failure %s at the transaction boundary', (code, key) => {
	expect(() => rejectWrite({ code })).toThrow(key);
});

it('preserves unexpected errors for the HTTP error handler', () => {
	const failure = new Error('disconnected');
	expect(() => rejectWrite(failure)).toThrow(failure);
});
