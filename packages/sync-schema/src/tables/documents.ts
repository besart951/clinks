import { text, type SyncedTable } from './columns.ts';

export const documentTables = {
	folders: {
		read: 'documents.read',
		write: 'documents.write',
		audit: null,
		columns: [
			text('name', 'name'),
			{ column: 'parent_id', field: 'parentId', type: 'uuid', nullable: true, references: 'folders' },
		],
	},
	documents: {
		read: 'documents.read',
		write: 'documents.write',
		audit: 'document',
		columns: [
			text('name', 'name'),
			{ column: 'folder_id', field: 'folderId', type: 'uuid', nullable: true, references: 'folders' },
			text('mime_type', 'mimeType'),
			{ column: 'size', field: 'size', type: 'integer' },
			text('data_url', 'dataUrl'),
			{ column: 'targets', field: 'targets', type: 'json' },
			{ column: 'uploaded_by', field: 'uploadedBy', type: 'uuid', references: 'users' },
			{ column: 'locked', field: 'locked', type: 'boolean', serverSet: true },
			// Read by the server from the file (services/documents/search-text.ts), for the full-text search.
			{ column: 'search_text', field: 'searchText', type: 'text', nullable: true, optional: true, serverSet: true },
		],
	},
} as const satisfies Record<string, SyncedTable>;
