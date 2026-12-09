<!--
	The pages of a module (Finanzen, Spitex, Mail, Medien) as one row of links. Page navigation, so links with
	`aria-current`, not ARIA tabs. The row never wraps: it scrolls sideways with faded edges, and the current page
	scrolls into view.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { href, routePath } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { label, links }: { label: string; links: { path: string; label: string; exact?: boolean; match?: string }[] } =
		$props();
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
		void current;
		row?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});
</script>

<nav
	bind:this={row}
	class="scroll-fade-inline bg-muted mb-4 w-fit max-w-full gap-0.5 rounded-lg p-0.5 text-[13px]"
	aria-label={label}
>
	{#each links as link (link.path)}
		{@const active = isActive(link)}
		<a
			href={href(link.path)}
			class="rounded-md border px-3 py-1 {active
				? 'bg-background border-border font-medium shadow-sm'
				: 'text-muted-foreground hover:text-foreground border-transparent'}"
			aria-current={active ? 'page' : undefined}
		>
			{workspace.t(link.label)}
		</a>
	{/each}
</nav>
