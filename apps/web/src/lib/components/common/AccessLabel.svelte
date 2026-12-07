<!--
	Says in the page header that the person only views here (`view`) or only keeps their own entries (`own`); the
	label opens a toggletip with who changes the rest. Where it stands, the page's main action would be.
-->
<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { access }: { access: 'view' | 'own' } = $props();
	const workspace = useWorkspace();
	const texts = {
		view: { label: 'ui.ws.access.view_only', tip: 'ui.ws.access.view_only_text' },
		own: { label: 'ui.ws.access.own_only', tip: 'ui.ws.access.own_only_text' },
	} as const satisfies Record<'view' | 'own', { label: string; tip: string }>;
	const text = $derived(texts[access]);
</script>

<Toggletip label={workspace.t(text.label)}>
	{#snippet trigger()}<span
			class="text-muted-foreground bg-muted inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium"
		>
			{#if access === 'view'}<Eye class="size-3.5" aria-hidden="true" />{:else}<UserRound
					class="size-3.5"
					aria-hidden="true"
				/>{/if}
			{workspace.t(text.label)}
		</span>{/snippet}
	{workspace.t(text.tip)}
</Toggletip>
