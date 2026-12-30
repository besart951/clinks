import { spawn } from 'node:child_process';

/** Runs a verification command while capturing output so parallel checks stay readable. */
function runStep(label, command, args, { inherit = false } = {}) {
	return new Promise((resolve) => {
		const child = spawn(command, args, {
			stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
			shell: process.platform === 'win32',
		});
		let output = '';
		if (!inherit) {
			child.stdout?.on('data', (chunk) => {
				output += chunk;
			});
			child.stderr?.on('data', (chunk) => {
				output += chunk;
			});
		}
		child.on('close', (code) => {
			resolve({ label, code: code ?? 1, output });
		});
	});
}

async function runSequential(label, command, args) {
	const result = await runStep(label, command, args, { inherit: true });
	if (result.code !== 0) {
		process.exit(result.code);
	}
}

await runSequential('svelte-kit sync', 'pnpm', ['--filter', '@clinks/web', 'exec', 'svelte-kit', 'sync']);

const checks = [
	['local-artifacts', 'node', ['--test', 'scripts/ci/local-artifacts.test.mjs']],
	['ui-test-selection', 'node', ['--test', 'scripts/ci/select-ui-tests.test.mjs']],
	['component-limits', 'node', ['--test', 'scripts/ci/check-components.test.mjs']],
	['components', 'node', ['scripts/ci/check-components.mjs']],
	['import-cycles', 'node', ['--test', 'scripts/ci/check-cycles.test.mjs']],
	['cycles', 'node', ['scripts/ci/check-cycles.mjs']],
	['agent-docs:test', 'node', ['--test', 'scripts/ci/check-agent-docs.test.mjs']],
	['agent-docs', 'node', ['scripts/ci/check-agent-docs.mjs']],
	['format:check', 'pnpm', ['format:check']],
	['lint', 'pnpm', ['lint']],
	['check:translations', 'pnpm', ['check:translations']],
	['check:openapi', 'pnpm', ['check:openapi']],
	['desktop', 'node', ['--test', 'scripts/ci/desktop.test.mjs']],
	['mobile:architecture', 'node', ['--test', 'scripts/ci/mobile-architecture.test.mjs']],
	['mobile:check', 'node', ['apps/mobile/tool/generate.mjs', '--check']],
	['check', 'pnpm', ['check']],
	['test', 'pnpm', ['test']],
];

const results = await Promise.all(checks.map(([label, cmd, args]) => runStep(label, cmd, args)));
const failed = results.filter((r) => r.code !== 0);

for (const res of results) {
	const status = res.code === 0 ? 'ok' : 'FAILED';
	console.log(`[verify] ${res.label}: ${status}`);
	if (res.code !== 0 && res.output.trim()) {
		console.error(res.output.trimEnd());
	}
}

if (failed.length > 0) {
	process.exit(1);
}

await runSequential('build', 'pnpm', ['build']);
