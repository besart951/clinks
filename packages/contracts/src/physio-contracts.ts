import { z } from 'zod';

const shortText = z.string().trim().min(1).max(120);
export const contractContent = z.object({ title: shortText, body: z.string().trim().min(1).max(16_000) });
export const contractCreate = contractContent.extend({ requestId: z.uuid().transform((s) => s.toLowerCase()) });
export const contractTemplate = contractContent.extend({ id: z.uuid(), revision: z.int().positive() });
export const templateUpdate = contractContent.extend({ revision: z.int().positive() });
export const patientContract = z.object({
	id: z.uuid(),
	title: shortText,
	patientName: z.string(),
	practiceName: z.string(),
	issuedAt: z.iso.datetime(),
	expiresAt: z.iso.datetime(),
	signedAt: z.iso.datetime().nullable(),
	status: z.enum(['pending', 'expired', 'signed', 'revoked']),
});
export const tokenInput = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) });
export const issuedContract = tokenInput.extend({ contract: patientContract });
export const contractPreview = patientContract
	.pick({ id: true, title: true, patientName: true, practiceName: true, expiresAt: true })
	.extend({ body: contractContent.shape.body });
const coordinate = z.number().min(0).max(1);
const stroke = z
	.array(z.object({ x: coordinate, y: coordinate }))
	.min(1)
	.max(4000);
export const signatureInput = tokenInput.extend({
	signerName: shortText,
	place: shortText,
	consent: z.literal(true),
	strokes: z
		.array(stroke)
		.min(1)
		.max(96)
		.refine(
			(strokes) =>
				strokes.reduce((n, s) => n + s.length, 0) <= 4000 &&
				strokes.some((s) => s.some((p) => Math.abs(p.x - s[0].x) + Math.abs(p.y - s[0].y) > 0.003)),
		),
});
export const signatureReceipt = z.object({ signedAt: z.iso.datetime() });
export type ContractContent = z.infer<typeof contractContent>;
export type ContractCreate = z.infer<typeof contractCreate>;
export type ContractTemplate = z.infer<typeof contractTemplate>;
export type PatientContract = z.infer<typeof patientContract>;
export type ContractPreview = z.infer<typeof contractPreview>;
export type IssuedContract = z.infer<typeof issuedContract>;
export type SignatureInput = z.infer<typeof signatureInput>;
