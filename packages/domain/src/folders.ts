import type { FolderId } from './ids.ts';
import type { Folder } from './documents.ts';

type FolderLink = Pick<Folder, 'id' | 'parentId'>;

/** All folders below `id`, at any depth. */
export function descendantsOf(folders: readonly FolderLink[], id: FolderId): Set<FolderId> {
	const found = new Set<FolderId>();
	const queue = [id];
	while (queue.length > 0) {
		const parent = queue.shift()!;
		for (const folder of folders)
			if (folder.parentId === parent && !found.has(folder.id)) {
				found.add(folder.id);
				queue.push(folder.id);
			}
	}
	return found;
}

/** A folder can move anywhere except into itself, one of its own subfolders, or where it already is. */
export function canMoveFolder(folders: readonly FolderLink[], id: FolderId, parentId: FolderId | null): boolean {
	const folder = folders.find((candidate) => candidate.id === id);
	if (!folder || folder.parentId === parentId) return false;
	return parentId === null || (parentId !== id && !descendantsOf(folders, id).has(parentId));
}

/** The folders from the root down to `id`. */
export function folderPath<T extends FolderLink>(folders: readonly T[], id: FolderId | null): T[] {
	const path: T[] = [];
	let current = folders.find((folder) => folder.id === id);
	while (current && !path.includes(current)) {
		path.unshift(current);
		current = folders.find((folder) => folder.id === current!.parentId);
	}
	return path;
}

/** How much a folder holds: its own files and everything in the folders below it. */
export interface FolderUsage {
	files: number;
	bytes: number;
}

type SizedFile = { folderId: FolderId | null; size: number };

/**
 * Files and bytes per folder, each including its subfolders; `loose` is what lies in no folder, `total` everything.
 * A file whose folder no longer exists counts as loose.
 */
export function folderUsage(
	folders: readonly FolderLink[],
	files: readonly SizedFile[],
): { byFolder: Map<FolderId, FolderUsage>; loose: FolderUsage; total: FolderUsage } {
	const byFolder = new Map<FolderId, FolderUsage>(folders.map((folder) => [folder.id, { files: 0, bytes: 0 }]));
	const loose = { files: 0, bytes: 0 };
	const total = { files: 0, bytes: 0 };
	for (const file of files) {
		total.files += 1;
		total.bytes += file.size;
		const path = folderPath(folders, file.folderId);
		if (path.length === 0) {
			loose.files += 1;
			loose.bytes += file.size;
		}
		for (const folder of path) {
			const usage = byFolder.get(folder.id)!;
			usage.files += 1;
			usage.bytes += file.size;
		}
	}
	return { byFolder, loose, total };
}
