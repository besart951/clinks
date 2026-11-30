import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';

describe('composition over inheritance guard', () => {
	it('forbids interface or entity class inheritance (`extends`) in packages/domain/src', () => {
		const srcDir = join(import.meta.dirname, '..', 'src');
		const files = readdirSync(srcDir).filter((name) => name.endsWith('.ts'));
		const violations: string[] = [];

		for (const file of files) {
			const content = readFileSync(join(srcDir, file), 'utf8');
			const lines = content.split(/\r?\n/);
			for (let i = 0; i < lines.length; i++) {
				const line = lines[i];
				if (/^\s*(?:export\s+)?interface\b.*\bextends\b/.test(line)) {
					violations.push(`${file}:${i + 1}: ${line.trim()}`);
				}
				if (/^\s*(?:export\s+)?class\b.*\bextends\b/.test(line) && !/\bCamtError\s+extends\s+Error\b/.test(line)) {
					violations.push(`${file}:${i + 1}: ${line.trim()}`);
				}
			}
		}

		assert.deepEqual(violations, [], `Found forbidden inheritance:\n${violations.join('\n')}`);
	});
});
