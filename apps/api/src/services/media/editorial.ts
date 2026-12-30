import { identifyEntries, type EditorialDetails, type EditorialKind } from '@clinks/contracts/media-editorial';
import { type MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { draftTable, noEditorialRecord, readDraft } from './editorial-reads.ts';
import { editorialScope } from './editorial-scope.ts';
import { publishEditorial } from './editorial-publication.ts';
import { invalid, validateDraft } from './editorial-validation.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;

type Command =
	| { type: 'save'; revision: number; draft: EditorialDetails }
	| { type: 'publish'; revision: number }
	| { type: 'block'; revision: number; blocked: boolean };
export function changeEditorial(
	s: Dependencies,
	claims: AccessClaims,
	caller: Caller,
	scope: MediaScope,
	kind: EditorialKind,
	id: string,
	command: Command,
) {
	return editorialScope(s, claims, scope, command.type === 'save' ? 'edit' : 'publish', async (tx, actor) => {
		const { tenantId, userId } = actor;
		// Serialize a publication with any change to a referenced source or trailer in this library.
		await sql`select pg_advisory_xact_lock(hashtextextended(${'editorial:' + tenantId + ':' + scope},0))`.execute(tx);
		const before = await readDraft(tx, tenantId, scope, kind, id);
		if (!before && command.type !== 'save') throw noEditorialRecord();
		if (command.revision !== (before?.revision ?? 0)) throw new ApiError(409, 'error.conflict');
		const table = draftTable(kind);
		const revision = command.revision + 1;
		const stamp = { updatedAt: s.now(), revision };
		const change = () =>
			tx.updateTable(table).where('id', '=', id).where('tenantId', '=', tenantId).where('scope', '=', scope);
		if (command.type === 'save') {
			const draft = command.draft;
			if (!identifyEntries(draft, uuid, before?.draft)) throw invalid();
			await validateDraft(tx, tenantId, { scope, kind, id, draft, publishing: false }, before?.draft.categories);
			if (before)
				await change()
					.set({ ...stamp, draft })
					.execute();
			else {
				const saved = await tx
					.insertInto(table)
					.values({ tenantId, scope, id, draft })
					.onConflict((c) => c.column('id').doNothing())
					.returning('id')
					.executeTakeFirst();
				if (!saved) throw new ApiError(409, 'error.conflict');
			}
		} else if (before && command.type === 'block') {
			if (before.blocked === command.blocked) return before;
			await change()
				.set({ ...stamp, blocked: command.blocked })
				.execute();
		} else if (before && command.type === 'publish') {
			if (before.blocked) throw invalid();
			const draft = before.draft;

			const published = await publishEditorial(tx, kind, { tenantId, scope, id, draft });
			await change()
				.set({ ...stamp, ...published })
				.execute();
		}
		await audit(
			tx,
			{
				tenantId,
				actorId: userId,
				action: 'media.editorial.' + command.type,
				target: id,
				meta: { scope, kind, revision },
			},
			caller,
		);
		const result = await readDraft(tx, tenantId, scope, kind, id);
		if (!result) throw noEditorialRecord();
		return result;
	});
}
