import type { FolderId } from '../shared/ids.ts';
import type { Folder } from './documents.ts';
type FolderLink = Pick<Folder, 'id' | 'parentId'>;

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
		const direct = (file.folderId !== null && byFolder.get(file.folderId)) || loose;
		direct.files += 1;
		direct.bytes += file.size;
	}
	rollUp(folders, byFolder);
	return { byFolder, loose, total };
}

function add(target: FolderUsage, part: FolderUsage) {
	target.files += part.files;
	target.bytes += part.bytes;
}

/** Propagate each complete subtree to its parent once, starting at the leaves. */
function rollUp(folders: readonly FolderLink[], byFolder: Map<FolderId, FolderUsage>) {
	const parents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
	const remaining = new Map<FolderId, number>();
	for (const parent of parents.values()) {
		if (parent !== null) remaining.set(parent, (remaining.get(parent) ?? 0) + 1);
	}
	const ready = [...parents.keys()].filter((id) => !remaining.has(id));
	for (const id of ready) {
		const parent = parents.get(id);
		parents.delete(id);
		if (parent == null || !byFolder.has(parent)) continue;
		add(byFolder.get(parent)!, byFolder.get(id)!);
		const left = remaining.get(parent)! - 1;
		remaining.set(parent, left);
		if (!left) ready.push(parent);
	}
	combineCycles(parents, byFolder);
}

/** Every remaining folder belongs to a legacy cycle. Each sees the same files
 * including the branches already folded into it. Count each file just once. */
function combineCycles(parents: Map<FolderId, FolderId | null>, byFolder: Map<FolderId, FolderUsage>) {
	for (const start of parents.keys()) {
		const cycle: FolderId[] = [];
		const sum = { files: 0, bytes: 0 };
		let id = start;
		do {
			cycle.push(id);
			add(sum, byFolder.get(id)!);
			const next = parents.get(id)!;
			parents.delete(id);
			id = next;
		} while (id !== start);
		for (const member of cycle) byFolder.set(member, { ...sum });
	}
}
