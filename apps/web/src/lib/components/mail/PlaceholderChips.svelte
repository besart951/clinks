<!--
	The mail placeholders as chips that insert themselves where the cursor is, instead of a line of raw «{firma}» to
	copy. A chip keeps the focus in the field it writes to.
-->
<script lang="ts">
	import { placeholders } from '@clinks/domain/placeholders';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { oninsert }: { oninsert: (token: string) => void } = $props();
	const workspace = useWorkspace();
	const labels = {
		vorname: 'ui.ws.placeholder.vorname',
		nachname: 'ui.ws.placeholder.nachname',
		firma: 'ui.ws.placeholder.firma',
		anrede: 'ui.ws.placeholder.anrede',
	} satisfies Record<(typeof placeholders)[number], ProductTranslationKey>;
</script>

<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={workspace.t('ui.ws.placeholder.insert')}>
	<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.placeholder.insert')}</span>
	{#each placeholders as placeholder (placeholder)}
		<button
			type="button"
			class="hover:bg-accent bg-muted rounded-full border px-2 py-0.5 text-xs"
			title={`{${placeholder}}`}
			onmousedown={(event) => event.preventDefault()}
			onclick={() => oninsert(`{${placeholder}}`)}
		>
			{workspace.t(labels[placeholder])}
		</button>
	{/each}
</div>
