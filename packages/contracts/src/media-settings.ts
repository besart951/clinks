import { z } from 'zod';
import { mediaScope } from './media.ts';

export const mediaScopeParam = z.object({ scope: mediaScope });
const category = z.strictObject({
	id: z.uuidv7(),
	name: z.string().trim().min(1).max(120),
	archived: z.boolean(),
	filterable: z.boolean(),
});
export const librarySettings = z
	.strictObject({
		revision: z.int().nonnegative(),
		displayName: z.string().trim().max(100),
		internalLibrary: z.boolean(),
		publicCatalog: z.boolean(),
		personalAssignments: z.boolean(),
		sales: z.boolean(),
		minDays: z.int().min(1).max(3650),
		defaultDays: z.int().min(1).max(3650),
		maxDays: z.int().min(1).max(3650),
		categories: z.array(category).max(1000),
	})
	.refine((s) => s.minDays <= s.defaultDays && s.defaultDays <= s.maxDays, {
		path: ['defaultDays'],
		message: 'error.media.days',
	})
	.refine((s) => new Set(s.categories.map((c) => c.id)).size === s.categories.length, {
		path: ['categories'],
		message: 'error.validation',
	});
export type LibrarySettings = z.infer<typeof librarySettings>;
export function emptyLibrarySettings(): LibrarySettings {
	return {
		revision: 0,
		displayName: '',
		internalLibrary: false,
		publicCatalog: false,
		personalAssignments: false,
		sales: false,
		minDays: 1,
		defaultDays: 28,
		maxDays: 365,
		categories: [],
	};
}

export const storageTarget = z.enum(['postgres', 's3']);
export type StorageTarget = z.infer<typeof storageTarget>;
export const storageChange = z.strictObject({ target: storageTarget });
export const storageCopy = storageChange.extend({ id: z.uuidv7() });
export const storageInventory = z.object({
	active: storageTarget,
	available: z.object({ postgres: z.boolean(), s3: z.boolean() }),
	versions: z.array(
		z.object({
			id: z.uuid(),
			assetId: z.uuid(),
			title: z.string(),
			source: storageTarget,
			originalBytes: z.number().nullable(),
			captionBytes: z.number(),
			files: z.array(z.object({ name: z.string(), postgres: z.number().nullable(), s3: z.number().nullable() })),
			status: z.enum(['queued', 'running', 'ready', 'failed']).nullable(),
			completed: z.number(),
			total: z.number(),
		}),
	),
});
export type StorageInventory = z.infer<typeof storageInventory>;
