import { z } from 'zod';
export const id = z.object({ id: z.uuid() });
export const token = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) });
export const none = { description: 'Done' };
export const pdf = {
	description: 'Contract PDF',
	content: { 'application/pdf': { schema: { type: 'string' as const, format: 'binary' } } },
};
export const pdfResponse = (bytes: Uint8Array) =>
	new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': 'inline',
			'Cache-Control': 'private, no-store',
		},
	});

export const tags = ['contracts'];
