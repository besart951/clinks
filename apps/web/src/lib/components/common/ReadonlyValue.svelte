<!--
	A value the person cannot change, as plain text. With a reason, a lock beside it says why on click, tap or
	focus (`fieldAccess` gives the reason).
-->
<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import type { ReadonlyReason } from '@clinks/domain/field-mode';
	import { readonlyReasonLabels } from '#lib/features/access/readonly-reasons';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { value, reason = null }: { value: string; reason?: ReadonlyReason | null } = $props();
	const workspace = useWorkspace();
</script>

<span
	class="inline-flex min-w-0 items-center gap-1 text-sm max-md:[&>.toggletip]:size-11 max-md:[&>.toggletip]:justify-center"
>
	<span class="truncate">{value}</span>
	{#if reason}
		<Toggletip label={workspace.t('ui.ws.readonly.why', { value })}>
			{#snippet trigger()}<Lock class="text-muted-foreground size-3.5" aria-hidden="true" />{/snippet}
			{workspace.t(readonlyReasonLabels[reason])}
		</Toggletip>
	{/if}
</span>
