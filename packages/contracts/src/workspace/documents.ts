import { z } from 'zod';
import { maxDocumentBytes } from '../documents.ts';
import { folderSchema } from '../forms/documents.ts';
import { count, id, text } from './fields.ts';

const attachment = z.object({ kind: z.enum(['party', 'task', 'invoice', 'expense']), id });
export const documentSchemas = {
	folders: folderSchema.extend({ parentId: id.nullable() }),
	documents: z.object({
		name: text.min(1),
		folderId: id.nullable(),
		mimeType: text,
		size: count.max(maxDocumentBytes),
		dataUrl: z.union([
			text.startsWith('data:').max(4 * Math.ceil(maxDocumentBytes / 3) + 256),
			text.regex(/^version:[0-9a-f-]{36}$/u),
		]),
		targets: z.array(attachment),
		uploadedBy: id,
	}),
};
