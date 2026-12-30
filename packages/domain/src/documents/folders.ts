import type { FolderId } from '../shared/ids.ts';
import type { Folder } from './documents.ts';

export { folderUsage, type FolderUsage } from './folder-usage.ts';

type FolderLink = Pick<Folder, 'id' | 'parentId'>;

/** A single snapshot of a tenant's folders. A malformed legacy path remains
 * readable, but it cannot be the destination of a new link. */
export class FolderHierarchy<T extends FolderLink> {
	readonly #byId: Map<FolderId, T>;
	readonly #children: Map<FolderId | null, T[]>;
	#ranges?: Map<FolderId, Subtree>;

	constructor(folders: readonly T[]) {
		this.#byId = new Map(folders.map((folder) => [folder.id, folder]));
		this.#children = Map.groupBy(folders, (folder) => folder.parentId);
	}

	children(parent: FolderId | null): readonly T[] {
		return this.#children.get(parent) ?? [];
	}

	path(id: FolderId | null): T[] {
		const path: T[] = [];
		const seen = new Set<FolderId>();
		let cursor = id;
		while (cursor !== null) {
			const folder = this.#byId.get(cursor);
			if (!folder || seen.has(cursor)) break;
			seen.add(cursor);
			path.push(folder);
			cursor = folder.parentId;
		}
		return path.reverse();
	}

	accepts(id: FolderId, parentId: FolderId | null) {
		if (parentId === null) return true;
		const ranges = (this.#ranges ??= rootedSubtrees(this.#children));
		const parent = ranges.get(parentId);
		if (!parent) return false;
		const source = ranges.get(id);
		return !source || parent.start < source.start || parent.start >= source.end;
	}

	canMove(id: FolderId, parentId: FolderId | null) {
		const folder = this.#byId.get(id);
		return !!folder && folder.parentId !== parentId && this.accepts(id, parentId);
	}
}

interface Subtree {
	start: number;
	end: number;
}

/** In depth-first order, a rooted branch occupies one contiguous range.
 * A missing parent or cycle has no path from a root and cannot be a target.
 * Use an explicit stack so an imported chain cannot exhaust the call stack. */
function rootedSubtrees(children: Map<FolderId | null, FolderLink[]>) {
	const ranges = new Map<FolderId, Subtree>();
	const stack = [...(children.get(null) ?? [])];
	while (stack.length) {
		const folder = stack[stack.length - 1];
		const range = ranges.get(folder.id);
		if (range) {
			range.end = ranges.size;
			stack.pop();
			continue;
		}
		ranges.set(folder.id, { start: ranges.size, end: 0 });
		for (const child of children.get(folder.id) ?? []) stack.push(child);
	}
	return ranges;
}

/** All folders below `id`, at any depth. */
export function descendantsOf(folders: readonly FolderLink[], id: FolderId): Set<FolderId> {
	const tree = new FolderHierarchy(folders);
	const found = new Set<FolderId>();
	const queue = [id];
	for (const parent of queue) {
		for (const child of tree.children(parent)) {
			if (child.id === id || found.has(child.id)) continue;
			found.add(child.id);
			queue.push(child.id);
		}
	}
	return found;
}

export function canMoveFolder(folders: readonly FolderLink[], id: FolderId, parentId: FolderId | null): boolean {
	return new FolderHierarchy(folders).canMove(id, parentId);
}

/** The folders from the root down to `id`. */
export function folderPath<T extends FolderLink>(folders: readonly T[], id: FolderId | null): T[] {
	return new FolderHierarchy(folders).path(id);
}
