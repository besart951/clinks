import { z } from 'zod';
import { mediaScope } from './media.ts';
import { editorialKind, viewerTranslations, mediaCover } from './media-editorial.ts';
export const catalogContext = z.strictObject({ tenantId: z.uuid(), scope: mediaScope });
export const catalogItemParam = catalogContext.extend({ kind: editorialKind, id: z.uuid() });
export const catalogQuery = z.object({
	q: z.string().trim().max(120).default(''),
	category: z.uuid().optional(),
	language: z.string().min(2).max(35).optional(),
	page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export type CatalogQuery = z.infer<typeof catalogQuery>;
export const pageSize = 24;
export const catalogItem = z.object({
	id: z.uuid(),
	kind: editorialKind,
	cover: mediaCover.nullish(),
	translations: viewerTranslations,
	title: z.string(),
	language: z.string(),
	durationSeconds: z.int().nonnegative(),
	free: z.boolean(),
	poster: z.boolean(),
});
export type CatalogItem = z.infer<typeof catalogItem>;
export const catalogPage = z.object({
	practice: z.string(),
	name: z.string(),
	sales: z.boolean(),
	bookingUrl: z.string().nullable(),
	categories: z.array(z.object({ id: z.uuid(), name: z.string() })),
	languages: z.array(z.string()),
	items: z.array(catalogItem),
	nextPage: z.int().nullable(),
});
export type CatalogPage = z.infer<typeof catalogPage>;
export const catalogClip = z.object({
	versionId: z.uuid(),
	cover: mediaCover.nullish(),
	translations: viewerTranslations,
	title: z.string(),
	instructions: z.string(),
	entryId: z.uuidv7().optional(),
	pauseSeconds: z.int().nonnegative(),
	repetitions: z.int().positive(),
});
export const catalogDetail = catalogItem.extend({
	instructions: z.string(),
	clips: z.array(catalogClip),
	trailer: catalogClip.nullable(),
	restrictedEntries: z.int().nonnegative(),
});
export type CatalogDetail = z.infer<typeof catalogDetail>;
export function catalogPath(tenantId: string, scope: string) {
	return '/public/media/' + encodeURIComponent(tenantId) + '/' + encodeURIComponent(scope) + '/catalog';
}
