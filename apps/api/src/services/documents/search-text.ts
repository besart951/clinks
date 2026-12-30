import type { Db } from '@clinks/db/client';
import { inScope } from '@clinks/db/scope';
import { searchableText } from '@clinks/domain/search-text';
import { sql } from 'kysely';
import { extractText, getDocumentProxy } from 'unpdf';
import type { Services } from '../context.ts';
import { documentByteSource } from './read.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'stores'>;

/**
 * The text of a file for the search: text files as they are, PDFs from their text layer. Pictures and scans
 * without a text layer give null (reading them would need OCR).
 */
export async function readText(bytes: Uint8Array, mimeType: string): Promise<string | null> {
	let text: string | null = null;
	if (mimeType.startsWith('text/') || mimeType === 'application/json') text = new TextDecoder().decode(bytes);
	else if (mimeType === 'application/pdf') {
		const pdf = await getDocumentProxy(new Uint8Array(bytes));
		try {
			text = (await extractText(pdf, { mergePages: true })).text;
		} finally {
			await pdf.cleanup(false);
			await pdf.loadingTask?.destroy();
		}
	}
	return text === null ? null : searchableText(text);
}

/**
 * Reads the text of queued files (the database queues every new file and version) into `documents.search_text`.
 * A file that cannot be read is left without text; the next version queues it again.
 */
export class DocumentText {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	async run(): Promise<number> {
		const due = await claim(this.#services.db, this.#services.now());
		let handled = 0;
		for (const row of due) {
			try {
				const source = await inScope(this.#services.db, { tenantId: row.tenantId, userId: null }, (tx) =>
					documentByteSource(tx, this.#services, row.documentId).catch(() => null),
				);
				const text = source
					? await source
							.read()
							.then((bytes) => readText(bytes, source.mimeType))
							.catch((error: unknown) => {
								console.error(
									JSON.stringify({ event: 'documents.text_failed', errorType: (error as Error)?.name ?? 'Error' }),
								);
								return null;
							})
					: null;
				const completed = await inScope(this.#services.db, { tenantId: row.tenantId, userId: null }, async (tx) => {
					await tx.selectFrom('documents').select('id').where('id', '=', row.documentId).forUpdate().executeTakeFirst();
					const claim = await tx
						.deleteFrom('auth.documentTextQueue')
						.where('documentId', '=', row.documentId)
						.where(sql<boolean>`xmin::text = ${row.claimVersion}`)
						.where('lockedUntil', '=', row.lockedUntil)
						.where('lockedUntil', '>', this.#services.now())
						.executeTakeFirst();
					if (!claim.numDeletedRows) return false;
					if (source) {
						// No new revision: the text belongs to the version already there and must not clash with edits.
						await tx.updateTable('documents').set({ searchText: text }).where('id', '=', row.documentId).execute();
					}
					return true;
				});
				if (completed) handled++;
			} catch (error) {
				console.error(JSON.stringify({ event: 'documents.text_failed', errorType: (error as Error)?.name ?? 'Error' }));
			}
		}
		return handled;
	}

	/** Until nothing waits: for tests. */
	async drain() {
		while ((await this.run()) > 0);
	}
}

async function claim(db: Db, now: Date) {
	const lockUntil = new Date(now.getTime() + 5 * 60_000);
	const { rows } = await sql<{ documentId: string; tenantId: string; lockedUntil: Date; claimVersion: string }>`
		UPDATE auth.document_text_queue SET locked_until = ${lockUntil}
		WHERE document_id IN (
			SELECT document_id FROM auth.document_text_queue
			WHERE locked_until IS NULL OR locked_until < ${now}
			ORDER BY queued_at LIMIT 20
			FOR UPDATE SKIP LOCKED
		)
		RETURNING document_id, tenant_id, locked_until, xmin::text as claim_version`.execute(db);
	return rows;
}
