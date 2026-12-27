<!--
	The pages of a module (Finanzen, Spitex, Mail, Medien) as one row of links. Page navigation, so links with
	`aria-current`, not ARIA tabs. A short section can opt into two columns. Longer rows scroll to the active page.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { href, routePath } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		label,
		links,
		compactGrid = false,
	}: {
		label: string;
		compactGrid?: boolean;
		links: { path: string; label: string; exact?: boolean; match?: string }[];
	} = $props();
	const workspace = useWorkspace();
	const current = $derived(routePath(page.url));
	let row = $state<HTMLElement>();

	function isActive(link: (typeof links)[number]) {
		return (
			(link.exact ? current === link.path : current === link.path || current.startsWith(`${link.path}/`)) ||
			(link.match !== undefined && current.startsWith(link.match))
		);
	}

	// DOM work only: bring the current page's link into view inside the row, not the page.
	$effect(() => {
		if (compactGrid) return;
		void current;
		row?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});
</script>

<div class={compactGrid ? '@container' : 'contents'}>
	<nav
		bind:this={row}
		class="mobile-segments bg-muted mb-4 max-w-full gap-0.5 rounded-lg p-0.5 text-[13px] {compactGrid
			? 'grid grid-cols-2 @md:flex @md:w-fit'
			: 'scroll-fade-inline w-fit'}"
		aria-label={label}
	>
		{#each links as link (link.path)}
			{@const active = isActive(link)}
			<a
				href={href(link.path)}
				class="rounded-md border px-3 py-1 {links.length === 3
					? 'max-[24rem]:px-1.5 max-[24rem]:text-xs'
					: ''} {compactGrid
					? 'flex items-center justify-center text-center [overflow-wrap:anywhere] pointer-coarse:min-h-10 max-@md:px-1'
					: ''} {active
					? 'bg-background border-border font-medium shadow-sm'
					: 'text-muted-foreground hover:text-foreground border-transparent'}"
				aria-current={active ? 'page' : undefined}
			>
				{workspace.t(link.label)}
			</a>
		{/each}
	</nav>
</div>

<style>
	@media (width < 48rem) {
		nav {
			width: 100%;
			margin-block-end: 1.25rem;
		}
		nav a {
			display: flex;
			flex: 1 0 auto;
			align-items: center;
			justify-content: center;
		}
	}
</style>
