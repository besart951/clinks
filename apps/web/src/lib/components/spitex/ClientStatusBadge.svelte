<script lang="ts">
	import type { ClientStatus } from '@clinks/domain/client-status';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { clientStatusTone } from '#lib/components/common/tones';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A client's status where it differs from the normal case: an active client carries no badge (design system). */
	let { status }: { status: ClientStatus } = $props();
	const workspace = useWorkspace();
</script>

{#if status !== 'active'}
	<StatusBadge tone={clientStatusTone[status]} label={workspace.t(`ui.ws.client_status.${status}`)} />
{/if}
