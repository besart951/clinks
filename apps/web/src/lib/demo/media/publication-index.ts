import type { EditorialKind } from '@clinks/contracts/media-editorial';
import type { MockMediaEditorial } from '../../data/snapshot/media.ts';

type Version = MockMediaEditorial['published'][number];
const key = (kind: EditorialKind, id: string) => kind + '/' + id;

/** A plan or sold package pins its versions. Only the current version can be newly listed or assigned.
 * Blocking an owner withdraws all its versions, including historical package and plan targets. */
export function publicationIndex(library: MockMediaEditorial | undefined) {
	const owners = new Map(library?.records.filter((r) => !r.blocked).map((r) => [key(r.kind, r.id), r]));
	const available = new Map<string, Version>();
	const current: Version[] = [];
	for (const version of library?.published ?? []) {
		const owner = owners.get(key(version.kind, version.ownerId));
		if (!owner) continue;
		available.set(key(version.kind, version.id), version);
		if (owner.currentVersionId === version.id) current.push(version);
	}
	function get(kind: EditorialKind, id: string) {
		return available.get(key(kind, id));
	}
	function sellable(item: { kind: EditorialKind; id: string }) {
		const publication = get(item.kind, item.id);
		if (!publication?.draft.packageEligible) return false;
		if (item.kind === 'video') return true;
		const exercises = publication.draft.entries;
		return (
			exercises.length > 0 && exercises.every((entry) => get('video', entry.mediaVersionId)?.draft.packageEligible)
		);
	}
	return { current, get, sellable };
}
