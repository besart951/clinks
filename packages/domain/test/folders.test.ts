import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { FolderId } from '../src/shared/ids.ts';
import { FolderHierarchy, canMoveFolder, folderUsage, descendantsOf, folderPath } from '../src/documents/folders.ts';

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
		assert.equal(canMoveFolder(folders, id('c'), id('deleted')), false);
	});

	it('limits the path of old broken links and only accepts repairs to rooted branches', () => {
		const broken = [
			...folders,
			{ id: id('first'), parentId: id('second') },
			{ id: id('second'), parentId: id('first') },
			{ id: id('orphan'), parentId: id('gone') },
		];
		const tree = new FolderHierarchy(broken);
		assert.deepEqual(tree.children(id('a')), [folders[1]]);
		assert.deepEqual([...descendantsOf(broken, id('first'))], [id('second')]);
		assert.deepEqual(
			tree.path(id('first')).map((item) => item.id),
			['second', 'first'],
		);
		assert.equal(tree.accepts(id('d'), id('second')), false);
		assert.equal(tree.accepts(id('d'), id('orphan')), false);
		assert.equal(tree.canMove(id('second'), id('a')), true);
		assert.equal(tree.accepts(id('new'), id('c')), true);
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

it('indexes deep imports and totals their files without recursion', () => {
	const count = 25000;
	const chain = Array.from({ length: count }, (_, index) => ({
		id: id(String(index)),
		parentId: index ? id(String(index - 1)) : null,
	}));
	const tree = new FolderHierarchy(chain);
	const last = chain.at(-1)!.id;
	assert.ok(chain.every((folder) => tree.accepts(folder.id, folder.parentId)));
	assert.ok(chain.every((folder) => !tree.accepts(folder.id, last)));
	const usage = folderUsage(
		chain,
		chain.map((folder) => ({ folderId: folder.id, size: 2 })),
	);
	assert.deepEqual(usage.byFolder.get(id('0')), { files: count, bytes: 2 * count });
	assert.deepEqual(usage.byFolder.get(last), { files: 1, bytes: 2 });
});

it('counts each legacy cycle once, retains orphan branches and rejects broken destinations', () => {
	const links = [
		['a', 'b'],
		['b', 'a'],
		['c', 'a'],
		['d', 'd'],
		['e', 'absent'],
		['f', 'e'],
	].map(([key, parent]) => ({ id: id(key), parentId: id(parent) }));
	const tree = new FolderHierarchy(links);
	const files = links.map((folder, i) => ({ folderId: folder.id, size: 2 ** i }));
	const usage = folderUsage(links, files);
	for (const link of links) assert.equal(tree.accepts(id('new'), link.id), false);
	assert.deepEqual(usage.byFolder.get(id('a')), { files: 3, bytes: 7 });
	assert.deepEqual(usage.byFolder.get(id('b')), { files: 3, bytes: 7 });
	assert.deepEqual(usage.byFolder.get(id('c')), { files: 1, bytes: 4 });
	assert.deepEqual(usage.byFolder.get(id('d')), { files: 1, bytes: 8 });
	assert.deepEqual(usage.byFolder.get(id('e')), { files: 2, bytes: 48 });
	assert.deepEqual(usage.byFolder.get(id('f')), { files: 1, bytes: 32 });
	assert.deepEqual(usage.total, { files: 6, bytes: 63 });
	assert.deepEqual(usage.loose, { files: 0, bytes: 0 });
});
