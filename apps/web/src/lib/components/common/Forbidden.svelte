<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import { Button } from '@clinks/ui/components/ui/button';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import EmptyState from './EmptyState.svelte';

	const workspace = useWorkspace();
	// Snapshot at denial, before the connection or session changes again. Kept only in this view.
	function capture() {
		const { session, sync, network } = workspace;
		const offline = sync ? !sync.connected : network.offline;
		const loading = sync ? sync.downloading || sync.uploading || sync.pendingWrites > 0 : network.pending > 0;
		return {
			tenant: session.tenant?.name,
			role: session.role?.name,
			at: new Date().toISOString(),
			status: offline ? 'ui.ws.sync.offline' : loading ? 'ui.ws.state.access_busy' : 'ui.ws.state.access_idle',
		} as const;
	}
	const observed = capture();
</script>

<!-- Never a dead end: the start page is open to every role. -->
<EmptyState
	icon={Lock}
	title={workspace.t('ui.ws.state.forbidden_title')}
	description={workspace.t('ui.ws.state.forbidden_text')}
>
	{#snippet action()}
		<details class="text-muted-foreground max-w-full text-sm">
			<summary class="cursor-pointer py-2 underline-offset-4 hover:underline">
				{workspace.t('ui.ws.state.access_details')}
			</summary>
			<div class="max-w-sm space-y-1 py-2 wrap-anywhere">
				{#if observed.tenant}<p>{observed.tenant}</p>{/if}
				<p>
					{workspace.t('ui.ws.state.access_role', { role: observed.role ?? workspace.t('ui.ws.state.access_missing') })}
				</p>
				<p><time datetime={observed.at}>{workspace.i18n.time(observed.at)}</time> · {workspace.t(observed.status)}</p>
			</div>
		</details>
		<Button variant="outline" href={href('/dashboard')}>{workspace.t('ui.ws.state.forbidden_back')}</Button>
	{/snippet}
</EmptyState>
