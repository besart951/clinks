import { z } from 'zod';
import { contractFieldTypes } from '@clinks/domain/contracts';
import { key, title, short } from './common.ts';
const signature = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('typed'), name: z.string().trim().min(1).max(120) }),
	z
		.object({
			kind: z.literal('drawn'),
			strokes: z
				.array(
					z
						.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }))
						.min(1)
						.max(4000),
				)
				.min(1)
				.max(96),
		})
		.refine((s) => s.strokes.reduce((n, line) => n + line.length, 0) <= 4000),
]);
export const contractValues = z.record(key, z.union([z.string().max(2000), z.boolean(), signature]));
const overlay = z
	.object({
		pageIndex: z.int().min(0).max(49),
		xPct: z.number().min(0).max(100),
		yPct: z.number().min(0).max(100),
		widthPct: z.number().positive().max(100),
		heightPct: z.number().positive().max(100),
	})
	.refine((r) => r.xPct + r.widthPct <= 100.001 && r.yPct + r.heightPct <= 100.001);
export const field = z.object({
	id: key,
	type: z.enum(contractFieldTypes),
	roleKey: key,
	label: title,
	required: z.boolean(),
	placeholder: short.optional(),
	overlay: overlay.optional(),
});
export const signerRole = z.object({
	key,
	label: title,
	kind: z.enum(['external', 'practice']),
	order: z.int().min(1).max(100),
	required: z.boolean(),
});
export const savedSignature = z.object({ signature });
