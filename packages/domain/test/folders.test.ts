import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { FolderId } from '../src/ids.ts';
import { canMoveFolder, folderUsage, descendantsOf, folderPath } from '../src/folders.ts';

const id = (value: string) => value as FolderId;
const folders = [
	{ id: id('a'), parentId: null },
	{ id: id('b'), parentId: id('a') },
	{ id: id('c'), parentId: id('b') },
	{ id: id('d'), parentId: null },
];

describe('folders', () => {
	it('finds every subfolder', () => {
		assert.deepEqual([...descendantsOf(folders, id('a'))].sort(), ['b', 'c']);
	});

	it('never moves a folder into itself or below itself', () => {
		assert.equal(canMoveFolder(folders, id('a'), id('c')), false);
		assert.equal(canMoveFolder(folders, id('a'), id('a')), false);
		assert.equal(canMoveFolder(folders, id('b'), id('a')), false);
		assert.equal(canMoveFolder(folders, id('c'), id('d')), true);
		assert.equal(canMoveFolder(folders, id('c'), null), true);
	});

	it('builds the path from the root', () => {
		assert.deepEqual(
			folderPath(folders, id('c')).map((folder) => folder.id),
			['a', 'b', 'c'],
		);
		assert.deepEqual(folderPath(folders, null), []);
	});
});

describe('folderUsage', () => {
	const usage = folderUsage(folders, [
		{ folderId: id('a'), size: 10 },
		{ folderId: id('c'), size: 5 },
		{ folderId: id('d'), size: 7 },
		{ folderId: null, size: 3 },
		{ folderId: id('gone'), size: 1 },
	]);

	it('counts a folder with everything below it', () => {
		assert.deepEqual(usage.byFolder.get(id('a')), { files: 2, bytes: 15 });
		assert.deepEqual(usage.byFolder.get(id('b')), { files: 1, bytes: 5 });
		assert.deepEqual(usage.byFolder.get(id('c')), { files: 1, bytes: 5 });
		assert.deepEqual(usage.byFolder.get(id('d')), { files: 1, bytes: 7 });
	});

	it('keeps files without an existing folder as loose and adds everything up', () => {
		assert.deepEqual(usage.loose, { files: 2, bytes: 4 });
		assert.deepEqual(usage.total, { files: 5, bytes: 26 });
	});
});
