import { z } from 'zod';
import type { ContractDocument } from '@clinks/domain/contracts';
const scalar = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);
const attrs = z
	.record(z.string().max(64), z.union([scalar, z.array(scalar).max(32)]))
	.refine((a) => Object.keys(a).length <= 32);
export const documentLayout = z.object({
	margin: z.number().min(18).max(140).optional(),
	header: z.string().max(300).optional(),
	footer: z.boolean().optional(),
	showLogo: z.boolean().optional(),
});
const mark = z.strictObject({ type: z.enum(['bold', 'italic', 'underline']), attrs: attrs.optional() });
const nodeKinds = [
	'doc',
	'heading',
	'paragraph',
	'text',
	'bulletList',
	'orderedList',
	'listItem',
	'table',
	'tableRow',
	'tableHeader',
	'tableCell',
	'horizontalRule',
	'pageBreak',
	'hardBreak',
	'contractField',
	'placeholder',
] as const;
const documentNode = z.strictObject({
	type: z.enum(nodeKinds),
	text: z.string().max(100000).optional(),
	attrs: attrs.optional(),
	marks: z.array(mark).max(8).optional(),
	content: z.array(z.unknown()).max(5000).optional(),
});
// Validate the tree iteratively so a deeply nested untrusted document cannot exhaust the server stack.
export const documentJson = z
	.object({
		type: z.literal('doc'),
		attrs: attrs.refine((a) => documentLayout.safeParse(a).success).optional(),
		content: z.array(z.unknown()).max(5000),
	})
	.superRefine((doc, ctx) => {
		const pending = doc.content.map((node) => ({ node, depth: 1 }));
		let count = 0;
		while (pending.length) {
			const next = pending.pop()!;
			const n = documentNode.safeParse(next.node);
			if (!n.success || ++count > 5000 || next.depth > 30 || (n.data.type === 'text' && !n.data.text)) {
				ctx.addIssue({ code: 'custom', message: 'Invalid document tree' });
				return;
			}
			if (n.data.content) for (const child of n.data.content) pending.push({ node: child, depth: next.depth + 1 });
		}
	})
	.transform((d) => d as ContractDocument);
export const docxResult = z.object({ documentJson, warnings: z.array(z.string()) });
