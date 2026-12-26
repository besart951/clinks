import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { mediaProfiles, type MediaScope } from '@clinks/domain/media';
import { identifyEntries, type EditorialDetails, type EditorialKind } from '@clinks/contracts/media-editorial';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { forbidden, ApiError } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { audit } from '../audit.ts';
import { editorialScope, editorialSources, draftTable, readDraft, noEditorialRecord } from './editorial-reads.ts';

type Command =
	| { type: 'save'; revision: number; draft: EditorialDetails }
	| { type: 'publish'; revision: number }
	| { type: 'block'; revision: number; blocked: boolean };
const invalid = () => new ApiError(400, 'error.validation');

async function validateDraft(
	tx: Tx,
	tenantId: string,
	scope: MediaScope,
	kind: EditorialKind,
	id: string,
	draft: EditorialDetails,
	publishing: boolean,
	previous?: EditorialDetails,
) {
	if (draft.inSubscription && (scope !== 'physio' || kind !== 'playlist' || (publishing && !draft.packageEligible)))
		throw invalid();
	const allowed: readonly string[] = mediaProfiles[scope].fields;
	if (
		[draft, ...Object.values(draft.translations ?? {})].some((text) =>
			Object.keys(text.fields).some((k) => !allowed.includes(k)),
		)
	)
		throw invalid();
	if (draft.categories.length) {
		const rows = await tx
			.selectFrom('mediaCategories')
			.select(['id', 'archived'])
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.where('id', 'in', draft.categories)
			.execute();
		if (rows.length !== draft.categories.length || rows.some((r) => r.archived && !previous?.categories.includes(r.id)))
			throw invalid();
	}
	const source = draft.sourceVersionId
		? await editorialSources(tx, tenantId, scope)
				.where('v.id', '=', draft.sourceVersionId)
				.where('v.assetId', '=', id)
				.executeTakeFirst()
		: null;
	if (kind === 'video') {
		if (!source || draft.entries.length) throw invalid();
	} else if (draft.sourceVersionId || draft.captions || (publishing && !draft.entries.length)) throw invalid();
	if ((scope !== 'physio' || publishing) && draft.entries.some((e) => e.pendingTitle)) throw invalid();
	const ids = new Set(draft.entries.filter((e) => !e.pendingTitle).map((e) => e.mediaVersionId));
	if (draft.trailerVersionId) ids.add(draft.trailerVersionId);
	if (ids.size) {
		const rows = await tx
			.selectFrom('mediaVersionPublications as p')
			.innerJoin('mediaEditorialAssets as a', 'a.id', 'p.assetId')
			.select([
				'p.id',
				'a.blocked',
				'p.packageEligible',
				'p.freePlayback',
				'p.publicListing',
				'a.currentVersionId',
				'p.assetId',
			])
			.where('p.scope', '=', scope)
			.where('p.tenantId', '=', tenantId)
			.where('p.id', 'in', [...ids])
			.execute();
		if (
			rows.length !== ids.size ||
			rows.some(
				(r) =>
					r.blocked ||
					(publishing &&
						draft.inSubscription &&
						draft.entries.some((e) => e.mediaVersionId === r.id) &&
						!r.packageEligible) ||
					(r.id === draft.trailerVersionId &&
						(!r.freePlayback ||
							!r.publicListing ||
							r.id !== r.currentVersionId ||
							(kind === 'video' && r.assetId === id))),
			)
		)
			throw invalid();
	}
	return source;
}

// A source is private until the user confirms the entire release. All writes share
// the editorial lock and transaction, including the final playlist validation.
async function publishSources(tx: Tx, tenantId: string, scope: MediaScope, draft: EditorialDetails) {
	const pending = draft.entries.filter((e) => e.pendingTitle);
	if (!pending.length) return;
	if (scope !== 'physio') throw invalid();
	const permissions = await tx
		.selectNoFrom(sql<boolean>`media_can(${scope},'edit')`.as('edit'))
		.executeTakeFirstOrThrow();
	if (!permissions.edit) throw forbidden();
	const versions = new Map<string, string>();
	for (const entry of pending) {
		const id = entry.mediaVersionId;
		let version = versions.get(id);
		if (!version) {
			const source = await editorialSources(tx, tenantId, scope).where('v.id', '=', id).executeTakeFirst();
			if (!source || (await readDraft(tx, tenantId, scope, 'video', source.assetId))) throw invalid();
			const video = {
				...newEditorialDraft(source.title, id, source.language),
				personalEligible: draft.personalEligible,
				packageEligible: draft.packageEligible,
			};
			const assetId = source.assetId;
			version = uuid();
			await tx.insertInto('mediaEditorialAssets').values({ tenantId, scope, id: assetId, draft: video }).execute();
			await tx
				.insertInto('mediaVersions')
				.values({
					id: version,
					assetId,
					tenantId,
					scope,
					title: source.title,
					language: source.language,
					durationSeconds: source.durationSeconds,
				})
				.execute();
			await tx
				.insertInto('mediaVersionPublications')
				.values({
					id: version,
					assetId,
					tenantId,
					scope,
					sourceVersionId: id,
					details: video,
					publicListing: false,
					freePlayback: false,
					personalEligible: video.personalEligible,
					packageEligible: video.packageEligible,
				})
				.execute();
			await tx
				.updateTable('mediaEditorialAssets')
				.set({ currentVersionId: version, revision: 2 })
				.where('tenantId', '=', tenantId)
				.where('scope', '=', scope)
				.where('id', '=', assetId)
				.execute();
			versions.set(id, version);
		}
		entry.mediaVersionId = version;
		delete entry.pendingTitle;
	}
}
export function changeEditorial(
	s: Services,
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
			await validateDraft(tx, tenantId, scope, kind, id, draft, false, before?.draft);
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
			const pending = draft.entries.some((e) => e.pendingTitle);
			await publishSources(tx, tenantId, scope, draft);
			const source = await validateDraft(tx, tenantId, scope, kind, id, draft, true, draft);
			const versionId = uuid();
			const { publicListing, freePlayback, personalEligible, packageEligible } = draft;
			const values = {
				tenantId,
				scope,
				id: versionId,
				details: draft,
				publicListing,
				freePlayback,
				personalEligible,
				packageEligible,
			};
			if (kind === 'video' && source) {
				await tx
					.insertInto('mediaVersions')
					.values({
						tenantId,
						scope,
						id: versionId,
						assetId: id,
						title: draft.title,
						language: draft.language,
						durationSeconds: source.durationSeconds,
					})
					.execute();
				await tx
					.insertInto('mediaVersionPublications')
					.values({ ...values, assetId: id, sourceVersionId: source.id })
					.execute();
			} else {
				await tx
					.insertInto('mediaPlaylistVersions')
					.values({ ...values, playlistId: id })
					.execute();
				await tx
					.insertInto('mediaPlaylistEntries')
					.values(
						draft.entries.map((entry, position) => ({
							mediaVersionId: entry.mediaVersionId,
							repetitions: entry.repetitions,
							pauseSeconds: entry.pauseSeconds,
							id: uuid(),
							tenantId,
							scope,
							playlistVersionId: versionId,
							position,
						})),
					)
					.execute();
			}
			await change()
				.set({ ...stamp, ...(pending ? { draft } : {}), currentVersionId: versionId })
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
