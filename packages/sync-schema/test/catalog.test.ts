import { expect, it } from 'vitest';
import { clientTables } from '../src/client-schema.ts';
import type { Column } from '../src/tables.ts';
import {
	bookingTables,
	isSyncedTable,
	localRecordTables,
	localTableNames,
	readOnlyColumns,
	serverColumns,
	syncedTables,
} from '../src/tables.ts';

it('keeps managed booking rows and read-only projections outside the upload registry', () => {
	const managed = [...Object.keys(bookingTables), ...Object.keys(readOnlyColumns)];
	expect(new Set(localTableNames).size).toBe(localTableNames.length);
	for (const table of managed) {
		expect(localTableNames).toContain(table);
		expect(isSyncedTable(table)).toBe(false);
	}
	for (const table of Object.keys(syncedTables)) expect(isSyncedTable(table)).toBe(true);
});

it('maps each field and column exactly once and resolves every reference in the local schema', () => {
	for (const [name, table] of Object.entries(localRecordTables)) {
		const columns: readonly Column[] = [...serverColumns, ...table.columns];
		for (const key of ['column', 'field'] as const) {
			const keys = ['id', ...columns.map((column) => column[key])];
			expect(new Set(keys).size, name + ' ' + key).toBe(keys.length);
		}
		for (const column of columns) {
			if (column.references) expect(localTableNames, name + '.' + column.column).toContain(column.references);
		}
	}
});

it('preserves registration order and SQLite column types for both client generators', () => {
	expect(clientTables.map((table) => table.name)).toEqual(localTableNames);
	for (const table of clientTables) {
		const name = table.name;
		const projection = Object.hasOwn(readOnlyColumns, name);
		expect(table.tenantIndex, name).toBe(!projection);
		if (projection) {
			const expected = readOnlyColumns[name as keyof typeof readOnlyColumns];
			expect(
				table.columns.map((c) => c.name),
				name,
			).toEqual(expected);
			for (const field of table.columns) expect(field.type).toBe(field.name === 'is_primary' ? 'integer' : 'text');
		} else {
			const record = localRecordTables[name as keyof typeof localRecordTables];
			const fields = [...serverColumns, ...record.columns];
			expect(table.columns, name).toEqual(
				fields.map(({ column, type }) => ({
					name: column,
					type: type === 'boolean' || type === 'integer' ? 'integer' : type === 'real' ? 'real' : 'text',
				})),
			);
		}
	}
});
