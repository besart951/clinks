import type { BankImportInput } from '@clinks/contracts/finance';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { CamtError, parseCamt } from '@clinks/domain/camt';
import { createHash } from 'node:crypto';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { Services } from '../context.ts';
import { storeFile } from '../documents/archive.ts';
import { type MemberScope } from '../permissions.ts';

/** Folder the bank files go into, per workspace language. */
const folderName = { 'de-CH': 'Zahlungseingänge', 'en-US': 'Payments received' } as const;

export async function archiveStatement(
	tx: Tx,
	services: Pick<Services, 'now' | 'stores'>,
	scope: MemberScope,
	input: BankImportInput,
) {
	const bytes = new TextEncoder().encode(input.content);
	const sha256 = createHash('sha256').update(bytes).digest('hex');
	await sql`SELECT pg_advisory_xact_lock(hashtext(${`bank_import:${scope.tenantId}:${sha256}`}))`.execute(tx);
	const known = await tx.selectFrom('bankImports').select('id').where('sha256', '=', sha256).executeTakeFirst();

	if (known) return { id: known.id, repeated: true as const };
	let file;
	try {
		file = parseCamt(input.content);
	} catch (error) {
		if (error instanceof CamtError) throw new ApiError(400, 'error.ws.bank_file_invalid');
		throw error;
	}
	const tenant = await tx
		.selectFrom('tenants')
		.select('locale')
		.where('id', '=', scope.tenantId)
		.executeTakeFirstOrThrow();
	const documentId = await storeFile(tx, services, scope, {
		name: input.fileName,
		folder: folderName[tenant.locale === 'en-US' ? 'en-US' : 'de-CH'],
		bytes,
		type: 'application/xml',
		targets: [],
		locked: true,
	});
	const importId = uuid();
	await tx
		.insertInto('bankImports')
		.values({
			id: importId,
			tenantId: scope.tenantId,
			fileName: input.fileName,
			kind: file.kind,
			sha256,
			documentId,
			importedAt: services.now(),
			importedBy: scope.userId,
			credits: file.credits.length,
			booked: 0,
			duplicates: 0,
		})
		.execute();

	return { id: importId, repeated: false as const, credits: file.credits };
}
