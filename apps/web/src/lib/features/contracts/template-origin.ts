import type { TemplateDetail } from '../../data/contracts/repositories.ts';

export type StudioStart = { kind: 'editor' | 'pdf_overlay'; file?: File };

export type TemplateOrigin =
	| { original: TemplateDetail; duplicate: boolean; start?: never }
	| { start: StudioStart; original?: never; duplicate?: never };
