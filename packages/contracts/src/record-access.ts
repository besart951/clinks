import { z } from 'zod';

/** The files whose opening is logged: they hold health data. */
export const recordFiles = ['patient', 'client'] as const;
export type RecordFile = (typeof recordFiles)[number];

/**
 * Files a device opened. The app reads them from its local database, so the device reports the opening; one that
 * happened offline arrives later with the time it happened.
 */
export const filesOpenedInput = z.strictObject({
	entries: z
		.array(z.strictObject({ partyId: z.uuid(), file: z.enum(recordFiles), openedAt: z.iso.datetime() }))
		.min(1)
		.max(50),
});
export type FilesOpenedInput = z.infer<typeof filesOpenedInput>;

export const filesOpenedResponse = z.object({ recorded: z.number().int() });
export type FilesOpenedResponse = z.infer<typeof filesOpenedResponse>;
