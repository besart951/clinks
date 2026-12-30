import { z } from 'zod';

export const email = z
	.email()
	.max(254)
	.transform((value) => value.trim().toLowerCase());
export const password = z.string().min(10).max(200);
export const name = z.string().trim().min(1).max(100);
export const code = z
	.string()
	.trim()
	.regex(/^[0-9]{6}$/);
export const uuid = z.uuid();
export const image = z
	.string()
	.max(1_350_000)
	.regex(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/u)
	.nullable();
