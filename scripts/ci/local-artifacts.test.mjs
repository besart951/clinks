import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { ESLint } from 'eslint';
import { getFileInfo } from 'prettier';

const root = resolve(import.meta.dirname, '../..');
const eslint = new ESLint({ cwd: root });
const ignorePath = ['.gitignore', '.prettierignore'].map((file) => join(root, file));

for (const dir of ['output', '.codex-attachments']) {
	test(`keeps root ${dir} files out of source checks without hiding nested project files`, async () => {
		for (const [base, ignored] of [
			['', true],
			['apps/web/src', false],
		]) {
			const file = join(root, base, dir, 'report.svelte');
			assert.equal((await getFileInfo(file, { ignorePath })).ignored, ignored);
			assert.equal(await eslint.isPathIgnored(file), ignored);
		}
	});
}
