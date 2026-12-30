import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { modulesForPath } from './ui-test-modules.mjs';

const mixedSpecs = new Set(['care-layout', 'office-layout', 'mobile', 'workspace', 'layout-guard']);

export function selectUiTests(paths) {
	const tags = new Set(['smoke']);
	const specs = new Set();
	for (const path of paths) {
		// Registered groups keep their parent spec's Playwright title and test IDs.
		const group = /^apps\/web\/test\/e2e\/(workspace|remote|mobile|office-layout)\/[^/]+\.ts$/.exec(path)?.[1];
		if (group) {
			specs.add(group + '\\.spec\\.ts');
			continue;
		}
		// Always include the edited file, even a new flow tagged for another domain.
		const spec = /^apps\/web\/test\/e2e\/([a-z0-9-]+)\.spec\.ts$/.exec(path)?.[1];
		if (spec) {
			specs.add(spec + '\\.spec\\.ts');
			if (mixedSpecs.has(spec)) continue;
		}
		// The layout probe is only used by the layout guard, which visits every module.
		if (path === 'apps/web/test/e2e/layout-probe.ts') {
			specs.add('layout-guard\\.spec\\.ts');
			continue;
		}
		const modules = modulesForPath(path);
		if (!modules) return '.*';
		for (const name of modules) tags.add(name);
	}
	return ['@(?:' + [...tags].sort().join('|') + ')(?=\\s|$)', ...[...specs].sort()].join('|');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [base, head] = process.argv.slice(2);
	if (![base, head].every((rev) => /^[0-9a-f]{40}$/.test(rev))) throw new Error('Expected base and head commit SHAs');
	const files = execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', base + '...' + head, '--'], {
		encoding: 'utf8',
	});
	console.log(selectUiTests(files.split('\0').filter(Boolean)));
}
