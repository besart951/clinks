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

/** Group shared rules by subject. Route-only modules keep their lazy entry point. */
export function domainChunk(id: string) {
	const subject = /[/\\]packages[/\\]domain[/\\]src[/\\]([^/\\]+)[/\\]/.exec(id)?.[1];
	return subject ? 'domain-' + subject : null;
}

export const clientChunks = {
	groups: [
		{
			name: domainChunk,
			debugName: 'shared domain rules',
			test: /[/\\]packages[/\\]domain[/\\]src[/\\]/,
			minShareCount: 2,
		},
		{ name: 'zod', test: /[/\\]node_modules[/\\]zod[/\\]/ },
	],
};
