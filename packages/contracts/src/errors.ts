import { z } from 'zod';

/** Every error carries a catalog key and the message already localized for the caller. */
export const errorResponse = z.object({
	error: z.object({
		code: z.string(),
		message: z.string(),
		fields: z.record(z.string(), z.string()).optional(),
	}),
});

export type ErrorResponse = z.infer<typeof errorResponse>;
