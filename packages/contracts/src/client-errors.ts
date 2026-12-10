import { z } from 'zod';

/**
 * An unhandled error of the web app. The app sends no user, tenant or form data; `path` is the route with ids
 * replaced. Longer texts are cut by the API instead of refused, so a report is never lost to its own size.
 */
export const clientErrorReport = z.strictObject({
	message: z.string().min(1).max(2_000),
	stack: z.string().max(20_000).default(''),
	path: z.string().max(500).default(''),
	version: z.string().max(100).default(''),
});
export type ClientErrorReport = z.input<typeof clientErrorReport>;

export const clientErrorGroup = z.object({
	id: z.uuid(),
	message: z.string(),
	stack: z.string(),
	path: z.string(),
	version: z.string(),
	userAgent: z.string(),
	count: z.number().int(),
	firstSeenAt: z.iso.datetime(),
	lastSeenAt: z.iso.datetime(),
});
export type ClientErrorGroup = z.infer<typeof clientErrorGroup>;
