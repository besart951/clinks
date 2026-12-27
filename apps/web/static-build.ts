import type { ConfigEnv } from 'vite';

/** Only the hosted app can install a service worker and discover newer deployments. */
export function staticBuild({ command, mode }: Pick<ConfigEnv, 'command' | 'mode'>, artifact: boolean) {
	const desktop = mode === 'desktop';
	if (desktop && artifact) throw new Error('The desktop bundle and single-file artifact are separate builds.');
	const standalone = desktop || artifact;
	return {
		pages: desktop ? '.svelte-kit/desktop' : artifact ? 'build-artifact' : 'build',
		standalone,
		register: !standalone && command === 'build',
		pollInterval: standalone ? 0 : 300_000,
	};
}
