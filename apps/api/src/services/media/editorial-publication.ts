import { newEditorialDraft, type EditorialDetails, type EditorialKind } from '@clinks/contracts/media-editorial';
import type { Tx } from '@clinks/db/scope';
import { type MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { editorialSources, readDraft } from './editorial-reads.ts';
import { invalid, validateDraft } from './editorial-validation.ts';

type Release = { tenantId: string; scope: MediaScope; id: string; draft: EditorialDetails };
function publication({ tenantId, scope, draft }: Release) {
	const { publicListing, freePlayback, personalEligible, packageEligible } = draft;
	return {
		tenantId,
		scope,
		id: uuid(),
		details: draft,
		publicListing,
		freePlayback,
		personalEligible,
		packageEligible,
	};
}

async function releaseVideo(tx: Tx, release: Release, source: { id: string; durationSeconds: number }) {
	const { tenantId, scope, draft, id } = release;
	const values = publication(release);
	const versionId = values.id;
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
	return versionId;
}

async function releasePlaylist(tx: Tx, release: Release) {
	const { tenantId, scope, draft, id } = release;
	const values = publication(release);
	const versionId = values.id;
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
	return versionId;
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

			await tx.insertInto('mediaEditorialAssets').values({ tenantId, scope, id: assetId, draft: video }).execute();
			version = await releaseVideo(tx, { tenantId, scope, id: assetId, draft: video }, source);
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

export async function publishEditorial(tx: Tx, kind: EditorialKind, release: Release) {
	const { tenantId, scope, id, draft } = release;
	const pending = draft.entries.some((entry) => entry.pendingTitle);
	await publishSources(tx, tenantId, scope, draft);
	const source = await validateDraft(tx, tenantId, { scope, kind, id, draft, publishing: true }, draft.categories);
	if (kind === 'playlist')
		return { currentVersionId: await releasePlaylist(tx, release), ...(pending ? { draft } : {}) };
	if (!source) throw invalid();
	return { currentVersionId: await releaseVideo(tx, release, source) };
}
