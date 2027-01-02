import {
	localTableNames,
	localRecordTables,
	readOnlyColumns,
	serverColumns,
	type ColumnType,
	type LocalTableName,
} from './tables.ts';

const sqliteType: { [type in ColumnType]: 'text' | 'integer' | 'real' } = {
	text: 'text',
	uuid: 'text',
	timestamp: 'text',
	date: 'text',
	json: 'text',
	integer: 'integer',
	real: 'real',
	boolean: 'integer',
};

export interface ClientTable {
	name: LocalTableName;
	columns: readonly { name: string; type: 'text' | 'integer' | 'real' }[];
	tenantIndex: boolean;
}

function record(name: LocalTableName): name is keyof typeof localRecordTables {
	return Object.hasOwn(localRecordTables, name);
}

/** The TypeScript and Dart generators project the same ordered SQLite columns, including restricted views. */
export const clientTables: readonly ClientTable[] = localTableNames.map((name): ClientTable => {
	if (record(name)) {
		const fields = [...serverColumns, ...localRecordTables[name].columns];
		return {
			name,
			tenantIndex: true,
			columns: fields.map((column) => ({ name: column.column, type: sqliteType[column.type] })),
		};
	}
	return {
		name,
		tenantIndex: false,
		columns: readOnlyColumns[name].map((column) => ({
			name: column,
			type: column === 'is_primary' ? 'integer' : 'text',
		})),
	};
});
